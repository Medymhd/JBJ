import { gregorianToHijri, hijriToGregorian } from '@tabby_ai/hijri-converter';

export const HIJRI_MONTHS = [
  'Muharram',
  'Safar',
  "Rabi' al-Awwal",
  "Rabi' al-Thani",
  'Jumada al-Ula',
  'Jumada al-Akhirah',
  'Rajab',
  "Sha'ban",
  'Ramadan',
  'Shawwal',
  "Dhu al-Qa'dah",
  'Dhu al-Hijjah'
];

/** Shown beside every Hijri date so a calendar estimate is never mistaken for a sighting. */
export const HIJRI_NOTE = 'Umm al-Qura calendar · local moon sighting may differ by a day';

export interface HijriDate {
  year: number;
  month: number;
  day: number;
  monthName: string;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Arithmetic (tabular) conversion, used only for dates outside the Umm al-Qura range (before 1924 or after 2077). */
function tabularHijri(year: number, month: number, day: number): HijriDate {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  const jd = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5;
  const hj = Math.floor(jd) + 0.5;
  const hy = Math.floor((30 * (hj - 1948439.5) + 10646) / 10631);
  const monthStart = (hijriYear: number, hijriMonth: number) =>
    1 + Math.ceil(29.5 * (hijriMonth - 1)) + (hijriYear - 1) * 354 + Math.floor((3 + 11 * hijriYear) / 30) + 1948439.5 - 1;
  const hm = Math.min(12, Math.max(1, Math.ceil((hj - (29 + monthStart(hy, 1))) / 29.5) + 1));
  const hd = Math.max(1, Math.round(hj - monthStart(hy, hm) + 1));
  return { year: hy, month: hm, day: hd, monthName: HIJRI_MONTHS[hm - 1] ?? '' };
}

/**
 * Gregorian date parts to the Hijri date. Uses the Umm al-Qura calendar (the
 * official calendar of Saudi Arabia and the one used by Quran.com and most
 * calendars), not an arithmetic approximation. It is still a calculated
 * calendar: a local moon sighting can make a month begin a day earlier or later.
 */
export function hijriFromParts(year: number, month: number, day: number): HijriDate {
  try {
    const h = gregorianToHijri({ year, month, day });
    return { year: h.year, month: h.month, day: h.day, monthName: HIJRI_MONTHS[h.month - 1] ?? '' };
  } catch {
    return tabularHijri(year, month, day);
  }
}

/** Hijri date for a local Date's calendar day (the month grid works in local calendar days). */
export function toHijri(date: Date): HijriDate {
  return hijriFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** Hijri date for a `YYYY-MM-DD` day key. */
export function toHijriKey(dayKey: string): HijriDate {
  const [y, m, d] = dayKey.split('-').map(Number);
  return hijriFromParts(y ?? 1970, m ?? 1, d ?? 1);
}

/** Gregorian `YYYY-MM-DD` day key for a Hijri date (Umm al-Qura), or null outside its supported range. */
export function hijriToDayKey(year: number, month: number, day: number): string | null {
  try {
    const g = hijriToGregorian({ year, month, day });
    return `${g.year}-${pad(g.month)}-${pad(g.day)}`;
  } catch {
    return null;
  }
}
