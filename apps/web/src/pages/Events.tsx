import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Moon,
  Pin,
  Plus,
  Sparkles,
  Users
} from 'lucide-react';
import {
  EVENT_STATUS_LABELS,
  RSVP_LABELS,
  RSVP_STATUSES,
  apiErrorMessage,
  eventSuggestionSchema,
  type RsvpStatus
} from '@jbj/shared';
import { Dialog, DialogContent, Field, FormAlert, Input, Select, Spinner, Textarea } from '@jbj/ui';
import { Button, Card, CardHead, PageHead, Pill, cn } from '../components/ui';
import { api, unwrap } from '../lib/api';
import { useAuth } from '../lib/auth';
import {
  eventTile,
  formatEventTime,
  formatEventWhen,
  nairobiDayKey,
  nairobiTodayKey
} from '../lib/format';
import { HIJRI_MONTHS, HIJRI_NOTE, toHijri } from '../lib/hijri';
import { greetingForDay, occasionsForDay, occasionsOnHijri, seasonalReminders } from '../lib/islamic';
import type { FamilyEvent } from '../lib/types';

const GREG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const TAGS = ['Family gathering', 'Religious', 'Holy day', 'Committee', 'Youth', 'Charity', 'Community'];

const RSVP_SHORT: Record<RsvpStatus, string> = {
  ATTENDING: 'Going',
  MAYBE: 'Maybe',
  UNABLE: "Can't go"
};

const EVENTS_KEY = ['events'] as const;

const pad = (n: number) => String(n).padStart(2, '0');

interface CalCell {
  key: string;
  date: Date;
  greg: number;
  hijri: number;
  hijriMonth: string;
  hijriMonthNumber: number;
  hijriYear: number;
  muted: boolean;
  isToday: boolean;
}

function buildMonth(year: number, month: number, todayKey: string) {
  const first = new Date(year, month, 1, 12);
  const offset = (first.getDay() + 6) % 7; // Monday-first
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const rows = Math.ceil((offset + daysInMonth) / 7);
  const cells: CalCell[] = [];

  for (let i = 0; i < rows * 7; i += 1) {
    const date = new Date(year, month, i - offset + 1, 12);
    const y = date.getFullYear();
    const m = date.getMonth();
    const d = date.getDate();
    const key = `${y}-${pad(m + 1)}-${pad(d)}`;
    const h = toHijri(date);
    cells.push({
      key,
      date,
      greg: d,
      hijri: h.day,
      hijriMonth: h.monthName,
      hijriMonthNumber: h.month,
      hijriYear: h.year,
      muted: m !== month,
      isToday: key === todayKey
    });
  }

  const mid = toHijri(new Date(year, month, 15, 12));
  return { cells, rows, hijriName: mid.monthName, hijriYear: mid.year };
}

function nairobiYearMonth() {
  const parts = nairobiTodayKey().split('-').map(Number);
  const year = parts[0] ?? new Date().getFullYear();
  const month = (parts[1] ?? new Date().getMonth() + 1) - 1;
  return { year, month };
}

function countFor(event: FamilyEvent, status: RsvpStatus) {
  if (status === 'ATTENDING') return event.attending;
  if (status === 'MAYBE') return event.maybe;
  return event.unable;
}

/* ------------------------------ calendar file ------------------------------ */

function icsText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

function icsStamp(iso: string) {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/** Builds a standard .ics file in the browser so "Add to my calendar" works without another API. */
function downloadIcs(event: FamilyEvent) {
  const startDay = nairobiDayKey(event.startsAt).replace(/-/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Jamnagar Baloch Jammat//Family Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@jbj`,
    `DTSTAMP:${icsStamp(new Date().toISOString())}`,
    event.allDay ? `DTSTART;VALUE=DATE:${startDay}` : `DTSTART:${icsStamp(event.startsAt)}`
  ];
  if (event.allDay) {
    if (event.endsAt) {
      const endDay = nairobiDayKey(event.endsAt).replace(/-/g, '');
      if (endDay !== startDay) lines.push(`DTEND;VALUE=DATE:${endDay}`);
    }
  } else if (event.endsAt) {
    lines.push(`DTEND:${icsStamp(event.endsAt)}`);
  } else {
    lines.push('DURATION:PT2H');
  }
  lines.push(`SUMMARY:${icsText(event.title)}`, `LOCATION:${icsText(event.venue)}`);
  if (event.description) lines.push(`DESCRIPTION:${icsText(event.description)}`);
  lines.push('END:VEVENT', 'END:VCALENDAR');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${event.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'jbj-event'}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/* ------------------------------ suggest dialog ------------------------------ */

function SuggestEventDialog({
  open,
  prefillDate,
  directPublish,
  onClose,
  onCreated
}: {
  open: boolean;
  prefillDate: string | null;
  directPublish: boolean;
  onClose: () => void;
  onCreated: (event: FamilyEvent) => void;
}) {
  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [tag, setTag] = useState(TAGS[0]!);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [capacity, setCapacity] = useState('');
  const [description, setDescription] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setVenue('');
    setTag(TAGS[0]!);
    setDate(prefillDate ?? '');
    setTime('');
    setAllDay(false);
    setCapacity('');
    setDescription('');
    setFieldErrors({});
    setFormError(null);
  }, [open, prefillDate]);

  const create = useMutation({
    mutationFn: async (body: {
      title: string;
      venue: string;
      tag: string;
      startsAt: string;
      allDay: boolean;
      description?: string;
      capacity?: number;
    }): Promise<FamilyEvent> => unwrap(await api.POST('/api/events', { body })),
    onSuccess: (created) => {
      setFieldErrors({});
      setFormError(null);
      onCreated(created);
    },
    onError: (error) => {
      setFormError(apiErrorMessage(error, 'We could not save the event. Try again in a moment.'));
    }
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    let startsAt = '';
    if (date) {
      if (allDay) startsAt = `${date}T00:00:00+03:00`;
      else if (time) startsAt = `${date}T${time}:00+03:00`;
    }
    const parsed = eventSuggestionSchema.safeParse({ title, venue, tag, startsAt, allDay, description, capacity });
    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!errors[key]) errors[key] = issue.message;
      }
      if (!date) errors.startsAt = 'Choose a date.';
      else if (!allDay && !time) errors.startsAt = 'Choose a start time.';
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    const places = parsed.data.capacity !== undefined ? Number(parsed.data.capacity) : undefined;
    create.mutate({
      title: parsed.data.title,
      venue: parsed.data.venue,
      tag: parsed.data.tag,
      startsAt: parsed.data.startsAt,
      allDay: parsed.data.allDay,
      ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
      ...(places !== undefined ? { capacity: places } : {})
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (create.isPending && !next) return;
        if (!next) onClose();
      }}
    >
      <DialogContent
        title={directPublish ? 'Add a family event' : 'Suggest a family event'}
        description={
          directPublish
            ? 'Published events appear on every member’s calendar and notify the Jammat.'
            : 'The committee reviews suggestions before they appear on the family calendar.'
        }
      >
        <form className="grid gap-3" onSubmit={submit} noValidate>
          <Field label="Title" htmlFor="event-title" error={fieldErrors.title}>
            <Input
              id="event-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Community iftar"
              maxLength={120}
              invalid={Boolean(fieldErrors.title)}
            />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Venue" htmlFor="event-venue" error={fieldErrors.venue}>
              <Input
                id="event-venue"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="Jamnagar House Masjid"
                maxLength={160}
                invalid={Boolean(fieldErrors.venue)}
              />
            </Field>
            <Field label="Label" htmlFor="event-tag" error={fieldErrors.tag}>
              <Select id="event-tag" value={tag} onChange={(e) => setTag(e.target.value)}>
                {TAGS.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date" htmlFor="event-date" error={fieldErrors.startsAt}>
              <Input
                id="event-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                invalid={Boolean(fieldErrors.startsAt)}
              />
            </Field>
            <Field label="Start time (EAT)" htmlFor="event-time" optional>
              <Input
                id="event-time"
                type="time"
                value={allDay ? '' : time}
                onChange={(e) => setTime(e.target.value)}
                disabled={allDay}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-semibold text-jbj-charcoal">
              <input
                type="checkbox"
                checked={allDay}
                onChange={(e) => setAllDay(e.target.checked)}
                className="h-4 w-4 cursor-pointer accent-[#174c3c]"
              />
              All-day event
            </label>
            <Field label="Places" htmlFor="event-capacity" error={fieldErrors.capacity} className="w-[132px]">
              <Input
                id="event-capacity"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                inputMode="numeric"
                placeholder="No limit"
                invalid={Boolean(fieldErrors.capacity)}
              />
            </Field>
          </div>

          <Field label="Description" htmlFor="event-description" error={fieldErrors.description} optional>
            <Textarea
              id="event-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What should members know?"
              maxLength={600}
              invalid={Boolean(fieldErrors.description)}
            />
          </Field>

          {formError ? <FormAlert>{formError}</FormAlert> : null}

          <div className="mt-1 flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={onClose} disabled={create.isPending}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={create.isPending}>
              {create.isPending ? <Spinner /> : null}
              {directPublish ? 'Publish event' : 'Submit suggestion'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ event dialog ------------------------------ */

function EventDetailDialog({
  event,
  onClose,
  onRsvp,
  rsvpPending,
  rsvpError,
  onReview,
  reviewPending,
  reviewError
}: {
  event: FamilyEvent | null;
  onClose: () => void;
  onRsvp: (id: string, status: RsvpStatus) => void;
  rsvpPending: boolean;
  rsvpError: string | null;
  onReview: (id: string, action: 'publish' | 'cancel') => void;
  reviewPending: boolean;
  reviewError: string | null;
}) {
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setConfirmCancel(false);
    setCopiedLink(false);
  }, [event?.id]);

  const copyEventLink = async () => {
    if (!event) return;
    const url = `${window.location.origin}/events?event=${event.id}&date=${nairobiDayKey(event.startsAt)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Clipboard can be unavailable (permissions or an insecure context); the URL is still in the address bar when opened from a link.
    }
  };

  const statusPill =
    event && event.status !== 'PUBLISHED' ? (
      <Pill tone={event.status === 'PROPOSED' ? 'gold' : 'terracotta'}>{EVENT_STATUS_LABELS[event.status]}</Pill>
    ) : null;

  return (
    <Dialog
      open={event !== null}
      onOpenChange={(next) => {
        if ((rsvpPending || reviewPending) && !next) return;
        if (!next) onClose();
      }}
    >
      {event ? (
        <DialogContent
          title={event.title}
          description={`${formatEventWhen(event.startsAt, event.allDay)} · ${event.venue}`}
          className="max-w-[500px]"
        >
          <div className="grid gap-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Pill tone="gold">{event.tag}</Pill>
              {statusPill}
              {event.status === 'PROPOSED' && event.createdByName ? (
                <span className="text-[11.5px] text-jbj-muted">Suggested by {event.createdByName}</span>
              ) : null}
              <button
                type="button"
                onClick={() => void copyEventLink()}
                className="ml-auto inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-jbj-charcoal/10 bg-jbj-surface px-3.5 text-[11.5px] font-bold text-jbj-emerald transition hover:bg-jbj-soft"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" strokeWidth={2.2} /> : <Copy className="h-3.5 w-3.5" strokeWidth={1.8} />}
                {copiedLink ? 'Link copied' : 'Copy link'}
              </button>
            </div>

            {event.description ? (
              <p className="text-[13px] leading-relaxed break-words whitespace-pre-wrap text-[#3d3f37]">{event.description}</p>
            ) : (
              <p className="text-[12.5px] leading-relaxed text-jbj-muted">No extra details were shared for this event.</p>
            )}

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2">
                <div className="text-[10px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">When</div>
                <div className="mt-0.5 text-[12.5px] font-semibold">{formatEventWhen(event.startsAt, event.allDay)}</div>
                <div className="mt-0.5 text-[11px] text-jbj-muted">East Africa Time</div>
              </div>
              <div className="rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2">
                <div className="text-[10px] font-extrabold tracking-[0.12em] text-jbj-bronze uppercase">Where</div>
                <div className="mt-0.5 text-[12.5px] font-semibold break-words">{event.venue}</div>
                <div className="mt-0.5 text-[11px] text-jbj-muted">
                  {event.capacity != null ? `${event.capacity} places` : 'No place limit'}
                </div>
              </div>
            </div>

            {event.status === 'PUBLISHED' ? (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold tracking-[0.14em] text-jbj-bronze uppercase">Will you be there?</span>
                  <span className="flex items-center gap-1 text-[11px] text-jbj-muted">
                    <Users className="h-3 w-3 text-jbj-emerald" strokeWidth={1.7} /> {event.attending} going
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {RSVP_STATUSES.map((status) => {
                    const selected = event.myRsvp === status;
                    return (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={selected}
                        disabled={rsvpPending}
                        onClick={() => onRsvp(event.id, status)}
                        className={cn(
                          'flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-2 py-2 text-[11.5px] font-bold transition disabled:cursor-not-allowed disabled:opacity-60',
                          selected
                            ? 'border-jbj-emerald bg-jbj-emerald text-jbj-ivory'
                            : 'border-jbj-charcoal/12 bg-jbj-soft text-jbj-charcoal hover:border-jbj-bronze/45'
                        )}
                      >
                        <span>{RSVP_LABELS[status]}</span>
                        <span className={cn('text-[10.5px] font-extrabold tabular-nums', selected ? 'text-jbj-ivory/70' : 'text-jbj-muted')}>
                          {countFor(event, status)}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {rsvpError ? (
                  <div className="mt-2">
                    <FormAlert>{rsvpError}</FormAlert>
                  </div>
                ) : null}
              </div>
            ) : event.status === 'PROPOSED' ? (
              <p className="rounded-xl border border-jbj-gold/30 bg-jbj-gold/10 px-3.5 py-2.5 text-[12px] leading-relaxed text-[#6b5a3f]">
                This event is waiting for the committee to review it. RSVPs open once it is published.
              </p>
            ) : (
              <p className="rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3.5 py-2.5 text-[12px] leading-relaxed text-jbj-muted">
                This event was cancelled. RSVPs are closed.
              </p>
            )}

            {reviewError ? <FormAlert>{reviewError}</FormAlert> : null}

            {confirmCancel ? (
              <div className="rounded-xl border border-jbj-terracotta/30 bg-jbj-terracotta/8 px-3.5 py-3">
                <p className="text-[12.5px] leading-relaxed font-semibold text-jbj-terracotta">
                  Cancel “{event.title}”?
                  {event.status === 'PUBLISHED'
                    ? ' Members who replied will be notified.'
                    : ' It will leave the calendar.'}
                </p>
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setConfirmCancel(false)} disabled={reviewPending}>
                    Keep event
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    className="bg-jbj-terracotta shadow-none hover:bg-[#a3402a]"
                    onClick={() => onReview(event.id, 'cancel')}
                    disabled={reviewPending}
                  >
                    {reviewPending ? <Spinner /> : null} Yes, cancel event
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-jbj-charcoal/8 pt-3">
              <div>
                {event.status === 'PUBLISHED' ? (
                  <Button variant="secondary" size="sm" onClick={() => downloadIcs(event)}>
                    <CalendarPlus className="h-3 w-3" strokeWidth={1.7} /> Add to my calendar
                  </Button>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {event.canManage && event.status === 'PROPOSED' ? (
                  <Button variant="primary" size="sm" onClick={() => onReview(event.id, 'publish')} disabled={reviewPending}>
                    {reviewPending ? <Spinner /> : <Check className="h-3 w-3" strokeWidth={2} />} Publish event
                  </Button>
                ) : null}
                {event.status !== 'CANCELLED' && !confirmCancel && (event.canManage || event.mine) ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="border-jbj-terracotta/30 text-jbj-terracotta hover:bg-jbj-terracotta/5"
                    onClick={() => setConfirmCancel(true)}
                    disabled={reviewPending}
                  >
                    Cancel event
                  </Button>
                ) : null}
                <Button variant="ghost" size="sm" onClick={onClose} disabled={rsvpPending || reviewPending}>
                  Close
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/* ---------------------------------- page ---------------------------------- */

type Notice = { tone: 'success' | 'error'; text: string };

function AgendaRow({ event, onOpen }: { event: FamilyEvent; onOpen: (event: FamilyEvent) => void }) {
  const tile = eventTile(event.startsAt);
  const cancelled = event.status === 'CANCELLED';
  return (
    <button
      type="button"
      onClick={() => onOpen(event)}
      className="flex w-full cursor-pointer items-center gap-3 rounded-[20px] border border-jbj-charcoal/8 bg-jbj-surface p-3.5 text-left shadow-card transition hover:border-jbj-bronze/35 hover:bg-jbj-soft/50 focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none sm:p-4"
    >
      <span
        className={cn(
          'flex w-14 shrink-0 flex-col items-center justify-center rounded-[14px] py-1.5',
          cancelled ? 'bg-jbj-soft text-jbj-muted' : 'bg-jbj-emerald text-jbj-ivory'
        )}
      >
        <span className={cn('text-[9px] font-extrabold tracking-[0.12em] uppercase', cancelled ? 'text-jbj-muted' : 'text-jbj-sand')}>
          {tile.weekday}
        </span>
        <b className="font-display text-[25px] leading-none font-semibold">{tile.day}</b>
        <span className={cn('text-[9px] font-extrabold tracking-[0.12em] uppercase', cancelled ? 'text-jbj-muted' : 'text-jbj-sand')}>
          {tile.month}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5">
          <Pill tone={cancelled ? 'plain' : 'gold'}>{event.tag}</Pill>
          {event.status === 'PROPOSED' ? <Pill tone="gold">Proposed</Pill> : null}
          {cancelled ? <Pill tone="terracotta">Cancelled</Pill> : null}
          {event.myRsvp ? (
            <Pill tone={event.myRsvp === 'ATTENDING' ? 'green' : event.myRsvp === 'MAYBE' ? 'gold' : 'plain'}>
              {RSVP_LABELS[event.myRsvp]}
            </Pill>
          ) : null}
        </span>
        <span
          className={cn(
            'mt-1 block font-display text-[22px] leading-tight font-semibold break-words text-jbj-charcoal',
            cancelled && 'text-jbj-muted line-through'
          )}
        >
          {event.title}
        </span>
        <span className="mt-0.5 block text-[12px] leading-relaxed text-jbj-muted">
          {formatEventWhen(event.startsAt, event.allDay)} · {event.venue}
        </span>
        {event.status === 'PUBLISHED' ? (
          <span className="mt-1 block text-[11.5px] text-jbj-muted">
            {event.attending} going
            {event.capacity ? ` · ${event.capacity} places` : ''}
            {event.myRsvp ? '' : ' · tap to RSVP'}
          </span>
        ) : null}
      </span>
      <ArrowRight className="hidden h-4 w-4 shrink-0 text-jbj-bronze sm:block" strokeWidth={1.8} />
    </button>
  );
}

function EventAgendaList({
  events,
  todayKey,
  onOpen
}: {
  events: FamilyEvent[];
  todayKey: string;
  onOpen: (event: FamilyEvent) => void;
}) {
  const byStart = (a: FamilyEvent, b: FamilyEvent) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
  const upcoming = events
    .filter((event) => event.status === 'PUBLISHED' && nairobiDayKey(event.startsAt) >= todayKey)
    .sort(byStart);
  const proposed = events.filter((event) => event.status === 'PROPOSED').sort(byStart);
  const earlier = events
    .filter((event) => event.status === 'CANCELLED' || (event.status === 'PUBLISHED' && nairobiDayKey(event.startsAt) < todayKey))
    .sort((a, b) => byStart(b, a));

  if (upcoming.length === 0 && proposed.length === 0 && earlier.length === 0) {
    return (
      <div className="rounded-[22px] border border-dashed border-jbj-bronze/40 bg-jbj-surface/60 px-6 py-11 text-center">
        <div className="font-display text-[22px] font-semibold">Nothing on the calendar yet</div>
        <p className="mx-auto mt-1 max-w-[340px] text-[12.5px] leading-relaxed text-jbj-muted">
          Suggest a gathering and the committee will review it. Islamic dates still appear in the Calendar view.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <section aria-label="Upcoming gatherings">
        <div className="mb-2 flex items-baseline justify-between px-1">
          <h2 className="font-display text-[22px] leading-none font-semibold">Upcoming</h2>
          <span className="text-[11.5px] text-jbj-muted">{upcoming.length} gathering{upcoming.length === 1 ? '' : 's'}</span>
        </div>
        {upcoming.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-jbj-bronze/35 bg-jbj-surface/60 px-4 py-4 text-[12.5px] leading-relaxed text-jbj-muted">
            No upcoming gatherings are published yet. Suggest one and the committee will review it.
          </p>
        ) : (
          <div className="grid gap-2.5">
            {upcoming.map((event) => (
              <AgendaRow key={event.id} event={event} onOpen={onOpen} />
            ))}
          </div>
        )}
      </section>

      {proposed.length > 0 ? (
        <section aria-label="Proposals waiting for the committee">
          <div className="mb-2 flex items-baseline justify-between px-1">
            <h2 className="font-display text-[20px] leading-none font-semibold">Waiting for the committee</h2>
            <span className="text-[11.5px] text-jbj-muted">{proposed.length}</span>
          </div>
          <div className="grid gap-2.5">
            {proposed.map((event) => (
              <AgendaRow key={event.id} event={event} onOpen={onOpen} />
            ))}
          </div>
        </section>
      ) : null}

      {earlier.length > 0 ? (
        <details className="rounded-[20px] border border-jbj-charcoal/8 bg-jbj-surface/70 px-4 py-3">
          <summary className="cursor-pointer text-[12.5px] font-bold text-jbj-emerald">
            Past &amp; cancelled ({earlier.length})
          </summary>
          <div className="mt-3 grid gap-2.5">
            {earlier.map((event) => (
              <AgendaRow key={event.id} event={event} onOpen={onOpen} />
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

export default function Events() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const todayKey = useMemo(() => nairobiTodayKey(), []);
  const paramDate = searchParams.get('date');
  const paramEvent = searchParams.get('event');
  const isValidDayKey = (value: string | null): value is string =>
    Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)));
  // A shared link (/events?event=…&date=YYYY-MM-DD) opens on that day and gathering.
  const initialDay = isValidDayKey(paramDate) ? paramDate : todayKey;
  const [view, setView] = useState(() => {
    const parts = initialDay.split('-').map(Number);
    return { year: parts[0] ?? new Date().getFullYear(), month: (parts[1] ?? 1) - 1 };
  });
  const [dir, setDir] = useState<'forward' | 'back'>('forward');
  const [selectedKey, setSelectedKey] = useState<string | null>(initialDay);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [prefillDate, setPrefillDate] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(paramEvent);
  const paramView = searchParams.get('view');
  const [eventView, setEventView] = useState<'calendar' | 'list'>(() => {
    if (paramView === 'list' || paramView === 'calendar') return paramView;
    // Just like a phone's calendar: the agenda list is the comfortable default on small screens.
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 899px)').matches ? 'list' : 'calendar';
  });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [rsvpError, setRsvpError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const directPublish = user?.role === 'COMMITTEE' || user?.role === 'SUPER_ADMIN';

  const eventsQuery = useQuery({
    queryKey: EVENTS_KEY,
    queryFn: async (): Promise<FamilyEvent[]> => (await unwrap(await api.GET('/api/events'))).events
  });
  const events = useMemo(() => eventsQuery.data ?? [], [eventsQuery.data]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, FamilyEvent[]>();
    for (const event of events) {
      const key = nairobiDayKey(event.startsAt);
      const list = map.get(key);
      if (list) list.push(event);
      else map.set(key, [event]);
    }
    return map;
  }, [events]);

  const month = useMemo(() => buildMonth(view.year, view.month, todayKey), [view, todayKey]);
  const selectedCell = selectedKey ? month.cells.find((c) => c.key === selectedKey && !c.muted) : undefined;
  const selectedEvents = selectedCell ? (eventsByDay.get(selectedCell.key) ?? []) : [];
  const selectedOccasions = useMemo(() => (selectedKey ? occasionsForDay(selectedKey) : []), [selectedKey]);
  const todayGreeting = useMemo(() => greetingForDay(todayKey), [todayKey]);
  const reminders = useMemo(() => seasonalReminders(todayKey), [todayKey]);

  const nextEvent = useMemo(() => {
    return (
      events
        .filter((e) => e.status === 'PUBLISHED' && nairobiDayKey(e.startsAt) >= todayKey)
        .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())[0] ?? null
    );
  }, [events, todayKey]);

  const detailEvent = detailId ? (events.find((e) => e.id === detailId) ?? null) : null;
  const viewKey = `${view.year}-${view.month}`;

  // Keep the meaningful calendar state in the URL so a day or gathering can be shared.
  const updateUrl = (patch: { date?: string | null; event?: string | null; view?: string | null }) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true }
    );
  };

  const shiftMonth = (delta: number) => {
    setDir(delta > 0 ? 'forward' : 'back');
    setSelectedKey(null);
    setDetailId(null);
    updateUrl({ date: null, event: null });
    setView((v) => {
      const d = new Date(v.year, v.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const jumpToDay = (dayKey: string, eventId: string | null = null) => {
    const parts = dayKey.split('-').map(Number);
    const year = parts[0] ?? view.year;
    const monthIndex = (parts[1] ?? view.month + 1) - 1;
    setDir('forward');
    setSelectedKey(dayKey);
    setView({ year, month: monthIndex });
    updateUrl({ date: dayKey, event: eventId });
  };

  // Follow a shared ?event=… link even when Events is already open.
  useEffect(() => {
    if (!paramEvent || paramEvent === detailId) return;
    const target = events.find((e) => e.id === paramEvent);
    if (!target) return;
    jumpToDay(nairobiDayKey(target.startsAt), target.id);
    setDetailId(target.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramEvent, events]);

  const openSuggest = (date: string | null) => {
    setPrefillDate(date);
    setSuggestOpen(true);
  };

  const handleCreated = (created: FamilyEvent) => {
    setSuggestOpen(false);
    queryClient.setQueryData<FamilyEvent[]>(EVENTS_KEY, (old) => {
      const next = [...(old ?? []).filter((e) => e.id !== created.id), created];
      return next.sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
    });
    void queryClient.invalidateQueries({ queryKey: EVENTS_KEY });
    jumpToDay(nairobiDayKey(created.startsAt));
    setNotice({
      tone: 'success',
      text:
        created.status === 'PUBLISHED'
          ? `“${created.title}” is on the family calendar. Members have been notified.`
          : `“${created.title}” was sent to the committee for review. You will be notified when it is published.`
    });
  };

  const rsvp = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: RsvpStatus }): Promise<FamilyEvent> =>
      unwrap(await api.POST('/api/events/{id}/rsvp', { params: { path: { id } }, body: { status } })),
    onMutate: () => setRsvpError(null),
    onSuccess: (updated) => {
      queryClient.setQueryData<FamilyEvent[]>(EVENTS_KEY, (old) => old?.map((e) => (e.id === updated.id ? updated : e)));
    },
    onError: (error) => {
      setRsvpError(apiErrorMessage(error, 'Your RSVP could not be saved. Try again in a moment.'));
    }
  });

  const review = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'publish' | 'cancel' }): Promise<FamilyEvent> =>
      action === 'publish'
        ? unwrap(await api.POST('/api/events/{id}/publish', { params: { path: { id } } }))
        : unwrap(await api.POST('/api/events/{id}/cancel', { params: { path: { id } } })),
    onMutate: () => setActionError(null),
    onSuccess: (updated, vars) => {
      queryClient.setQueryData<FamilyEvent[]>(EVENTS_KEY, (old) => old?.map((e) => (e.id === updated.id ? updated : e)));
      setNotice({
        tone: 'success',
        text:
          vars.action === 'publish'
            ? `“${updated.title}” is published. Members have been notified.`
            : `“${updated.title}” was cancelled.`
      });
    },
    onError: (error) => {
      setActionError(apiErrorMessage(error, 'That action could not be completed. Try again in a moment.'));
    }
  });

  const openEvent = (event: FamilyEvent) => {
    setRsvpError(null);
    setActionError(null);
    jumpToDay(nairobiDayKey(event.startsAt), event.id);
    setDetailId(event.id);
  };

  const askRsvp = (id: string, status: RsvpStatus) => {
    if (rsvp.isPending) return;
    rsvp.mutate({ id, status });
  };

  const askReview = (id: string, action: 'publish' | 'cancel') => {
    if (review.isPending) return;
    review.mutate({ id, action });
  };

  const firstPublishedOnDay = selectedEvents.find((e) => e.status === 'PUBLISHED') ?? null;
  const statusLine = !selectedCell
    ? 'Select a day to see what is on.'
    : selectedEvents.length === 0
      ? 'No family events on this date.'
      : `${selectedEvents.length} event${selectedEvents.length === 1 ? '' : 's'} on this day · tap for details and RSVP`;

  return (
    <div>
      <PageHead
        eyebrow="Sacred time & family time"
        title="Our"
        italic="calendar"
        sub="Islamic dates, family gatherings and committee meetings — in one place."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Calendar view"
              className="inline-flex items-center gap-0.5 rounded-full border border-jbj-charcoal/10 bg-jbj-surface/70 p-[3px]"
            >
              {(['calendar', 'list'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={eventView === mode}
                  onClick={() => {
                    setEventView(mode);
                    updateUrl({ view: mode });
                  }}
                  className={cn(
                    'inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-4 text-[12px] font-bold transition',
                    eventView === mode
                      ? 'bg-jbj-surface text-jbj-deep shadow-[0_1px_4px_rgba(37,40,32,0.1)]'
                      : 'text-jbj-muted hover:text-jbj-charcoal'
                  )}
                >
                  {mode === 'calendar' ? 'Calendar' : 'List'}
                </button>
              ))}
            </div>
            <Button variant="primary" size="sm" className="min-h-11 px-4" onClick={() => openSuggest(null)}>
              <Plus className="h-3 w-3" strokeWidth={1.8} /> Suggest event
            </Button>
          </div>
        }
      />

      {notice ? (
        <div className="mb-3 flex items-start gap-2">
          <FormAlert tone={notice.tone} className="flex-1">
            {notice.text}
          </FormAlert>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss message"
            className="mt-0.5 grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/10 text-jbj-muted transition hover:bg-jbj-soft"
          >
            ×
          </button>
        </div>
      ) : null}

      {todayGreeting ? (
        <div className="mb-3 flex items-center gap-3 rounded-2xl border border-jbj-gold/35 bg-gradient-to-r from-jbj-gold/18 via-jbj-gold/8 to-transparent px-4 py-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-jbj-gold/25 text-[#8a5318]">
            <Sparkles className="h-4 w-4" strokeWidth={1.7} />
          </span>
          <div className="min-w-0">
            <b className="block font-display text-[22px] leading-none font-semibold text-jbj-charcoal">{todayGreeting.headline}</b>
            <span className="mt-1 block text-[11.5px] text-jbj-muted">{todayGreeting.line}</span>
          </div>
        </div>
      ) : null}

      {reminders.length > 0 ? (
        <div className={cn('mb-3 grid gap-2', reminders.length > 1 && 'sm:grid-cols-2')}>
          {reminders.map((r) => (
            <div key={r.id} className="flex items-start gap-2.5 rounded-2xl border border-jbj-emerald/20 bg-jbj-surface px-4 py-2.5 shadow-card">
              <Moon className="mt-0.5 h-4 w-4 shrink-0 text-jbj-emerald" strokeWidth={1.7} />
              <div className="min-w-0">
                <b className="block text-[12.5px] text-jbj-charcoal">{r.title}</b>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-jbj-muted">{r.detail}</span>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {eventView === 'calendar' ? (
      <div className="grid gap-3.5 min-[900px]:grid-cols-[1.3fr_0.7fr]">
        <Card className="flex flex-col p-4">
          <div className="mb-4 flex items-end justify-between">
            <div>
              <div key={`${viewKey}-g`} className="animate-fade-in text-[10.5px] font-extrabold tracking-[0.16em] text-jbj-bronze uppercase">
                {GREG_MONTHS[view.month]} {view.year}
              </div>
              <div key={`${viewKey}-h`} className="animate-fade-in mt-1 font-display text-[26px] leading-none font-semibold">
                {month.hijriName} {month.hijriYear}{' '}
                <span className="text-[15px] font-medium tracking-[0.08em] text-jbj-muted">AH</span>
              </div>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => shiftMonth(-1)}
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/10 bg-jbj-surface text-jbj-emerald transition hover:bg-jbj-soft"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => shiftMonth(1)}
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-jbj-charcoal/10 bg-jbj-surface text-jbj-emerald transition hover:bg-jbj-soft"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7">
            {WEEKDAY_SHORT.map((d) => (
              <div
                key={d}
                className={cn(
                  'pb-2 text-center text-[10px] font-bold tracking-[0.14em] uppercase',
                  d === 'Fri' ? 'text-jbj-emerald' : 'text-jbj-bronze/75'
                )}
              >
                {d}
              </div>
            ))}
          </div>
          <div
            key={viewKey}
            className={cn(
              'grid flex-1 grid-cols-7 gap-y-1',
              dir === 'forward' ? 'animate-step-forward' : 'animate-step-back'
            )}
            style={{ gridTemplateRows: `repeat(${month.rows}, minmax(0, 1fr))` }}
          >
            {month.cells.map((d) => {
              const isSelected = selectedKey === d.key;
              const isFriday = d.date.getDay() === 5;
              const dayEvents = eventsByDay.get(d.key) ?? [];
              const hasPublished = dayEvents.some((e) => e.status === 'PUBLISHED');
              const dayOccasions = occasionsOnHijri({ month: d.hijriMonthNumber, day: d.hijri });
              return (
                <button
                  key={d.key}
                  type="button"
                  disabled={d.muted}
                  onClick={() => {
                    setSelectedKey(d.key);
                    updateUrl({ date: d.key, event: null });
                  }}
                  aria-pressed={isSelected}
                  aria-current={d.isToday ? 'date' : undefined}
                  aria-label={`${GREG_MONTHS[view.month]} ${d.greg}, ${d.hijriMonth} ${d.hijri}${dayEvents.length ? `, ${dayEvents.length} event${dayEvents.length === 1 ? '' : 's'}` : ''}${dayOccasions.length ? `, ${dayOccasions.map((o) => o.title).join(', ')} (expected)` : ''}`}
                  className={cn(
                    'relative mx-auto flex h-full max-h-[62px] min-h-[46px] w-full max-w-[54px] cursor-pointer flex-col items-center justify-center self-center rounded-[11px] text-[10px] leading-none transition',
                    isSelected
                      ? 'bg-jbj-emerald text-jbj-ivory/60 shadow-[0_8px_18px_rgba(23,76,60,0.16)]'
                      : 'text-jbj-muted hover:bg-jbj-bronze/8',
                    isFriday && !isSelected && 'bg-jbj-emerald/[0.035]',
                    d.muted && 'cursor-default opacity-30 hover:bg-transparent'
                  )}
                >
                  <b
                    className={cn(
                      'text-[13px] font-bold tabular-nums',
                      isSelected ? 'text-jbj-ivory' : d.isToday ? 'text-jbj-emerald' : 'text-jbj-charcoal'
                    )}
                  >
                    {d.greg}
                  </b>
                  <span className={cn('mt-1.5 tabular-nums', isSelected ? 'text-jbj-ivory/55' : 'text-jbj-muted/75')}>
                    {d.hijri}
                  </span>
                  {dayEvents.length > 0 || dayOccasions.length > 0 ? (
                    <span aria-hidden className="mt-1 flex h-[4px] items-center gap-[3px]">
                      {dayEvents.length > 0 ? (
                        <span
                          className={cn(
                            'h-[4px] w-[4px] rounded-full',
                            isSelected ? 'bg-jbj-gold' : hasPublished ? 'bg-jbj-gold' : 'bg-jbj-bronze/50'
                          )}
                        />
                      ) : null}
                      {dayOccasions.length > 0 ? (
                        <span className={cn('h-[4px] w-[4px] rounded-full', isSelected ? 'bg-jbj-sand' : 'bg-jbj-emerald/70')} />
                      ) : null}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t border-jbj-charcoal/10 pt-3.5">
            <div key={selectedKey ?? 'none'} className="animate-fade-in min-w-0 flex-1">
              <div className="text-[10.5px] font-extrabold tracking-[0.16em] text-jbj-bronze uppercase">Selected day</div>
              {selectedCell ? (
                <>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span className="font-display text-[21px] leading-none font-semibold">
                      {WEEKDAYS[selectedCell.date.getDay()]} {selectedCell.greg} {GREG_MONTHS[view.month]}
                    </span>
                    <span className="text-[11.5px] text-jbj-muted">
                      {selectedCell.hijri} {selectedCell.hijriMonth} {selectedCell.hijriYear} AH
                    </span>
                  </div>
                  {selectedOccasions.length > 0 ? (
                    <div className="mt-2 grid gap-1.5">
                      {selectedOccasions.map((o) => (
                        <div
                          key={o.id}
                          className={cn(
                            'rounded-xl border px-3 py-2',
                            o.kind === 'jumuah' ? 'border-jbj-charcoal/10 bg-jbj-soft' : 'border-jbj-emerald/25 bg-jbj-emerald/5'
                          )}
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <b className="text-[12.5px] text-jbj-charcoal">{o.title}</b>
                            {o.kind === 'eid' ? <Pill tone="gold">Eid</Pill> : null}
                            {o.expected ? <span className="text-[10.5px] font-semibold text-jbj-bronze">expected</span> : null}
                          </div>
                          <p className="mt-0.5 text-[11.5px] leading-relaxed text-jbj-muted">{o.description}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <p className="mt-1.5 text-[12px] text-jbj-muted">{statusLine}</p>
                  {selectedEvents.length > 0 ? (
                    <div className="mt-2 grid gap-1.5">
                      {selectedEvents.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => openEvent(e)}
                          className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-jbj-charcoal/10 bg-jbj-soft px-3 py-2 text-left transition hover:border-jbj-bronze/40 hover:bg-jbj-surface focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
                        >
                          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-jbj-emerald/10 text-jbj-emerald">
                            <CalendarDays className="h-3.5 w-3.5" strokeWidth={1.7} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <b
                              className={cn(
                                'block truncate text-[12.5px]',
                                e.status === 'CANCELLED' && 'text-jbj-muted line-through'
                              )}
                            >
                              {e.title}
                            </b>
                            <span className="mt-0.5 block truncate text-[11px] text-jbj-muted">
                              {formatEventTime(e.startsAt, e.allDay)} · {e.venue}
                              {e.myRsvp ? ` · You replied ${RSVP_LABELS[e.myRsvp]}` : ''}
                            </span>
                          </span>
                          {e.status === 'PROPOSED' ? <Pill tone="gold">Proposed</Pill> : null}
                          {e.status === 'CANCELLED' ? <Pill tone="terracotta">Cancelled</Pill> : null}
                          {e.status === 'PUBLISHED' && e.myRsvp === 'ATTENDING' ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-jbj-emerald" strokeWidth={2.2} aria-label="You are going" />
                          ) : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="mt-1.5 text-[12px] text-jbj-muted">{statusLine}</p>
              )}
            </div>
            {selectedCell ? (
              firstPublishedOnDay ? (
                <Button variant="ghost" size="sm" className="shrink-0" onClick={() => downloadIcs(firstPublishedOnDay)}>
                  <CalendarPlus className="h-3 w-3" strokeWidth={1.7} /> Add to my calendar
                </Button>
              ) : (
                <Button variant="ghost" size="sm" className="shrink-0" onClick={() => openSuggest(selectedCell.key)}>
                  <Plus className="h-3 w-3" strokeWidth={1.7} /> Suggest on this day
                </Button>
              )
            ) : null}
          </div>
          <p className="mt-3 border-t border-jbj-charcoal/8 pt-2.5 text-[10.5px] leading-relaxed text-jbj-muted">
            {HIJRI_NOTE}. Islamic occasions are shown as expected dates; the committee publishes family events. A gold dot marks a family
            event and a green dot an Islamic occasion.
          </p>
        </Card>

        <aside className="grid content-start gap-3">
          {nextEvent ? (
            <Card className="overflow-hidden p-0">
              <div
                className="relative h-[96px] bg-cover bg-center"
                style={{
                  backgroundImage:
                    "linear-gradient(180deg, rgba(15,57,45,0.02), rgba(15,57,45,0.5)), url('/images/event-eid.jpg')"
                }}
              >
                <Pill tone="gold" className="absolute top-3 left-3 z-10 bg-jbj-gold/90">
                  Next gathering
                </Pill>
              </div>
              <div className="p-3.5">
                <button
                  type="button"
                  onClick={() => openEvent(nextEvent)}
                  className="block max-w-full cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
                >
                  <h3 className="font-display text-[22px] leading-tight font-semibold hover:text-jbj-emerald">{nextEvent.title}</h3>
                </button>
                <div className="mt-1 text-[11.5px] text-jbj-muted">
                  {formatEventWhen(nextEvent.startsAt, nextEvent.allDay)}
                </div>
                <div className="mt-2 flex items-start gap-1.5 text-[11.5px] text-jbj-muted">
                  <Pin className="mt-px h-3 w-3 shrink-0" strokeWidth={1.7} />
                  <span>{nextEvent.venue}</span>
                </div>
                <div className="mt-2.5 text-[11.5px] text-jbj-muted">
                  {nextEvent.attending} going · {nextEvent.maybe} maybe
                  {nextEvent.capacity != null ? ` · ${nextEvent.capacity} places` : ''}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {RSVP_STATUSES.map((status) => {
                    const selected = nextEvent.myRsvp === status;
                    const count = countFor(nextEvent, status);
                    return (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={selected}
                        aria-label={`${RSVP_LABELS[status]} — ${count} so far`}
                        disabled={rsvp.isPending}
                        onClick={() => askRsvp(nextEvent.id, status)}
                        className={cn(
                          'flex cursor-pointer flex-col items-center gap-0.5 rounded-xl border px-1.5 py-2 text-[11.5px] font-bold transition disabled:cursor-not-allowed disabled:opacity-60',
                          selected
                            ? 'border-jbj-emerald bg-jbj-emerald text-jbj-ivory'
                            : 'border-jbj-charcoal/12 bg-jbj-soft text-jbj-charcoal hover:border-jbj-bronze/45'
                        )}
                      >
                        <span>{RSVP_SHORT[status]}</span>
                        <span className={cn('text-[10.5px] font-extrabold tabular-nums', selected ? 'text-jbj-ivory/70' : 'text-jbj-muted')}>
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {rsvpError ? (
                  <div className="mt-2">
                    <FormAlert>{rsvpError}</FormAlert>
                  </div>
                ) : null}
              </div>
            </Card>
          ) : null}

          <Card className="p-4">
            <CardHead
              title="Family events"
              action={
                <span className="text-[11.5px] text-jbj-muted">
                  {events.length} on the calendar
                </span>
              }
            />
            {eventsQuery.isPending ? (
              <div className="space-y-2.5" aria-label="Loading events">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex animate-pulse items-start gap-2.5">
                    <div className="h-[42px] w-[38px] shrink-0 rounded-[10px] bg-jbj-soft" />
                    <div className="flex-1 space-y-1.5 pt-1">
                      <div className="h-3 w-3/4 rounded-full bg-jbj-soft" />
                      <div className="h-2.5 w-1/2 rounded-full bg-jbj-soft" />
                    </div>
                  </div>
                ))}
              </div>
            ) : eventsQuery.isError && !eventsQuery.data ? (
              <>
                <FormAlert>{apiErrorMessage(eventsQuery.error, 'We could not load the family calendar. Try again in a moment.')}</FormAlert>
                <Button variant="secondary" size="sm" className="mt-3" onClick={() => void eventsQuery.refetch()}>
                  Try again
                </Button>
              </>
            ) : events.length === 0 ? (
              <p className="text-[12.5px] leading-relaxed text-jbj-muted">
                Nothing is on the calendar yet. Suggest a gathering and the committee will review it.
              </p>
            ) : (
              <div className="grid">
                {events.map((e) => {
                  const tile = eventTile(e.startsAt);
                  const cancelled = e.status === 'CANCELLED';
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => openEvent(e)}
                      className="flex w-full cursor-pointer items-start gap-2.5 border-b border-jbj-charcoal/8 py-2.5 text-left transition first:pt-0.5 last:border-0 last:pb-0 hover:opacity-85 focus-visible:ring-2 focus-visible:ring-jbj-gold focus-visible:outline-none"
                    >
                      <span
                        className={cn(
                          'flex h-[42px] w-[38px] shrink-0 flex-col items-center justify-center rounded-[10px]',
                          cancelled ? 'bg-jbj-soft text-jbj-muted' : 'bg-jbj-emerald text-jbj-ivory'
                        )}
                      >
                        <span className={cn('text-[10px] tracking-[0.12em]', cancelled ? 'text-jbj-muted' : 'text-jbj-sand')}>
                          {tile.month}
                        </span>
                        <b className="font-display text-[19px] leading-none">{tile.day}</b>
                      </span>
                      <span className="min-w-0 flex-1">
                        <b className={cn('block truncate text-[14px]', cancelled && 'text-jbj-muted line-through')}>
                          {e.title}
                        </b>
                        <span className="mt-0.5 block truncate text-[11.5px] text-jbj-muted">
                          {e.venue} · {formatEventTime(e.startsAt, e.allDay)}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Pill tone={cancelled ? 'plain' : 'gold'}>{e.tag}</Pill>
                          {e.status === 'PROPOSED' ? <Pill tone="gold">Proposed</Pill> : null}
                          {cancelled ? <Pill tone="terracotta">Cancelled</Pill> : null}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </aside>
      </div>
      ) : eventsQuery.isPending ? (
        <div className="grid gap-2.5" role="status" aria-label="Loading events">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              aria-hidden
              className="flex animate-pulse items-center gap-3 rounded-[20px] border border-jbj-charcoal/8 bg-jbj-surface p-4 shadow-card"
            >
              <div className="h-16 w-14 shrink-0 rounded-[14px] bg-jbj-soft" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-1/4 rounded-full bg-jbj-soft" />
                <div className="h-4 w-2/3 rounded-full bg-jbj-soft" />
                <div className="h-2.5 w-1/2 rounded-full bg-jbj-soft" />
              </div>
            </div>
          ))}
        </div>
      ) : eventsQuery.isError && !eventsQuery.data ? (
        <Card className="p-4">
          <FormAlert>{apiErrorMessage(eventsQuery.error, 'We could not load the family calendar. Try again in a moment.')}</FormAlert>
          <div className="mt-2.5">
            <Button variant="secondary" size="sm" className="h-10 px-4" onClick={() => void eventsQuery.refetch()}>
              Try again
            </Button>
          </div>
        </Card>
      ) : (
        <EventAgendaList events={events} todayKey={todayKey} onOpen={openEvent} />
      )}

      <SuggestEventDialog
        open={suggestOpen}
        prefillDate={prefillDate}
        directPublish={directPublish}
        onClose={() => setSuggestOpen(false)}
        onCreated={handleCreated}
      />

      <EventDetailDialog
        event={detailEvent}
        onClose={() => {
          setDetailId(null);
          setActionError(null);
          setRsvpError(null);
          updateUrl({ event: null });
        }}
        onRsvp={askRsvp}
        rsvpPending={rsvp.isPending}
        rsvpError={rsvpError}
        onReview={askReview}
        reviewPending={review.isPending}
        reviewError={actionError}
      />
    </div>
  );
}
