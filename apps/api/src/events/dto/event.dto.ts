import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EventStatus, RsvpStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsISO8601, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import {
  EVENT_DESCRIPTION_MAX,
  EVENT_TAG_MAX,
  EVENT_TITLE_MAX,
  EVENT_VENUE_MAX,
  MAX_EVENT_CAPACITY
} from '@jbj/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class SuggestEventDto {
  @ApiProperty({ maxLength: EVENT_TITLE_MAX, example: 'Community iftar' })
  @Transform(trim)
  @IsString()
  @Length(3, EVENT_TITLE_MAX, { message: `Keep the title between 3 and ${EVENT_TITLE_MAX} characters.` })
  title!: string;

  @ApiProperty({ maxLength: EVENT_VENUE_MAX, example: 'Jamnagar House Masjid' })
  @Transform(trim)
  @IsString()
  @Length(2, EVENT_VENUE_MAX, { message: `Keep the venue between 2 and ${EVENT_VENUE_MAX} characters.` })
  venue!: string;

  @ApiProperty({ maxLength: EVENT_TAG_MAX, example: 'Religious' })
  @Transform(trim)
  @IsString()
  @Length(2, EVENT_TAG_MAX, { message: `Keep the label between 2 and ${EVENT_TAG_MAX} characters.` })
  tag!: string;

  @ApiProperty({ format: 'date-time', description: 'ISO 8601 date and time.' })
  @IsISO8601({}, { message: 'Choose a valid date and time.' })
  startsAt!: string;

  @ApiProperty({ description: 'True for a whole-day entry, where only the date matters.' })
  @IsBoolean()
  allDay!: boolean;

  @ApiPropertyOptional({ maxLength: EVENT_DESCRIPTION_MAX })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(EVENT_DESCRIPTION_MAX, { message: `Keep the description under ${EVENT_DESCRIPTION_MAX} characters.` })
  description?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_EVENT_CAPACITY, description: 'Places available; omit for no limit.' })
  @IsOptional()
  @IsInt({ message: 'Enter a whole number for places.' })
  @Min(1, { message: 'Places must be at least 1.' })
  @Max(MAX_EVENT_CAPACITY, { message: `Places cannot exceed ${MAX_EVENT_CAPACITY}.` })
  capacity?: number;
}

export class RsvpDto {
  @ApiProperty({ enum: RsvpStatus })
  @IsEnum(RsvpStatus)
  status!: RsvpStatus;
}

export class EventDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) description!: string | null;
  @ApiProperty() venue!: string;
  @ApiProperty() tag!: string;
  @ApiProperty({ format: 'date-time' }) startsAt!: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) endsAt!: Date | null;
  @ApiProperty() allDay!: boolean;
  @ApiPropertyOptional({ type: Number, nullable: true }) capacity!: number | null;
  @ApiProperty({ enum: EventStatus }) status!: EventStatus;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) publishedAt!: Date | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Name of the member who suggested the event.' })
  createdByName!: string | null;
  @ApiProperty({ description: 'Members going.' }) attending!: number;
  @ApiProperty({ description: 'Members who answered maybe.' }) maybe!: number;
  @ApiProperty({ description: 'Members who cannot make it.' }) unable!: number;
  @ApiPropertyOptional({ enum: RsvpStatus, nullable: true, description: 'Your own reply, if you have given one.' })
  myRsvp!: RsvpStatus | null;
  @ApiProperty({ description: 'True when you suggested this event.' }) mine!: boolean;
  @ApiProperty({ description: 'True for committee members and super admins.' }) canManage!: boolean;
  @ApiProperty() createdAt!: Date;
}

export class EventListDto {
  @ApiProperty({ type: [EventDto] }) events!: EventDto[];
}
