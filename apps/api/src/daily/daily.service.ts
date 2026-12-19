import { Injectable } from '@nestjs/common';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DailyDto } from './dto/daily.dto';

interface QuranFile {
  translation: string;
  source: string;
  chapters: [number, string, string, string][];
  verses: [number, number, string, string][];
}

interface HadithCollectionFile {
  id: string;
  name: string;
  books: Record<string, string>;
  hadiths: [number, number, string, string][];
}

interface HadithFile {
  source: string;
  collections: HadithCollectionFile[];
}

interface FlatHadith {
  collectionId: string;
  collectionName: string;
  number: number;
  book: string | null;
  arabic: string;
  english: string;
}

const NAIROBI_OFFSET_MS = 3 * 3600_000;

/**
 * Verse and hadith of the day, chosen deterministically from local, read-only
 * copies of the Qur'an (Uthmani script + Saheeh International) and the two
 * Sahih collections (Arabic + English). The whole canon is on disk beside the
 * API — no third-party request is made at runtime, and no text is generated or
 * edited. The sequence advances by one verse and one hadith for each day in
 * East Africa Time, so every member sees the same pair on the same day and the
 * rotation walks the complete books in order.
 */
@Injectable()
export class DailyService {
  private quran: QuranFile | null = null;
  private hadiths: FlatHadith[] | null = null;
  private hadithSource = 'sunnah.com';
  private cached: { date: string; payload: DailyDto } | null = null;

  today(now = new Date()): DailyDto {
    const shifted = new Date(now.getTime() + NAIROBI_OFFSET_MS);
    const year = shifted.getUTCFullYear();
    const month = shifted.getUTCMonth() + 1;
    const day = shifted.getUTCDate();
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (this.cached?.date === date) return this.cached.payload;

    const quran = this.loadQuran();
    const hadiths = this.loadHadiths();
    // Days since 1970-01-01: the same day number for everyone on the same Nairobi date.
    const dayNumber = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);

    const verseIndex = ((dayNumber % quran.verses.length) + quran.verses.length) % quran.verses.length;
    const [surah, ayah, arabic, english] = quran.verses[verseIndex]!;
    const chapter = quran.chapters[surah - 1] ?? [surah, '', '', ''];

    const hadithIndex = ((dayNumber % hadiths.length) + hadiths.length) % hadiths.length;
    const hadith = hadiths[hadithIndex]!;

    const payload: DailyDto = {
      date,
      verse: {
        surah,
        ayah,
        surahName: chapter[1],
        surahNameArabic: chapter[2],
        surahMeaning: chapter[3],
        reference: `${surah}:${ayah}`,
        arabic,
        english,
        translation: quran.translation,
        source: quran.source
      },
      hadith: {
        collection: hadith.collectionName,
        number: hadith.number,
        book: hadith.book,
        reference: `${hadith.collectionName} ${hadith.number}`,
        arabic: hadith.arabic,
        english: hadith.english,
        source: this.hadithSource
      }
    };
    this.cached = { date, payload };
    return payload;
  }

  /**
   * Finds `apps/api/content` from wherever this file was compiled (dist, dist-test
   * or ts-node) without depending on the process's working directory.
   */
  private contentPath(name: string) {
    let dir = __dirname;
    for (let i = 0; i < 6; i += 1) {
      const candidate = join(dir, 'content');
      if (existsSync(join(candidate, 'quran.json'))) return join(candidate, name);
      dir = join(dir, '..');
    }
    return join(process.cwd(), 'content', name);
  }

  private loadQuran(): QuranFile {
    if (this.quran) return this.quran;
    const parsed = JSON.parse(readFileSync(this.contentPath('quran.json'), 'utf8')) as QuranFile;
    if (!Array.isArray(parsed.verses) || parsed.verses.length === 0) {
      throw new Error('The local Qur’an copy is missing or empty.');
    }
    this.quran = parsed;
    return parsed;
  }

  private loadHadiths(): FlatHadith[] {
    if (this.hadiths) return this.hadiths;
    const parsed = JSON.parse(readFileSync(this.contentPath('hadith.json'), 'utf8')) as HadithFile;
    const list: FlatHadith[] = [];
    for (const collection of parsed.collections) {
      for (const [number, bookId, arabic, english] of collection.hadiths) {
        const book = collection.books[String(bookId)];
        list.push({
          collectionId: collection.id,
          collectionName: collection.name,
          number,
          book: book ? book : null,
          arabic,
          english
        });
      }
    }
    if (list.length === 0) throw new Error('The local hadith copies are missing or empty.');
    this.hadithSource = parsed.source;
    this.hadiths = list;
    return list;
  }
}
