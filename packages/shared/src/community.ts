import { z } from 'zod';

/** Limits and vocabulary shared by the community feed in the API and the web app. */

export const POST_BODY_MAX = 2000;
export const COMMENT_BODY_MAX = 1000;
export const REPORT_NOTE_MAX = 400;

export const REPORT_REASONS = ['SPAM', 'DISRESPECT', 'PRIVATE_INFO', 'OTHER'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  SPAM: 'Spam or advertising',
  DISRESPECT: 'Disrespectful or hurtful',
  PRIVATE_INFO: 'Shares private family information',
  OTHER: 'Something else'
};

export const postBodySchema = z
  .string()
  .trim()
  .min(1, 'Write something first.')
  .max(POST_BODY_MAX, `Keep posts under ${POST_BODY_MAX.toLocaleString('en-US')} characters.`);

export const commentBodySchema = z
  .string()
  .trim()
  .min(1, 'Write a comment first.')
  .max(COMMENT_BODY_MAX, `Keep comments under ${COMMENT_BODY_MAX.toLocaleString('en-US')} characters.`);

export const reportSchema = z.object({
  reason: z.enum(REPORT_REASONS, { message: 'Choose a reason for the report.' }),
  note: z
    .string()
    .trim()
    .max(REPORT_NOTE_MAX, `Keep the note under ${REPORT_NOTE_MAX} characters.`)
    .transform((value) => (value === '' ? undefined : value))
});

export type ReportValues = z.output<typeof reportSchema>;
