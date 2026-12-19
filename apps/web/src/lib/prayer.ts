/**
 * Daily prayer times for the Jammat's home in Mombasa, calculated on the device
 * with the standard solar equations (no external service, no stored table).
 * Method: Muslim World League — Fajr 18°, Isha 17°; Asr by the majority
 * (Shafi'i) shadow factor of 1; Maghrib at sunset. Kenya is UTC+3 all year.
 */

export const PRAYER_LOCATION = {
  city: 'Mombasa',
  country: 'Kenya',
  latitude: -4.0435,
  longitude: 39.6682,
  utcOffsetHours: 3
} as const;

export const PRAYER_METHOD = {
  name: 'Muslim World League',
  fajrAngle: 18,
  ishaAngle: 17,
  asrFactor: 1,
  asrLabel: "Shafi'i (majority) Asr"
} as const;

const KAABA = { latitude: 21.422487, longitude: 39.826206 };

const DEG = Math.PI / 180;
const sin = (deg: number) => Math.sin(deg * DEG);
const cos = (deg: number) => Math.cos(deg * DEG);
const tan = (deg: number) => Math.tan(deg * DEG);
const arcsin = (x: number) => Math.asin(x) / DEG;
const arccos = (x: number) => Math.acos(Math.max(-1, Math.min(1, x))) / DEG;
const arctan2 = (y: number, x: number) => Math.atan2(y, x) / DEG;
const arccot = (x: number) => Math.atan(1 / x) / DEG;
const fixHour = (hour: number) => ((hour % 24) + 24) % 24;

export type PrayerKey = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface PrayerTime {
  key: PrayerKey;
  name: string;
  /** 24-hour clock in Mombasa, e.g. "04:52". */
  time: string;
  /** Minutes after midnight in Mombasa. */
  minutes: number;
}

const PRAYER_NAMES: Record<PrayerKey, string> = {
  fajr: 'Fajr',
  sunrise: 'Sunrise',
  dhuhr: 'Dhuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha'
};

function julianDay(year: number, month: number, day: number) {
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

/** Sun declination and equation of time for a Julian day (standard low-precision solar equations, ±1 minute). */
function sunPosition(jd: number) {
  const d = jd - 2451545.0;
  const g = (((357.529 + 0.98560028 * d) % 360) + 360) % 360;
  const q = (((280.459 + 0.98564736 * d) % 360) + 360) % 360;
  const l = (((q + 1.915 * sin(g) + 0.02 * sin(2 * g)) % 360) + 360) % 360;
  const e = 23.439 - 0.00000036 * d;
  const ra = arctan2(cos(e) * sin(l), cos(l)) / 15;
  const eqt = q / 15 - fixHour(ra);
  const declination = arcsin(sin(e) * sin(l));
  return { declination, equation: eqt };
}

function formatMinutes(total: number) {
  const wrapped = ((total % 1440) + 1440) % 1440;
  const rounded = Math.round(wrapped);
  const hours = Math.floor(rounded / 60) % 24;
  const minutes = rounded % 60;
  return { time: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`, minutes: hours * 60 + minutes };
}

/** Prayer times for a Mombasa (Nairobi) calendar day, given as `YYYY-MM-DD`. */
export function prayerTimesFor(dayKey: string): PrayerTime[] {
  const [year, month, day] = dayKey.split('-').map(Number);
  if (!year || !month || !day) return [];
  const { latitude: lat, longitude: lng, utcOffsetHours: tz } = PRAYER_LOCATION;
  const jDate = julianDay(year, month, day) - lng / (15 * 24);

  const midDay = (t: number) => fixHour(12 - sunPosition(jDate + t).equation);
  const sunAngleTime = (angle: number, t: number, counterClockwise: boolean) => {
    const decl = sunPosition(jDate + t).declination;
    const noon = midDay(t);
    const value = (-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat));
    const offset = arccos(value) / 15;
    return noon + (counterClockwise ? -offset : offset);
  };
  const asrTime = (t: number) => {
    const decl = sunPosition(jDate + t).declination;
    const angle = -arccot(PRAYER_METHOD.asrFactor + tan(Math.abs(lat - decl)));
    return sunAngleTime(angle, t, false);
  };

  // A few fixed-point iterations settle the sun's position at each prayer's own time.
  let guess = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, maghrib: 18, isha: 18 };
  for (let i = 0; i < 3; i += 1) {
    guess = {
      fajr: sunAngleTime(PRAYER_METHOD.fajrAngle, guess.fajr / 24, true),
      sunrise: sunAngleTime(0.833, guess.sunrise / 24, true),
      dhuhr: midDay(guess.dhuhr / 24),
      asr: asrTime(guess.asr / 24),
      maghrib: sunAngleTime(0.833, guess.maghrib / 24, false),
      isha: sunAngleTime(PRAYER_METHOD.ishaAngle, guess.isha / 24, false)
    };
  }

  const order: PrayerKey[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  return order.map((key) => {
    const hours = fixHour(guess[key] + tz - lng / 15);
    const formatted = formatMinutes(hours * 60);
    return { key, name: PRAYER_NAMES[key], time: formatted.time, minutes: formatted.minutes };
  });
}

/** Great-circle bearing from a point to the Ka'bah, in degrees clockwise from true north (0–360). */
export function qiblaDegrees(latitude = PRAYER_LOCATION.latitude, longitude = PRAYER_LOCATION.longitude) {
  const dLng = KAABA.longitude - longitude;
  const bearing = arctan2(sin(dLng), cos(latitude) * tan(KAABA.latitude) - sin(latitude) * cos(dLng));
  return ((bearing % 360) + 360) % 360;
}

/** e.g. "0.4° N" — a bearing a member can actually sight with a compass. */
export function qiblaLabel(latitude = PRAYER_LOCATION.latitude, longitude = PRAYER_LOCATION.longitude) {
  const deg = qiblaDegrees(latitude, longitude);
  const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];
  return `${deg.toFixed(1)}° ${compass}`;
}

/** Minutes after midnight in Mombasa for a given moment. */
export function nairobiMinutes(now = new Date()) {
  const shifted = new Date(now.getTime() + PRAYER_LOCATION.utcOffsetHours * 3600_000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

export interface NextPrayer {
  key: PrayerKey;
  name: string;
  time: string;
  minutes: number;
  /** Minutes until it begins from the given moment. */
  inMinutes: number;
  /** True when the next prayer is tomorrow's Fajr. */
  tomorrow: boolean;
}

/**
 * The next of the five obligatory prayers. Sunrise is shown in the timetable
 * but is not a prayer, so it is skipped here.
 */
export function nextPrayer(dayKey: string, nowMinutes: number, tomorrowKey?: string): NextPrayer | null {
  const prayers = prayerTimesFor(dayKey).filter((p) => p.key !== 'sunrise');
  for (const prayer of prayers) {
    if (prayer.minutes > nowMinutes) {
      return { ...prayer, inMinutes: prayer.minutes - nowMinutes, tomorrow: false };
    }
  }
  if (!tomorrowKey) return null;
  const fajr = prayerTimesFor(tomorrowKey).find((p) => p.key === 'fajr');
  if (!fajr) return null;
  return { ...fajr, inMinutes: 1440 - nowMinutes + fajr.minutes, tomorrow: true };
}

/** "in 2 hr 14 min" — quiet, no ticking seconds. */
export function formatCountdown(minutes: number) {
  if (minutes <= 0) return 'now';
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `in ${mins} min`;
  if (mins === 0) return `in ${hours} hr`;
  return `in ${hours} hr ${mins} min`;
}
