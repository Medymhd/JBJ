import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import {
  NotificationKind,
  Prisma,
  ProjectStatus,
  ProposalHoldResolution,
  ProposalStatus,
  ProposalVoteChoice,
  Role,
  UserStatus
} from '@prisma/client';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { requestMeta, type AuthUser } from '../common/auth-user';
import { initialsOf } from '../members/profile';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateProjectProposalDto,
  ProjectProposalDto,
  ProjectProposalListDto,
  ProposalBudgetItemDto,
  ProposalOverrideDto,
  ProposalReleaseDto,
  ProposalReasonDto,
  ProposalUserDto,
  ProposalVoteDto,
  ProposalVotesDto,
  VoteProposalDto
} from './dto/proposal.dto';

/** Active committee members needed to approve: a simple majority of all of them. */
function majorityThreshold(committeeSize: number): number {
  return Math.floor(committeeSize / 2) + 1;
}

/** Active committee members needed to override a super admin's hold: two-thirds, at least one. */
function overrideThreshold(committeeSize: number): number {
  return Math.max(1, Math.ceil((committeeSize * 2) / 3));
}

function previewOf(text: string, max = 140): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

const personSelect = { id: true, fullName: true, role: true } satisfies Prisma.UserSelect;
type PersonRow = Prisma.UserGetPayload<{ select: typeof personSelect }>;

function toPerson(user: PersonRow): ProposalUserDto {
  return { id: user.id, fullName: user.fullName, initials: initialsOf(user.fullName), role: user.role };
}

const proposalInclude = {
  proposer: { select: personSelect },
  budgetDecidedBy: { select: personSelect },
  heldBy: { select: personSelect },
  budgetItems: { orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }] },
  votes: { orderBy: { createdAt: 'asc' as const }, include: { user: { select: personSelect } } },
  overrideVotes: { select: { userId: true } }
} satisfies Prisma.ProjectProposalInclude;

type ProposalRow = Prisma.ProjectProposalGetPayload<{ include: typeof proposalInclude }>;

const WITHDRAWABLE: ProposalStatus[] = [
  ProposalStatus.SUBMITTED,
  ProposalStatus.COMMITTEE_APPROVED,
  ProposalStatus.TREASURER_APPROVED
];
const HOLDABLE: ProposalStatus[] = [
  ProposalStatus.SUBMITTED,
  ProposalStatus.COMMITTEE_APPROVED,
  ProposalStatus.TREASURER_APPROVED
];

function proposalLink(proposalId: string): string {
  return `/projects?tab=proposals&proposal=${proposalId}`;
}

@Injectable()
export class ProjectProposalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService
  ) {}

  private async committeeCount(): Promise<number> {
    return this.prisma.user.count({ where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE } });
  }

  private toDto(row: ProposalRow, viewer: AuthUser, committeeSize: number): ProjectProposalDto {
    const votesCast = row.votes;
    const approve = votesCast.filter((vote) => vote.choice === ProposalVoteChoice.APPROVE).length;
    const reject = votesCast.filter((vote) => vote.choice === ProposalVoteChoice.REJECT).length;
    const myVote = votesCast.find((vote) => vote.userId === viewer.id)?.choice ?? null;
    const myOverride = row.overrideVotes.some((vote) => vote.userId === viewer.id);
    const isCommittee = viewer.role === Role.COMMITTEE;
    const isTreasurer = viewer.role === Role.TREASURER;
    const isSuper = viewer.role === Role.SUPER_ADMIN;
    const mine = row.proposerId === viewer.id;
    const budgetMinor = row.budgetItems.reduce((sum, item) => sum + item.amountMinor, 0);
    const cast: ProposalVoteDto[] = votesCast.map((vote) => ({
      user: toPerson(vote.user),
      choice: vote.choice,
      createdAt: vote.createdAt
    }));
    const votes: ProposalVotesDto = {
      committeeSize,
      required: majorityThreshold(committeeSize),
      approve,
      reject,
      cast
    };
    const override: ProposalOverrideDto = {
      committeeSize,
      required: overrideThreshold(committeeSize),
      count: row.overrideVotes.length
    };
    return {
      id: row.id,
      title: row.title,
      category: row.category,
      summary: row.summary,
      description: row.description,
      targetMinor: row.targetMinor,
      budgetMinor,
      currency: row.currency,
      status: row.status,
      proposer: toPerson(row.proposer),
      createdAt: row.createdAt,
      committeeDecidedAt: row.committeeDecidedAt,
      budgetDecidedAt: row.budgetDecidedAt,
      budgetDecidedBy: row.budgetDecidedBy ? toPerson(row.budgetDecidedBy) : null,
      budgetNote: row.budgetNote,
      heldFromStatus: row.heldFromStatus,
      heldAt: row.heldAt,
      heldBy: row.heldBy ? toPerson(row.heldBy) : null,
      holdReason: row.holdReason,
      holdResolvedAt: row.holdResolvedAt,
      holdResolution: row.holdResolution,
      withdrawnAt: row.withdrawnAt,
      publishedAt: row.publishedAt,
      publishedProjectId: row.publishedProjectId,
      budgetItems: row.budgetItems.map<ProposalBudgetItemDto>((item) => ({
        id: item.id,
        label: item.label,
        amountMinor: item.amountMinor,
        sortOrder: item.sortOrder
      })),
      votes,
      override,
      myVote,
      myOverride,
      mine,
      canVote: isCommittee && row.status === ProposalStatus.SUBMITTED,
      canWithdraw: mine && WITHDRAWABLE.includes(row.status),
      canDecideBudget: isTreasurer && row.status === ProposalStatus.COMMITTEE_APPROVED,
      canHold: isSuper && HOLDABLE.includes(row.status),
      canRelease: isSuper && row.status === ProposalStatus.HELD,
      canOverride: isCommittee && row.status === ProposalStatus.HELD && !myOverride,
      canPublish: isSuper && row.status === ProposalStatus.TREASURER_APPROVED
    };
  }

  private async notify(
    tx: Prisma.TransactionClient,
    userIds: Array<string | null | undefined>,
    title: string,
    body: string,
    link: string
  ): Promise<void> {
    const unique = [...new Set(userIds.filter((id): id is string => Boolean(id)))];
    if (unique.length === 0) return;
    await this.notifications.notify({ userIds: unique, kind: NotificationKind.PROJECTS, title, body, link }, tx);
  }

  async list(viewer: AuthUser): Promise<ProjectProposalListDto> {
    const [rows, committeeSize] = await Promise.all([
      this.prisma.projectProposal.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 100,
        include: proposalInclude
      }),
      this.committeeCount()
    ]);
    return { proposals: rows.map((row) => this.toDto(row, viewer, committeeSize)), committeeSize };
  }

  async detail(viewer: AuthUser, proposalId: string): Promise<ProjectProposalDto> {
    const row = await this.prisma.projectProposal.findUnique({ where: { id: proposalId }, include: proposalInclude });
    if (!row) throw new NotFoundException('That project proposal could not be found.');
    return this.toDto(row, viewer, await this.committeeCount());
  }

  /** Any active member may suggest a project. It opens for the committee's vote. */
  async create(viewer: AuthUser, dto: CreateProjectProposalDto, req: Request): Promise<ProjectProposalDto> {
    const budgetMinor = dto.budgetItems.reduce((sum, item) => sum + item.amountMinor, 0);
    if (budgetMinor > dto.targetMinor) {
      throw new BadRequestException('Budget lines cannot add up to more than the target.');
    }
    const created = await this.prisma.$transaction(async (tx) => {
      const proposal = await tx.projectProposal.create({
        data: {
          proposerId: viewer.id,
          title: dto.title,
          category: dto.category,
          summary: dto.summary,
          description: dto.description,
          targetMinor: dto.targetMinor,
          budgetItems: {
            create: dto.budgetItems.map((item, index) => ({
              label: item.label,
              amountMinor: item.amountMinor,
              sortOrder: index
            }))
          }
        },
        include: proposalInclude
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'project_proposal.submitted',
          targetType: 'project_proposal',
          targetId: proposal.id,
          metadata: { targetMinor: dto.targetMinor, budgetMinor, lines: dto.budgetItems.length },
          ...requestMeta(req)
        },
        tx
      );
      const committee = await tx.user.findMany({
        where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE, id: { not: viewer.id } },
        select: { id: true }
      });
      await this.notify(
        tx,
        committee.map((member) => member.id),
        `New project proposal: ${proposal.title}`,
        `${viewer.fullName} suggested “${proposal.title}” for the committee to consider.`,
        proposalLink(proposal.id)
      );
      return proposal;
    });
    return this.toDto(created, viewer, await this.committeeCount());
  }

  /** Committee members vote APPROVE or REJECT; a simple majority of all active committee members decides. */
  async vote(viewer: AuthUser, proposalId: string, dto: VoteProposalDto, req: Request): Promise<ProjectProposalDto> {
    if (viewer.role !== Role.COMMITTEE) {
      throw new ForbiddenException('Only committee members can vote on project proposals.');
    }
    await this.prisma.$transaction(async (tx) => {
      const proposal = await tx.projectProposal.findUnique({
        where: { id: proposalId },
        select: { id: true, title: true, status: true, proposerId: true }
      });
      if (!proposal) throw new NotFoundException('That project proposal could not be found.');
      if (proposal.status !== ProposalStatus.SUBMITTED) {
        throw new ConflictException('Voting on this proposal is closed.');
      }

      const existing = await tx.projectProposalVote.findUnique({
        where: { proposalId_userId: { proposalId, userId: viewer.id } },
        select: { choice: true }
      });
      await tx.projectProposalVote.upsert({
        where: { proposalId_userId: { proposalId, userId: viewer.id } },
        create: { proposalId, userId: viewer.id, choice: dto.choice },
        update: { choice: dto.choice }
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'project_proposal.voted',
          targetType: 'project_proposal',
          targetId: proposalId,
          metadata: { choice: dto.choice, changed: Boolean(existing) },
          ...requestMeta(req)
        },
        tx
      );

      const activeCommittee = await tx.user.findMany({
        where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE },
        select: { id: true }
      });
      const activeIds = new Set(activeCommittee.map((member) => member.id));
      const votes = await tx.projectProposalVote.findMany({
        where: { proposalId },
        select: { choice: true, userId: true }
      });
      const counted = votes.filter((vote) => activeIds.has(vote.userId));
      const approve = counted.filter((vote) => vote.choice === ProposalVoteChoice.APPROVE).length;
      const reject = counted.filter((vote) => vote.choice === ProposalVoteChoice.REJECT).length;
      const majority = majorityThreshold(activeIds.size);
      const link = proposalLink(proposalId);

      if (approve >= majority) {
        await tx.projectProposal.update({
          where: { id: proposalId },
          data: { status: ProposalStatus.COMMITTEE_APPROVED, committeeDecidedAt: new Date() }
        });
        await this.audit.record(
          {
            actorId: viewer.id,
            action: 'project_proposal.committee_approved',
            targetType: 'project_proposal',
            targetId: proposalId,
            metadata: { approve, reject, committeeSize: activeIds.size },
            ...requestMeta(req)
          },
          tx
        );
        const treasurers = await tx.user.findMany({
          where: { role: Role.TREASURER, status: UserStatus.ACTIVE },
          select: { id: true }
        });
        await this.notify(
          tx,
          [proposal.proposerId, ...treasurers.map((treasurer) => treasurer.id), ...committeeIdsExcluding(activeCommittee, viewer.id)],
          `Committee approved: ${proposal.title}`,
          'The committee approved this project proposal. The treasurer now confirms the budget.',
          link
        );
      } else if (reject >= majority) {
        await tx.projectProposal.update({
          where: { id: proposalId },
          data: { status: ProposalStatus.REJECTED, committeeDecidedAt: new Date() }
        });
        await this.audit.record(
          {
            actorId: viewer.id,
            action: 'project_proposal.rejected',
            targetType: 'project_proposal',
            targetId: proposalId,
            metadata: { approve, reject, committeeSize: activeIds.size },
            ...requestMeta(req)
          },
          tx
        );
        await this.notify(
          tx,
          [proposal.proposerId],
          `Project proposal not approved: ${proposal.title}`,
          'The committee did not approve this project proposal.',
          link
        );
      }
    });
    return this.detail(viewer, proposalId);
  }

  /** The proposer may withdraw before publication. */
  async withdraw(viewer: AuthUser, proposalId: string, req: Request): Promise<ProjectProposalDto> {
    await this.prisma.$transaction(async (tx) => {
      const proposal = await tx.projectProposal.findUnique({
        where: { id: proposalId },
        select: { id: true, title: true, status: true, proposerId: true }
      });
      if (!proposal) throw new NotFoundException('That project proposal could not be found.');
      if (proposal.proposerId !== viewer.id) {
        throw new ForbiddenException('Only the member who suggested this project can withdraw it.');
      }
      if (!WITHDRAWABLE.includes(proposal.status)) {
        throw new ConflictException('This proposal can no longer be withdrawn.');
      }
      await tx.projectProposal.update({
        where: { id: proposalId },
        data: { status: ProposalStatus.WITHDRAWN, withdrawnAt: new Date() }
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'project_proposal.withdrawn',
          targetType: 'project_proposal',
          targetId: proposalId,
          metadata: { fromStatus: proposal.status },
          ...requestMeta(req)
        },
        tx
      );
      const [committee, treasurers] = await Promise.all([
        tx.user.findMany({ where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE }, select: { id: true } }),
        tx.user.findMany({ where: { role: Role.TREASURER, status: UserStatus.ACTIVE }, select: { id: true } })
      ]);
      await this.notify(
        tx,
        [...committee.map((member) => member.id), ...treasurers.map((treasurer) => treasurer.id)],
        `Project proposal withdrawn: ${proposal.title}`,
        `${viewer.fullName} withdrew this proposal.`,
        proposalLink(proposalId)
      );
    });
    return this.detail(viewer, proposalId);
  }

  /** The treasurer confirms the budget, moving the proposal to the super admin for publication. */
  async confirmBudget(viewer: AuthUser, proposalId: string, req: Request): Promise<ProjectProposalDto> {
    if (viewer.role !== Role.TREASURER) {
      throw new ForbiddenException('Only the treasurer can confirm a project budget.');
    }
    await this.prisma.$transaction(async (tx) => {
      const proposal = await tx.projectProposal.findUnique({
        where: { id: proposalId },
        select: { id: true, title: true, status: true, proposerId: true }
      });
      if (!proposal) throw new NotFoundException('That project proposal could not be found.');
      if (proposal.status !== ProposalStatus.COMMITTEE_APPROVED) {
        throw new ConflictException('This proposal is not waiting for the treasurer.');
      }
      await tx.projectProposal.update({
        where: { id: proposalId },
        data: {
          status: ProposalStatus.TREASURER_APPROVED,
          budgetDecidedAt: new Date(),
          budgetDecidedById: viewer.id,
          budgetNote: null
        }
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'project_proposal.budget_confirmed',
          targetType: 'project_proposal',
          targetId: proposalId,
          metadata: { fromStatus: ProposalStatus.COMMITTEE_APPROVED },
          ...requestMeta(req)
        },
        tx
      );
      const [committee, supers] = await Promise.all([
        tx.user.findMany({ where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE }, select: { id: true } }),
        tx.user.findMany({ where: { role: Role.SUPER_ADMIN, status: UserStatus.ACTIVE }, select: { id: true } })
      ]);
      await this.notify(
        tx,
        [
          proposal.proposerId,
          ...committee.map((member) => member.id),
          ...supers.map((admin) => admin.id),
          viewer.id
        ].filter((id) => id !== viewer.id),
        `Budget confirmed: ${proposal.title}`,
        'The treasurer confirmed the budget. The proposal is ready to be published.',
        proposalLink(proposalId)
      );
    });
    return this.detail(viewer, proposalId);
  }

  /** The treasurer declines the budget with a public reason. */
  async declineBudget(
    viewer: AuthUser,
    proposalId: string,
    dto: ProposalReasonDto,
    req: Request
  ): Promise<ProjectProposalDto> {
    if (viewer.role !== Role.TREASURER) {
      throw new ForbiddenException('Only the treasurer can decline a project budget.');
    }
    await this.prisma.$transaction(async (tx) => {
      const proposal = await tx.projectProposal.findUnique({
        where: { id: proposalId },
        select: { id: true, title: true, status: true, proposerId: true }
      });
      if (!proposal) throw new NotFoundException('That project proposal could not be found.');
      if (proposal.status !== ProposalStatus.COMMITTEE_APPROVED) {
        throw new ConflictException('This proposal is not waiting for the treasurer.');
      }
      await tx.projectProposal.update({
        where: { id: proposalId },
        data: {
          status: ProposalStatus.BUDGET_DECLINED,
          budgetDecidedAt: new Date(),
          budgetDecidedById: viewer.id,
          budgetNote: dto.reason
        }
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'project_proposal.budget_declined',
          targetType: 'project_proposal',
          targetId: proposalId,
          metadata: { fromStatus: ProposalStatus.COMMITTEE_APPROVED },
          ...requestMeta(req)
        },
        tx
      );
      const [committee, supers] = await Promise.all([
        tx.user.findMany({ where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE }, select: { id: true } }),
        tx.user.findMany({ where: { role: Role.SUPER_ADMIN, status: UserStatus.ACTIVE }, select: { id: true } })
      ]);
      await this.notify(
        tx,
        [
          proposal.proposerId,
          ...committee.map((member) => member.id),
          ...supers.map((admin) => admin.id)
        ].filter((id) => id !== viewer.id),
        `Budget not confirmed: ${proposal.title}`,
        `The treasurer: ${previewOf(dto.reason, 160)}`,
        proposalLink(proposalId)
      );
    });
    return this.detail(viewer, proposalId);
  }

  /** A super admin may pause a proposal with a public reason; the committee can override with a two-thirds vote. */
  async hold(viewer: AuthUser, proposalId: string, dto: ProposalReasonDto, req: Request): Promise<ProjectProposalDto> {
    if (viewer.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('Only a super admin can put a proposal on hold.');
    }
    await this.prisma.$transaction(async (tx) => {
      const proposal = await tx.projectProposal.findUnique({
        where: { id: proposalId },
        select: { id: true, title: true, status: true, proposerId: true }
      });
      if (!proposal) throw new NotFoundException('That project proposal could not be found.');
      if (!HOLDABLE.includes(proposal.status)) {
        throw new ConflictException('This proposal cannot be put on hold now.');
      }
      const fromStatus = proposal.status;
      await tx.projectProposalOverrideVote.deleteMany({ where: { proposalId } });
      await tx.projectProposal.update({
        where: { id: proposalId },
        data: {
          status: ProposalStatus.HELD,
          heldFromStatus: fromStatus,
          heldAt: new Date(),
          heldById: viewer.id,
          holdReason: dto.reason,
          holdResolvedAt: null,
          holdResolution: null
        }
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'project_proposal.held',
          targetType: 'project_proposal',
          targetId: proposalId,
          metadata: { fromStatus },
          ...requestMeta(req)
        },
        tx
      );
      const [committee, treasurers] = await Promise.all([
        tx.user.findMany({ where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE }, select: { id: true } }),
        tx.user.findMany({ where: { role: Role.TREASURER, status: UserStatus.ACTIVE }, select: { id: true } })
      ]);
      await this.notify(
        tx,
        [
          proposal.proposerId,
          ...committee.map((member) => member.id),
          ...treasurers.map((treasurer) => treasurer.id)
        ].filter((id) => id !== viewer.id),
        `Project proposal put on hold: ${proposal.title}`,
        `Reason: ${previewOf(dto.reason, 160)}`,
        proposalLink(proposalId)
      );
    });
    return this.detail(viewer, proposalId);
  }

  /** The super admin who placed a hold (or another) may release it with an optional note. */
  async release(viewer: AuthUser, proposalId: string, dto: ProposalReleaseDto | undefined, req: Request): Promise<ProjectProposalDto> {
    if (viewer.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('Only a super admin can release a hold.');
    }
    await this.prisma.$transaction(async (tx) => {
      const proposal = await tx.projectProposal.findUnique({
        where: { id: proposalId },
        select: { id: true, title: true, status: true, heldFromStatus: true, proposerId: true }
      });
      if (!proposal) throw new NotFoundException('That project proposal could not be found.');
      if (proposal.status !== ProposalStatus.HELD) {
        throw new ConflictException('This proposal is not on hold.');
      }
      const restored = proposal.heldFromStatus ?? ProposalStatus.SUBMITTED;
      await tx.projectProposal.update({
        where: { id: proposalId },
        data: { status: restored, holdResolvedAt: new Date(), holdResolution: ProposalHoldResolution.RELEASED }
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'project_proposal.hold_released',
          targetType: 'project_proposal',
          targetId: proposalId,
          metadata: { restoredStatus: restored },
          ...requestMeta(req)
        },
        tx
      );
      const [committee, treasurers] = await Promise.all([
        tx.user.findMany({ where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE }, select: { id: true } }),
        tx.user.findMany({ where: { role: Role.TREASURER, status: UserStatus.ACTIVE }, select: { id: true } })
      ]);
      await this.notify(
        tx,
        [
          proposal.proposerId,
          ...committee.map((member) => member.id),
          ...treasurers.map((treasurer) => treasurer.id)
        ].filter((id) => id !== viewer.id),
        `Hold released: ${proposal.title}`,
        dto?.note ? `The super admin released the hold: ${previewOf(dto.note, 160)}` : 'The super admin released the hold.',
        proposalLink(proposalId)
      );
    });
    return this.detail(viewer, proposalId);
  }

  /** Committee members vote to override a hold; two-thirds of all active committee members restores the proposal. */
  async overrideHold(viewer: AuthUser, proposalId: string, req: Request): Promise<ProjectProposalDto> {
    if (viewer.role !== Role.COMMITTEE) {
      throw new ForbiddenException('Only committee members can vote to override a hold.');
    }
    await this.prisma.$transaction(async (tx) => {
      const proposal = await tx.projectProposal.findUnique({
        where: { id: proposalId },
        select: { id: true, title: true, status: true, heldFromStatus: true, heldById: true, proposerId: true }
      });
      if (!proposal) throw new NotFoundException('That project proposal could not be found.');
      if (proposal.status !== ProposalStatus.HELD) {
        throw new ConflictException('This proposal is not on hold.');
      }
      await tx.projectProposalOverrideVote.upsert({
        where: { proposalId_userId: { proposalId, userId: viewer.id } },
        create: { proposalId, userId: viewer.id },
        update: {}
      });
      const [activeCommittee, overrides] = await Promise.all([
        tx.user.findMany({ where: { role: Role.COMMITTEE, status: UserStatus.ACTIVE }, select: { id: true } }),
        tx.projectProposalOverrideVote.findMany({ where: { proposalId }, select: { userId: true } })
      ]);
      const activeIds = new Set(activeCommittee.map((member) => member.id));
      const count = overrides.filter((override) => activeIds.has(override.userId)).length;
      const required = overrideThreshold(activeIds.size);
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'project_proposal.hold_override_voted',
          targetType: 'project_proposal',
          targetId: proposalId,
          metadata: { count, required },
          ...requestMeta(req)
        },
        tx
      );
      if (count >= required) {
        const restored = proposal.heldFromStatus ?? ProposalStatus.SUBMITTED;
        await tx.projectProposal.update({
          where: { id: proposalId },
          data: { status: restored, holdResolvedAt: new Date(), holdResolution: ProposalHoldResolution.OVERRIDDEN }
        });
        await this.audit.record(
          {
            actorId: viewer.id,
            action: 'project_proposal.hold_overridden',
            targetType: 'project_proposal',
            targetId: proposalId,
            metadata: { count, required, restoredStatus: restored },
            ...requestMeta(req)
          },
          tx
        );
        const treasurers = await tx.user.findMany({
          where: { role: Role.TREASURER, status: UserStatus.ACTIVE },
          select: { id: true }
        });
        await this.notify(
          tx,
          [
            proposal.proposerId,
            ...activeCommittee.map((member) => member.id),
            ...treasurers.map((treasurer) => treasurer.id),
            proposal.heldById
          ].filter((id) => id !== viewer.id),
          `Hold overridden by committee: ${proposal.title}`,
          `The committee reached the two-thirds override threshold (${count} of ${activeIds.size}) and restored this proposal.`,
          proposalLink(proposalId)
        );
      }
    });
    return this.detail(viewer, proposalId);
  }

  /** A super admin executes the agreed outcome: the proposal becomes a live fundraising project. */
  async publish(viewer: AuthUser, proposalId: string, req: Request): Promise<ProjectProposalDto> {
    if (viewer.role !== Role.SUPER_ADMIN) {
      throw new ForbiddenException('Only a super admin can publish an approved project.');
    }
    await this.prisma.$transaction(async (tx) => {
      const proposal = await tx.projectProposal.findUnique({
        where: { id: proposalId },
        include: { budgetItems: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } }
      });
      if (!proposal) throw new NotFoundException('That project proposal could not be found.');
      if (proposal.status === ProposalStatus.PUBLISHED) {
        throw new ConflictException('This proposal has already been published.');
      }
      if (proposal.status !== ProposalStatus.TREASURER_APPROVED) {
        throw new ConflictException('This proposal is not ready to be published.');
      }
      const budgetMinor = proposal.budgetItems.reduce((sum, item) => sum + item.amountMinor, 0);
      const project = await tx.project.create({
        data: {
          title: proposal.title,
          category: proposal.category,
          status: ProjectStatus.FUNDRAISING,
          description: proposal.description,
          purpose: proposal.summary,
          objectives: [],
          targetMinor: proposal.targetMinor,
          budgetMinor,
          currency: proposal.currency,
          createdById: viewer.id,
          budgetItems: {
            create: proposal.budgetItems.map((item, index) => ({
              label: item.label,
              amountMinor: item.amountMinor,
              sortOrder: item.sortOrder ?? index
            }))
          }
        },
        select: { id: true, title: true }
      });
      await tx.projectProposal.update({
        where: { id: proposalId },
        data: { status: ProposalStatus.PUBLISHED, publishedAt: new Date(), publishedProjectId: project.id }
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'project_proposal.published',
          targetType: 'project_proposal',
          targetId: proposalId,
          metadata: { projectId: project.id },
          ...requestMeta(req)
        },
        tx
      );
      const members = await tx.user.findMany({
        where: { status: UserStatus.ACTIVE, id: { not: viewer.id } },
        select: { id: true }
      });
      await this.notify(
        tx,
        members.map((member) => member.id),
        `New project: ${project.title}`,
        previewOf(proposal.summary, 140),
        `/projects/${project.id}`
      );
    });
    return this.detail(viewer, proposalId);
  }
}

function committeeIdsExcluding(members: Array<{ id: string }>, exclude: string): string[] {
  return members.map((member) => member.id).filter((id) => id !== exclude);
}
