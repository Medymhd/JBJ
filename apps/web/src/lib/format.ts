export const NAIROBI_TZ = 'Africa/Nairobi';

export function formatDate(value: string | Date | null | undefined) {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string | Date | null | undefined) {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Money stored in minor units (cents), shown in Kenyan shillings. Clean totals drop the .00. */
export function formatMoney(minor: number, currency = 'KES') {
  const hasCents = minor % 100 !== 0;
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency,
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2
  }).format(minor / 100);
}

/** Always two decimals, for an amount the member is about to give. */
export function formatMoneyExact(minor: number, currency = 'KES') {
  return new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(minor / 100);
}

export function firstName(fullName: string) {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

export function initialsOf(fullName: string) {
  return fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function greeting(now = new Date()) {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Turns an audit action such as `member.approved` into `Member approved`. */
export function humaniseAction(action: string) {
  const words = action.replace(/[._]/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Short relative time for feeds: Just now, 4m ago, 3h ago, 2d ago, then a plain date. */
export function timeAgo(value: string | Date | null | undefined) {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (Number.isNaN(seconds)) return '—';
  if (seconds < 45) return 'Just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(date);
}

/* ---------- Event times: always shown in East Africa Time ---------- */

function nairobiParts(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: NAIROBI_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  return {
    year,
    month,
    day,
    hour: pick('hour'),
    minute: pick('minute'),
    dateKey: `${year}-${month}-${day}`
  };
}

/** The Nairobi calendar day key (`YYYY-MM-DD`) for a timestamp. */
export function nairobiDayKey(value: string | Date) {
  return nairobiParts(value)?.dateKey ?? '';
}

/** Current day key in Nairobi, used to mark today on the calendar. */
export function nairobiTodayKey(now = new Date()) {
  return nairobiDayKey(now);
}

/** e.g. Sun 20 Dec, or 20 Dec for an all-day entry. */
export function formatEventDate(value: string | Date | null | undefined, allDay = false) {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: NAIROBI_TZ,
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  }).format(date);
}

/** e.g. 18:30 EAT, or All day. */
export function formatEventTime(value: string | Date | null | undefined, allDay = false) {
  if (allDay) return 'All day';
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return `${new Intl.DateTimeFormat('en-GB', {
    timeZone: NAIROBI_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(date)} EAT`;
}

/** e.g. Sun 20 Dec · 18:30 EAT. */
export function formatEventWhen(value: string | Date, allDay = false) {
  if (allDay) {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: NAIROBI_TZ,
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    }).format(typeof value === 'string' ? new Date(value) : value);
  }
  return `${formatEventDate(value)} · ${formatEventTime(value)}`;
}

/** Short calendar tile label, e.g. DEC / 20 / Sunday. */
export function eventTile(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value;
  return {
    day: new Intl.DateTimeFormat('en-GB', { timeZone: NAIROBI_TZ, day: 'numeric' }).format(date),
    month: new Intl.DateTimeFormat('en-GB', { timeZone: NAIROBI_TZ, month: 'short' }).format(date).toUpperCase(),
    weekday: new Intl.DateTimeFormat('en-GB', { timeZone: NAIROBI_TZ, weekday: 'short' }).format(date)
  };
}

/** e.g. 10:44, for message bubbles. */
export function formatClock(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
}
