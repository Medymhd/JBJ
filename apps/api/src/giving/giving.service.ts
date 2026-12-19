import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ContributionFrequency,
  ContributionStatus,
  FundKind,
  LedgerEntryType,
  NotificationKind,
  PaymentMethod,
  Prisma,
  Role,
  UserStatus
} from '@prisma/client';
import { randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { GIVING_CURRENCY } from '@jbj/shared';
import { AuditService } from '../audit/audit.service';
import { requestMeta, type AuthUser } from '../common/auth-user';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CauseListDto,
  ContributionDto,
  ContributionListDto,
  CreateContributionDto,
  DeclineContributionDto,
  GivingQueueDto,
  MarkPaidDto,
  PaymentInstructionsDto,
  TreasurerContributionDto
} from './dto/giving.dto';

const contributionInclude = {
  cause: { select: { id: true, name: true } },
  project: { select: { id: true, title: true } }
} satisfies Prisma.ContributionInclude;

type ContributionRow = Prisma.ContributionGetPayload<{ include: typeof contributionInclude }>;

const treasurerInclude = {
  cause: { select: { id: true, name: true } },
  project: { select: { id: true, title: true } },
  user: { select: { id: true, fullName: true, phone: true, branch: { select: { name: true } } } }
} satisfies Prisma.ContributionInclude;

type TreasurerRow = Prisma.ContributionGetPayload<{ include: typeof treasurerInclude }>;

const METHOD_LABELS: Record<PaymentMethod, string> = {
  MPESA: 'M-Pesa',
  BANK: 'Bank transfer'
};

export function formatMoney(minor: number, currency = GIVING_CURRENCY): string {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(minor / 100);
}

function destinationOf(row: { fundKind: FundKind; cause: { name: string } | null; project: { title: string } | null }): string {
  if (row.fundKind === FundKind.ZAKAT) return 'the Family Zakat fund';
  if (row.fundKind === FundKind.SADAQAH) return row.cause?.name ?? 'Sadaqah';
  return row.project?.title ?? 'a JBJ project';
}

function newReference(): string {
  return `JBJ-${randomBytes(5).toString('hex').toUpperCase()}`;
}

function toDto(row: ContributionRow): ContributionDto {
  return {
    id: row.id,
    reference: row.reference,
    fundKind: row.fundKind,
    cause: row.cause,
    project: row.project,
    amountMinor: row.amountMinor,
    currency: row.currency,
    frequency: row.frequency,
    method: row.method,
    status: row.status,
    paymentReference: row.paymentReference,
    note: row.note,
    paidAt: row.paidAt,
    confirmedAt: row.confirmedAt,
    declinedAt: row.declinedAt,
    declineReason: row.declineReason,
    receiptNumber: row.receiptNumber,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

function toTreasurerDto(row: TreasurerRow): TreasurerContributionDto {
  return {
    ...toDto(row),
    giver: {
      id: row.user.id,
      fullName: row.user.fullName,
      phone: row.user.phone,
      branch: row.user.branch?.name ?? null
    }
  };
}

@Injectable()
export class GivingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService
  ) {}

  async causes(): Promise<CauseListDto> {
    const rows = await this.prisma.cause.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      select: { id: true, name: true, description: true }
    });
    return { causes: rows };
  }

  instructions(): PaymentInstructionsDto {
    const value = (key: string) => {
      const raw = this.config.get<string>(key)?.trim();
      return raw ? raw : null;
    };
    return {
      paybill: value('GIVING_PAYBILL'),
      till: value('GIVING_TILL'),
      bankName: value('GIVING_BANK_NAME'),
      bankAccountName: value('GIVING_BANK_ACCOUNT_NAME'),
      bankAccountNumber: value('GIVING_BANK_ACCOUNT_NUMBER'),
      bankBranch: value('GIVING_BANK_BRANCH'),
      bankSwift: value('GIVING_BANK_SWIFT')
    };
  }

  async listMine(viewer: AuthUser): Promise<ContributionListDto> {
    const rows = await this.prisma.contribution.findMany({
      where: { userId: viewer.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: contributionInclude
    });
    return { contributions: rows.map(toDto) };
  }

  async create(viewer: AuthUser, dto: CreateContributionDto): Promise<ContributionDto> {
    let causeId: string | null = null;
    let projectId: string | null = null;

    if (dto.fundKind === FundKind.ZAKAT) {
      if (dto.causeId || dto.projectId) {
        throw new BadRequestException('Zakat is its own fund and is never assigned to a cause or project.');
      }
    } else if (dto.fundKind === FundKind.SADAQAH) {
      if (dto.projectId || !dto.causeId) {
        throw new BadRequestException('Choose a Sadaqah cause for this gift.');
      }
      const cause = await this.prisma.cause.findFirst({
        where: { id: dto.causeId, active: true },
        select: { id: true }
      });
      if (!cause) throw new BadRequestException('That Sadaqah cause is not available.');
      causeId = cause.id;
    } else {
      if (dto.causeId || !dto.projectId) {
        throw new BadRequestException('Choose a project for this gift.');
      }
      const project = await this.prisma.project.findUnique({
        where: { id: dto.projectId },
        select: { id: true, status: true }
      });
      if (!project) throw new BadRequestException('That project could not be found.');
      if (project.status === 'COMPLETED') {
        throw new BadRequestException('This project is closed for new gifts.');
      }
      projectId = project.id;
    }

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const created = await this.prisma.contribution.create({
          data: {
            reference: newReference(),
            userId: viewer.id,
            fundKind: dto.fundKind,
            causeId,
            projectId,
            amountMinor: dto.amountMinor,
            currency: GIVING_CURRENCY,
            frequency: dto.frequency ?? ContributionFrequency.ONE_OFF,
            method: dto.method,
            note: dto.note ?? null,
            status: ContributionStatus.AWAITING_PAYMENT
          },
          include: contributionInclude
        });
        return toDto(created);
      } catch (error) {
        const collision =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && attempt < 2;
        if (!collision) throw error;
      }
    }
    throw new ConflictException('Could not allocate a gift reference. Please try again.');
  }

  /** The member says they have paid: the claim moves to the treasurer's queue. */
  async markPaid(viewer: AuthUser, id: string, dto: MarkPaidDto): Promise<ContributionDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.contribution.findFirst({ where: { id, userId: viewer.id } });
      if (!existing) throw new NotFoundException('That contribution could not be found.');
      if (existing.status === ContributionStatus.CONFIRMED) {
        throw new ConflictException('This gift has already been confirmed.');
      }
      if (existing.status === ContributionStatus.AWAITING_CONFIRMATION) {
        throw new ConflictException('The treasurer is already reviewing this gift.');
      }

      const now = new Date();
      const moved = await tx.contribution.updateMany({
        where: {
          id,
          userId: viewer.id,
          status: { in: [ContributionStatus.AWAITING_PAYMENT, ContributionStatus.DECLINED] }
        },
        data: {
          status: ContributionStatus.AWAITING_CONFIRMATION,
          paymentReference: dto.paymentReference,
          ...(dto.note !== undefined ? { note: dto.note } : {}),
          paidAt: now,
          declinedAt: null,
          declineReason: null
        }
      });
      if (moved.count !== 1) {
        throw new ConflictException('This gift changed while you were submitting it. Refresh and try again.');
      }

      const row = await tx.contribution.findUniqueOrThrow({ where: { id }, include: contributionInclude });
      const treasurers = await tx.user.findMany({
        where: { role: Role.TREASURER, status: UserStatus.ACTIVE, id: { not: viewer.id } },
        select: { id: true }
      });
      const destination = destinationOf(row);
      await this.notifications.notify(
        {
          userIds: treasurers.map((user) => user.id),
          kind: NotificationKind.GIVING,
          title: 'Gift waiting for confirmation',
          body: `${viewer.fullName} says they have paid ${formatMoney(row.amountMinor, row.currency)} for ${destination} (${METHOD_LABELS[row.method]}, ref ${dto.paymentReference}).`,
          link: '/give'
        },
        tx
      );
      return row;
    });
    return toDto(updated);
  }

  async queue(): Promise<GivingQueueDto> {
    const rows = await this.prisma.contribution.findMany({
      where: { status: ContributionStatus.AWAITING_CONFIRMATION },
      orderBy: [{ paidAt: 'asc' }, { createdAt: 'asc' }],
      include: treasurerInclude
    });
    return { contributions: rows.map(toTreasurerDto) };
  }

  private async notifyGiver(
    tx: Prisma.TransactionClient,
    row: { userId: string; amountMinor: number; currency: string },
    title: string,
    body: string
  ) {
    await this.notifications.notify(
      { userIds: [row.userId], kind: NotificationKind.GIVING, title, body, link: '/give' },
      tx
    );
  }

  /**
   * Treasurer confirms a claimed payment. One transaction writes the status,
   * the receipt number, the append-only ledger entry, the audit row and the
   * member's notification - or none of them.
   */
  async confirm(actor: AuthUser, id: string, req: Request): Promise<ContributionDto> {
    const confirmed = await this.prisma.$transaction(async (tx) => {
      const row = await tx.contribution.findUnique({ where: { id }, include: contributionInclude });
      if (!row) throw new NotFoundException('That contribution could not be found.');
      if (row.status === ContributionStatus.CONFIRMED) {
        throw new ConflictException('This gift has already been confirmed.');
      }
      if (row.status !== ContributionStatus.AWAITING_CONFIRMATION) {
        throw new ConflictException('Only gifts the member has marked as paid can be confirmed.');
      }

      const now = new Date();
      const receiptNumber = `RCPT-${row.reference}`;
      const moved = await tx.contribution.updateMany({
        where: { id: row.id, status: ContributionStatus.AWAITING_CONFIRMATION },
        data: {
          status: ContributionStatus.CONFIRMED,
          confirmedAt: now,
          confirmedById: actor.id,
          receiptNumber
        }
      });
      if (moved.count !== 1) {
        throw new ConflictException('This gift was already updated. Refresh the queue.');
      }

      // Append-only: the ledger row is created once, keyed by the contribution.
      await tx.ledgerEntry.create({
        data: {
          contributionId: row.id,
          userId: row.userId,
          fundKind: row.fundKind,
          causeId: row.causeId,
          projectId: row.projectId,
          type: LedgerEntryType.CONTRIBUTION,
          amountMinor: row.amountMinor,
          currency: row.currency,
          createdById: actor.id
        }
      });

      // Zakat is private to the giver and the treasurer, so an audit row for a
      // Zakat gift carries no fund kind, amount or reason - only the action.
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'giving.confirmed',
          targetType: 'contribution',
          targetId: row.id,
          ...(row.fundKind === FundKind.ZAKAT ? {} : { metadata: { fundKind: row.fundKind } }),
          ...requestMeta(req)
        },
        tx
      );

      await this.notifyGiver(
        tx,
        row,
        `Gift confirmed · ${receiptNumber}`,
        `${formatMoney(row.amountMinor, row.currency)} for ${destinationOf(row)} is confirmed and recorded. Receipt ${receiptNumber}.`
      );

      return tx.contribution.findUniqueOrThrow({ where: { id: row.id }, include: contributionInclude });
    });
    return toDto(confirmed);
  }

  async decline(actor: AuthUser, id: string, dto: DeclineContributionDto, req: Request): Promise<ContributionDto> {
    const declined = await this.prisma.$transaction(async (tx) => {
      const row = await tx.contribution.findUnique({ where: { id }, include: contributionInclude });
      if (!row) throw new NotFoundException('That contribution could not be found.');
      if (row.status === ContributionStatus.CONFIRMED) {
        throw new ConflictException('A confirmed gift cannot be declined; record a refund instead.');
      }
      if (row.status !== ContributionStatus.AWAITING_CONFIRMATION) {
        throw new ConflictException('Only gifts the member has marked as paid can be declined.');
      }

      const moved = await tx.contribution.updateMany({
        where: { id: row.id, status: ContributionStatus.AWAITING_CONFIRMATION },
        data: {
          status: ContributionStatus.DECLINED,
          declinedAt: new Date(),
          declineReason: dto.reason ?? null
        }
      });
      if (moved.count !== 1) {
        throw new ConflictException('This gift was already updated. Refresh the queue.');
      }

      await this.audit.record(
        {
          actorId: actor.id,
          action: 'giving.declined',
          targetType: 'contribution',
          targetId: row.id,
          ...(row.fundKind === FundKind.ZAKAT ? {} : { metadata: { fundKind: row.fundKind } }),
          ...requestMeta(req)
        },
        tx
      );

      await this.notifyGiver(
        tx,
        row,
        'Gift payment could not be matched',
        dto.reason
          ? `${dto.reason} Check the reference and submit it again from Give.`
          : 'The treasurer could not match that payment. Check the reference and submit it again from Give.'
      );

      return tx.contribution.findUniqueOrThrow({ where: { id: row.id }, include: contributionInclude });
    });
    return toDto(declined);
  }
}
