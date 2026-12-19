import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type DarajaMode = 'off' | 'sandbox' | 'live';

/** Anything Safaricom said no to, with a message fit for a member and whether trying again could help. */
export class DarajaError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retryable: boolean
  ) {
    super(message);
    this.name = 'DarajaError';
  }
}

export interface StkPushResult {
  merchantRequestId: string;
  checkoutRequestId: string;
  customerMessage: string;
}

export interface StkQueryResult {
  state: 'success' | 'pending' | 'failed';
  resultCode: string | null;
  resultDesc: string | null;
  userMessage: string | null;
}

export interface StkCallback {
  merchantRequestId: string;
  checkoutRequestId: string;
  resultCode: number;
  resultDesc: string;
  receipt: string | null;
  /** Amount from the callback, in cents (M-Pesa reports whole shillings). */
  amountMinor: number | null;
  phone: string | null;
}

const SANDBOX_BASE = 'https://sandbox.safaricom.co.ke';
const PRODUCTION_BASE = 'https://api.safaricom.co.ke';
const CALLBACK_PATH = '/api/webhooks/daraja/stk/';

/** M-Pesa's own words for the result codes a member can actually run into. */
export function mpesaResultMessage(code: string): string {
  switch (code) {
    case '1032':
      return 'You cancelled the M-Pesa prompt on your phone.';
    case '1037':
      return 'The M-Pesa prompt was not answered. Send it again.';
    case '1019':
      return 'The M-Pesa request expired. Send it again.';
    case '1':
    case '1001':
      return 'There is not enough money in that M-Pesa account.';
    case '2001':
      return 'The M-Pesa PIN was not correct.';
    case '17':
      return 'M-Pesa rule limited this transaction.';
    default:
      return 'M-Pesa did not complete the payment. Try again.';
  }
}

/** E.164 (+2547...) to the 2547... form Safaricom expects. */
export function phoneForMpesa(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('254')) return digits;
  if (digits.startsWith('0')) return `254${digits.slice(1)}`;
  if (digits.length === 9) return `254${digits}`;
  return digits;
}

/** Safaricom timestamps are East Africa Time, year to second. */
export function eatTimestamp(now = Date.now()): string {
  return new Date(now + 3 * 3600_000)
    .toISOString()
    .replace(/[-:TZ.]/g, '')
    .slice(0, 14);
}

/**
 * The only place that talks to Safaricom. Every call has a hard timeout and
 * the OAuth token is cached for its lifetime; the prompt and the status query
 * use the same shortcode and shortcode type, the mismatch that makes status
 * queries fail on till numbers.
 */
@Injectable()
export class DarajaGateway {
  private readonly env: 'sandbox' | 'production';
  private readonly apiBase: string;
  private readonly callbackBase: string;
  private readonly consumerKey: string | undefined;
  private readonly consumerSecret: string | undefined;
  private readonly shortcode: string | undefined;
  private readonly passkey: string | undefined;
  private readonly stkType: 'paybill' | 'till';
  private token: { value: string; expiresAt: number } | null = null;

  constructor(config: ConfigService) {
    this.env = config.get<'sandbox' | 'production'>('DARAJA_ENV') ?? 'sandbox';
    this.apiBase = (config.get<string>('DARAJA_API_BASE') || (this.env === 'production' ? PRODUCTION_BASE : SANDBOX_BASE)).replace(/\/+$/, '');
    const origin = config.getOrThrow<string>('WEB_ORIGIN').split(',')[0]!.trim().replace(/\/+$/, '');
    this.callbackBase = (config.get<string>('DARAJA_CALLBACK_BASE') || origin).replace(/\/+$/, '');
    this.consumerKey = config.get<string>('DARAJA_CONSUMER_KEY') || undefined;
    this.consumerSecret = config.get<string>('DARAJA_CONSUMER_SECRET') || undefined;
    this.shortcode = config.get<string>('DARAJA_SHORTCODE') || undefined;
    this.passkey = config.get<string>('DARAJA_PASSKEY') || undefined;
    this.stkType = config.get<'paybill' | 'till'>('DARAJA_STK_TYPE') === 'till' ? 'till' : 'paybill';
  }

  get mode(): DarajaMode {
    if (!this.consumerKey || !this.consumerSecret || !this.shortcode || !this.passkey) return 'off';
    return this.env === 'production' ? 'live' : 'sandbox';
  }

  get enabled(): boolean {
    return this.mode !== 'off';
  }

  callbackUrl(token: string): string {
    return `${this.callbackBase}${CALLBACK_PATH}${encodeURIComponent(token)}`;
  }

  async stkPush(input: {
    phone: string;
    amountMinor: number;
    accountReference: string;
    callbackUrl: string;
  }): Promise<StkPushResult> {
    this.requireConfigured();
    if (input.amountMinor % 100 !== 0) {
      throw new DarajaError('M-Pesa prompts are in whole shillings. Enter a whole amount.', 'cents', false);
    }
    const amount = Math.round(input.amountMinor / 100);
    if (amount < 1) {
      throw new DarajaError('M-Pesa prompts are in whole shillings. Enter a whole amount.', 'cents', false);
    }

    const timestamp = eatTimestamp();
    const password = Buffer.from(`${this.shortcode}${this.passkey}${timestamp}`).toString('base64');
    const body = {
      BusinessShortCode: this.shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: this.stkType === 'till' ? 'CustomerBuyGoodsOnline' : 'CustomerPayBillOnline',
      Amount: amount,
      PartyA: phoneForMpesa(input.phone),
      PartyB: this.shortcode,
      PhoneNumber: phoneForMpesa(input.phone),
      CallBackURL: input.callbackUrl,
      AccountReference: input.accountReference.slice(0, 12),
      TransactionDesc: 'JBJ giving'
    };

    const { status, json } = await this.post<Record<string, unknown>>('/mpesa/stkpush/v1/processrequest', body);
    const responseCode = json?.ResponseCode != null ? String(json.ResponseCode) : null;
    if (responseCode === '0' && typeof json?.CheckoutRequestID === 'string') {
      return {
        merchantRequestId: String(json.MerchantRequestID ?? ''),
        checkoutRequestId: json.CheckoutRequestID,
        customerMessage: String(json.CustomerMessage ?? 'Check your phone to enter your M-Pesa PIN.')
      };
    }

    const code = String(json?.errorCode ?? responseCode ?? `http_${status}`);
    const detail = String(json?.errorMessage ?? json?.ResponseDescription ?? json?.CustomerMessage ?? '');
    if (/invalid phone/i.test(detail)) {
      throw new DarajaError('That phone number could not receive an M-Pesa prompt.', code, false);
    }
    if (/insufficient|balance/i.test(detail)) {
      throw new DarajaError('M-Pesa could not send the prompt: the shortcode balance is too low. Try again later.', code, false);
    }
    throw new DarajaError('M-Pesa could not send the prompt. Try again in a moment.', code, true);
  }

  async stkQuery(checkoutRequestId: string): Promise<StkQueryResult> {
    this.requireConfigured();
    const timestamp = eatTimestamp();
    const password = Buffer.from(`${this.shortcode}${this.passkey}${timestamp}`).toString('base64');
    const { json } = await this.post<Record<string, unknown>>('/mpesa/stkpushquery/v1/query', {
      BusinessShortCode: this.shortcode,
      Password: password,
      Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestId
    });

    if (json?.ResultCode !== undefined && json?.ResultCode !== null) {
      const code = String(json.ResultCode);
      const desc = json.ResultDesc != null ? String(json.ResultDesc) : null;
      if (code === '0') return { state: 'success', resultCode: code, resultDesc: desc, userMessage: null };
      return { state: 'failed', resultCode: code, resultDesc: desc, userMessage: mpesaResultMessage(code) };
    }

    const errorCode = json?.errorCode != null ? String(json.errorCode) : null;
    const errorMessage = json?.errorMessage != null ? String(json.errorMessage) : '';
    // Safaricom answers "still processing" as a 500 with this code; it is not a failure.
    if (errorCode === '500.001.1001' || /being processed/i.test(errorMessage)) {
      return { state: 'pending', resultCode: null, resultDesc: null, userMessage: null };
    }
    if (errorCode) {
      return { state: 'failed', resultCode: errorCode, resultDesc: errorMessage || null, userMessage: null };
    }
    return { state: 'pending', resultCode: null, resultDesc: null, userMessage: null };
  }

  /** Reads an STK callback body without trusting it; the caller still verifies with the status query. */
  parseStkCallback(body: unknown): StkCallback | null {
    const callback = (body as { Body?: { stkCallback?: Record<string, unknown> } } | null)?.Body?.stkCallback;
    if (!callback || typeof callback.CheckoutRequestID !== 'string') return null;
    const items = (callback.CallbackMetadata as { Item?: unknown } | undefined)?.Item;
    const list = Array.isArray(items) ? (items as { Name?: string; Value?: unknown }[]) : [];
    const value = (name: string) => list.find((item) => item?.Name === name)?.Value;
    const receipt = value('MpesaReceiptNumber');
    const amount = value('Amount');
    const phone = value('PhoneNumber');
    const resultCode = Number(callback.ResultCode);
    return {
      merchantRequestId: String(callback.MerchantRequestID ?? ''),
      checkoutRequestId: callback.CheckoutRequestID,
      resultCode: Number.isFinite(resultCode) ? resultCode : 1,
      resultDesc: String(callback.ResultDesc ?? ''),
      receipt: typeof receipt === 'string' && receipt ? receipt : null,
      amountMinor: typeof amount === 'number' && Number.isFinite(amount) ? Math.round(amount * 100) : null,
      phone: phone != null ? String(phone) : null
    };
  }

  private requireConfigured() {
    if (!this.consumerKey || !this.consumerSecret || !this.shortcode || !this.passkey) {
      throw new DarajaError('M-Pesa is not configured.', 'not_configured', false);
    }
  }

  private async accessToken(force = false): Promise<string> {
    if (!force && this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const basic = Buffer.from(`${this.consumerKey}:${this.consumerSecret}`).toString('base64');
    let response: Response;
    try {
      response = await fetch(`${this.apiBase}/oauth/v1/generate?grant_type=client_credentials`, {
        method: 'GET',
        headers: { Authorization: `Basic ${basic}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000)
      });
    } catch {
      throw new DarajaError('M-Pesa could not be reached. Try again in a moment.', 'network', true);
    }
    const json = (await response.json().catch(() => null)) as { access_token?: string; expires_in?: string | number } | null;
    if (!response.ok || !json?.access_token) {
      throw new DarajaError('M-Pesa could not be reached. Try again in a moment.', `oauth_${response.status}`, true);
    }
    const ttl = Number(json.expires_in);
    this.token = {
      value: json.access_token,
      expiresAt: Date.now() + (Number.isFinite(ttl) && ttl > 0 ? ttl : 3000) * 1000
    };
    return this.token.value;
  }

  private async post<T>(path: string, body: unknown, retried = false): Promise<{ status: number; json: T | null }> {
    const token = await this.accessToken();
    let response: Response;
    try {
      response = await fetch(`${this.apiBase}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000)
      });
    } catch {
      throw new DarajaError('M-Pesa could not be reached. Try again in a moment.', 'network', true);
    }
    if (response.status === 401 && !retried) {
      this.token = null;
      return this.post<T>(path, body, true);
    }
    const json = (await response.json().catch(() => null)) as T | null;
    return { status: response.status, json };
  }
}
