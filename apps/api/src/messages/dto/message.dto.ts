import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsString, Length, MaxLength } from 'class-validator';
import { MESSAGE_BODY_MAX } from '@jbj/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class StartConversationDto {
  @ApiProperty({ description: 'The active member you want to message.' })
  @IsString()
  @Length(1, 50)
  memberId!: string;
}

export class SendMessageDto {
  @ApiProperty({ maxLength: MESSAGE_BODY_MAX })
  @Transform(trim)
  @IsString()
  @Length(1, MESSAGE_BODY_MAX, {
    message: `Write a message between 1 and ${MESSAGE_BODY_MAX.toLocaleString('en-US')} characters.`
  })
  body!: string;
}

export class MemberMiniDto {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ example: 'AA' }) initials!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) avatarUrl!: string | null;
  @ApiProperty({ enum: Role }) role!: Role;
  @ApiPropertyOptional({ type: String, nullable: true }) branch!: string | null;
}

export class MessageDto {
  @ApiProperty() id!: string;
  @ApiProperty() conversationId!: string;
  @ApiProperty() body!: string;
  @ApiProperty() senderId!: string;
  @ApiProperty({ description: 'True when you sent this message.' }) mine!: boolean;
  @ApiProperty() createdAt!: Date;
}

export class ConversationDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: MemberMiniDto }) partner!: MemberMiniDto;
  @ApiPropertyOptional({ type: MessageDto, nullable: true }) lastMessage!: MessageDto | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) lastMessageAt!: Date | null;
  @ApiProperty({ description: 'Messages from your partner you have not opened yet.' }) unread!: number;
}

export class ConversationListDto {
  @ApiProperty({ type: [ConversationDto] }) conversations!: ConversationDto[];
}

export class ConversationDetailDto {
  @ApiProperty({ type: ConversationDto }) conversation!: ConversationDto;
  @ApiProperty({ type: [MessageDto], description: 'Oldest first.' }) messages!: MessageDto[];
}

export class ReadStateDto {
  @ApiProperty({ format: 'date-time' }) readAt!: Date;
}

export class UnreadDto {
  @ApiProperty({ description: 'Unread direct messages across all your conversations.' }) unread!: number;
}
