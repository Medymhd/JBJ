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

/** All gifts are accounted in Kenyan shillings, the currency M-Pesa moves and the family budgets in. */
export const GIVING_CURRENCY = 'KES';
export const GIVING_CURRENCY_SYMBOL = 'KSh';

/** KES 100 minimum gift, in cents. */
export const MIN_CONTRIBUTION_MINOR = 10_000;
/** KES 1,000,000 ceiling per gift, in cents. */
export const MAX_CONTRIBUTION_MINOR = 100_000_000;
export const PAYMENT_REFERENCE_MAX = 80;
export const CONTRIBUTION_NOTE_MAX = 280;
export const DECLINE_REASON_MAX = 280;

/** Quick-pick amounts on the Give page, in cents (KES 1,000 · 2,500 · 5,000 · 10,000). */
export const GIFT_QUICK_AMOUNTS_MINOR = [100_000, 250_000, 500_000, 1_000_000] as const;

export function formatKes(minor: number, options: { exact?: boolean } = {}) {
  const hasCents = minor % 100 !== 0;
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: GIVING_CURRENCY,
    minimumFractionDigits: options.exact || hasCents ? 2 : 0,
    maximumFractionDigits: 2
  }).format(minor / 100);
}

export const giftAmountSchema = z
  .string()
  .trim()
  .min(1, 'Enter an amount.')
  .refine((value) => Number.isFinite(Number(value)), 'Enter a valid amount.')
  .refine((value) => Number(value) >= MIN_CONTRIBUTION_MINOR / 100, 'Minimum gift is KES 100.')
  .refine(
    (value) => Number(value) <= MAX_CONTRIBUTION_MINOR / 100,
    'For a gift over KES 1,000,000, speak to the treasurer.'
  );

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
