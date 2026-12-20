import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  InvitationStatus,
  MotionVoteChoice,
  NotificationKind,
  Prisma,
  Role,
  RoleChangeRequestStatus,
  RoleMotionStatus,
  RoleMotionType,
  UserStatus
} from '@prisma/client';
import type { Request } from 'express';
import {
  ROLE_LABELS,
  ROLE_MOTION_DAYS,
  canInviteRole,
  committeeDemotionThreshold,
  committeeMajorityThreshold,
  invitationNeedsDifferentApprover
} from '@jbj/shared';
import { AuditService } from '../audit/audit.service';
import { randomToken, sha256 } from '../auth/session.util';
import { requestMeta, type AuthUser } from '../common/auth-user';
import type { BranchDto } from '../members/dto/profile.dto';
import { initialsOf, profileInclude, toProfile } from '../members/profile';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../sms/sms.service';
import type {
  AdminMemberListDto,
  AuditEntryDto,
  ChangeRoleDto,
  CreateInvitationDto,
  CreateRoleMotionDto,
  InvitationCreatedDto,
  InvitationDto,
  ListAdminMembersQueryDto,
  ListAuditQueryDto,
  ListInvitationsQueryDto,
  ListRoleMotionsQueryDto,
  RoleChangeRequestDto,
  RoleChangeResultDto,
  RoleMotionDto,
  RoleMotionListDto,
  RolePersonDto,
  RoleMotionVoteDto,
  VoteRoleMotionDto
} from './dto/admin.dto';

const invitationInclude = {
  branch: true,
  invitedBy: { select: { id: true, fullName: true } }
} satisfies Prisma.InvitationInclude;

type InvitationRow = Prisma.InvitationGetPayload<{ include: typeof invitationInclude }>;

function toInvitation(invite: InvitationRow): InvitationDto {
  return {
    id: invite.id,
    phone: invite.phone,
    fullName: invite.fullName,
    role: invite.role,
    status: invite.status,
    branch: invite.branch
      ? { id: invite.branch.id, name: invite.branch.name, location: invite.branch.location }
      : null,
    invitedBy: invite.invitedBy ? { id: invite.invitedBy.id, fullName: invite.invitedBy.fullName } : null,
    expiresAt: invite.expiresAt,
    createdAt: invite.createdAt,
    verifiedAt: invite.verifiedAt,
    acceptedAt: invite.acceptedAt,
    expired: invite.status === InvitationStatus.PENDING && invite.expiresAt.getTime() <= Date.now()
  };
}

const personSelect = { id: true, fullName: true, role: true } satisfies Prisma.UserSelect;
type PersonRow = Prisma.UserGetPayload<{ select: typeof personSelect }>;

function toPerson(user: PersonRow): RolePersonDto {
  return { id: user.id, fullName: user.fullName, initials: initialsOf(user.fullName), role: user.role };
}

const roleChangeInclude = {
  target: { select: personSelect },
  requestedBy: { select: personSelect },
  confirmedBy: { select: personSelect }
} satisfies Prisma.RoleChangeRequestInclude;

type RoleChangeRow = Prisma.RoleChangeRequestGetPayload<{ include: typeof roleChangeInclude }>;

function toRoleChangeRequest(row: RoleChangeRow, viewer: AuthUser): RoleChangeRequestDto {
  return {
    id: row.id,
    target: toPerson(row.target),
    requestedBy: toPerson(row.requestedBy),
    fromRole: row.fromRole,
    toRole: row.toRole,
    reason: row.reason,
    status: row.status,
    confirmedBy: row.confirmedBy ? toPerson(row.confirmedBy) : null,
    createdAt: row.createdAt,
    decidedAt: row.decidedAt,
    canDecide:
      row.status === RoleChangeRequestStatus.PENDING &&
      viewer.role === Role.SUPER_ADMIN &&
      viewer.id !== row.requestedById &&
      viewer.id !== row.targetId
  };
}

const motionInclude = {
  target: { select: personSelect },
  openedBy: { select: personSelect },
  votes: { orderBy: { createdAt: 'asc' as const }, include: { user: { select: personSelect } } }
} satisfies Prisma.RoleMotionInclude;

type MotionRow = Prisma.RoleMotionGetPayload<{ include: typeof motionInclude }>;

function toRoleMotionDto(row: MotionRow, viewer: AuthUser, eligibleIds: Set<string>, required: number): RoleMotionDto {
  const votes = row.votes.map<RoleMotionVoteDto>((vote) => ({
    user: toPerson(vote.user),
    choice: vote.choice,
    createdAt: vote.createdAt
  }));
  const approve = row.votes.filter((vote) => vote.choice === MotionVoteChoice.APPROVE).length;
  const reject = row.votes.filter((vote) => vote.choice === MotionVoteChoice.REJECT).length;
  const myVote = row.votes.find((vote) => vote.userId === viewer.id)?.choice ?? null;
  return {
    id: row.id,
    type: row.type,
    target: toPerson(row.target),
    openedBy: toPerson(row.openedBy),
    reason: row.reason,
    status: row.status,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    decidedAt: row.decidedAt,
    eligibleVoters: eligibleIds.size,
    required,
    approve,
    reject,
    votes,
    myVote,
    canVote:
      row.status === RoleMotionStatus.OPEN && row.expiresAt.getTime() > Date.now() && eligibleIds.has(viewer.id)
  };
}

function motionEligibility(type: RoleMotionType, committeeIds: Set<string>, targetId: string): Set<string> {
  if (type === RoleMotionType.DEMOTE_COMMITTEE) {
    return new Set([...committeeIds].filter((id) => id !== targetId));
  }
  return new Set(committeeIds);
}

function motionRequired(type: RoleMotionType, eligibleCount: number): number {
  return type === RoleMotionType.DEMOTE_COMMITTEE
    ? committeeDemotionThreshold(eligibleCount)
    : committeeMajorityThreshold(eligibleCount);
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly sms: SmsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService
  ) {}

  private inviteBaseUrl() {
    const origins = this.config
      .getOrThrow<string>('WEB_ORIGIN')
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    return origins[0] ?? 'http://127.0.0.1:5173';
  }

  /* -------------------------------- invitations ------------------------------- */

  async createInvitation(
    actor: AuthUser,
    dto: CreateInvitationDto,
    req: Request
  ): Promise<InvitationCreatedDto> {
    const role = dto.role ?? Role.MEMBER;
    if (!canInviteRole(actor.role, role)) {
      throw new ForbiddenException(
        role === Role.SUPER_ADMIN
          ? 'Only a super admin can invite a super admin.'
          : 'You are not allowed to invite for that role.'
      );
    }

    if (dto.branchId) {
      const branch = await this.prisma.branch.findUnique({ where: { id: dto.branchId }, select: { id: true } });
      if (!branch) throw new NotFoundException('That branch does not exist.');
    }

    if (await this.prisma.user.findUnique({ where: { phone: dto.phone }, select: { id: true } })) {
      throw new ConflictException('A member with this phone number already exists.');
    }

    const now = new Date();
    // Let stale invitations fall away so the phone can be invited again.
    await this.prisma.invitation.updateMany({
      where: { phone: dto.phone, status: InvitationStatus.PENDING, expiresAt: { lte: now } },
      data: { status: InvitationStatus.REVOKED }
    });
    const open = await this.prisma.invitation.findFirst({
      where: { phone: dto.phone, status: InvitationStatus.PENDING, expiresAt: { gt: now } },
      select: { id: true, expiresAt: true }
    });
    if (open) {
      throw new ConflictException('There is already an open invitation for this phone number.');
    }

    const token = randomToken(32);
    const ttlDays = dto.expiresInDays ?? this.config.getOrThrow<number>('INVITE_TTL_DAYS');
    const expiresAt = new Date(now.getTime() + ttlDays * 86_400_000);

    const invite = await this.prisma.$transaction(async (tx) => {
      const created = await tx.invitation.create({
        data: {
          tokenHash: sha256(token),
          phone: dto.phone,
          fullName: dto.fullName,
          role,
          branchId: dto.branchId ?? null,
          invitedById: actor.id,
          expiresAt
        },
        include: invitationInclude
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'invitation.created',
          targetType: 'invitation',
          targetId: created.id,
          metadata: {
            phone: created.phone,
            role,
            branchId: created.branchId,
            secondApproverRequired: invitationNeedsDifferentApprover(role)
          },
          ...requestMeta(req)
        },
        tx
      );
      return created;
    });

    const inviteUrl = `${this.inviteBaseUrl()}/join?invite=${encodeURIComponent(token)}`;
    await this.sms.sendInvitation(invite.phone, invite.fullName, inviteUrl);

    return { ...toInvitation(invite), inviteToken: token, inviteUrl };
  }

  async listInvitations(query: ListInvitationsQueryDto): Promise<InvitationDto[]> {
    const rows = await this.prisma.invitation.findMany({
      where: query.status ? { status: query.status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: query.limit ?? 50,
      include: invitationInclude
    });
    return rows.map(toInvitation);
  }

  async revokeInvitation(actor: AuthUser, invitationId: string, req: Request): Promise<InvitationDto> {
    const existing = await this.prisma.invitation.findUnique({
      where: { id: invitationId },
      select: { id: true, status: true, phone: true }
    });
    if (!existing) throw new NotFoundException('That invitation could not be found.');

    const revoked = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: { id: invitationId, status: InvitationStatus.PENDING },
        data: { status: InvitationStatus.REVOKED, ticketHash: null, ticketExpiresAt: null }
      });
      if (claimed.count !== 1) {
        throw new ConflictException('Only pending invitations can be withdrawn.');
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'invitation.revoked',
          targetType: 'invitation',
          targetId: invitationId,
          metadata: { phone: existing.phone },
          ...requestMeta(req)
        },
        tx
      );
      return tx.invitation.findUniqueOrThrow({ where: { id: invitationId }, include: invitationInclude });
    });

    return toInvitation(revoked);
  }

  async listBranches(): Promise<BranchDto[]> {
    return this.prisma.branch.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, location: true }
    });
  }

  /* ------------------------------ approvals / roles ---------------------------- */

  async listPendingApprovals(viewer: AuthUser) {
    const [users, activeSuperAdmins, activeGovernors] = await Promise.all([
      this.prisma.user.findMany({
        where: { status: UserStatus.PENDING_APPROVAL },
        orderBy: { createdAt: 'asc' },
        include: profileInclude
      }),
      this.prisma.user.count({ where: { role: Role.SUPER_ADMIN, status: UserStatus.ACTIVE } }),
      this.prisma.user.count({ where: { role: { in: [Role.COMMITTEE, Role.SUPER_ADMIN] }, status: UserStatus.ACTIVE } })
    ]);
    return users.map((user) => {
      let decisionHint: string | null = null;
      if (user.role === Role.SUPER_ADMIN) {
        if (viewer.role !== Role.SUPER_ADMIN) {
          decisionHint = 'Only a super admin can decide a super admin invitation.';
        } else if (viewer.id === user.invitedById) {
          const others = activeSuperAdmins - 1;
          if (others > 0) decisionHint = 'Another active super admin must decide this invitation because you sent it.';
        }
      } else if (invitationNeedsDifferentApprover(user.role) && user.invitedById && viewer.id === user.invitedById) {
        const others = activeGovernors - 1;
        if (others > 0) {
          decisionHint = 'You sent this invitation. A different committee member or super admin must decide it.';
        }
      }
      return {
        ...toProfile(user),
        invitedById: user.invitedById,
        canDecide: decisionHint === null,
        decisionHint
      };
    });
  }

  /**
   * Committee and treasurer invitations need a second person: the inviter
   * cannot decide their own elevated invitation. A super-admin invitation is
   * decided by another active super admin when one exists; otherwise the
   * inviting (sole) super admin confirms it.
   */
  private async assertCanDecideMember(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    user: { id: string; role: Role; invitedById: string | null }
  ): Promise<void> {
    if (user.role === Role.SUPER_ADMIN) {
      if (actor.role !== Role.SUPER_ADMIN) {
        throw new ForbiddenException('Only a super admin can decide a super admin invitation.');
      }
      if (actor.id === user.invitedById) {
        const otherActiveAdmins = await tx.user.count({
          where: { role: Role.SUPER_ADMIN, status: UserStatus.ACTIVE, id: { not: actor.id } }
        });
        if (otherActiveAdmins > 0) {
          throw new ForbiddenException('Another active super admin must decide this invitation.');
        }
      }
      return;
    }
    if (invitationNeedsDifferentApprover(user.role) && user.invitedById && actor.id === user.invitedById) {
      // Bootstrap: when the inviter is the only active governor, nobody else could approve.
      const otherGovernors = await tx.user.count({
        where: {
          role: { in: [Role.COMMITTEE, Role.SUPER_ADMIN] },
          status: UserStatus.ACTIVE,
          id: { not: actor.id }
        }
      });
      if (otherGovernors > 0) {
        throw new ForbiddenException('A different committee member or super admin must decide this invitation.');
      }
    }
  }

  async approveMember(actor: AuthUser, userId: string, req: Request) {
    const approved = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException('That member could not be found.');
      if (user.status !== UserStatus.PENDING_APPROVAL) {
        throw new ConflictException('This member is not waiting for approval.');
      }
      await this.assertCanDecideMember(tx, actor, user);

      const now = new Date();
      const moved = await tx.user.updateMany({
        where: { id: user.id, status: UserStatus.PENDING_APPROVAL },
        data: { status: UserStatus.ACTIVE, reviewedById: actor.id, reviewedAt: now }
      });
      if (moved.count !== 1) {
        throw new ConflictException('This member is not waiting for approval.');
      }

      await this.audit.record(
        {
          actorId: actor.id,
          action: 'member.approved',
          targetType: 'user',
          targetId: user.id,
          metadata: { role: user.role, invitedById: user.invitedById },
          ...requestMeta(req)
        },
        tx
      );
      await this.notifications.notify(
        {
          userIds: [user.id],
          kind: NotificationKind.MEMBERSHIP,
          title: 'Welcome to JBJ',
          body: `Assalamu Alaikum. Your membership has been approved as ${ROLE_LABELS[user.role]}. Your profile, the directory and the community are now open to you.`,
          link: '/'
        },
        tx
      );
      return tx.user.findUniqueOrThrow({ where: { id: user.id }, include: profileInclude });
    });

    await this.sms.sendApproved(approved.phone, approved.fullName);
    return toProfile(approved);
  }

  async rejectMember(actor: AuthUser, userId: string, req: Request) {
    const rejected = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException('That member could not be found.');
      if (user.status !== UserStatus.PENDING_APPROVAL) {
        throw new ConflictException('This member is not waiting for approval.');
      }
      await this.assertCanDecideMember(tx, actor, user);

      const now = new Date();
      const moved = await tx.user.updateMany({
        where: { id: user.id, status: UserStatus.PENDING_APPROVAL },
        data: { status: UserStatus.REJECTED, reviewedById: actor.id, reviewedAt: now }
      });
      if (moved.count !== 1) {
        throw new ConflictException('This member is not waiting for approval.');
      }

      await this.audit.record(
        {
          actorId: actor.id,
          action: 'member.rejected',
          targetType: 'user',
          targetId: user.id,
          metadata: { role: user.role, invitedById: user.invitedById },
          ...requestMeta(req)
        },
        tx
      );
      return tx.user.findUniqueOrThrow({ where: { id: user.id }, include: profileInclude });
    });

    await this.sms.sendRejected(rejected.phone, rejected.fullName);
    return toProfile(rejected);
  }

  async listMembers(query: ListAdminMembersQueryDto): Promise<AdminMemberListDto> {
    const where: Prisma.UserWhereInput = { status: UserStatus.ACTIVE };
    if (query.role) where.role = query.role;
    if (query.branchId) where.branchId = query.branchId;
    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { fullName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { email: { contains: q, mode: 'insensitive' } }
      ];
    }
    const [rows, activeCommittee, activeSuperAdmins] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit ?? 100,
        include: profileInclude
      }),
      this.prisma.user.count({ where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE } }),
      this.prisma.user.count({ where: { role: Role.SUPER_ADMIN, status: UserStatus.ACTIVE } })
    ]);
    return { members: rows.map(toProfile), activeCommittee, activeSuperAdmins };
  }

  /** Apply a role change in the caller's transaction: update, audit, notify the member. */
  private async applyRole(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    target: { id: string; fullName: string; role: Role },
    toRole: Role,
    reason: string,
    metadata: Record<string, unknown>,
    req: Request
  ) {
    const fromRole = target.role;
    const updated = await tx.user.update({
      where: { id: target.id },
      data: { role: toRole },
      include: profileInclude
    });
    await this.audit.record(
      {
        actorId: actor.id,
        action: 'member.role_changed',
        targetType: 'user',
        targetId: target.id,
        metadata: { from: fromRole, to: toRole, reason, ...metadata },
        ...requestMeta(req)
      },
      tx
    );
    await this.notifications.notify(
      {
        userIds: [target.id],
        kind: NotificationKind.MEMBERSHIP,
        title: 'Your role in JBJ changed',
        body: `Your role was changed from ${ROLE_LABELS[fromRole]} to ${ROLE_LABELS[toRole]}. Reason: ${reason}`,
        link: '/'
      },
      tx
    );
    return updated;
  }

  /**
   * Super admin only. Direct with a written reason, except demoting another
   * super admin: with three or more active super admins one of the others must
   * confirm it; with two, the acting super admin confirms explicitly.
   */
  async changeRole(actor: AuthUser, userId: string, dto: ChangeRoleDto, req: Request): Promise<RoleChangeResultDto> {
    if (actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('Only a super admin can change roles.');
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId }, include: profileInclude });
      if (!user) throw new NotFoundException('That member could not be found.');
      if (user.status !== UserStatus.ACTIVE) {
        throw new ConflictException('Only active members can have their role changed. Approve or decline pending members first.');
      }

      // Repeating the role a member already holds is a quiet no-op: no audit row.
      if (user.role === dto.role) {
        return { applied: true, profile: toProfile(user), request: null as RoleChangeRequestDto | null, message: `${user.fullName} already has that role.` };
      }

      if (user.id === actor.id) {
        throw new BadRequestException('You cannot change your own role. Ask another super admin.');
      }

      const pending = await tx.roleChangeRequest.findFirst({
        where: { targetId: user.id, status: RoleChangeRequestStatus.PENDING },
        select: { id: true }
      });
      if (pending) {
        throw new ConflictException('There is already a pending role change for this member.');
      }

      if (user.role === Role.SUPER_ADMIN && dto.role !== Role.SUPER_ADMIN) {
        const otherActiveAdmins = await tx.user.findMany({
          where: { role: Role.SUPER_ADMIN, status: UserStatus.ACTIVE, id: { not: user.id } },
          select: { id: true }
        });
        if (otherActiveAdmins.length === 0) {
          throw new ConflictException('There must always be at least one active super admin.');
        }
        if (otherActiveAdmins.length >= 2) {
          const request = await tx.roleChangeRequest.create({
            data: {
              targetId: user.id,
              requestedById: actor.id,
              fromRole: user.role,
              toRole: dto.role,
              reason: dto.reason
            },
            include: roleChangeInclude
          });
          await this.audit.record(
            {
              actorId: actor.id,
              action: 'member.role_change_requested',
              targetType: 'user',
              targetId: user.id,
              metadata: { requestId: request.id, from: user.role, to: dto.role, reason: dto.reason },
              ...requestMeta(req)
            },
            tx
          );
          const confirmers = otherActiveAdmins.filter((admin) => admin.id !== actor.id).map((admin) => admin.id);
          await this.notifications.notify(
            {
              userIds: confirmers,
              kind: NotificationKind.MEMBERSHIP,
              title: 'Confirm a super admin role change',
              body: `${actor.fullName} asked to change ${user.fullName} from Super admin to ${ROLE_LABELS[dto.role]}. Reason: ${dto.reason}`,
              link: '/admin?tab=roles'
            },
            tx
          );
          return {
            applied: false,
            profile: null as ReturnType<typeof toProfile> | null,
            request: toRoleChangeRequest(request, actor),
            message: `Another active super admin must confirm changing ${user.fullName} to ${ROLE_LABELS[dto.role]} before it takes effect.`
          };
        }
        if (!dto.confirmSuperAdmin) {
          throw new BadRequestException(
            'Demoting another super admin needs explicit confirmation. Confirm that you are removing a super admin.'
          );
        }
        const updated = await this.applyRole(
          tx,
          actor,
          user,
          dto.role,
          dto.reason,
          { via: 'super_admin', confirmSuperAdmin: true },
          req
        );
        return {
          applied: true,
          profile: toProfile(updated),
          request: null as RoleChangeRequestDto | null,
          message: `${user.fullName} is now ${ROLE_LABELS[dto.role]}.`
        };
      }

      const updated = await this.applyRole(tx, actor, user, dto.role, dto.reason, { via: 'super_admin' }, req);
      return {
        applied: true,
        profile: toProfile(updated),
        request: null as RoleChangeRequestDto | null,
        message: `${user.fullName} is now ${ROLE_LABELS[dto.role]}.`
      };
    });
    return result;
  }

  async listRoleChangeRequests(viewer: AuthUser): Promise<RoleChangeRequestDto[]> {
    const rows = await this.prisma.roleChangeRequest.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      include: roleChangeInclude
    });
    return rows.map((row) => toRoleChangeRequest(row, viewer));
  }

  async confirmRoleChange(actor: AuthUser, requestId: string, req: Request): Promise<RoleChangeResultDto> {
    if (actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('Only a super admin can confirm a role change.');
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const request = await tx.roleChangeRequest.findUnique({ where: { id: requestId }, include: roleChangeInclude });
      if (!request) throw new NotFoundException('That role change request could not be found.');
      if (request.status !== RoleChangeRequestStatus.PENDING) {
        throw new ConflictException('This role change request is no longer pending.');
      }
      if (actor.id === request.requestedById) {
        throw new ForbiddenException('A different super admin must confirm this change.');
      }
      if (actor.id === request.targetId) {
        throw new ForbiddenException('You cannot confirm a change to your own role.');
      }
      const target = await tx.user.findUnique({ where: { id: request.targetId } });
      if (!target || target.status !== UserStatus.ACTIVE) {
        throw new ConflictException('The member is no longer active; this request cannot be applied.');
      }
      if (target.role !== request.fromRole) {
        throw new ConflictException('The member’s role has changed since this request was opened.');
      }
      if (request.toRole === Role.SUPER_ADMIN && request.fromRole !== Role.SUPER_ADMIN) {
        throw new BadRequestException('This request is not a demotion and cannot be confirmed here.');
      }

      const claimed = await tx.roleChangeRequest.updateMany({
        where: { id: request.id, status: RoleChangeRequestStatus.PENDING },
        data: {
          status: RoleChangeRequestStatus.APPLIED,
          confirmedById: actor.id,
          decidedAt: new Date()
        }
      });
      if (claimed.count !== 1) throw new ConflictException('This role change request is no longer pending.');

      const updated = await this.applyRole(
        tx,
        actor,
        target,
        request.toRole,
        request.reason,
        { via: 'super_admin_confirmed', requestId: request.id, requestedById: request.requestedById },
        req
      );
      await this.notifications.notify(
        {
          userIds: [request.requestedById],
          kind: NotificationKind.MEMBERSHIP,
          title: 'Super admin role change confirmed',
          body: `${actor.fullName} confirmed changing ${target.fullName} from Super admin to ${ROLE_LABELS[request.toRole]}.`,
          link: '/admin?tab=roles'
        },
        tx
      );
      const refreshed = await tx.roleChangeRequest.findUniqueOrThrow({
        where: { id: request.id },
        include: roleChangeInclude
      });
      return {
        applied: true,
        profile: toProfile(updated),
        request: toRoleChangeRequest(refreshed, actor),
        message: `${target.fullName} is now ${ROLE_LABELS[request.toRole]}.`
      };
    });
    return result;
  }

  async declineRoleChange(actor: AuthUser, requestId: string, req: Request): Promise<RoleChangeResultDto> {
    if (actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('Only a super admin can decline a role change.');
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const request = await tx.roleChangeRequest.findUnique({ where: { id: requestId }, include: roleChangeInclude });
      if (!request) throw new NotFoundException('That role change request could not be found.');
      if (request.status !== RoleChangeRequestStatus.PENDING) {
        throw new ConflictException('This role change request is no longer pending.');
      }
      if (actor.id === request.requestedById) {
        throw new ForbiddenException('A different super admin must decide this change.');
      }
      if (actor.id === request.targetId) {
        throw new ForbiddenException('You cannot decline a change to your own role.');
      }
      const claimed = await tx.roleChangeRequest.updateMany({
        where: { id: request.id, status: RoleChangeRequestStatus.PENDING },
        data: {
          status: RoleChangeRequestStatus.DECLINED,
          confirmedById: actor.id,
          decidedAt: new Date()
        }
      });
      if (claimed.count !== 1) throw new ConflictException('This role change request is no longer pending.');
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'member.role_change_declined',
          targetType: 'user',
          targetId: request.targetId,
          metadata: { requestId: request.id, from: request.fromRole, to: request.toRole, reason: request.reason },
          ...requestMeta(req)
        },
        tx
      );
      await this.notifications.notify(
        {
          userIds: [request.requestedById],
          kind: NotificationKind.MEMBERSHIP,
          title: 'Super admin role change declined',
          body: `${actor.fullName} declined changing ${request.target.fullName} from Super admin to ${ROLE_LABELS[request.toRole]}.`,
          link: '/admin?tab=roles'
        },
        tx
      );
      const target = await tx.user.findUnique({ where: { id: request.targetId }, include: profileInclude });
      const refreshed = await tx.roleChangeRequest.findUniqueOrThrow({
        where: { id: request.id },
        include: roleChangeInclude
      });
      return {
        applied: false,
        profile: target ? toProfile(target) : null,
        request: toRoleChangeRequest(refreshed, actor),
        message: `You declined the role change for ${request.target.fullName}. They stay a super admin.`
      };
    });
    return result;
  }

  /* ---------------------------------- motions --------------------------------- */

  private async expireMotions(): Promise<void> {
    await this.prisma.roleMotion.updateMany({
      where: { status: RoleMotionStatus.OPEN, expiresAt: { lte: new Date() } },
      data: { status: RoleMotionStatus.EXPIRED, decidedAt: new Date() }
    });
  }

  private async activeCommitteeIds(tx: Prisma.TransactionClient | PrismaService = this.prisma): Promise<Set<string>> {
    const rows = await tx.user.findMany({
      where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE },
      select: { id: true }
    });
    return new Set(rows.map((row) => row.id));
  }

  async listMotions(viewer: AuthUser, query: ListRoleMotionsQueryDto): Promise<RoleMotionListDto> {
    await this.expireMotions();
    const committeeIds = await this.activeCommitteeIds();
    const rows = await this.prisma.roleMotion.findMany({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit ?? 50,
      include: motionInclude
    });
    const motions = rows.map((row) => {
      const eligibleIds = motionEligibility(row.type, committeeIds, row.targetId);
      return toRoleMotionDto(row, viewer, eligibleIds, motionRequired(row.type, eligibleIds.size));
    });
    return {
      motions,
      activeCommittee: committeeIds.size,
      canOpen: viewer.role === Role.COMMITTEE,
      motionDays: ROLE_MOTION_DAYS
    };
  }

  async openMotion(viewer: AuthUser, dto: CreateRoleMotionDto, req: Request): Promise<RoleMotionDto> {
    if (viewer.role !== Role.COMMITTEE) {
      throw new ForbiddenException('Only committee members can open role motions.');
    }
    await this.expireMotions();
    const now = new Date();
    const created = await this.prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({ where: { id: dto.userId } });
      if (!target) throw new NotFoundException('That member could not be found.');
      if (target.status !== UserStatus.ACTIVE) {
        throw new BadRequestException('Only active members can be moved by a role motion.');
      }
      if (dto.type === RoleMotionType.APPOINT_COMMITTEE && target.role !== Role.MEMBER) {
        throw new BadRequestException('Only an active member can be appointed to the committee.');
      }
      if (dto.type === RoleMotionType.DEMOTE_COMMITTEE) {
        if (target.role !== Role.COMMITTEE) {
          throw new BadRequestException('Only an active committee member can be demoted by this motion.');
        }
        if (target.id === viewer.id) {
          throw new BadRequestException('You cannot open a motion to demote yourself. Ask another committee member.');
        }
      }
      const existing = await tx.roleMotion.findFirst({
        where: { targetId: target.id, status: RoleMotionStatus.OPEN },
        select: { id: true }
      });
      if (existing) throw new ConflictException('There is already an open motion about this member.');

      const committeeIds = await this.activeCommitteeIds(tx);
      const eligibleIds = motionEligibility(dto.type, committeeIds, target.id);
      if (eligibleIds.size === 0) {
        throw new BadRequestException('There is no eligible committee member to vote on this motion. A super admin can act directly.');
      }
      const required = motionRequired(dto.type, eligibleIds.size);
      const expiresAt = new Date(now.getTime() + ROLE_MOTION_DAYS * 86_400_000);
      const motion = await tx.roleMotion.create({
        data: {
          type: dto.type,
          targetId: target.id,
          openedById: viewer.id,
          reason: dto.reason,
          expiresAt
        },
        include: motionInclude
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'role_motion.opened',
          targetType: 'role_motion',
          targetId: motion.id,
          metadata: {
            type: dto.type,
            targetId: target.id,
            targetName: target.fullName,
            reason: dto.reason,
            required,
            eligible: eligibleIds.size,
            expiresAt
          },
          ...requestMeta(req)
        },
        tx
      );
      const verb = dto.type === RoleMotionType.APPOINT_COMMITTEE ? 'appoint' : 'demote';
      const recipients = [...eligibleIds].filter((id) => id !== viewer.id && id !== target.id);
      await this.notifications.notify(
        {
          userIds: recipients,
          kind: NotificationKind.MEMBERSHIP,
          title:
            dto.type === RoleMotionType.APPOINT_COMMITTEE
              ? `Motion to appoint ${target.fullName} to the committee`
              : `Motion to demote ${target.fullName} from the committee`,
          body: `${viewer.fullName} opened a motion to ${verb} ${target.fullName}. Reason: ${dto.reason}`,
          link: '/admin?tab=roles'
        },
        tx
      );
      return { motion, eligibleIds, required };
    });
    return toRoleMotionDto(created.motion, viewer, created.eligibleIds, created.required);
  }

  /**
   * One vote per active committee member. An appointment needs a simple
   * majority of all active committee members; a demotion needs two-thirds of
   * active committee members excluding the subject, who does not vote on it.
   * The role changes in the same transaction that reaches the threshold.
   */
  async voteMotion(viewer: AuthUser, motionId: string, dto: VoteRoleMotionDto, req: Request): Promise<RoleMotionDto> {
    if (viewer.role !== Role.COMMITTEE) {
      throw new ForbiddenException('Only committee members can vote on role motions.');
    }
    await this.expireMotions();
    const now = new Date();
    const outcome = await this.prisma.$transaction(async (tx) => {
      const motion = await tx.roleMotion.findUnique({ where: { id: motionId }, include: motionInclude });
      if (!motion) throw new NotFoundException('That motion could not be found.');
      if (motion.status !== RoleMotionStatus.OPEN) throw new ConflictException('This motion is already closed.');
      if (motion.expiresAt.getTime() <= now.getTime()) {
        await tx.roleMotion.update({
          where: { id: motion.id },
          data: { status: RoleMotionStatus.EXPIRED, decidedAt: now }
        });
        throw new ConflictException('This motion has expired.');
      }

      const target = await tx.user.findUnique({ where: { id: motion.targetId } });
      if (!target || target.status !== UserStatus.ACTIVE) {
        throw new ConflictException('The member is no longer active; this motion cannot be applied.');
      }
      if (motion.type === RoleMotionType.APPOINT_COMMITTEE && target.role !== Role.MEMBER) {
        throw new ConflictException('This member is no longer a general member; the motion cannot be applied.');
      }
      if (motion.type === RoleMotionType.DEMOTE_COMMITTEE) {
        if (target.role !== Role.COMMITTEE) {
          throw new ConflictException('This member is no longer on the committee; the motion cannot be applied.');
        }
        if (viewer.id === target.id) {
          throw new ForbiddenException('You cannot vote on your own demotion.');
        }
      }

      const committeeIds = await this.activeCommitteeIds(tx);
      const eligibleIds = motionEligibility(motion.type, committeeIds, target.id);
      if (!eligibleIds.has(viewer.id)) {
        throw new ForbiddenException('Only active committee members may vote on this motion.');
      }
      const required = motionRequired(motion.type, eligibleIds.size);

      await tx.roleMotionVote.upsert({
        where: { motionId_userId: { motionId: motion.id, userId: viewer.id } },
        create: { motionId: motion.id, userId: viewer.id, choice: dto.choice },
        update: { choice: dto.choice }
      });
      const votes = await tx.roleMotionVote.findMany({
        where: { motionId: motion.id },
        select: { userId: true, choice: true }
      });
      const approve = votes.filter((vote) => vote.choice === MotionVoteChoice.APPROVE).length;
      const reject = votes.filter((vote) => vote.choice === MotionVoteChoice.REJECT).length;

      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'role_motion.vote_cast',
          targetType: 'role_motion',
          targetId: motion.id,
          metadata: { choice: dto.choice, approve, reject, required, eligible: eligibleIds.size },
          ...requestMeta(req)
        },
        tx
      );

      if (dto.choice === MotionVoteChoice.APPROVE && approve >= required) {
        const toRole = motion.type === RoleMotionType.APPOINT_COMMITTEE ? Role.COMMITTEE : Role.MEMBER;
        const decidedAt = new Date();
        const claimed = await tx.roleMotion.updateMany({
          where: { id: motion.id, status: RoleMotionStatus.OPEN },
          data: { status: RoleMotionStatus.APPLIED, decidedAt }
        });
        if (claimed.count !== 1) throw new ConflictException('This motion is already closed.');
        await this.applyRole(
          tx,
          viewer,
          target,
          toRole,
          motion.reason,
          { via: 'committee_motion', motionId: motion.id, approve, reject, required },
          req
        );
        await this.audit.record(
          {
            actorId: viewer.id,
            action: 'role_motion.applied',
            targetType: 'role_motion',
            targetId: motion.id,
            metadata: { type: motion.type, targetId: target.id, approve, reject, required, toRole },
            ...requestMeta(req)
          },
          tx
        );
        await this.notifications.notify(
          {
            userIds: [motion.openedById, ...committeeIds].filter((id) => id !== viewer.id && id !== target.id),
            kind: NotificationKind.MEMBERSHIP,
            title: 'Role motion passed',
            body: `The committee motion to ${motion.type === RoleMotionType.APPOINT_COMMITTEE ? 'appoint' : 'demote'} ${target.fullName} passed (${approve} of ${required} needed). ${target.fullName} is now ${ROLE_LABELS[toRole]}.`,
            link: '/admin?tab=roles'
          },
          tx
        );
        const updated = await tx.roleMotion.findUniqueOrThrow({ where: { id: motion.id }, include: motionInclude });
        return { motion: updated, eligibleIds, required };
      }

      // A rejection that makes the required approvals mathematically unreachable closes the motion early.
      if (reject > eligibleIds.size - required) {
        const decidedAt = new Date();
        const claimed = await tx.roleMotion.updateMany({
          where: { id: motion.id, status: RoleMotionStatus.OPEN },
          data: { status: RoleMotionStatus.REJECTED, decidedAt }
        });
        if (claimed.count !== 1) throw new ConflictException('This motion is already closed.');
        await this.audit.record(
          {
            actorId: viewer.id,
            action: 'role_motion.rejected',
            targetType: 'role_motion',
            targetId: motion.id,
            metadata: { type: motion.type, targetId: target.id, approve, reject, required },
            ...requestMeta(req)
          },
          tx
        );
        await this.notifications.notify(
          {
            userIds: [...committeeIds, motion.openedById, target.id].filter((id) => id !== viewer.id),
            kind: NotificationKind.MEMBERSHIP,
            title: 'Role motion did not pass',
            body: `The committee motion concerning ${target.fullName} did not pass (${approve} of ${required} needed). Their role is unchanged.`,
            link: '/admin?tab=roles'
          },
          tx
        );
        const updated = await tx.roleMotion.findUniqueOrThrow({ where: { id: motion.id }, include: motionInclude });
        return { motion: updated, eligibleIds, required };
      }

      const updated = await tx.roleMotion.findUniqueOrThrow({ where: { id: motion.id }, include: motionInclude });
      return { motion: updated, eligibleIds, required };
    });
    return toRoleMotionDto(outcome.motion, viewer, outcome.eligibleIds, outcome.required);
  }

  /* ----------------------------------- audit ---------------------------------- */

  async listAudit(query: ListAuditQueryDto): Promise<AuditEntryDto[]> {
    const rows = await this.prisma.auditLog.findMany({
      where: {
        ...(query.action ? { action: query.action } : {}),
        ...(query.actorId ? { actorId: query.actorId } : {})
      },
      orderBy: { createdAt: 'desc' },
      take: query.limit ?? 50,
      include: { actor: { select: { id: true, fullName: true } } }
    });

    return rows.map((row) => ({
      id: row.id,
      actor: row.actor ? { id: row.actor.id, fullName: row.actor.fullName } : null,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      metadata: (row.metadata as Record<string, unknown> | null) ?? null,
      ip: row.ip,
      userAgent: row.userAgent,
      createdAt: row.createdAt
    }));
  }
}
