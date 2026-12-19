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

function gregorianToJD(year: number, month: number, day: number) {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5;
}

function hijriToJD(year: number, month: number, day: number) {
  return day + Math.ceil(29.5 * (month - 1)) + (year - 1) * 354 + Math.floor((3 + 11 * year) / 30) + 1948439.5 - 1;
}

/**
 * Tabular Islamic calendar conversion (civil epoch), matching the calendar the
 * committee has always used in the app. Dates are read in the viewer's local
 * calendar, which is what the month grid already works in.
 */
export function toHijri(date: Date) {
  const jd = Math.floor(gregorianToJD(date.getFullYear(), date.getMonth() + 1, date.getDate())) + 0.5;
  const year = Math.floor((30 * (jd - 1948439.5) + 10646) / 10631);
  const month = Math.min(12, Math.ceil((jd - (29 + hijriToJD(year, 1, 1))) / 29.5) + 1);
  const day = jd - hijriToJD(year, month, 1) + 1;
  return { year, month, day, monthName: HIJRI_MONTHS[month - 1] };
}
