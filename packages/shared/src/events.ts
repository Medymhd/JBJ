import { z } from 'zod';

/** Events, RSVPs and the calendar vocabulary shared by API and web. */

export const EVENT_STATUSES = ['PROPOSED', 'PUBLISHED', 'CANCELLED'] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  PROPOSED: 'Proposed',
  PUBLISHED: 'Published',
  CANCELLED: 'Cancelled'
};

export const RSVP_STATUSES = ['ATTENDING', 'MAYBE', 'UNABLE'] as const;
export type RsvpStatus = (typeof RSVP_STATUSES)[number];

export const RSVP_LABELS: Record<RsvpStatus, string> = {
  ATTENDING: 'Going',
  MAYBE: 'Maybe',
  UNABLE: "Can't make it"
};

export const EVENT_TITLE_MAX = 120;
export const EVENT_DESCRIPTION_MAX = 600;
export const EVENT_VENUE_MAX = 160;
export const EVENT_TAG_MAX = 40;
export const MAX_EVENT_CAPACITY = 10_000;

/** Any active member can suggest an event; committee and super admins publish theirs at once. */
export const eventSuggestionSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'Give the event a short title.')
    .max(EVENT_TITLE_MAX, `Keep the title under ${EVENT_TITLE_MAX} characters.`),
  venue: z
    .string()
    .trim()
    .min(2, 'Where is it?')
    .max(EVENT_VENUE_MAX, `Keep the venue under ${EVENT_VENUE_MAX} characters.`),
  tag: z
    .string()
    .trim()
    .min(2, 'Choose a short label for the calendar.')
    .max(EVENT_TAG_MAX, `Keep the label under ${EVENT_TAG_MAX} characters.`),
  startsAt: z.string().trim().min(1, 'Choose a date and time.'),
  allDay: z.boolean(),
  description: z
    .string()
    .trim()
    .max(EVENT_DESCRIPTION_MAX, `Keep the description under ${EVENT_DESCRIPTION_MAX} characters.`)
    .transform((value) => (value === '' ? undefined : value)),
  capacity: z
    .string()
    .trim()
    .transform((value) => (value === '' ? undefined : value))
    .refine((value) => value === undefined || /^\d+$/.test(value), 'Enter a whole number for places.')
});

export type EventSuggestionValues = z.output<typeof eventSuggestionSchema>;
