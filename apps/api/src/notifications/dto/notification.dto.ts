import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationKind } from '@prisma/client';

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
}

export class ReadAllResponseDto {
  @ApiProperty({ description: 'How many notifications were marked as read.' })
  updated!: number;
}
