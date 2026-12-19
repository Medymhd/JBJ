import { HIJRI_MONTHS, hijriToDayKey, toHijriKey, type HijriDate } from './hijri';

/**
 * The Islamic occasions shown on the calendar. Only dates that Sunni Muslims
 * agree on are listed, with descriptions taken from the Qur'an and the two
 * Sahih collections. Dates are those of the Umm al-Qura calendar and are
 * marked "expected": local moon sighting can make a month begin a day earlier
 * or later. Commemorations whose dates or rulings are disputed are left out.
 */

export type OccasionKind = 'eid' | 'fast' | 'month' | 'newyear' | 'day' | 'jumuah';

export interface IslamicOccasion {
  id: string;
  title: string;
  description: string;
  kind: OccasionKind;
  /** True for calculated calendar dates; false for things fixed by the week (Jumu'ah). */
  expected: boolean;
  greeting?: string;
}

interface OccasionDefinition {
  id: string;
  month: number;
  day: number;
  title: string;
  description: string;
  kind: OccasionKind;
  greeting?: string;
}

const DEFINITIONS: OccasionDefinition[] = [
  {
    id: 'newyear',
    month: 1,
    day: 1,
    title: 'Islamic New Year',
    description: '1 Muharram — the first day of the Hijri year.',
    kind: 'newyear'
  },
  {
    id: 'ashura',
    month: 1,
    day: 10,
    title: 'Day of Ashura',
    description:
      '10 Muharram — the day Allah saved Musa (peace be upon him). Fasting it expiates the sins of the past year (Sahih Muslim); the Prophet ﷺ intended to fast the ninth as well.',
    kind: 'fast'
  },
  {
    id: 'ramadan',
    month: 9,
    day: 1,
    title: 'Ramadan begins',
    description: '1 Ramadan — the month of fasting, Qur’an and night prayer.',
    kind: 'month',
    greeting: 'Ramadan Mubarak'
  },
  {
    id: 'lastten',
    month: 9,
    day: 21,
    title: 'Last ten nights of Ramadan',
    description:
      'The last ten nights begin, in which the Prophet ﷺ would stay awake in worship and seek Laylat al-Qadr (Sahih al-Bukhari).',
    kind: 'month'
  },
  {
    id: 'eid-fitr',
    month: 10,
    day: 1,
    title: 'Eid al-Fitr',
    description: '1 Shawwal — the festival of breaking the fast of Ramadan.',
    kind: 'eid',
    greeting: 'Eid Mubarak!'
  },
  {
    id: 'dhulhijjah',
    month: 12,
    day: 1,
    title: 'First ten days of Dhul-Hijjah',
    description:
      'The first ten days of Dhul-Hijjah begin — the Prophet ﷺ said no days are more beloved to Allah for righteous deeds (Sahih al-Bukhari).',
    kind: 'month'
  },
  {
    id: 'arafah',
    month: 12,
    day: 9,
    title: 'Day of Arafah',
    description:
      '9 Dhul-Hijjah — the day of standing at Arafah. Fasting it expiates the sins of the past year and the coming year for those not performing Hajj (Sahih Muslim).',
    kind: 'fast'
  },
  {
    id: 'eid-adha',
    month: 12,
    day: 10,
    title: 'Eid al-Adha',
    description: '10 Dhul-Hijjah — the festival of sacrifice.',
    kind: 'eid',
    greeting: 'Eid Mubarak!'
  },
  {
    id: 'tashreeq',
    month: 12,
    day: 11,
    title: 'Days of Tashreeq',
    description: '11–13 Dhul-Hijjah — days of eating, drinking and remembrance of Allah; fasting them is not allowed (Sahih Muslim).',
    kind: 'day'
  },
  {
    id: 'tashreeq',
    month: 12,
    day: 12,
    title: 'Days of Tashreeq',
    description: '11–13 Dhul-Hijjah — days of eating, drinking and remembrance of Allah; fasting them is not allowed (Sahih Muslim).',
    kind: 'day'
  },
  {
    id: 'tashreeq',
    month: 12,
    day: 13,
    title: 'Days of Tashreeq',
    description: '11–13 Dhul-Hijjah — days of eating, drinking and remembrance of Allah; fasting them is not allowed (Sahih Muslim).',
    kind: 'day'
  }
];

const JUMUAH: IslamicOccasion = {
  id: 'jumuah',
  title: "Jumu'ah",
  description: 'Friday — the weekly congregational prayer.',
  kind: 'jumuah',
  expected: false
};

const pad = (n: number) => String(n).padStart(2, '0');

export function parseDayKey(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  return { year: year ?? 1970, month: month ?? 1, day: day ?? 1 };
}

export function dayKeyFromParts(year: number, month: number, day: number) {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function addDaysKey(dayKey: string, days: number) {
  const { year, month, day } = parseDayKey(dayKey);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return dayKeyFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function daysBetweenKeys(fromKey: string, toKey: string) {
  const a = parseDayKey(fromKey);
  const b = parseDayKey(toKey);
  return Math.round((Date.UTC(b.year, b.month - 1, b.day) - Date.UTC(a.year, a.month - 1, a.day)) / 86_400_000);
}

export function weekdayOfKey(dayKey: string) {
  const { year, month, day } = parseDayKey(dayKey);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function isFriday(dayKey: string) {
  return weekdayOfKey(dayKey) === 5;
}

/** "8 February 2027" for a day key, without any timezone drift. */
export function formatDayLong(dayKey: string) {
  const { year, month, day } = parseDayKey(dayKey);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day))
  );
}

/** "Sun 8 Feb" for a day key. */
export function formatDayShort(dayKey: string) {
  const { year, month, day } = parseDayKey(dayKey);
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day))
  );
}

/** The Islamic occasions that fall on a Hijri date (Eid, Ramadan, Arafah, …). Fridays are added per Gregorian day. */
export function occasionsOnHijri(hijri: Pick<HijriDate, 'month' | 'day'>): IslamicOccasion[] {
  return DEFINITIONS.filter((d) => d.month === hijri.month && d.day === hijri.day).map((d) => ({
    id: d.id,
    title: d.title,
    description: d.description,
    kind: d.kind,
    expected: true,
    ...(d.greeting ? { greeting: d.greeting } : {})
  }));
}

/** Everything Islamic about a calendar day: its Hijri occasions and, on Fridays, Jumu'ah. */
export function occasionsForDay(dayKey: string): IslamicOccasion[] {
  const occasions = occasionsOnHijri(toHijriKey(dayKey));
  if (isFriday(dayKey)) occasions.push(JUMUAH);
  return occasions;
}

export interface DayGreeting {
  headline: string;
  line: string;
  kind: 'eid' | 'ramadan' | 'jumuah';
}

/** The day's greeting: Eid first, then Ramadan, then Jumu'ah on Fridays. Null on an ordinary day. */
export function greetingForDay(dayKey: string): DayGreeting | null {
  const hijri = toHijriKey(dayKey);
  const occasions = occasionsOnHijri(hijri);
  const eid = occasions.find((o) => o.kind === 'eid' && o.greeting);
  if (eid?.greeting) {
    return {
      headline: eid.greeting,
      line: `${eid.title} — ${hijri.day} ${hijri.monthName} ${hijri.year} AH (expected).`,
      kind: 'eid'
    };
  }
  if (hijri.month === 9) {
    return { headline: 'Ramadan Mubarak', line: 'The blessed month of fasting, Qur’an and prayer.', kind: 'ramadan' };
  }
  if (isFriday(dayKey)) {
    return { headline: "Jumu'ah Mubarak", line: 'Friday — the weekly congregational prayer.', kind: 'jumuah' };
  }
  return null;
}

export interface UpcomingOccasion extends IslamicOccasion {
  dateKey: string;
  hijriYear: number;
  hijriDay: number;
  hijriMonthName: string;
  hijriLabel: string;
  daysAway: number;
}

/** Finds the next Gregorian date for a Hijri month/day, searching this Hijri year and the next. */
function nextDateFor(month: number, day: number, todayKey: string): { dateKey: string; hijriYear: number; daysAway: number } | null {
  const hijri = toHijriKey(todayKey);
  for (let year = hijri.year - 1; year <= hijri.year + 2; year += 1) {
    const dateKey = hijriToDayKey(year, month, day);
    if (dateKey && dateKey >= todayKey) {
      return { dateKey, hijriYear: year, daysAway: daysBetweenKeys(todayKey, dateKey) };
    }
  }
  return null;
}

/** The next few Islamic dates from today, soonest first, one entry per occasion. */
export function upcomingOccasions(todayKey: string, limit = 4): UpcomingOccasion[] {
  const seen = new Set<string>();
  const list: UpcomingOccasion[] = [];
  for (const def of DEFINITIONS) {
    if (seen.has(def.id)) continue;
    const next = nextDateFor(def.month, def.day, todayKey);
    if (!next) continue;
    seen.add(def.id);
    list.push({
      id: def.id,
      title: def.title,
      description: def.description,
      kind: def.kind,
      expected: true,
      dateKey: next.dateKey,
      hijriYear: next.hijriYear,
      hijriDay: def.day,
      hijriMonthName: HIJRI_MONTHS[def.month - 1] ?? '',
      hijriLabel: `${def.day} ${HIJRI_MONTHS[def.month - 1] ?? ''} ${next.hijriYear} AH`,
      daysAway: next.daysAway
    });
  }
  return list.sort((a, b) => a.dateKey.localeCompare(b.dateKey)).slice(0, limit);
}

export interface SeasonalReminder {
  id: string;
  title: string;
  detail: string;
  dateKey: string;
  daysAway: number;
}

/** "Ramadan is approaching" and the like, only in the weeks when they are actually near. */
export function seasonalReminders(todayKey: string): SeasonalReminder[] {
  const reminders: SeasonalReminder[] = [];
  const dayWord = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

  const ramadan = nextDateFor(9, 1, todayKey);
  if (ramadan && ramadan.daysAway > 0 && ramadan.daysAway <= 45) {
    reminders.push({
      id: 'ramadan-approaching',
      title: 'Ramadan is approaching',
      detail: `Expected to begin in ${dayWord(ramadan.daysAway)} — ${formatDayLong(ramadan.dateKey)}.`,
      dateKey: ramadan.dateKey,
      daysAway: ramadan.daysAway
    });
  }

  const dhulHijjah = nextDateFor(12, 1, todayKey);
  if (dhulHijjah && dhulHijjah.daysAway > 0 && dhulHijjah.daysAway <= 21) {
    reminders.push({
      id: 'dhulhijjah-approaching',
      title: 'The first ten days of Dhul-Hijjah are approaching',
      detail: `Expected to begin in ${dayWord(dhulHijjah.daysAway)} — ${formatDayLong(dhulHijjah.dateKey)}.`,
      dateKey: dhulHijjah.dateKey,
      daysAway: dhulHijjah.daysAway
    });
  }

  return reminders;
}
