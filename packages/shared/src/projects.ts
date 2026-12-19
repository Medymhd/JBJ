import { z } from 'zod';

/** Project vocabulary shared by the API and the web app. */

export const PROJECT_STATUSES = ['FUNDRAISING', 'IN_PROGRESS', 'UPCOMING', 'PROPOSED', 'COMPLETED'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  FUNDRAISING: 'Fundraising',
  IN_PROGRESS: 'In progress',
  UPCOMING: 'Upcoming',
  PROPOSED: 'Proposed',
  COMPLETED: 'Completed'
};

export const PROJECT_TITLE_MAX = 120;
export const PROJECT_CATEGORY_MAX = 60;
export const PROJECT_DESCRIPTION_MAX = 1200;
export const PROJECT_PURPOSE_MAX = 1200;
export const PROJECT_UPDATE_TITLE_MAX = 120;
export const PROJECT_UPDATE_BODY_MAX = 1200;

/* ------------------------------ Project proposals ------------------------------ */

export const PROPOSAL_STATUSES = [
  'SUBMITTED',
  'COMMITTEE_APPROVED',
  'BUDGET_DECLINED',
  'TREASURER_APPROVED',
  'PUBLISHED',
  'REJECTED',
  'WITHDRAWN',
  'HELD'
] as const;
export type ProposalStatus = (typeof PROPOSAL_STATUSES)[number];

export const PROPOSAL_STATUS_LABELS: Record<ProposalStatus, string> = {
  SUBMITTED: 'Committee voting',
  COMMITTEE_APPROVED: 'Awaiting treasurer',
  BUDGET_DECLINED: 'Budget declined',
  TREASURER_APPROVED: 'Awaiting publication',
  PUBLISHED: 'Published',
  REJECTED: 'Not approved',
  WITHDRAWN: 'Withdrawn',
  HELD: 'On hold'
};

export const PROPOSAL_TITLE_MAX = 80;
export const PROPOSAL_CATEGORY_MAX = 50;
export const PROPOSAL_SUMMARY_MAX = 200;
export const PROPOSAL_DESCRIPTION_MAX = 4000;
export const PROPOSAL_BUDGET_ITEMS_MAX = 12;
export const PROPOSAL_BUDGET_LABEL_MAX = 80;
export const PROPOSAL_NOTE_MAX = 400;
/** Smallest target a proposal may ask for: KES 1,000 in minor units. */
export const PROPOSAL_TARGET_MIN_MINOR = 100_000;
/** Largest target: KES 1,000,000,000 in minor units. */
export const PROPOSAL_TARGET_MAX_MINOR = 100_000_000_000;

export const proposalBudgetItemSchema = z.object({
  label: z
    .string()
    .trim()
    .min(2, 'Name this budget line.')
    .max(PROPOSAL_BUDGET_LABEL_MAX, `Keep each budget line under ${PROPOSAL_BUDGET_LABEL_MAX} characters.`),
  amountMinor: z
    .number({ message: 'Enter an amount.' })
    .int('Use whole cents.')
    .positive('Each budget line needs an amount above zero.')
});

export const projectProposalSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(4, 'Give the project a short title.')
      .max(PROPOSAL_TITLE_MAX, `Keep the title under ${PROPOSAL_TITLE_MAX} characters.`),
    category: z
      .string()
      .trim()
      .min(2, 'Add a category, such as Water or Education.')
      .max(PROPOSAL_CATEGORY_MAX, `Keep the category under ${PROPOSAL_CATEGORY_MAX} characters.`),
    summary: z
      .string()
      .trim()
      .min(10, 'Write one or two sentences for the project card.')
      .max(PROPOSAL_SUMMARY_MAX, `Keep the summary under ${PROPOSAL_SUMMARY_MAX} characters.`),
    description: z
      .string()
      .trim()
      .min(20, 'Tell the family a little more about the project.')
      .max(PROPOSAL_DESCRIPTION_MAX, `Keep the story under ${PROPOSAL_DESCRIPTION_MAX.toLocaleString('en-US')} characters.`),
    targetMinor: z
      .number({ message: 'Enter a target amount.' })
      .int('Use whole cents.')
      .min(PROPOSAL_TARGET_MIN_MINOR, 'Set a target of at least KES 1,000.')
      .max(PROPOSAL_TARGET_MAX_MINOR, 'That target is larger than the calculator accepts.'),
    budgetItems: z
      .array(proposalBudgetItemSchema)
      .min(1, 'Add at least one budget line.')
      .max(PROPOSAL_BUDGET_ITEMS_MAX, `Keep proposals to ${PROPOSAL_BUDGET_ITEMS_MAX} budget lines or fewer.`)
  })
  .superRefine((value, ctx) => {
    const budget = value.budgetItems.reduce((sum, item) => sum + item.amountMinor, 0);
    if (budget > value.targetMinor) {
      ctx.addIssue({
        code: 'custom',
        path: ['budgetItems'],
        message: 'Budget lines cannot add up to more than the target.'
      });
    }
  });

export type ProjectProposalValues = z.output<typeof projectProposalSchema>;

export const proposalNoteSchema = z
  .string()
  .trim()
  .min(3, 'Write a short note so the family knows why.')
  .max(PROPOSAL_NOTE_MAX, `Keep the note under ${PROPOSAL_NOTE_MAX} characters.`);

export const projectUpdateSchema = z.object({
  kind: z
    .string()
    .trim()
    .min(2, 'Add a short label, such as Progress.')
    .max(40, 'Keep the label under 40 characters.'),
  title: z
    .string()
    .trim()
    .min(3, 'Give the update a short title.')
    .max(PROJECT_UPDATE_TITLE_MAX, `Keep the title under ${PROJECT_UPDATE_TITLE_MAX} characters.`),
  body: z
    .string()
    .trim()
    .min(3, 'Write the update first.')
    .max(PROJECT_UPDATE_BODY_MAX, `Keep updates under ${PROJECT_UPDATE_BODY_MAX.toLocaleString('en-US')} characters.`)
});

export type ProjectUpdateValues = z.output<typeof projectUpdateSchema>;
