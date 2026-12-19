import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

export type StripeMode = 'off' | 'test' | 'live';

/**
 * What Stripe's balance shows for the charge behind a payment: the settlement
 * currency and, when Stripe converted into it, the exchange rate it used
 * (multiplying the charge's minor units by `exchangeRate` gives `amountMinor`).
 */
export interface StripeSettlement {
  amountMinor: number;
  currency: string;
  exchangeRate: number | null;
}

/** A Checkout Session as the server has just verified it with Stripe. */
export interface VerifiedStripeSession {
  id: string;
  status: 'open' | 'complete' | 'expired';
  paymentStatus: 'paid' | 'unpaid' | 'no_payment_required';
  amountTotal: number | null;
  currency: string | null;
  contributionId: string | null;
  paymentIntentId: string | null;
  paymentIntentStatus: string | null;
  settlement: StripeSettlement | null;
}

/** The parts of a Stripe webhook we act on, after signature verification. */
export interface VerifiedStripeEvent {
  id: string;
  type: string;
  sessionId: string | null;
  paymentStatus: 'paid' | 'unpaid' | 'no_payment_required' | null;
}

export interface CreateCheckoutInput {
  paymentId: string;
  contributionId: string;
  reference: string;
  destination: string;
  fundLabel: string;
  amountMinor: number;
  currency: string;
  origin: string;
}

export class StripeSignatureError extends Error {}

const CHECKOUT_TTL_SECONDS = 60 * 60;

/**
 * The only place that talks to Stripe. The rest of the API deals in a
 * contribution, an amount and a verified result - never in Stripe objects.
 * Webhooks are signature-checked here, and every session is re-read from
 * Stripe before money is believed.
 */
@Injectable()
export class StripeGateway {
  private readonly logger = new Logger(StripeGateway.name);
  private readonly client: Stripe | null;
  private readonly webhookSecret: string | undefined;
  private readonly keyMode: StripeMode;
  private presentmentCache: { value: string[]; expiresAt: number } | null = null;

  constructor(config: ConfigService) {
    const secretKey = config.get<string>('STRIPE_SECRET_KEY') || undefined;
    this.webhookSecret = config.get<string>('STRIPE_WEBHOOK_SECRET') || undefined;
    this.keyMode = secretKey ? (/^(sk|rk)_test_/.test(secretKey) ? 'test' : 'live') : 'off';

    if (!secretKey) {
      this.client = null;
      return;
    }

    const options: Stripe.StripeConfig = { timeout: 15_000, maxNetworkRetries: 2 };
    const apiBase = config.get<string>('STRIPE_API_BASE');
    if (apiBase) {
      // Local stand-in API for tests and QA; refused in production by env validation.
      const url = new URL(apiBase);
      options.protocol = url.protocol === 'http:' ? 'http' : 'https';
      options.host = url.hostname;
      options.port = url.port ? Number(url.port) : options.protocol === 'http' ? 80 : 443;
    }
    this.client = new Stripe(secretKey, options);
  }

  /** `off` unless both the secret key and the webhook signing secret are configured. */
  get mode(): StripeMode {
    return this.client && this.webhookSecret ? this.keyMode : 'off';
  }

  get enabled(): boolean {
    return this.mode !== 'off';
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<{ id: string; url: string; expiresAt: Date }> {
    const client = this.requireClient();
    const expiresAt = Math.floor(Date.now() / 1000) + CHECKOUT_TTL_SECONDS;
    const session = await client.checkout.sessions.create(
      {
        mode: 'payment',
        // Filter the dynamically offered methods down to card. Card wallets
        // (Apple Pay, Google Pay) appear inside Stripe's hosted card flow
        // automatically; no buy-now-pay-later on Zakat or Sadaqah.
        allowed_payment_method_types: ['card'],
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: input.currency.toLowerCase(),
              unit_amount: input.amountMinor,
              product_data: {
                name: `JBJ — ${input.destination}`.slice(0, 250),
                description: `${input.fundLabel} · Ref ${input.reference}`.slice(0, 500)
              }
            }
          }
        ],
        client_reference_id: input.contributionId,
        metadata: { contributionId: input.contributionId },
        payment_intent_data: { metadata: { contributionId: input.contributionId } },
        success_url: `${input.origin}/give?paid=${encodeURIComponent(input.contributionId)}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${input.origin}/give?cancelled=${encodeURIComponent(input.contributionId)}`,
        expires_at: expiresAt
      },
      { idempotencyKey: `jbj-checkout-${input.paymentId}` }
    );

    if (!session.id || !session.url) {
      throw new Error('Stripe returned a Checkout Session without a URL.');
    }
    return { id: session.id, url: session.url, expiresAt: new Date(expiresAt * 1000) };
  }

  /** Reads the session back from Stripe so confirmation never rests on a redirect or an unverified body. */
  async retrieveCheckoutSession(sessionId: string): Promise<VerifiedStripeSession> {
    const client = this.requireClient();
    const session = await client.checkout.sessions.retrieve(sessionId, {
      expand: ['payment_intent', 'payment_intent.latest_charge.balance_transaction']
    });
    return this.toVerifiedSession(session);
  }

  /**
   * The currencies Stripe can present for this account: the account's country
   * decides which presentment currencies are supported. Cached for half a day.
   * Returns null when Stripe is not configured or the lookup fails, in which
   * case the caller does not restrict the list.
   */
  async supportedPresentmentCurrencies(): Promise<string[] | null> {
    const client = this.client;
    if (!client) return null;
    if (this.presentmentCache && this.presentmentCache.expiresAt > Date.now()) return this.presentmentCache.value;
    try {
      const account = await client.accounts.retrieve(null);
      const country = account.country;
      if (!country) return null;
      const spec = await client.countrySpecs.retrieve(country);
      const list = (spec.supported_payment_currencies ?? []).map((code) => code.toUpperCase());
      if (list.length === 0) return null;
      this.presentmentCache = { value: list, expiresAt: Date.now() + 12 * 3600_000 };
      return list;
    } catch (error) {
      this.logger.warn(`Stripe presentment currency lookup failed: ${error instanceof Error ? error.message : 'unknown'}`);
      return null;
    }
  }

  verifyWebhookEvent(rawBody: Buffer, signature: string): VerifiedStripeEvent {
    const client = this.requireClient();
    if (!this.webhookSecret) throw new StripeSignatureError('Stripe webhooks are not configured.');
    let event: Stripe.Event;
    try {
      event = client.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
    } catch {
      throw new StripeSignatureError('Invalid Stripe webhook signature.');
    }

    if (event.type.startsWith('checkout.session.')) {
      const session = event.data.object as Stripe.Checkout.Session;
      return {
        id: event.id,
        type: event.type,
        sessionId: typeof session.id === 'string' ? session.id : null,
        paymentStatus: (session.payment_status ?? null) as VerifiedStripeEvent['paymentStatus']
      };
    }
    return { id: event.id, type: event.type, sessionId: null, paymentStatus: null };
  }

  private toVerifiedSession(session: Stripe.Checkout.Session): VerifiedStripeSession {
    const intent = session.payment_intent;
    const intentId = typeof intent === 'string' ? intent : (intent?.id ?? null);
    const intentStatus = typeof intent === 'string' ? null : (intent?.status ?? null);

    // payment_intent.latest_charge.balance_transaction is expanded when Stripe
    // has it; the fields are read structurally so an unexpanded id is harmless.
    let settlement: StripeSettlement | null = null;
    if (intent && typeof intent === 'object') {
      const charge = (intent as { latest_charge?: unknown }).latest_charge;
      if (charge && typeof charge === 'object') {
        const balance = (charge as { balance_transaction?: unknown }).balance_transaction;
        if (balance && typeof balance === 'object') {
          const row = balance as { amount?: unknown; currency?: unknown; exchange_rate?: unknown };
          if (typeof row.amount === 'number' && typeof row.currency === 'string') {
            settlement = {
              amountMinor: row.amount,
              currency: row.currency.toUpperCase(),
              exchangeRate: typeof row.exchange_rate === 'number' && row.exchange_rate > 0 ? row.exchange_rate : null
            };
          }
        }
      }
    }

    return {
      id: session.id,
      status: (session.status ?? 'open') as VerifiedStripeSession['status'],
      paymentStatus: (session.payment_status ?? 'unpaid') as VerifiedStripeSession['paymentStatus'],
      amountTotal: session.amount_total ?? null,
      currency: session.currency ? session.currency.toUpperCase() : null,
      contributionId: session.metadata?.contributionId ?? session.client_reference_id ?? null,
      paymentIntentId: intentId,
      paymentIntentStatus: intentStatus,
      settlement
    };
  }

  private requireClient(): Stripe {
    if (!this.client) {
      this.logger.warn('Stripe was called while not configured.');
      throw new Error('Stripe is not configured.');
    }
    return this.client;
  }
}
