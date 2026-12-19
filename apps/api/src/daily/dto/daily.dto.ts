import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class DailyVerseDto {
  @ApiProperty({ example: 2, description: 'Surah number, 1–114.' }) surah!: number;
  @ApiProperty({ example: 153, description: 'Ayah number within the surah.' }) ayah!: number;
  @ApiProperty({ example: 'Al-Baqarah', description: 'Surah name in Latin script.' }) surahName!: string;
  @ApiProperty({ example: 'البقرة', description: 'Surah name in Arabic.' }) surahNameArabic!: string;
  @ApiProperty({ example: 'The Cow', description: 'English meaning of the surah name.' }) surahMeaning!: string;
  @ApiProperty({ example: '2:153', description: 'Surah:ayah reference.' }) reference!: string;
  @ApiProperty({ description: 'The complete ayah in the Uthmani script (Hafs).' }) arabic!: string;
  @ApiProperty({ description: 'The English translation of this ayah (a meaning, not the Qur’an itself).' }) english!: string;
  @ApiProperty({ example: 'Saheeh International' }) translation!: string;
  @ApiProperty({ example: 'Quran.com' }) source!: string;
}

export class DailyHadithDto {
  @ApiProperty({ example: 'Sahih al-Bukhari', enum: ['Sahih al-Bukhari', 'Sahih Muslim'] }) collection!: string;
  @ApiProperty({ example: 1, description: 'Hadith number in the collection’s standard numbering.' }) number!: number;
  @ApiPropertyOptional({ type: String, nullable: true, example: 'Revelation', description: 'Book of the collection, when known.' })
  book!: string | null;
  @ApiProperty({ example: 'Sahih al-Bukhari 1' }) reference!: string;
  @ApiProperty({ description: 'The complete narration in Arabic as published, including its chain of transmission.' }) arabic!: string;
  @ApiProperty({ description: 'The English translation of the narration.' }) english!: string;
  @ApiProperty({ example: 'sunnah.com' }) source!: string;
}

export class DailyDto {
  @ApiProperty({ example: '2026-12-19', description: 'The day in East Africa Time (Africa/Nairobi).' }) date!: string;
  @ApiProperty({ type: DailyVerseDto }) verse!: DailyVerseDto;
  @ApiProperty({ type: DailyHadithDto }) hadith!: DailyHadithDto;
}
