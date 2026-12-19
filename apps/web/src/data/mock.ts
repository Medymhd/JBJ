/**
 * The only screen data still awaiting an API: daily prayer times in Mombasa.
 * Everything else on the app reads from the JBJ API.
 */
export const prayerTimes = [
  { name: 'Fajr', time: '04:49' },
  { name: 'Dhuhr', time: '12:15' },
  { name: 'Asr', time: '15:42' },
  { name: 'Maghrib', time: '18:26', active: true },
  { name: 'Isha', time: '19:37' }
];
