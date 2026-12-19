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

export const PAYMENT_METHODS = ['MPESA', 'BANK'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  MPESA: 'M-Pesa',
  BANK: 'Bank transfer'
};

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

/** All concept gifts are accounted in GBP minor units (pence). */
export const GIVING_CURRENCY = 'GBP';
export const GIVING_CURRENCY_SYMBOL = '£';

/** £1 minimum gift, in pence/minor units. */
export const MIN_CONTRIBUTION_MINOR = 100;
/** £100,000 ceiling per manual gift, in pence/minor units. */
export const MAX_CONTRIBUTION_MINOR = 10_000_000;
export const PAYMENT_REFERENCE_MAX = 80;
export const CONTRIBUTION_NOTE_MAX = 280;
export const DECLINE_REASON_MAX = 280;

export const giftAmountSchema = z
  .string()
  .trim()
  .min(1, 'Enter an amount.')
  .refine((value) => Number.isFinite(Number(value)), 'Enter a valid amount.')
  .refine((value) => Number(value) >= MIN_CONTRIBUTION_MINOR / 100, 'Minimum gift is £1.')
  .refine(
    (value) => Number(value) <= MAX_CONTRIBUTION_MINOR / 100,
    `For a gift over £${(MAX_CONTRIBUTION_MINOR / 100).toLocaleString('en-GB')}, speak to the treasurer.`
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
