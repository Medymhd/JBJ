import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ContributionFrequency,
  ContributionStatus,
  FundKind,
  LedgerEntryType,
  NotificationKind,
  Payment,
  PaymentChannel,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  Role,
  UserStatus
} from '@prisma/client';
import { randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { CURRENCY_CHOICES, GIVING_CURRENCY, minContributionMinor } from '@jbj/shared';
import { AuditService } from '../audit/audit.service';
import { requestMeta, type AuthUser } from '../common/auth-user';
import { DarajaError, DarajaGateway, mpesaResultMessage } from '../payments/daraja.gateway';
import { StripeGateway, StripeSignatureError, type VerifiedStripeSession } from '../payments/stripe.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CauseListDto,
  ContributionDetailDto,
  ContributionDto,
  ContributionListDto,
  CreateContributionDto,
  CurrenciesDto,
  DeclineContributionDto,
  GivingChannelsDto,
  GivingQueueDto,
  GivingReviewDto,
  MarkPaidDto,
  PaymentInstructionsDto,
  PaymentSummaryDto,
  StartPaymentDto,
  StartedPaymentDto,
  TreasurerContributionDto,
  UpdateRatesDto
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
  BANK: 'Bank transfer',
  CARD: 'Card'
};

const FUND_LABELS: Record<FundKind, string> = {
  ZAKAT: 'Zakat — separate fund',
  SADAQAH: 'Sadaqah',
  PROJECT: 'Project donation'
};

/** No 0/O or 1/I: a payment code is read aloud and typed into a phone. */
const PAYMENT_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** How long a still-pending payment can be reused by a double tap. */
const DARAJA_REUSE_MS = 45_000;
/** Reconciliation on read calls the provider at most this often per payment. */
const RECONCILE_EVERY_MS = 4_000;

export function formatMoney(minor: number, currency = GIVING_CURRENCY): string {
  return new Intl.NumberFormat('en-KE', {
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

/** Title-case destination used on the Stripe payment page. */
function destinationTitle(row: { fundKind: FundKind; cause: { name: string } | null; project: { title: string } | null }): string {
  if (row.fundKind === FundKind.ZAKAT) return 'Family Zakat fund';
  if (row.fundKind === FundKind.SADAQAH) return row.cause?.name ?? 'Sadaqah';
  return row.project?.title ?? 'Family project';
}

function newReference(): string {
  return `JBJ-${randomBytes(5).toString('hex').toUpperCase()}`;
}

/** 8 characters, the short account reference M-Pesa accepts (AccountReference is capped at 12). */
function newPaymentCode(): string {
  const bytes = randomBytes(5);
  let code = 'JBJ';
  for (let i = 0; i < 5; i += 1) code += PAYMENT_CODE_ALPHABET[bytes[i]! % PAYMENT_CODE_ALPHABET.length];
  return code;
}

function toDto(row: ContributionRow): ContributionDto {
  return {
    id: row.id,
    reference: row.reference,
    paymentCode: row.paymentCode,
    fundKind: row.fundKind,
    cause: row.cause,
    project: row.project,
    amountMinor: row.amountMinor,
    currency: row.currency,
    frequency: row.frequency,
    method: row.method,
    channel: row.channel,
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

function toPaymentSummary(payment: Payment): PaymentSummaryDto {
  return {
    id: payment.id,
    channel: payment.channel,
    status: payment.status,
    redirectUrl: payment.status === PaymentStatus.PENDING ? payment.redirectUrl : null,
    failureReason: payment.failureReason,
    expiresAt: payment.expiresAt,
    succeededAt: payment.succeededAt,
    createdAt: payment.createdAt
  };
}

type StripeOutcome = 'settled' | 'duplicate' | 'duplicate-payment' | 'mismatch' | 'unknown' | 'pending';
type DarajaOutcome = 'settled' | 'duplicate' | 'duplicate-payment' | 'mismatch' | 'needs-review' | 'unknown' | 'pending';

/** Where the rate that turned a gift into the books' KES came from. */
type FxRateSource = 'same_currency' | 'stripe' | 'treasurer_rate';

interface FxConversion {
  baseAmountMinor: number;
  fxRate: number;
  fxRateSource: FxRateSource;
}

interface SettleInput {
  contribution: ContributionRow;
  actorId: string | null;
  channel: PaymentChannel;
  providerRef: string | null;
  /** The gift's value in the books' currency (KES) and the rate that produced it. */
  baseAmountMinor: number;
  fxRate: number;
  fxRateSource: FxRateSource;
  meta?: { ip?: string; userAgent?: string };
}

const MAX_RATE = 1_000_000;
const RATE_DECIMALS = 6;
const RATE_CODES = new Set<string>(CURRENCY_CHOICES);

interface StripeDispatchResult {
  status: 'PROCESSED' | 'IGNORED' | 'NEEDS_REVIEW';
  summary?: Prisma.InputJsonValue;
  paymentId?: string | null;
}

@Injectable()
export class GivingService {
  private readonly logger = new Logger(GivingService.name);
  private readonly lastReconciled = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly stripe: StripeGateway,
    private readonly daraja: DarajaGateway
  ) {}

  /** The showroom never moves real money, even if provider keys are present by mistake. */
  private get showcaseMode(): boolean {
    return this.config.get<boolean>('SHOWCASE_MODE') === true;
  }

  /** Which automatic channels this deployment can offer right now. Manual giving is always available. */
  channels(): GivingChannelsDto {
    if (this.showcaseMode) return { mpesa: 'off', card: 'off' };
    return { mpesa: this.daraja.mode, card: this.stripe.mode };
  }

  /* ------------------------------ currencies and rates ------------------------------ */

  /** Treasurer-published rates: KES per one unit of each currency. KES itself is implicit. */
  private async publishedRates(): Promise<Map<string, number>> {
    const rows = await this.prisma.exchangeRate.findMany({ select: { currency: true, kesPerUnit: true } });
    return new Map(rows.map((row) => [row.currency, Number(row.kesPerUnit)]));
  }

  /**
   * Currencies a member may choose: KES, plus every currency with a published
   * rate. When Stripe is configured, the list is narrowed to currencies Stripe
   * can present for this account; if Stripe cannot be asked, the published
   * list stands.
   */
  private async supportedCurrencies(rates?: Map<string, number>): Promise<string[]> {
    const published = rates ?? (await this.publishedRates());
    const candidates = [GIVING_CURRENCY, ...published.keys()].filter((code, index, all) => all.indexOf(code) === index);
    const stripeList = this.stripe.enabled && !this.showcaseMode ? await this.stripe.supportedPresentmentCurrencies() : null;
    const allowed = stripeList ? candidates.filter((code) => code === GIVING_CURRENCY || stripeList.includes(code)) : candidates;
    const order = CURRENCY_CHOICES as readonly string[];
    return allowed.sort((a, b) => {
      if (a === GIVING_CURRENCY) return -1;
      if (b === GIVING_CURRENCY) return 1;
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || a.localeCompare(b);
    });
  }

  /** The member's giving currencies: the books' currency, what they may choose, and the published rates. */
  async currencies(viewer: AuthUser): Promise<CurrenciesDto> {
    const rates = await this.publishedRates();
    const supported = await this.supportedCurrencies(rates);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: viewer.id }, select: { preferredCurrency: true } });
    const preferred = supported.includes(user.preferredCurrency) ? user.preferredCurrency : GIVING_CURRENCY;
    const published: Record<string, number> = {};
    for (const code of supported) {
      if (code !== GIVING_CURRENCY) published[code] = rates.get(code)!;
    }
    return { base: GIVING_CURRENCY, preferred, supported, rates: published };
  }

  /**
   * Treasurer only: publish the complete set of KES rates (KES per one unit).
   * Currencies left out are withdrawn; members who chose one fall back to KES
   * for display, and new foreign-currency card gifts are refused for it.
   */
  async updateRates(actor: AuthUser, dto: UpdateRatesDto, req: Request): Promise<CurrenciesDto> {
    const raw = dto.rates;
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new BadRequestException('Send the rates as an object of currency codes to KES values.');
    }
    const entries: [string, number][] = [];
    for (const [rawCode, rawValue] of Object.entries(raw)) {
      const code = rawCode.trim().toUpperCase();
      if (code === GIVING_CURRENCY) throw new BadRequestException('KES is the base currency; it does not need a rate.');
      if (!RATE_CODES.has(code)) throw new BadRequestException(`${rawCode} is not a currency you can publish a rate for.`);
      if (typeof rawValue !== 'number' || !Number.isFinite(rawValue) || rawValue <= 0) {
        throw new BadRequestException(`Enter a positive shilling value for ${code}.`);
      }
      if (rawValue > MAX_RATE) throw new BadRequestException(`The rate for ${code} looks too high. Check the value.`);
      if (Math.round(rawValue * 10 ** RATE_DECIMALS) / 10 ** RATE_DECIMALS !== rawValue) {
        throw new BadRequestException(`Use at most ${RATE_DECIMALS} decimal places for ${code}.`);
      }
      if (entries.some(([existing]) => existing === code)) throw new BadRequestException(`${code} is listed twice.`);
      entries.push([code, rawValue]);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.exchangeRate.deleteMany({ where: { currency: { notIn: entries.map(([code]) => code) } } });
      for (const [currency, kesPerUnit] of entries) {
        await tx.exchangeRate.upsert({
          where: { currency },
          create: { currency, kesPerUnit, updatedById: actor.id },
          update: { kesPerUnit, updatedById: actor.id }
        });
      }
      await this.audit.record(
        {
          actorId: actor.id,
          action: 'giving.rates_updated',
          targetType: 'exchange_rates',
          metadata: { currencies: entries.map(([code]) => code).sort() },
          ...requestMeta(req)
        },
        tx
      );
    });
    return this.currencies(actor);
  }

  /**
   * Turns a foreign-currency payment into the books' KES. Preference order:
   * Stripe's own conversion into KES when it settled in KES; otherwise the
   * treasurer-published rate captured when the card attempt started. Returns
   * null when no rate exists at all.
   */
  private async conversionFor(payment: Payment, settlement: VerifiedStripeSession['settlement']): Promise<FxConversion | null> {
    if (payment.currency === GIVING_CURRENCY) {
      return { baseAmountMinor: payment.amountMinor, fxRate: 1, fxRateSource: 'same_currency' };
    }
    if (
      settlement &&
      settlement.currency === GIVING_CURRENCY &&
      settlement.amountMinor > 0 &&
      settlement.exchangeRate &&
      settlement.exchangeRate > 0
    ) {
      return { baseAmountMinor: settlement.amountMinor, fxRate: settlement.exchangeRate, fxRateSource: 'stripe' };
    }
    const snapshot = payment.baseRateSnapshot ? Number(payment.baseRateSnapshot) : null;
    const rate = snapshot && snapshot > 0 ? snapshot : (await this.publishedRates()).get(payment.currency) ?? null;
    if (!rate) return null;
    return { baseAmountMinor: Math.round(payment.amountMinor * rate), fxRate: rate, fxRateSource: 'treasurer_rate' };
  }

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
      if (this.showcaseMode) return null;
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
    if (dto.method === PaymentMethod.CARD && (!this.stripe.enabled || this.showcaseMode)) {
      throw new ServiceUnavailableException('Card giving is not available right now.');
    }

    const currency = dto.currency ?? GIVING_CURRENCY;
    if (dto.method !== PaymentMethod.CARD && currency !== GIVING_CURRENCY) {
      throw new BadRequestException('M-Pesa and bank transfers are in Kenyan shillings (KES).');
    }
    if (currency !== GIVING_CURRENCY) {
      const supported = await this.supportedCurrencies();
      if (!supported.includes(currency)) {
        throw new BadRequestException('That currency is not available for giving right now.');
      }
    }
    const minMinor = minContributionMinor(currency);
    if (dto.amountMinor < minMinor) {
      throw new BadRequestException(`Minimum gift is ${formatMoney(minMinor, currency)}.`);
    }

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
            paymentCode: newPaymentCode(),
            userId: viewer.id,
            fundKind: dto.fundKind,
            causeId,
            projectId,
            amountMinor: dto.amountMinor,
            currency,
            baseAmountMinor: currency === GIVING_CURRENCY ? dto.amountMinor : null,
            baseCurrency: GIVING_CURRENCY,
            ...(currency === GIVING_CURRENCY ? { fxRate: new Prisma.Decimal(1), fxRateSource: 'same_currency' } : {}),
            frequency: dto.frequency ?? ContributionFrequency.ONE_OFF,
            method: dto.method,
            channel: dto.method === PaymentMethod.CARD ? PaymentChannel.STRIPE : PaymentChannel.MANUAL,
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

  /** One gift with its latest payment attempt; reconciles with the provider first if a payment is still pending. */
  async detail(viewer: AuthUser, id: string): Promise<ContributionDetailDto> {
    const row = await this.prisma.contribution.findFirst({ where: { id, userId: viewer.id }, select: { id: true } });
    if (!row) throw new NotFoundException('That contribution could not be found.');
    await this.reconcileLatestPayment(row.id);
    return this.detailFor(row.id);
  }

  private async detailFor(id: string): Promise<ContributionDetailDto> {
    const [row, payment] = await Promise.all([
      this.prisma.contribution.findUniqueOrThrow({ where: { id }, include: contributionInclude }),
      this.prisma.payment.findFirst({ where: { contributionId: id }, orderBy: { createdAt: 'desc' } })
    ]);
    return { contribution: toDto(row), payment: payment ? toPaymentSummary(payment) : null };
  }

  /** The member says they have paid: the claim moves to the treasurer's queue. */
  async markPaid(viewer: AuthUser, id: string, dto: MarkPaidDto): Promise<ContributionDto> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.contribution.findFirst({ where: { id, userId: viewer.id } });
      if (!existing) throw new NotFoundException('That contribution could not be found.');
      if (existing.method === PaymentMethod.CARD) {
        throw new BadRequestException('Card gifts confirm automatically when the card payment completes.');
      }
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
          link: `/give?queue=${row.id}`
        },
        tx
      );
      return row;
    });
    return toDto(updated);
  }

  /* ----------------------------- automatic payments ----------------------------- */

  /**
   * Starts a payment attempt on the member's own gift. STRIPE returns a hosted
   * Checkout URL; DARAJA sends an M-Pesa prompt to the member's registered
   * phone. Neither ever settles the gift directly - settlement happens only
   * once the provider result has been verified.
   */
  async startPayment(viewer: AuthUser, contributionId: string, dto: StartPaymentDto): Promise<StartedPaymentDto> {
    if (dto.channel === PaymentChannel.STRIPE) return this.startStripePayment(viewer, contributionId);
    if (dto.channel === PaymentChannel.DARAJA) return this.startDarajaPayment(viewer, contributionId);
    throw new BadRequestException('Choose card or M-Pesa.');
  }

  private origin(): string {
    return this.config
      .getOrThrow<string>('WEB_ORIGIN')
      .split(',')[0]!
      .trim()
      .replace(/\/+$/, '');
  }

  private async startStripePayment(viewer: AuthUser, contributionId: string): Promise<StartedPaymentDto> {
    if (!this.stripe.enabled || this.showcaseMode) throw new ServiceUnavailableException('Card giving is not available right now.');
    const row = await this.prisma.contribution.findFirst({
      where: { id: contributionId, userId: viewer.id },
      include: contributionInclude
    });
    if (!row) throw new NotFoundException('That contribution could not be found.');
    if (row.method !== PaymentMethod.CARD) {
      throw new BadRequestException('This gift is set up for M-Pesa or bank payment.');
    }
    if (row.status === ContributionStatus.CONFIRMED) {
      throw new ConflictException('This gift has already been confirmed.');
    }
    if (row.status === ContributionStatus.AWAITING_CONFIRMATION) {
      throw new ConflictException('You have already told us this gift was paid. The treasurer is reviewing it.');
    }

    const now = new Date();
    const pending = await this.prisma.payment.findFirst({
      where: { contributionId: row.id, channel: PaymentChannel.STRIPE, status: PaymentStatus.PENDING },
      orderBy: { createdAt: 'desc' }
    });

    if (pending) {
      if (pending.providerTxnId) {
        try {
          const session = await this.stripe.retrieveCheckoutSession(pending.providerTxnId);
          if (session.status === 'complete' && session.paymentStatus === 'paid') {
            await this.applyStripeSession(session);
            throw new ConflictException('This gift has already been paid. Refresh to see your receipt.');
          }
          const usable =
            session.status === 'open' &&
            pending.redirectUrl &&
            (!pending.expiresAt || pending.expiresAt.getTime() > now.getTime() + 30_000);
          if (usable && pending.redirectUrl) {
            return { paymentId: pending.id, channel: PaymentChannel.STRIPE, status: PaymentStatus.PENDING, redirectUrl: pending.redirectUrl, message: null };
          }
        } catch (error) {
          if (error instanceof ConflictException) throw error;
          // Stripe could not be asked; reuse an unexpired session rather than opening a second one.
          if (pending.redirectUrl && pending.expiresAt && pending.expiresAt.getTime() > now.getTime() + 60_000) {
            return { paymentId: pending.id, channel: PaymentChannel.STRIPE, status: PaymentStatus.PENDING, redirectUrl: pending.redirectUrl, message: null };
          }
          throw new ServiceUnavailableException('We could not reach the card processor. Try again in a moment.');
        }
      }
      await this.prisma.payment.updateMany({
        where: { id: pending.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.EXPIRED, failureCode: 'replaced', failureReason: 'This card payment page was replaced by a new one.' }
      });
    }

    // A foreign-currency card gift carries the treasurer rate of the moment the
    // attempt starts, so confirmation always has a rate even if the treasurer
    // withdraws the currency while the member is on Stripe's page.
    let rateSnapshot: number | null = null;
    if (row.currency !== GIVING_CURRENCY) {
      const rates = await this.publishedRates();
      const supported = await this.supportedCurrencies(rates);
      const rate = rates.get(row.currency);
      if (!rate || !supported.includes(row.currency)) {
        throw new BadRequestException('That currency is not available for card giving right now. Choose another currency, or pay in KES.');
      }
      rateSnapshot = rate;
    }

    const payment = await this.prisma.payment.create({
      data: {
        contributionId: row.id,
        channel: PaymentChannel.STRIPE,
        status: PaymentStatus.PENDING,
        amountMinor: row.amountMinor,
        currency: row.currency,
        baseRateSnapshot: rateSnapshot === null ? null : new Prisma.Decimal(rateSnapshot),
        expiresAt: new Date(now.getTime() + 60 * 60_000)
      }
    });

    try {
      const session = await this.stripe.createCheckoutSession({
        paymentId: payment.id,
        contributionId: row.id,
        reference: row.reference,
        destination: destinationTitle(row),
        fundLabel: FUND_LABELS[row.fundKind],
        amountMinor: row.amountMinor,
        currency: row.currency,
        origin: this.origin()
      });
      const updated = await this.prisma.payment.update({
        where: { id: payment.id },
        data: { providerTxnId: session.id, redirectUrl: session.url, expiresAt: session.expiresAt }
      });
      return {
        paymentId: updated.id,
        channel: PaymentChannel.STRIPE,
        status: PaymentStatus.PENDING,
        redirectUrl: updated.redirectUrl,
        message: null
      };
    } catch (error) {
      this.logger.error(`Stripe Checkout Session failed for payment ${payment.id}: ${error instanceof Error ? error.message : 'unknown'}`);
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.FAILED, failureCode: 'checkout_unavailable', failureReason: 'The card payment page could not be opened.' }
      });
      throw new ServiceUnavailableException('We could not open the card payment page. Try again in a moment.');
    }
  }

  private async startDarajaPayment(viewer: AuthUser, contributionId: string): Promise<StartedPaymentDto> {
    if (!this.daraja.enabled || this.showcaseMode) {
      throw new ServiceUnavailableException('M-Pesa prompts are not available right now. You can still pay via Paybill or Till.');
    }
    const row = await this.prisma.contribution.findFirst({
      where: { id: contributionId, userId: viewer.id },
      include: contributionInclude
    });
    if (!row) throw new NotFoundException('That contribution could not be found.');
    if (row.method !== PaymentMethod.MPESA) {
      throw new BadRequestException('This gift is set up for card or bank payment.');
    }
    if (row.status === ContributionStatus.CONFIRMED) {
      throw new ConflictException('This gift has already been confirmed.');
    }
    if (row.status === ContributionStatus.AWAITING_CONFIRMATION) {
      throw new ConflictException('You have already told us this gift was paid. The treasurer is reviewing it.');
    }
    if (row.amountMinor % 100 !== 0) {
      throw new BadRequestException('M-Pesa prompts are in whole shillings. Enter a whole amount.');
    }

    const now = new Date();
    const recent = await this.prisma.payment.findFirst({
      where: { contributionId: row.id, channel: PaymentChannel.DARAJA, status: PaymentStatus.PENDING },
      orderBy: { createdAt: 'desc' }
    });

    if (recent) {
      if (recent.createdAt.getTime() > now.getTime() - DARAJA_REUSE_MS) {
        return {
          paymentId: recent.id,
          channel: PaymentChannel.DARAJA,
          status: PaymentStatus.PENDING,
          redirectUrl: null,
          message: 'Check your phone and enter your M-Pesa PIN.'
        };
      }
      // An older prompt is still unresolved: ask Safaricom what happened before sending another.
      if (recent.providerTxnId) {
        let query;
        try {
          query = await this.daraja.stkQuery(recent.providerTxnId);
        } catch {
          throw new ServiceUnavailableException('M-Pesa could not be reached. Try again in a moment.');
        }
        if (query.state === 'success') {
          await this.applyDarajaPayment({ paymentId: recent.id, receipt: null, amountMinor: null, requireAmount: false });
          throw new ConflictException('This gift has already been paid. Refresh to see your receipt.');
        }
        if (query.state === 'pending') {
          throw new ConflictException('Your last M-Pesa prompt is still open. Enter your PIN on your phone, or try again in a minute.');
        }
        await this.prisma.payment.updateMany({
          where: { id: recent.id, status: PaymentStatus.PENDING },
          data: {
            status: PaymentStatus.FAILED,
            failureCode: query.resultCode ?? 'stale',
            failureReason: query.userMessage ?? mpesaResultMessage(query.resultCode ?? '')
          }
        });
      } else if (recent.createdAt.getTime() < now.getTime() - 3 * 60_000) {
        await this.prisma.payment.updateMany({
          where: { id: recent.id, status: PaymentStatus.PENDING },
          data: { status: PaymentStatus.EXPIRED, failureCode: 'no_prompt', failureReason: 'The M-Pesa prompt was not sent. Try again.' }
        });
      } else {
        return {
          paymentId: recent.id,
          channel: PaymentChannel.DARAJA,
          status: PaymentStatus.PENDING,
          redirectUrl: null,
          message: 'Check your phone and enter your M-Pesa PIN.'
        };
      }
    }

    const token = randomBytes(24).toString('hex');
    const payment = await this.prisma.payment.create({
      data: {
        contributionId: row.id,
        channel: PaymentChannel.DARAJA,
        status: PaymentStatus.PENDING,
        amountMinor: row.amountMinor,
        currency: row.currency,
        callbackToken: token,
        payerPhone: viewer.phone,
        expiresAt: new Date(now.getTime() + 120_000)
      }
    });

    try {
      const pushed = await this.daraja.stkPush({
        phone: viewer.phone,
        amountMinor: row.amountMinor,
        accountReference: row.paymentCode ?? row.reference,
        callbackUrl: this.daraja.callbackUrl(token)
      });
      const updated = await this.prisma.payment.update({
        where: { id: payment.id },
        data: { providerTxnId: pushed.checkoutRequestId }
      });
      return {
        paymentId: updated.id,
        channel: PaymentChannel.DARAJA,
        status: PaymentStatus.PENDING,
        redirectUrl: null,
        message: 'Check your phone and enter your M-Pesa PIN to complete your gift.'
      };
    } catch (error) {
      const message = error instanceof DarajaError ? error.message : 'M-Pesa could not send the prompt. Try again in a moment.';
      const code = error instanceof DarajaError ? error.code : 'push_failed';
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.FAILED, failureCode: code, failureReason: message }
      });
      if (error instanceof DarajaError && !error.retryable) throw new BadRequestException(message);
      throw new ServiceUnavailableException(message);
    }
  }

  /**
   * Reconciliation on read: when a member looks at a gift with a pending
   * payment, ask the provider directly. This is what confirms a gift whose
   * webhook was delayed or missed - the callback is a trigger, never the proof.
   */
  private async reconcileLatestPayment(contributionId: string): Promise<void> {
    const pending = await this.prisma.payment.findFirst({
      where: { contributionId, status: PaymentStatus.PENDING },
      orderBy: { createdAt: 'desc' }
    });
    if (!pending) return;

    const last = this.lastReconciled.get(pending.id) ?? 0;
    if (Date.now() - last < RECONCILE_EVERY_MS) return;
    if (this.lastReconciled.size > 500) this.lastReconciled.clear();
    this.lastReconciled.set(pending.id, Date.now());

    if (pending.channel === PaymentChannel.STRIPE) {
      if (!pending.providerTxnId || !this.stripe.enabled) return;
      try {
        const session = await this.stripe.retrieveCheckoutSession(pending.providerTxnId);
        await this.applyStripeSession(session);
      } catch (error) {
        this.logger.warn(`Stripe reconcile for payment ${pending.id} failed: ${error instanceof Error ? error.message : 'unknown'}`);
      }
      return;
    }

    if (pending.channel === PaymentChannel.DARAJA) {
      if (!pending.providerTxnId || !this.daraja.enabled) {
        if (pending.createdAt.getTime() < Date.now() - 3 * 60_000) {
          await this.prisma.payment.updateMany({
            where: { id: pending.id, status: PaymentStatus.PENDING },
            data: { status: PaymentStatus.EXPIRED, failureCode: 'no_prompt', failureReason: 'The M-Pesa prompt was not sent. Try again.' }
          });
        }
        return;
      }
      if (pending.createdAt.getTime() > Date.now() - 6_000) return; // give Safaricom a moment before asking
      try {
        const query = await this.daraja.stkQuery(pending.providerTxnId);
        if (query.state === 'success') {
          await this.applyDarajaPayment({ paymentId: pending.id, receipt: null, amountMinor: null, requireAmount: false });
        } else if (query.state === 'failed') {
          await this.prisma.payment.updateMany({
            where: { id: pending.id, status: PaymentStatus.PENDING },
            data: {
              status: PaymentStatus.FAILED,
              failureCode: query.resultCode ?? 'failed',
              failureReason: query.userMessage ?? mpesaResultMessage(query.resultCode ?? '')
            }
          });
        }
      } catch (error) {
        this.logger.warn(`Daraja reconcile for payment ${pending.id} failed: ${error instanceof Error ? error.message : 'unknown'}`);
      }
    }
  }

  /* --------------------------------- Stripe --------------------------------- */

  /** Entry point for `POST /api/webhooks/stripe`. Throws 400 on a bad signature, 500 on processing errors so Stripe retries. */
  async handleStripeWebhook(rawBody: Buffer | undefined, signature: string | undefined): Promise<{ received: true; duplicate?: boolean }> {
    if (!this.stripe.enabled) throw new ServiceUnavailableException('Card payments are not configured.');
    if (!rawBody || !signature) throw new BadRequestException('Missing Stripe webhook payload or signature.');

    let event;
    try {
      event = this.stripe.verifyWebhookEvent(rawBody, signature);
    } catch (error) {
      if (error instanceof StripeSignatureError) throw new BadRequestException(error.message);
      throw error;
    }

    const existing = await this.prisma.webhookEvent.findUnique({
      where: { provider_eventId: { provider: 'stripe', eventId: event.id } }
    });
    if (existing && (existing.status === 'PROCESSED' || existing.status === 'IGNORED')) {
      return { received: true, duplicate: true };
    }

    let record = existing;
    if (!record) {
      try {
        record = await this.prisma.webhookEvent.create({
          data: { provider: 'stripe', eventId: event.id, type: event.type, status: 'RECEIVED' }
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          // Another delivery of the same event is being processed right now.
          return { received: true, duplicate: true };
        }
        throw error;
      }
    }

    try {
      const result = await this.dispatchStripeEvent(event);
      await this.prisma.webhookEvent.update({
        where: { id: record.id },
        data: {
          status: result.status,
          paymentId: result.paymentId ?? null,
          ...(result.summary !== undefined ? { summary: result.summary } : {}),
          error: null,
          processedAt: new Date()
        }
      });
      return { received: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown';
      await this.prisma.webhookEvent
        .update({
          where: { id: record.id },
          data: { status: 'FAILED', error: message.slice(0, 300), processedAt: new Date() }
        })
        .catch(() => undefined);
      this.logger.error(`Stripe webhook ${event.id} (${event.type}) failed: ${message.slice(0, 200)}`);
      throw error;
    }
  }

  private async dispatchStripeEvent(event: { id: string; type: string; sessionId: string | null; paymentStatus: string | null }): Promise<StripeDispatchResult> {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        if (!event.sessionId) return { status: 'IGNORED', summary: { reason: 'missing_session' } };
        if (event.paymentStatus !== 'paid') {
          // Delayed payment methods complete later; the async event picks them up.
          return { status: 'PROCESSED', summary: { awaitingAsyncPayment: true } };
        }
        const session = await this.stripe.retrieveCheckoutSession(event.sessionId);
        if (session.status !== 'complete' || session.paymentStatus !== 'paid') {
          return { status: 'PROCESSED', summary: { verified: session.status, paymentStatus: session.paymentStatus } };
        }
        const applied = await this.applyStripeSession(session);
        return {
          status: applied.outcome === 'mismatch' || applied.outcome === 'unknown' ? 'NEEDS_REVIEW' : 'PROCESSED',
          summary: { outcome: applied.outcome },
          paymentId: applied.paymentId ?? null
        };
      }
      case 'checkout.session.expired': {
        if (!event.sessionId) return { status: 'IGNORED' };
        await this.prisma.payment.updateMany({
          where: { channel: PaymentChannel.STRIPE, providerTxnId: event.sessionId, status: PaymentStatus.PENDING },
          data: { status: PaymentStatus.EXPIRED, failureCode: 'session_expired', failureReason: 'The card payment page expired before it was completed.' }
        });
        return { status: 'PROCESSED', summary: { expired: true } };
      }
      case 'checkout.session.async_payment_failed': {
        if (!event.sessionId) return { status: 'IGNORED' };
        await this.prisma.payment.updateMany({
          where: { channel: PaymentChannel.STRIPE, providerTxnId: event.sessionId, status: PaymentStatus.PENDING },
          data: { status: PaymentStatus.FAILED, failureCode: 'payment_failed', failureReason: 'The card payment did not complete.' }
        });
        return { status: 'PROCESSED', summary: { failed: true } };
      }
      default:
        return { status: 'IGNORED', summary: { unhandled: true } };
    }
  }

  /**
   * Turns a session Stripe has confirmed as paid into a confirmed gift - or
   * explains why it could not. Called from the webhook and from reconciliation
   * on read, so running it twice is harmless.
   */
  async applyStripeSession(session: VerifiedStripeSession): Promise<{ outcome: StripeOutcome; paymentId?: string }> {
    if (session.status === 'expired') {
      await this.prisma.payment.updateMany({
        where: { channel: PaymentChannel.STRIPE, providerTxnId: session.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.EXPIRED, failureCode: 'session_expired', failureReason: 'The card payment page expired before it was completed.' }
      });
      return { outcome: 'pending' };
    }
    if (session.status !== 'complete' || session.paymentStatus !== 'paid') return { outcome: 'pending' };

    let payment = await this.prisma.payment.findFirst({
      where: { channel: PaymentChannel.STRIPE, providerTxnId: session.id }
    });
    if (!payment && session.contributionId) {
      payment = await this.prisma.payment.findFirst({
        where: { channel: PaymentChannel.STRIPE, contributionId: session.contributionId },
        orderBy: { createdAt: 'desc' }
      });
    }
    if (!payment) {
      await this.alertTreasurers(
        'Card payment could not be matched',
        `A card payment of ${formatMoney(session.amountTotal ?? 0, session.currency ?? GIVING_CURRENCY)} arrived that does not match any JBJ gift. Please check the Stripe dashboard.`
      );
      return { outcome: 'unknown' };
    }
    if (payment.status === PaymentStatus.SUCCEEDED) {
      return { outcome: 'duplicate', paymentId: payment.id };
    }
    if (payment.status === PaymentStatus.NEEDS_REVIEW) {
      return { outcome: 'mismatch', paymentId: payment.id };
    }

    const amountMatches = session.amountTotal === payment.amountMinor && session.currency === payment.currency;
    const attributionMatches = !session.contributionId || session.contributionId === payment.contributionId;
    if (!amountMatches || !attributionMatches) {
      const reason = !amountMatches
        ? `Card payment ${formatMoney(session.amountTotal ?? 0, session.currency ?? payment.currency)} does not match the gift of ${formatMoney(payment.amountMinor, payment.currency)}.`
        : 'The payment came back tagged to a different gift.';
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: { not: PaymentStatus.SUCCEEDED } },
        data: {
          status: PaymentStatus.NEEDS_REVIEW,
          providerRef: session.paymentIntentId,
          failureCode: 'mismatch',
          failureReason: reason
        }
      });
      await this.alertTreasurers('Card payment needs review', `A card payment needs checking: ${reason}`);
      return { outcome: 'mismatch', paymentId: payment.id };
    }

    // What the gift is worth in the books (KES), from Stripe's own conversion
    // or the rate captured when the attempt started.
    const conversion = await this.conversionFor(payment, session.settlement);
    if (!conversion) {
      const reason = `No KES exchange rate is available for ${payment.currency}, so the card payment of ${formatMoney(payment.amountMinor, payment.currency)} could not be recorded in the books. Publish a rate for ${payment.currency} in the treasurer’s rates and check this payment.`;
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: { not: PaymentStatus.SUCCEEDED } },
        data: { status: PaymentStatus.NEEDS_REVIEW, providerRef: session.paymentIntentId, failureCode: 'no_rate', failureReason: reason }
      });
      await this.alertTreasurers('Card payment needs review', reason);
      return { outcome: 'mismatch', paymentId: payment.id };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const fresh = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
      if (fresh.status === PaymentStatus.SUCCEEDED) return { outcome: 'duplicate' as const };
      const contribution = await tx.contribution.findUniqueOrThrow({
        where: { id: fresh.contributionId },
        include: contributionInclude
      });
      if (contribution.status === ContributionStatus.CONFIRMED) {
        await tx.payment.update({
          where: { id: fresh.id },
          data: {
            status: PaymentStatus.NEEDS_REVIEW,
            providerRef: session.paymentIntentId,
            failureCode: 'duplicate_payment',
            failureReason: 'A second card payment arrived for a gift that is already confirmed.'
          }
        });
        return { outcome: 'duplicate-payment' as const, contribution };
      }
      const moved = await tx.payment.updateMany({
        where: { id: fresh.id, status: fresh.status },
        data: {
          status: PaymentStatus.SUCCEEDED,
          providerRef: session.paymentIntentId,
          succeededAt: new Date(),
          failureCode: null,
          failureReason: null
        }
      });
      if (moved.count !== 1) return { outcome: 'duplicate' as const };
      await this.settle(tx, {
        contribution,
        actorId: null,
        channel: PaymentChannel.STRIPE,
        providerRef: session.paymentIntentId,
        ...conversion
      });
      return { outcome: 'settled' as const };
    });

    if (result.outcome === 'duplicate-payment' && 'contribution' in result) {
      await this.alertTreasurers(
        'A second card payment arrived',
        `A second card payment of ${formatMoney(payment.amountMinor, payment.currency)} arrived for ${destinationOf(result.contribution)} (ref ${result.contribution.reference}), which is already confirmed. Please check Stripe and refund or allocate it.`
      );
    }
    return { outcome: result.outcome, paymentId: payment.id };
  }

  /* --------------------------------- Daraja --------------------------------- */

  /**
   * Entry point for Safaricom's STK callback. Always acknowledges (Safaricom
   * does not retry STK callbacks); the callback is treated as a claim and the
   * status query decides whether the money really moved. If the query is
   * inconclusive the payment stays PENDING and reconciliation on read finishes
   * the job.
   */
  async handleDarajaCallback(token: string, body: unknown): Promise<{ ResultCode: number; ResultDesc: string }> {
    const ack = { ResultCode: 0, ResultDesc: 'Accepted' };
    try {
      if (!token) return ack;
      const payment = await this.prisma.payment.findFirst({
        where: { callbackToken: token, channel: PaymentChannel.DARAJA }
      });
      if (!payment) return ack;

      const callback = this.daraja.parseStkCallback(body);
      if (!callback) return ack;

      const eventId = `stk:${callback.checkoutRequestId}:${callback.resultCode}:${callback.receipt ?? 'none'}`;
      const existing = await this.prisma.webhookEvent.findUnique({
        where: { provider_eventId: { provider: 'daraja', eventId } }
      });
      if (existing && (existing.status === 'PROCESSED' || existing.status === 'NEEDS_REVIEW')) {
        return ack;
      }

      let record = existing;
      if (!record) {
        try {
          record = await this.prisma.webhookEvent.create({
            data: { provider: 'daraja', eventId, type: 'stk.callback', status: 'RECEIVED', paymentId: payment.id }
          });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return ack;
          throw error;
        }
      }
      if (!record) return ack;

      const finish = async (status: string, summary: Prisma.InputJsonValue, error: string | null = null) => {
        await this.prisma.webhookEvent.update({
          where: { id: record.id },
          data: { status, paymentId: payment.id, summary, error, processedAt: new Date() }
        });
      };

      if (payment.providerTxnId && payment.providerTxnId !== callback.checkoutRequestId) {
        await finish('IGNORED', { reason: 'checkout_mismatch' });
        return ack;
      }

      if (callback.resultCode !== 0) {
        await this.prisma.payment.updateMany({
          where: { id: payment.id, status: PaymentStatus.PENDING },
          data: {
            status: PaymentStatus.FAILED,
            failureCode: String(callback.resultCode),
            failureReason: mpesaResultMessage(String(callback.resultCode))
          }
        });
        await finish('PROCESSED', { resultCode: callback.resultCode, state: 'failed' });
        return ack;
      }

      // The callback claims success. Safaricom's status query is the authority.
      if (!callback.checkoutRequestId) {
        await finish('IGNORED', { reason: 'missing_checkout' });
        return ack;
      }
      try {
        const query = await this.daraja.stkQuery(callback.checkoutRequestId);
        if (query.state === 'success') {
          const applied = await this.applyDarajaPayment({
            paymentId: payment.id,
            receipt: callback.receipt,
            amountMinor: callback.amountMinor,
            requireAmount: true
          });
          const needsReview = applied.outcome === 'mismatch' || applied.outcome === 'unknown';
          await finish(needsReview ? 'NEEDS_REVIEW' : 'PROCESSED', { resultCode: callback.resultCode, query: 'success', outcome: applied.outcome });
        } else if (query.state === 'failed') {
          await this.prisma.payment.updateMany({
            where: { id: payment.id, status: PaymentStatus.PENDING },
            data: {
              status: PaymentStatus.FAILED,
              failureCode: query.resultCode ?? 'failed',
              failureReason: query.userMessage ?? mpesaResultMessage(query.resultCode ?? '')
            }
          });
          await finish('PROCESSED', { resultCode: callback.resultCode, query: 'failed' });
        } else {
          // Still processing at Safaricom: leave PENDING; the open sheet's poll will finish it.
          await finish('RECEIVED', { resultCode: callback.resultCode, query: 'pending' });
        }
      } catch (error) {
        await finish('FAILED', { resultCode: callback.resultCode }, error instanceof Error ? error.message.slice(0, 300) : 'query_failed');
      }
      return ack;
    } catch (error) {
      this.logger.error(`Daraja callback failed: ${error instanceof Error ? error.message : 'unknown'}`);
      return ack;
    }
  }

  /**
   * Settles a verified M-Pesa payment, or explains why it could not. The
   * receipt number comes from the callback when there is one; a gift confirmed
   * from the status query alone carries no receipt yet and the callback (if it
   * arrives later) attaches it.
   */
  private async applyDarajaPayment(input: {
    paymentId: string;
    receipt: string | null;
    amountMinor: number | null;
    requireAmount: boolean;
  }): Promise<{ outcome: DarajaOutcome; paymentId?: string }> {
    const payment = await this.prisma.payment.findUnique({ where: { id: input.paymentId } });
    if (!payment || payment.channel !== PaymentChannel.DARAJA) return { outcome: 'unknown' };

    if (payment.status === PaymentStatus.SUCCEEDED) {
      if (input.receipt && !payment.providerRef) {
        await this.prisma.payment
          .updateMany({ where: { id: payment.id, status: PaymentStatus.SUCCEEDED, providerRef: null }, data: { providerRef: input.receipt } })
          .catch(() => undefined);
      }
      return { outcome: 'duplicate', paymentId: payment.id };
    }
    if (payment.status === PaymentStatus.NEEDS_REVIEW) {
      return { outcome: 'needs-review', paymentId: payment.id };
    }

    const amountUnverified = input.requireAmount && input.amountMinor === null;
    const amountMismatch = input.amountMinor !== null && input.amountMinor !== payment.amountMinor;
    if (amountUnverified || amountMismatch) {
      const reason = amountMismatch
        ? `M-Pesa confirmed ${formatMoney(input.amountMinor ?? 0, payment.currency)} but the gift is ${formatMoney(payment.amountMinor, payment.currency)}.`
        : 'M-Pesa confirmed the payment without an amount we could verify.';
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: { not: PaymentStatus.SUCCEEDED } },
        data: { status: PaymentStatus.NEEDS_REVIEW, providerRef: input.receipt, failureCode: 'mismatch', failureReason: reason }
      });
      await this.alertTreasurers('M-Pesa payment needs review', `A gift payment needs checking: ${reason}`);
      return { outcome: 'mismatch', paymentId: payment.id };
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const fresh = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
      if (fresh.status === PaymentStatus.SUCCEEDED) return { outcome: 'duplicate' as const };
      if (fresh.status === PaymentStatus.NEEDS_REVIEW) return { outcome: 'needs-review' as const };
      const contribution = await tx.contribution.findUniqueOrThrow({
        where: { id: fresh.contributionId },
        include: contributionInclude
      });
      if (contribution.status === ContributionStatus.CONFIRMED) {
        await tx.payment.update({
          where: { id: fresh.id },
          data: {
            status: PaymentStatus.NEEDS_REVIEW,
            providerRef: input.receipt,
            failureCode: 'duplicate_payment',
            failureReason: 'A second M-Pesa payment arrived for a gift that is already confirmed.'
          }
        });
        return { outcome: 'duplicate-payment' as const, contribution };
      }
      const moved = await tx.payment.updateMany({
        where: { id: fresh.id, status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED, PaymentStatus.EXPIRED] } },
        data: {
          status: PaymentStatus.SUCCEEDED,
          providerRef: input.receipt,
          succeededAt: new Date(),
          failureCode: null,
          failureReason: null
        }
      });
      if (moved.count !== 1) return { outcome: 'duplicate' as const };
      await this.settle(tx, {
        contribution,
        actorId: null,
        channel: PaymentChannel.DARAJA,
        providerRef: input.receipt,
        // M-Pesa only moves KES, so the gift is already in the books' currency.
        baseAmountMinor: contribution.amountMinor,
        fxRate: 1,
        fxRateSource: 'same_currency'
      });
      return { outcome: 'settled' as const };
    });

    if (result.outcome === 'duplicate-payment' && 'contribution' in result) {
      await this.alertTreasurers(
        'A second M-Pesa payment arrived',
        `A second M-Pesa payment of ${formatMoney(payment.amountMinor, payment.currency)} arrived for ${destinationOf(result.contribution)} (ref ${result.contribution.reference}), which is already confirmed. Please check the statement and refund or allocate it.`
      );
    }
    return { outcome: result.outcome, paymentId: payment.id };
  }

  /* ------------------------------- The ledger ------------------------------- */

  /**
   * The single path that turns a gift into money in the ledger: status,
   * receipt number, one append-only ledger entry, audit row and the giver's
   * notification, all inside the caller's transaction. Manual confirmation
   * calls it with the treasurer as actor; verified provider results call it
   * with no actor.
   */
  private async settle(tx: Prisma.TransactionClient, input: SettleInput): Promise<void> {
    const { contribution } = input;
    const now = new Date();
    const receiptNumber = `RCPT-${contribution.reference}`;
    const moved = await tx.contribution.updateMany({
      where: {
        id: contribution.id,
        status: { in: [ContributionStatus.AWAITING_PAYMENT, ContributionStatus.AWAITING_CONFIRMATION] }
      },
      data: {
        status: ContributionStatus.CONFIRMED,
        confirmedAt: now,
        confirmedById: input.actorId,
        receiptNumber,
        channel: input.channel,
        baseAmountMinor: input.baseAmountMinor,
        baseCurrency: GIVING_CURRENCY,
        fxRate: new Prisma.Decimal(input.fxRate),
        fxRateSource: input.fxRateSource
      }
    });
    if (moved.count !== 1) {
      throw new ConflictException('This gift was already updated. Refresh and try again.');
    }

    // Append-only: the ledger row is created once, keyed by the contribution.
    // `amountMinor` is the books' KES value (project totals sum it); the
    // original* columns remember what the giver actually paid.
    await tx.ledgerEntry.create({
      data: {
        contributionId: contribution.id,
        userId: contribution.userId,
        fundKind: contribution.fundKind,
        causeId: contribution.causeId,
        projectId: contribution.projectId,
        type: LedgerEntryType.CONTRIBUTION,
        amountMinor: input.baseAmountMinor,
        currency: GIVING_CURRENCY,
        originalAmountMinor: contribution.amountMinor,
        originalCurrency: contribution.currency,
        fxRate: new Prisma.Decimal(input.fxRate),
        fxRateSource: input.fxRateSource,
        channel: input.channel,
        providerRef: input.providerRef,
        createdById: input.actorId
      }
    });

    // Zakat is private to the giver and the treasurer, so an audit row for a
    // Zakat gift carries no fund kind, amount or channel - only the action.
    const automatic = input.actorId === null;
    await this.audit.record(
      {
        actorId: input.actorId,
        action: 'giving.confirmed',
        targetType: 'contribution',
        targetId: contribution.id,
        ...(contribution.fundKind === FundKind.ZAKAT
          ? {}
          : { metadata: automatic ? { fundKind: contribution.fundKind, channel: input.channel, automatic: true } : { fundKind: contribution.fundKind } }),
        ...(input.meta ?? {})
      },
      tx
    );

    await this.notifyGiver(
      tx,
      contribution,
      `Gift confirmed · ${receiptNumber}`,
      `${formatMoney(contribution.amountMinor, contribution.currency)} for ${destinationOf(contribution)} is confirmed and recorded. Receipt ${receiptNumber}.`
    );
  }

  /* ------------------------------ Treasurer queue ------------------------------ */

  async queue(): Promise<GivingQueueDto> {
    const rows = await this.prisma.contribution.findMany({
      where: { status: ContributionStatus.AWAITING_CONFIRMATION },
      orderBy: [{ paidAt: 'asc' }, { createdAt: 'asc' }],
      include: treasurerInclude
    });
    return { contributions: rows.map(toTreasurerDto) };
  }

  /**
   * Treasurer only: payments the automatic channels could not confirm — a
   * mismatched amount, a second payment for an already-confirmed gift, an
   * unidentifiable payment. Nothing here has touched the ledger; each needs a
   * human decision (refund, allocate, or check the statement).
   */
  async review(): Promise<GivingReviewDto> {
    const rows = await this.prisma.payment.findMany({
      where: { status: PaymentStatus.NEEDS_REVIEW },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { contribution: { include: treasurerInclude } }
    });
    return {
      payments: rows.map((row) => ({
        id: row.id,
        channel: row.channel,
        status: row.status,
        amountMinor: row.amountMinor,
        currency: row.currency,
        providerRef: row.providerRef,
        failureCode: row.failureCode,
        failureReason: row.failureReason,
        createdAt: row.createdAt,
        contribution: {
          id: row.contribution.id,
          reference: row.contribution.reference,
          fundKind: row.contribution.fundKind,
          cause: row.contribution.cause,
          project: row.contribution.project,
          amountMinor: row.contribution.amountMinor,
          currency: row.contribution.currency,
          status: row.contribution.status,
          giver: {
            id: row.contribution.user.id,
            fullName: row.contribution.user.fullName,
            phone: row.contribution.user.phone,
            branch: row.contribution.user.branch?.name ?? null
          }
        }
      }))
    };
  }

  private async notifyGiver(
    tx: Prisma.TransactionClient,
    row: { id: string; userId: string; amountMinor: number; currency: string },
    title: string,
    body: string
  ) {
    await this.notifications.notify(
      { userIds: [row.userId], kind: NotificationKind.GIVING, title, body, link: `/give?gift=${row.id}` },
      tx
    );
  }

  /** Tells every active treasurer about money that needs a human decision. Only the treasurer may see gift detail. */
  private async alertTreasurers(title: string, body: string): Promise<void> {
    const treasurers = await this.prisma.user.findMany({
      where: { role: Role.TREASURER, status: UserStatus.ACTIVE },
      select: { id: true }
    });
    if (treasurers.length === 0) return;
    await this.notifications.notify({
      userIds: treasurers.map((user) => user.id),
      kind: NotificationKind.GIVING,
      title,
      body,
      link: '/give'
    });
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

      await this.settle(tx, {
        contribution: row,
        actorId: actor.id,
        channel: PaymentChannel.MANUAL,
        providerRef: row.paymentReference,
        // Manual claims are M-Pesa or bank transfers: always KES, already in the books' currency.
        baseAmountMinor: row.amountMinor,
        fxRate: 1,
        fxRateSource: 'same_currency',
        meta: requestMeta(req)
      });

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
