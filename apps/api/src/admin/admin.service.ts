import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvitationStatus, NotificationKind, Prisma, Role, UserStatus } from '@prisma/client';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { randomToken, sha256 } from '../auth/session.util';
import { requestMeta, type AuthUser } from '../common/auth-user';
import type { BranchDto } from '../members/dto/profile.dto';
import { profileInclude, toProfile } from '../members/profile';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../sms/sms.service';
import type {
  AuditEntryDto,
  ChangeRoleDto,
  CreateInvitationDto,
  InvitationCreatedDto,
  InvitationDto,
  ListAuditQueryDto,
  ListInvitationsQueryDto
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

  async createInvitation(
    actor: AuthUser,
    dto: CreateInvitationDto,
    req: Request
  ): Promise<InvitationCreatedDto> {
    const role = dto.role ?? Role.MEMBER;
    if (role !== Role.MEMBER && actor.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('Only the super admin can invite committee members, treasurers or admins.');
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
          metadata: { phone: created.phone, role, branchId: created.branchId },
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
      // Conditional update: if the invitation was accepted a moment ago, leave it alone.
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

  async listPendingApprovals() {
    const users = await this.prisma.user.findMany({
      where: { status: UserStatus.PENDING_APPROVAL },
      orderBy: { createdAt: 'asc' },
      include: profileInclude
    });
    return users.map(toProfile);
  }

  async approveMember(actor: AuthUser, userId: string, req: Request) {
    const approved = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException('That member could not be found.');
      if (user.status !== UserStatus.PENDING_APPROVAL) {
        throw new ConflictException('This member is not waiting for approval.');
      }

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
          metadata: { role: user.role },
          ...requestMeta(req)
        },
        tx
      );
      await this.notifications.notify(
        {
          userIds: [user.id],
          kind: NotificationKind.MEMBERSHIP,
          title: 'Welcome to JBJ',
          body: 'Assalamu Alaikum. Your membership has been approved. Your profile, the directory and the community are now open to you.',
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
          metadata: { role: user.role },
          ...requestMeta(req)
        },
        tx
      );
      return tx.user.findUniqueOrThrow({ where: { id: user.id }, include: profileInclude });
    });

    await this.sms.sendRejected(rejected.phone, rejected.fullName);
    return toProfile(rejected);
  }

  async changeRole(actor: AuthUser, userId: string, dto: ChangeRoleDto, req: Request) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException('That member could not be found.');

      // Repeating the role a member already holds is a quiet no-op: no audit row.
      if (user.role === dto.role) {
        return tx.user.findUniqueOrThrow({ where: { id: user.id }, include: profileInclude });
      }

      if (user.id === actor.id) {
        throw new BadRequestException('You cannot change your own role. Ask another super admin.');
      }

      if (user.role === Role.SUPER_ADMIN) {
        const otherAdmins = await tx.user.count({
          where: { role: Role.SUPER_ADMIN, status: UserStatus.ACTIVE, id: { not: user.id } }
        });
        if (otherAdmins === 0) {
          throw new ConflictException('There must always be at least one active super admin.');
        }
      }

      const changed = await tx.user.update({
        where: { id: user.id },
        data: { role: dto.role },
        include: profileInclude
      });
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'member.role_changed',
          targetType: 'user',
          targetId: user.id,
          metadata: { from: user.role, to: dto.role },
          ...requestMeta(req)
        },
        tx
      );
      return changed;
    });

    return toProfile(updated);
  }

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
