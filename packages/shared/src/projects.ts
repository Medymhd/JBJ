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
