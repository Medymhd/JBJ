#!/usr/bin/env node
/**
 * Builds the API's local copies of the Qur'an and the two Sahih hadith
 * collections from the raw downloads listed in content/sources.json.
 *
 *   CONTENT_SOURCES_DIR=apps/api/.content-sources node apps/api/scripts/build-content.cjs
 *
 * Input files (all fetched once from the published sources):
 *   quran-uthmani.json      api.quran.com  /quran/verses/uthmani       (Uthmani script, Hafs)
 *   quran-en-20.json        api.quran.com  /quran/translations/20      (Saheeh International)
 *   quran-chapters-en.json  api.quran.com  /chapters?language=en
 *   eng-bukhari.json        fawazahmed0/hadith-api (sunnah.com)        Sahih al-Bukhari, English
 *   ara-bukhari.json        fawazahmed0/hadith-api (sunnah.com)        Sahih al-Bukhari, Arabic
 *   eng-muslim.json         fawazahmed0/hadith-api (sunnah.com)        Sahih Muslim, English
 *   ara-muslim.json         fawazahmed0/hadith-api (sunnah.com)        Sahih Muslim, Arabic
 *
 * Output: compact, read-only JSON under apps/api/content/. Nothing is fetched
 * at runtime and no text is edited — only footnote markers are stripped from
 * the English translation and the shape is tightened.
 */
const { createHash } = require('node:crypto');
const { existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join, resolve } = require('node:path');

const apiRoot = resolve(__dirname, '..');
const sourcesDir = resolve(process.env.CONTENT_SOURCES_DIR || join(apiRoot, '.content-sources'));
const outDir = join(apiRoot, 'content');

const SOURCES = [
  { file: 'quran-uthmani.json', url: 'https://api.quran.com/api/v4/quran/verses/uthmani', what: "Qur'an — Uthmani script (Hafs), 6,236 verses" },
  { file: 'quran-en-20.json', url: 'https://api.quran.com/api/v4/quran/translations/20', what: "Qur'an — Saheeh International English translation" },
  { file: 'quran-chapters-en.json', url: 'https://api.quran.com/api/v4/chapters?language=en', what: "Qur'an — 114 surah names" },
  { file: 'eng-bukhari.json', url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/eng-bukhari.json', what: 'Sahih al-Bukhari — English (sunnah.com numbering)' },
  { file: 'ara-bukhari.json', url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-bukhari.json', what: 'Sahih al-Bukhari — Arabic' },
  { file: 'eng-muslim.json', url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/eng-muslim.json', what: 'Sahih Muslim — English (sunnah.com numbering)' },
  { file: 'ara-muslim.json', url: 'https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/ara-muslim.json', what: 'Sahih Muslim — Arabic' }
];

function fail(message) {
  console.error(`build-content: ${message}`);
  process.exit(1);
}

for (const source of SOURCES) {
  if (!existsSync(join(sourcesDir, source.file))) {
    fail(`missing ${source.file} in ${sourcesDir}. See the header of this script for the download list.`);
  }
}

const read = (name) => JSON.parse(readFileSync(join(sourcesDir, name), 'utf8'));
const sha256 = (name) => createHash('sha256').update(readFileSync(join(sourcesDir, name))).digest('hex');

/* ---------------------------------- Qur'an ---------------------------------- */

function cleanTranslation(text) {
  return String(text ?? '')
    .replace(/<sup[^>]*>.*?<\/sup>/gis, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;|&#x27;/gi, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const uthmani = read('quran-uthmani.json').verses ?? [];
const english = read('quran-en-20.json').translations ?? [];
const chapters = read('quran-chapters-en.json').chapters ?? [];

if (uthmani.length !== 6236) fail(`expected 6,236 Qur'an verses, got ${uthmani.length}`);
if (english.length !== 6236) fail(`expected 6,236 translation entries, got ${english.length}`);
if (chapters.length !== 114) fail(`expected 114 surahs, got ${chapters.length}`);

const quranChapters = chapters.map((c) => [c.id, c.name_simple, c.name_arabic, c.translated_name?.name ?? '']);
const quranVerses = uthmani.map((verse, index) => {
  const [surah, ayah] = String(verse.verse_key).split(':').map(Number);
  const arabic = String(verse.text_uthmani ?? '').trim();
  const translation = cleanTranslation(english[index]?.text);
  if (!surah || !ayah || !arabic || !translation) fail(`incomplete verse at index ${index} (${verse.verse_key})`);
  if (english[index]?.resource_id !== 20 && index === 0) fail('translation 20 (Saheeh International) was expected');
  return [surah, ayah, arabic, translation];
});
if (quranVerses[0][0] !== 1 || quranVerses[0][1] !== 1) fail('first verse is not 1:1');
if (quranVerses[6235][0] !== 114 || quranVerses[6235][1] !== 6) fail('last verse is not 114:6');

/* ---------------------------------- Hadith ---------------------------------- */

const COLLECTIONS = [
  { id: 'bukhari', name: 'Sahih al-Bukhari', eng: 'eng-bukhari.json', ara: 'ara-bukhari.json', min: 7000 },
  { id: 'muslim', name: 'Sahih Muslim', eng: 'eng-muslim.json', ara: 'ara-muslim.json', min: 6500 }
];

const hadithCollections = [];
for (const collection of COLLECTIONS) {
  const eng = read(collection.eng);
  const ara = read(collection.ara);
  const araByNumber = new Map(ara.hadiths.map((h) => [h.hadithnumber, h]));
  const rows = [];
  for (const h of eng.hadiths) {
    const a = araByNumber.get(h.hadithnumber);
    const englishText = String(h.text ?? '').trim();
    const arabicText = String(a?.text ?? '').trim();
    if (!englishText || !arabicText) continue;
    const bookId = typeof h.reference?.book === 'number' ? h.reference.book : 0;
    rows.push([h.hadithnumber, bookId, arabicText, englishText]);
  }
  rows.sort((x, y) => x[0] - y[0]);
  if (rows.length < collection.min) fail(`${collection.name}: only ${rows.length} complete hadiths with Arabic and English`);
  const books = {};
  for (const [id, name] of Object.entries(eng.metadata?.sections ?? {})) books[id] = String(name ?? '').trim();
  hadithCollections.push({ id: collection.id, name: collection.name, books, hadiths: rows });
  console.log(`${collection.name}: ${rows.length} complete hadiths (Arabic + English)`);
}

/* ---------------------------------- Output ---------------------------------- */

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'quran.json'), JSON.stringify({ translation: 'Saheeh International', source: 'Quran.com', chapters: quranChapters, verses: quranVerses }));
writeFileSync(join(outDir, 'hadith.json'), JSON.stringify({ source: 'sunnah.com', collections: hadithCollections }));
writeFileSync(
  join(outDir, 'sources.json'),
  JSON.stringify(
    {
      builtAt: new Date().toISOString(),
      note: 'Read-only local copies. Regenerate with apps/api/scripts/build-content.cjs. Texts are unedited; only footnote markers were removed from the English translation.',
      quran: { verses: quranVerses.length, surahs: quranChapters.length, arabic: 'Uthmani script (Hafs), via Quran.com', translation: 'Saheeh International, via Quran.com' },
      hadith: hadithCollections.map((c) => ({ id: c.id, name: c.name, hadiths: c.hadiths.length, source: 'sunnah.com via fawazahmed0/hadith-api' })),
      sources: SOURCES.map((s) => ({ file: s.file, url: s.url, what: s.what, sha256: sha256(s.file) }))
    },
    null,
    2
  )
);
console.log(`Wrote ${quranVerses.length} verses and ${hadithCollections.reduce((n, c) => n + c.hadiths.length, 0)} hadiths to ${outDir}`);
