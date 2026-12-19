import { z } from 'zod';

/** Limits and vocabulary shared by the community feed in the API and the web app. */

export const POST_BODY_MAX = 2000;
export const COMMENT_BODY_MAX = 1000;
export const REPORT_NOTE_MAX = 400;

/** How many notices may sit pinned at the top of the feed at once. */
export const PINNED_NOTICE_LIMIT = 3;

/* ------------------------------- reactions ------------------------------- */

export const REACTION_TYPES = ['DUA', 'MASHALLAH', 'JAZAKALLAH', 'CONGRATULATE'] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

export const REACTION_LABELS: Record<ReactionType, string> = {
  DUA: 'Du‘a',
  MASHALLAH: 'Mashallah',
  JAZAKALLAH: 'JazakAllah khair',
  CONGRATULATE: 'Congratulate'
};

/** How the reaction reads in a sentence, e.g. “Fatma made du‘a”. */
export const REACTION_SENTENCES: Record<ReactionType, string> = {
  DUA: 'made du‘a',
  MASHALLAH: 'said Mashallah',
  JAZAKALLAH: 'said JazakAllah khair',
  CONGRATULATE: 'sent congratulations'
};

/* ---------------------------------- polls --------------------------------- */

export const POLL_OPTION_MIN = 2;
export const POLL_OPTION_MAX = 6;
export const POLL_OPTION_LABEL_MAX = 120;
export const POLL_MIN_SELECTIONS = 2;

export const POLL_DURATION_DAYS = [1, 3, 7, 14] as const;
export type PollDurationDays = (typeof POLL_DURATION_DAYS)[number];
export const POLL_DEFAULT_DURATION_DAYS: PollDurationDays = 7;

export const POLL_DURATION_LABELS: Record<PollDurationDays, string> = {
  1: '1 day',
  3: '3 days',
  7: '1 week',
  14: '2 weeks'
};

export const pollOptionLabelSchema = z
  .string()
  .trim()
  .min(1, 'Write an option or remove the empty one.')
  .max(POLL_OPTION_LABEL_MAX, `Keep each option under ${POLL_OPTION_LABEL_MAX} characters.`);

/**
 * A poll attached to a POLL post. `maxSelections` is only meaningful when
 * `allowMultiple` is true and must not exceed the number of options.
 */
export const pollSchema = z
  .object({
    options: z
      .array(pollOptionLabelSchema)
      .min(POLL_OPTION_MIN, 'Add at least two options.')
      .max(POLL_OPTION_MAX, `Keep polls to ${POLL_OPTION_MAX} options or fewer.`)
      .refine((options) => new Set(options.map((option) => option.toLocaleLowerCase())).size === options.length, {
        message: 'Each option needs its own wording.'
      }),
    allowMultiple: z.boolean(),
    maxSelections: z
      .number()
      .int('Choose a whole number.')
      .min(POLL_MIN_SELECTIONS, `Allow at least ${POLL_MIN_SELECTIONS} choices.`)
      .max(POLL_OPTION_MAX, `Allow at most ${POLL_OPTION_MAX} choices.`)
      .nullable(),
    durationDays: z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(14)], {
      message: 'Choose 1 day, 3 days, 1 week or 2 weeks.'
    })
  })
  .superRefine((value, ctx) => {
    if (!value.allowMultiple && value.maxSelections !== null) {
      ctx.addIssue({ code: 'custom', path: ['maxSelections'], message: 'Turn on multiple answers before setting a limit.' });
    }
    if (value.allowMultiple && value.maxSelections !== null && value.maxSelections > value.options.length) {
      ctx.addIssue({ code: 'custom', path: ['maxSelections'], message: 'The limit cannot be more than the number of options.' });
    }
  });

export type PollValues = z.output<typeof pollSchema>;

export const pollVoteSchema = z.object({
  optionIds: z.array(z.string().min(1)).min(1, 'Choose an option first.').max(POLL_OPTION_MAX)
});

/* -------------------------------- post draft ------------------------------- */

export const POST_KINDS = ['NOTE', 'ANNOUNCEMENT', 'POLL', 'RECOMMENDATION'] as const;

export const postBodySchema = z
  .string()
  .trim()
  .min(1, 'Write something first.')
  .max(POST_BODY_MAX, `Keep posts under ${POST_BODY_MAX.toLocaleString('en-US')} characters.`);

export const createPostSchema = z
  .object({
    body: postBodySchema,
    kind: z.enum(POST_KINDS),
    poll: pollSchema.nullish()
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'POLL' && !value.poll) {
      ctx.addIssue({ code: 'custom', path: ['poll'], message: 'Add at least two poll options.' });
    }
    if (value.kind !== 'POLL' && value.poll) {
      ctx.addIssue({ code: 'custom', path: ['poll'], message: 'Only a poll post can carry poll options.' });
    }
  });

/* --------------------------------- reports -------------------------------- */

export const REPORT_REASONS = ['SPAM', 'DISRESPECT', 'PRIVATE_INFO', 'OTHER'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  SPAM: 'Spam or advertising',
  DISRESPECT: 'Disrespectful or hurtful',
  PRIVATE_INFO: 'Shares private family information',
  OTHER: 'Something else'
};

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
