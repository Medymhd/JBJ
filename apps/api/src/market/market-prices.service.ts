import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MarketPriceKind, MarketPriceOverride, MarketPriceSnapshot, Prisma } from '@prisma/client';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { requestMeta } from '../common/auth-user';
import { CURRENCY_CHOICES, CURRENCY_LABELS, GIVING_CURRENCY } from '@jbj/shared';
import { PrismaService } from '../prisma/prisma.service';
import type {
  MarketPriceQuoteDto,
  MarketPriceSnapshotDto,
  MarketPricesDto,
  MarketRefreshResultDto,
  SetMarketPriceOverrideDto
} from './dto/market.dto';

const FX_ASSETS = CURRENCY_CHOICES.filter((code) => code !== GIVING_CURRENCY) as readonly string[];
const METAL_ASSETS = ['GOLD', 'SILVER'] as const;
type MetalAsset = (typeof METAL_ASSETS)[number];
const ALL_ASSETS = [...METAL_ASSETS, ...FX_ASSETS] as readonly string[];
const TROY_OUNCE_GRAMS = 31.1034768;

/** A feed price older than this is shown as "last known" and can be overridden by the treasurer. */
const FX_STALE_HOURS = 120;
const METAL_STALE_HOURS = 36;
/** A metal quote this far from the previous snapshot raises a warning for the treasurer. */
const METAL_VOLATILE_PCT = 20;

const FX_PROVIDER = 'CBK indicative via Frankfurter';
/**
 * Primary metals feed: goldprice.dev (Cloudflare, keyless, 15-minute delayed
 * spot, commercial use with a visible link to goldprice.dev). Fallback:
 * gold-api.com, which was too slow to reach from Render's Frankfurt region
 * when the primary was introduced.
 */
const METAL_PRIMARY_PROVIDER = 'goldprice.dev (spot, 24k equivalent, 15-min delayed)';
const METAL_FALLBACK_PROVIDER = 'gold-api.com (international spot, 24k equivalent)';

/**
 * The Central Bank of Kenya publishes indicative rates once per business day;
 * we take one snapshot shortly after 09:00 EAT. Metals are snapshotted twice a
 * day, at 08:00 and 15:30 EAT. When Render wakes the API after a missed slot,
 * the first due check fetches once; members never trigger a provider call.
 */
const FX_SLOT_EAT_MINUTES = 9 * 60;
const METAL_SLOTS_EAT_MINUTES = [8 * 60, 15 * 60 + 30] as const;
const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;
const TICK_MS = 5 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;
const PRIMARY_METAL_TIMEOUT_MS = 8_000;
const FALLBACK_METAL_TIMEOUT_MS = 12_000;

type QuoteSource = MarketPriceQuoteDto['source'];

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function pctChange(previous: number | null, next: number | null): number | null {
  if (previous === null || next === null || previous <= 0) return null;
  return Math.round(((next - previous) / previous) * 10000) / 100;
}

function isMetal(asset: string): asset is MetalAsset {
  return (METAL_ASSETS as readonly string[]).includes(asset);
}

/** East Africa Time is UTC+3 all year: no daylight saving. */
function eatParts(now: Date) {
  const shifted = new Date(now.getTime() + EAT_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    date: shifted.getUTCDate(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes()
  };
}

function eatTimeToday(now: Date, minutes: number): Date {
  const p = eatParts(now);
  return new Date(Date.UTC(p.year, p.month, p.date, 0, 0, 0) - EAT_OFFSET_MS + minutes * 60_000);
}

function latestMetalSlot(now: Date): Date {
  const p = eatParts(now);
  const today = METAL_SLOTS_EAT_MINUTES.filter((slot) => slot <= p.minutes);
  if (today.length > 0) return eatTimeToday(now, today[today.length - 1]!);
  return new Date(eatTimeToday(now, METAL_SLOTS_EAT_MINUTES[METAL_SLOTS_EAT_MINUTES.length - 1]!).getTime() - 86_400_000);
}

interface RefreshMeta {
  actorId: string | null;
  req?: Request;
  reason: 'manual' | 'startup' | 'scheduled';
}

type RefreshOutcome = MarketRefreshResultDto & { refreshedFx: boolean; refreshedMetals: boolean };

@Injectable()
export class MarketPricesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MarketPricesService.name);
  private readonly auto: boolean;
  private timer: NodeJS.Timeout | null = null;
  private inFlight: Promise<RefreshOutcome> | null = null;
  private readonly lastFailureAt = new Map<'FX' | 'METAL', number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService
  ) {
    this.auto =
      this.config.getOrThrow<boolean>('MARKET_PRICES_AUTO') && this.config.get<boolean>('SHOWCASE_MODE') !== true;
  }

  onModuleInit() {
    if (!this.auto) return;
    this.ensureDue().catch((error) => {
      this.logger.warn(`Market-price startup check failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    });
    this.timer = setInterval(() => {
      this.ensureDue().catch((error) => {
        this.logger.warn(`Market-price scheduled check failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      });
    }, TICK_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /* ------------------------------- public reads ------------------------------- */

  async view(): Promise<MarketPricesDto> {
    const [overrides, legacyRows] = await Promise.all([
      this.prisma.marketPriceOverride.findMany(),
      this.prisma.exchangeRate.findMany({ select: { currency: true, kesPerUnit: true, updatedAt: true } })
    ]);
    const overrideMap = new Map(overrides.map((row) => [row.asset, row]));
    const legacyMap = new Map(legacyRows.map((row) => [row.currency, { value: Number(row.kesPerUnit), updatedAt: row.updatedAt }]));

    const quotes = await Promise.all(
      ALL_ASSETS.map(async (asset) => {
        const kind = isMetal(asset) ? MarketPriceKind.METAL : MarketPriceKind.FX;
        const snapshots = await this.prisma.marketPriceSnapshot.findMany({
          where: { asset, kind },
          orderBy: [{ fetchedAt: 'desc' }, { createdAt: 'desc' }],
          take: 2
        });
        return this.buildQuote(asset, kind, snapshots, overrideMap.get(asset), legacyMap.get(asset));
      })
    );
    const gold = quotes.find((quote) => quote.asset === 'GOLD')!;
    const silver = quotes.find((quote) => quote.asset === 'SILVER')!;
    const fx = FX_ASSETS.map((asset) => quotes.find((quote) => quote.asset === asset)!).filter(Boolean);
    return { base: GIVING_CURRENCY, gold, silver, fx, computedAt: new Date() };
  }

  private buildQuote(
    asset: string,
    kind: MarketPriceKind,
    snapshots: MarketPriceSnapshot[],
    override: MarketPriceOverride | undefined,
    legacy: { value: number; updatedAt: Date } | undefined
  ): MarketPriceQuoteDto {
    const metal = kind === MarketPriceKind.METAL;
    const staleAfterHours = metal ? METAL_STALE_HOURS : FX_STALE_HOURS;
    const latest = snapshots[0];
    const previous = snapshots[1];
    let value: number | null = null;
    let source: QuoteSource = 'NONE';
    let isOverride = false;
    let provider: string | null = null;
    let note: string | null = null;
    let sourceDate: Date | null = null;
    let fetchedAt: Date | null = null;
    let stale = false;
    let previousValue: number | null = previous ? Number(previous.value) : null;
    let changePct: number | null = null;

    if (override) {
      value = Number(override.value);
      source = 'TREASURER';
      isOverride = true;
      provider = 'Treasurer override';
      note = override.note;
      sourceDate = override.setAt;
      fetchedAt = override.setAt;
      previousValue = latest ? Number(latest.value) : legacy?.value ?? null;
      changePct = pctChange(previousValue, value);
    } else if (latest) {
      value = Number(latest.value);
      source = 'FEED';
      provider = latest.provider;
      sourceDate = latest.sourceDate;
      fetchedAt = latest.fetchedAt;
      stale = Date.now() - latest.fetchedAt.getTime() > staleAfterHours * 3_600_000;
      changePct = pctChange(previousValue, value);
    } else if (!metal && legacy) {
      value = legacy.value;
      source = 'LEGACY';
      provider = 'Treasurer-published rate';
      sourceDate = legacy.updatedAt;
      fetchedAt = legacy.updatedAt;
      previousValue = null;
      stale = false;
    }

    const available = value !== null && Number.isFinite(value) && value > 0;
    return {
      asset,
      label: metal ? (asset === 'GOLD' ? 'Gold' : 'Silver') : CURRENCY_LABELS[asset] ?? asset,
      kind: metal ? 'METAL' : 'FX',
      value: available ? value : null,
      unit: metal ? 'KES_PER_GRAM' : 'KES_PER_UNIT',
      source,
      available,
      isOverride,
      provider,
      note,
      sourceDate,
      fetchedAt,
      stale: available && !isOverride && stale,
      staleAfterHours,
      previousValue,
      changePct
    };
  }

  /**
   * Effective KES-per-unit rates for the currencies the app offers:
   * treasurer override → latest feed snapshot → legacy published rate.
   * Assets outside CURRENCY_CHOICES are ignored even if a stale row remains.
   */
  async effectiveFxRates(): Promise<Map<string, number>> {
    const [overrides, latestRows, legacyRows] = await Promise.all([
      this.prisma.marketPriceOverride.findMany({ where: { kind: MarketPriceKind.FX } }),
      Promise.all(
        FX_ASSETS.map((asset) =>
          this.prisma.marketPriceSnapshot.findFirst({
            where: { asset, kind: MarketPriceKind.FX },
            orderBy: [{ fetchedAt: 'desc' }, { createdAt: 'desc' }]
          })
        )
      ),
      this.prisma.exchangeRate.findMany({ select: { currency: true, kesPerUnit: true } })
    ]);
    const overrideMap = new Map(overrides.map((row) => [row.asset, Number(row.value)]));
    const feedMap = new Map<string, number>();
    for (const row of latestRows) {
      if (row) feedMap.set(row.asset, Number(row.value));
    }
    const legacyMap = new Map(legacyRows.map((row) => [row.currency, Number(row.kesPerUnit)]));
    const rates = new Map<string, number>();
    for (const asset of FX_ASSETS) {
      const value = overrideMap.get(asset) ?? feedMap.get(asset) ?? legacyMap.get(asset);
      if (value !== undefined && Number.isFinite(value) && value > 0) rates.set(asset, value);
    }
    return rates;
  }

  async isFxAvailable(currency: string): Promise<boolean> {
    if (!FX_ASSETS.includes(currency)) return false;
    return (await this.effectiveFxRates()).has(currency);
  }

  /* ---------------------------- treasurer operations --------------------------- */

  async refreshNow(actorId: string, req: Request): Promise<MarketRefreshResultDto> {
    const outcome = await this.refresh({ fx: true, metals: true }, { actorId, req, reason: 'manual' });
    return { prices: outcome.prices, warnings: outcome.warnings };
  }

  async setOverride(actorId: string, rawAsset: string, dto: SetMarketPriceOverrideDto, req: Request): Promise<MarketPricesDto> {
    const asset = this.parseAsset(rawAsset);
    const kind = isMetal(asset) ? MarketPriceKind.METAL : MarketPriceKind.FX;
    const note = dto.note?.trim() ? dto.note.trim() : null;
    await this.prisma.$transaction(async (tx) => {
      await tx.marketPriceOverride.upsert({
        where: { asset },
        create: {
          asset,
          kind,
          value: new Prisma.Decimal(dto.value),
          note,
          setById: actorId
        },
        update: {
          kind,
          value: new Prisma.Decimal(dto.value),
          note,
          setById: actorId,
          setAt: new Date()
        }
      });
      await this.audit.record(
        {
          actorId,
          action: 'market_prices.override_set',
          targetType: 'market_price',
          targetId: asset,
          metadata: { asset, value: dto.value, note },
          ...requestMeta(req)
        },
        tx
      );
    });
    return this.view();
  }

  async clearOverride(actorId: string, rawAsset: string, req: Request): Promise<MarketPricesDto> {
    const asset = this.parseAsset(rawAsset);
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.marketPriceOverride.findUnique({ where: { asset } });
      if (!existing) throw new NotFoundException(`No treasurer override is set for ${asset}.`);
      await tx.marketPriceOverride.delete({ where: { asset } });
      await this.audit.record(
        {
          actorId,
          action: 'market_prices.override_cleared',
          targetType: 'market_price',
          targetId: asset,
          metadata: { asset, value: Number(existing.value) },
          ...requestMeta(req)
        },
        tx
      );
    });
    return this.view();
  }

  async history(rawAsset: string | undefined, limit = 20): Promise<MarketPriceSnapshotDto[]> {
    const asset = rawAsset ? this.parseAsset(rawAsset) : undefined;
    const rows = await this.prisma.marketPriceSnapshot.findMany({
      where: asset ? { asset } : undefined,
      orderBy: [{ fetchedAt: 'desc' }, { createdAt: 'desc' }],
      take: limit
    });
    return rows.map((row) => ({
      id: row.id,
      asset: row.asset,
      kind: row.kind,
      value: Number(row.value),
      provider: row.provider,
      sourceDate: row.sourceDate,
      fetchedAt: row.fetchedAt
    }));
  }

  private parseAsset(rawAsset: string): string {
    const asset = rawAsset.trim().toUpperCase();
    if (!ALL_ASSETS.includes(asset)) {
      throw new BadRequestException(`Unknown price asset "${rawAsset}". Use GOLD, SILVER or one of: ${FX_ASSETS.join(', ')}.`);
    }
    return asset;
  }

  /* -------------------------------- refresh loop ------------------------------- */

  private async ensureDue(): Promise<void> {
    if (!this.auto || this.inFlight) return;
    const now = new Date();
    const [latestFx, latestMetal] = await Promise.all([
      this.prisma.marketPriceSnapshot.findFirst({
        where: { kind: MarketPriceKind.FX },
        orderBy: [{ fetchedAt: 'desc' }, { createdAt: 'desc' }],
        select: { fetchedAt: true }
      }),
      this.prisma.marketPriceSnapshot.findFirst({
        where: { kind: MarketPriceKind.METAL },
        orderBy: [{ fetchedAt: 'desc' }, { createdAt: 'desc' }],
        select: { fetchedAt: true }
      })
    ]);

    const fxDue =
      !latestFx || (now.getTime() >= eatTimeToday(now, FX_SLOT_EAT_MINUTES).getTime() && latestFx.fetchedAt.getTime() < eatTimeToday(now, FX_SLOT_EAT_MINUTES).getTime());
    const metalsDue = !latestMetal || latestMetal.fetchedAt.getTime() < latestMetalSlot(now).getTime();
    const fx = fxDue && !this.inCooldown('FX', now);
    const metals = metalsDue && !this.inCooldown('METAL', now);
    if (!fx && !metals) return;

    await this.refresh({ fx, metals }, { actorId: null, reason: 'scheduled' });
  }

  private inCooldown(kind: 'FX' | 'METAL', now = new Date()): boolean {
    const failedAt = this.lastFailureAt.get(kind);
    return failedAt !== undefined && now.getTime() - failedAt < RETRY_AFTER_FAILURE_MS;
  }

  private async refresh(parts: { fx: boolean; metals: boolean }, meta: RefreshMeta): Promise<RefreshOutcome> {
    if (this.inFlight) return this.inFlight;
    const run = this.doRefresh(parts, meta).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = run;
    return run;
  }

  private async doRefresh(parts: { fx: boolean; metals: boolean }, meta: RefreshMeta): Promise<RefreshOutcome> {
    const warnings: string[] = [];
    let refreshedFx = false;
    let refreshedMetals = false;

    if (parts.fx) {
      try {
        const fxResult = await this.refreshFx();
        warnings.push(...fxResult.warnings);
        refreshedFx = fxResult.stored > 0;
        this.lastFailureAt.delete('FX');
      } catch (error) {
        this.lastFailureAt.set('FX', Date.now());
        warnings.push(`CBK exchange rates could not be refreshed: ${this.friendly(error)}`);
      }
    }

    if (parts.metals) {
      try {
        const metalResult = await this.refreshMetals();
        warnings.push(...metalResult.warnings);
        refreshedMetals = metalResult.stored > 0;
        if (metalResult.stored > 0) this.lastFailureAt.delete('METAL');
        else this.lastFailureAt.set('METAL', Date.now());
      } catch (error) {
        this.lastFailureAt.set('METAL', Date.now());
        warnings.push(`Gold and silver prices could not be refreshed: ${this.friendly(error)}`);
      }
    }

    if (meta.actorId) {
      await this.audit.record({
        actorId: meta.actorId,
        action: 'market_prices.refreshed',
        targetType: 'market_prices',
        metadata: { fx: parts.fx, metals: parts.metals, refreshedFx, refreshedMetals, warnings },
        ...(meta.req ? requestMeta(meta.req) : {})
      });
    } else {
      this.logger.log(
        `Market prices ${meta.reason} refresh (fx=${refreshedFx}, metals=${refreshedMetals})${warnings.length ? `: ${warnings.join(' | ')}` : ''}`
      );
    }

    return { prices: await this.view(), warnings, refreshedFx, refreshedMetals };
  }

  private friendly(error: unknown): string {
    return error instanceof Error ? error.message : 'unknown error';
  }

  private fxBase(): string {
    return (this.config.get<string>('MARKET_FX_API_BASE') ?? 'https://api.frankfurter.dev').replace(/\/+$/, '');
  }

  private metalsPrimaryBase(): string {
    return (this.config.get<string>('MARKET_METALS_API_BASE') ?? 'https://api.goldprice.dev').replace(/\/+$/, '');
  }

  private metalsFallbackBase(): string {
    return (this.config.get<string>('MARKET_METALS_FALLBACK_API_BASE') ?? 'https://api.gold-api.com').replace(/\/+$/, '');
  }

  private async fetchJson(url: string, timeoutMs: number = FETCH_TIMEOUT_MS): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'JBJ-MarketPrices/1.0' },
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch {
      throw new Error('the price service could not be reached');
    }
    if (!response.ok) throw new Error(`the price service answered HTTP ${response.status}`);
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new Error('the price service returned an unreadable response');
    }
  }

  /** CBK indicative rates via Frankfurter: one call returns all 11 offered currencies, quoted per KES. */
  private async refreshFx(): Promise<{ stored: number; warnings: string[] }> {
    const quotes = FX_ASSETS.join(',');
    const url = `${this.fxBase()}/v2/rates?base=${GIVING_CURRENCY}&quotes=${quotes}&providers=cbk`;
    const payload = await this.fetchJson(url);
    if (!Array.isArray(payload) || payload.length === 0) {
      throw new Error('CBK has not published rates for these currencies yet');
    }
    const rows: Array<{ asset: string; value: number; sourceDate: Date }> = [];
    const warnings: string[] = [];
    for (const item of payload) {
      if (!item || typeof item !== 'object') continue;
      const record = item as { base?: unknown; quote?: unknown; rate?: unknown; date?: unknown };
      const asset = typeof record.quote === 'string' ? record.quote.toUpperCase() : '';
      const perKes = typeof record.rate === 'number' ? record.rate : Number(record.rate);
      const date = typeof record.date === 'string' ? new Date(`${record.date}T00:00:00.000Z`) : null;
      if (
        record.base !== GIVING_CURRENCY ||
        !FX_ASSETS.includes(asset) ||
        !Number.isFinite(perKes) ||
        perKes <= 0 ||
        !date ||
        Number.isNaN(date.getTime())
      ) {
        continue;
      }
      const kesPerUnit = round6(1 / perKes);
      if (kesPerUnit <= 0 || kesPerUnit > 1_000_000) continue;
      rows.push({ asset, value: kesPerUnit, sourceDate: date });
    }
    const missing = FX_ASSETS.filter((asset) => !rows.some((row) => row.asset === asset));
    if (missing.length > 0) warnings.push(`CBK did not return a rate for ${missing.join(', ')}.`);
    if (rows.length === 0) throw new Error('the rate feed contained none of the currencies we use');

    await this.prisma.marketPriceSnapshot.createMany({
      data: rows.map((row) => ({
        asset: row.asset,
        kind: MarketPriceKind.FX,
        value: new Prisma.Decimal(row.value),
        provider: FX_PROVIDER,
        sourceDate: row.sourceDate
      }))
    });
    return { stored: rows.length, warnings };
  }

  /** Gold and silver spot in USD per troy ounce, converted to KES per gram with the effective USD/KES rate. */
  private async refreshMetals(): Promise<{ stored: number; warnings: string[] }> {
    const warnings: string[] = [];
    const usdKes = (await this.effectiveFxRates()).get('USD');
    if (!usdKes) throw new Error('the USD/KES rate is not available yet');

    type MetalQuote =
      | { asset: MetalAsset; usdPerOunce: number; sourceDate: Date; provider: string; warning: string | null; error: null }
      | { asset: MetalAsset; usdPerOunce: null; sourceDate: Date; provider: ''; warning: null; error: string };

    const symbols: Array<{ asset: MetalAsset; slug: 'XAU' | 'XAG'; label: string }> = [
      { asset: 'GOLD', slug: 'XAU', label: 'Gold' },
      { asset: 'SILVER', slug: 'XAG', label: 'Silver' }
    ];

    const quotes = await Promise.all(
      symbols.map(async ({ asset, slug, label }): Promise<MetalQuote> => {
        // Primary: goldprice.dev keyless spot (Cloudflare, 15-minute delayed).
        try {
          const payload = (await this.fetchJson(
            `${this.metalsPrimaryBase()}/v1/spot/${slug}-USD-SPOT`,
            PRIMARY_METAL_TIMEOUT_MS
          )) as { symbol?: unknown; quote_currency?: unknown; price?: unknown; computed_at?: unknown };
          if (payload?.symbol !== slug || payload?.quote_currency !== 'USD') {
            throw new Error('response did not match the requested metal');
          }
          const usdPerOunce = typeof payload.price === 'number' ? payload.price : Number(payload.price);
          if (!Number.isFinite(usdPerOunce) || usdPerOunce <= 0) throw new Error('price was unreadable');
          const parsedDate = typeof payload.computed_at === 'string' ? new Date(payload.computed_at) : null;
          return {
            asset,
            usdPerOunce,
            sourceDate: parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : new Date(),
            provider: METAL_PRIMARY_PROVIDER,
            warning: null,
            error: null
          };
        } catch (primaryError) {
          // Fallback: gold-api.com, for when the primary feed is unreachable or slow.
          try {
            const payload = (await this.fetchJson(
              `${this.metalsFallbackBase()}/price/${slug}`,
              FALLBACK_METAL_TIMEOUT_MS
            )) as { price?: unknown; updatedAt?: unknown };
            const usdPerOunce = typeof payload?.price === 'number' ? payload.price : Number(payload?.price);
            if (!Number.isFinite(usdPerOunce) || usdPerOunce <= 0) throw new Error('price was unreadable');
            const parsedDate = typeof payload?.updatedAt === 'string' ? new Date(payload.updatedAt) : null;
            return {
              asset,
              usdPerOunce,
              sourceDate: parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : new Date(),
              provider: METAL_FALLBACK_PROVIDER,
              warning: `${label} used the fallback feed (gold-api.com) because the primary feed was unavailable (${this.friendly(primaryError)}).`,
              error: null
            };
          } catch (fallbackError) {
            return {
              asset,
              usdPerOunce: null,
              sourceDate: new Date(),
              provider: '',
              warning: null,
              error: `${label} price could not be refreshed (primary: ${this.friendly(primaryError)}; fallback: ${this.friendly(fallbackError)}).`
            };
          }
        }
      })
    );

    const created: string[] = [];
    for (const quote of quotes) {
      const label = quote.asset === 'GOLD' ? 'Gold' : 'Silver';
      if (quote.error !== null) {
        warnings.push(quote.error);
        continue;
      }
      if (quote.warning) warnings.push(quote.warning);
      const kesPerGram = round6((quote.usdPerOunce / TROY_OUNCE_GRAMS) * usdKes);
      if (kesPerGram <= 0 || kesPerGram > 10_000_000) {
        warnings.push(`${label} price looked implausible; the previous snapshot stays in use.`);
        continue;
      }

      const previous = await this.prisma.marketPriceSnapshot.findFirst({
        where: { asset: quote.asset, kind: MarketPriceKind.METAL },
        orderBy: [{ fetchedAt: 'desc' }, { createdAt: 'desc' }]
      });
      if (previous) {
        const change = pctChange(Number(previous.value), kesPerGram);
        if (change !== null && Math.abs(change) >= METAL_VOLATILE_PCT) {
          warnings.push(
            `${label} is ${change > 0 ? '+' : ''}${change}% from the previous snapshot — check the source before relying on it.`
          );
        }
      }
      await this.prisma.marketPriceSnapshot.create({
        data: {
          asset: quote.asset,
          kind: MarketPriceKind.METAL,
          value: new Prisma.Decimal(kesPerGram),
          provider: quote.provider,
          sourceDate: quote.sourceDate,
          fetchedAt: new Date()
        }
      });
      created.push(quote.asset);
    }
    return { stored: created.length, warnings };
  }
}
