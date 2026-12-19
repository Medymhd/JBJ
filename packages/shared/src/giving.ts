import { z } from 'zod';

/** Rules and vocabulary shared by the giving ledger in the API and the web app. */

export const FUND_KINDS = ['ZAKAT', 'SADAQAH', 'PROJECT'] as const;
export type FundKind = (typeof FUND_KINDS)[number];

export const FUND_KIND_LABELS: Record<FundKind, string> = {
  ZAKAT: 'Zakat — separate fund',
  SADAQAH: 'Sadaqah',
  PROJECT: 'Project donation'
};

export const CONTRIBUTION_FREQUENCIES = ['ONE_OFF', 'WEEKLY', 'MONTHLY'] as const;
export type ContributionFrequency = (typeof CONTRIBUTION_FREQUENCIES)[number];

export const CONTRIBUTION_FREQUENCY_LABELS: Record<ContributionFrequency, string> = {
  ONE_OFF: 'One-off gift',
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly'
};

/** What the member paid with. `CARD` is always settled by Stripe; M-Pesa can be a prompt or a manual Paybill/Till payment. */
export const PAYMENT_METHODS = ['MPESA', 'BANK', 'CARD'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

/** The methods a member can use for the manual "I have paid" flow. */
export const MANUAL_PAYMENT_METHODS = ['MPESA', 'BANK'] as const;
export type ManualPaymentMethod = (typeof MANUAL_PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  MPESA: 'M-Pesa',
  BANK: 'Bank transfer',
  CARD: 'Card'
};

/** How a gift was actually settled. A contribution starts manual and becomes DARAJA or STRIPE once a provider confirms it. */
export const PAYMENT_CHANNELS = ['MANUAL', 'DARAJA', 'STRIPE'] as const;
export type PaymentChannel = (typeof PAYMENT_CHANNELS)[number];

/** A single settlement attempt against a contribution. */
export const PAYMENT_STATUSES = ['PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'NEEDS_REVIEW'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** What the server reports for each automatic channel: off when it is not configured. */
export const CHANNEL_MODES = ['off', 'test', 'sandbox', 'live'] as const;
export type ChannelMode = (typeof CHANNEL_MODES)[number];

export const CONTRIBUTION_STATUSES = [
  'AWAITING_PAYMENT',
  'AWAITING_CONFIRMATION',
  'CONFIRMED',
  'DECLINED'
] as const;
export type ContributionStatus = (typeof CONTRIBUTION_STATUSES)[number];

export const CONTRIBUTION_STATUS_LABELS: Record<ContributionStatus, string> = {
  AWAITING_PAYMENT: 'Awaiting payment',
  AWAITING_CONFIRMATION: 'Awaiting confirmation',
  CONFIRMED: 'Confirmed',
  DECLINED: 'Declined'
};

/**
 * The books are kept in Kenyan shillings: M-Pesa only moves KES, the treasurer
 * reconciles against a KES statement and the family budgets are written in it.
 * Members may think and pay in another currency; every gift records what was
 * actually paid plus its value in this base currency at a recorded rate.
 */
export const GIVING_CURRENCY = 'KES';
export const GIVING_CURRENCY_SYMBOL = 'KSh';

/**
 * Currencies a member may choose, in the order the selector lists them.
 * Every one of them has two decimal places, like KES, so amounts are cents in
 * every currency. Whether a currency is actually offered is decided by the
 * server: it must have a treasurer-published rate and, when Stripe is
 * configured, be a presentment currency Stripe supports for the account.
 */
export const CURRENCY_CHOICES = [
  'KES',
  'GBP',
  'USD',
  'EUR',
  'AED',
  'SAR',
  'QAR',
  'CAD',
  'AUD',
  'ZAR',
  'INR',
  'PKR',
  'TZS',
  'UGX',
  'NGN'
] as const;

export const CURRENCY_LABELS: Record<string, string> = {
  KES: 'Kenyan shilling',
  GBP: 'British pound',
  USD: 'US dollar',
  EUR: 'Euro',
  AED: 'UAE dirham',
  SAR: 'Saudi riyal',
  QAR: 'Qatari riyal',
  CAD: 'Canadian dollar',
  AUD: 'Australian dollar',
  ZAR: 'South African rand',
  INR: 'Indian rupee',
  PKR: 'Pakistani rupee',
  TZS: 'Tanzanian shilling',
  UGX: 'Ugandan shilling',
  NGN: 'Nigerian naira'
};

/** Quick-pick gift amounts in whole units of each currency. */
export const QUICK_AMOUNTS: Record<string, readonly number[]> = {
  KES: [1000, 2500, 5000, 10000],
  GBP: [10, 25, 50, 100],
  USD: [10, 25, 50, 100],
  EUR: [10, 25, 50, 100],
  AED: [50, 100, 250, 500],
  SAR: [50, 100, 250, 500],
  QAR: [50, 100, 250, 500],
  CAD: [15, 35, 70, 140],
  AUD: [15, 40, 75, 150],
  ZAR: [200, 500, 1000, 2000],
  INR: [500, 1000, 2500, 5000],
  PKR: [2000, 5000, 10000, 25000],
  TZS: [25000, 50000, 100000, 200000],
  UGX: [50000, 100000, 200000, 500000],
  NGN: [5000, 10000, 25000, 50000]
};

export function quickAmountsFor(currency: string): readonly number[] {
  return QUICK_AMOUNTS[currency] ?? [10, 25, 50, 100];
}

/** KES 100 minimum gift (10,000 cents); one unit (100 cents) in any other currency. */
export const MIN_CONTRIBUTION_MINOR = 10_000;
export const MIN_FOREIGN_CONTRIBUTION_MINOR = 100;
/** 1,000,000 units ceiling per gift (KES 1,000,000, £1,000,000, …), in cents. */
export const MAX_CONTRIBUTION_MINOR = 100_000_000;
export const PAYMENT_REFERENCE_MAX = 80;
export const CONTRIBUTION_NOTE_MAX = 280;
export const DECLINE_REASON_MAX = 280;

/** Quick-pick amounts on the Give page in KES, in cents (KES 1,000 · 2,500 · 5,000 · 10,000). */
export const GIFT_QUICK_AMOUNTS_MINOR = [100_000, 250_000, 500_000, 1_000_000] as const;

export function minContributionMinor(currency: string = GIVING_CURRENCY): number {
  return currency === GIVING_CURRENCY ? MIN_CONTRIBUTION_MINOR : MIN_FOREIGN_CONTRIBUTION_MINOR;
}

/** Formats an amount in any supported currency (two decimal places in every one of them). */
export function formatMoneyIn(minor: number, currency: string = GIVING_CURRENCY, options: { exact?: boolean } = {}) {
  const hasCents = minor % 100 !== 0;
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency,
    minimumFractionDigits: options.exact || hasCents ? 2 : 0,
    maximumFractionDigits: 2
  }).format(minor / 100);
}

export function formatKes(minor: number, options: { exact?: boolean } = {}) {
  return formatMoneyIn(minor, GIVING_CURRENCY, options);
}

/** The amount form schema for a given currency: the minimum and maximum are stated in that currency. */
export function giftAmountSchemaFor(currency: string = GIVING_CURRENCY) {
  const min = minContributionMinor(currency);
  const minLabel = formatMoneyIn(min, currency, { exact: true });
  const maxLabel = formatMoneyIn(MAX_CONTRIBUTION_MINOR, currency);
  return z
    .string()
    .trim()
    .min(1, 'Enter an amount.')
    .refine((value) => Number.isFinite(Number(value)), 'Enter a valid amount.')
    .refine((value) => Number(value) >= min / 100, `Minimum gift is ${minLabel}.`)
    .refine((value) => Number(value) <= MAX_CONTRIBUTION_MINOR / 100, `For a gift over ${maxLabel}, speak to the treasurer.`);
}

/** The KES amount schema, kept for callers that predate multi-currency giving. */
export const giftAmountSchema = giftAmountSchemaFor(GIVING_CURRENCY);

export const paidFormSchema = z.object({
  paymentReference: z
    .string()
    .trim()
    .min(3, 'Enter the M-Pesa code or bank reference from your payment.')
    .max(PAYMENT_REFERENCE_MAX, `Keep the reference under ${PAYMENT_REFERENCE_MAX} characters.`),
  note: z
    .string()
    .trim()
    .max(CONTRIBUTION_NOTE_MAX, `Keep the note under ${CONTRIBUTION_NOTE_MAX} characters.`)
    .transform((value) => (value === '' ? undefined : value))
});

export const declineFormSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(DECLINE_REASON_MAX, `Keep the reason under ${DECLINE_REASON_MAX} characters.`)
    .transform((value) => (value === '' ? undefined : value))
});

export type PaidFormValues = z.output<typeof paidFormSchema>;
export type DeclineFormValues = z.output<typeof declineFormSchema>;
