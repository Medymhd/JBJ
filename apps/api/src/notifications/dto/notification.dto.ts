import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationKind } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ListNotificationsQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @ApiPropertyOptional({ description: 'The `nextCursor` from the previous page (older notifications).' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  cursor?: string;
}

export class NotificationDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: NotificationKind })
  kind!: NotificationKind;

  @ApiProperty()
  title!: string;

  @ApiProperty()
  body!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'In-app path to open, when there is one.' })
  link!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  readAt!: Date | null;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ description: 'True while the notification has not been read.' })
  unread!: boolean;
}

export class NotificationListDto {
  @ApiProperty({ type: [NotificationDto] })
  notifications!: NotificationDto[];

  @ApiProperty({ description: 'How many of your notifications are still unread.' })
  unreadCount!: number;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Pass as `cursor` to fetch older notifications; null when there are no older ones.'
  })
  nextCursor?: string | null;
}

export class ReadAllResponseDto {
  @ApiProperty({ description: 'How many notifications were marked as read.' })
  updated!: number;
}
