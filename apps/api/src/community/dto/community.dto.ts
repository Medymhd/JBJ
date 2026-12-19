import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PostKind, ReportReason, ReportStatus, Role } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import { COMMENT_BODY_MAX, POST_BODY_MAX, REPORT_NOTE_MAX } from '@jbj/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/* ------------------------------ requests ------------------------------ */

export class ListPostsQueryDto {
  @ApiPropertyOptional({
    enum: ['all', 'notices'],
    default: 'all',
    description: '`notices` returns committee announcements only.'
  })
  @IsOptional()
  @IsIn(['all', 'notices'])
  filter?: 'all' | 'notices';

  @ApiPropertyOptional({
    maxLength: 80,
    description: 'Only posts whose text contains these words (case-insensitive). Combines with `filter=notices` for searching notices.'
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80, { message: 'Keep the search under 80 characters.' })
  q?: string;

  @ApiPropertyOptional({ description: 'The `nextCursor` from the previous page.' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  cursor?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 30, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  limit?: number;
}

export class CreatePostDto {
  @ApiProperty({ maxLength: POST_BODY_MAX, example: 'The monthly food drive is this Saturday after Maghrib.' })
  @Transform(trim)
  @IsString()
  @Length(1, POST_BODY_MAX, { message: `Write something between 1 and ${POST_BODY_MAX.toLocaleString('en-US')} characters.` })
  body!: string;

  @ApiPropertyOptional({
    enum: PostKind,
    default: PostKind.NOTE,
    description: 'ANNOUNCEMENT is accepted only from the committee or a super admin.'
  })
  @IsOptional()
  @IsEnum(PostKind)
  kind?: PostKind;
}

export class CreateCommentDto {
  @ApiProperty({ maxLength: COMMENT_BODY_MAX })
  @Transform(trim)
  @IsString()
  @Length(1, COMMENT_BODY_MAX, {
    message: `Write a comment between 1 and ${COMMENT_BODY_MAX.toLocaleString('en-US')} characters.`
  })
  body!: string;
}

export class ReportPostDto {
  @ApiProperty({ enum: ReportReason })
  @IsEnum(ReportReason)
  reason!: ReportReason;

  @ApiPropertyOptional({ maxLength: REPORT_NOTE_MAX, description: 'Optional context for the committee.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(REPORT_NOTE_MAX, { message: `Keep the note under ${REPORT_NOTE_MAX} characters.` })
  note?: string;
}

export class ResolveReportDto {
  @ApiProperty({ enum: [ReportStatus.RESOLVED, ReportStatus.DISMISSED] })
  @IsIn([ReportStatus.RESOLVED, ReportStatus.DISMISSED])
  status!: 'RESOLVED' | 'DISMISSED';
}

/* ------------------------------ responses ------------------------------ */

export class PostAuthorDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Amina Abdalla' })
  fullName!: string;

  @ApiProperty({ example: 'AA' })
  initials!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Same-origin URL of the profile photo, or null when the member has none'
  })
  avatarUrl!: string | null;

  @ApiProperty({ enum: Role })
  role!: Role;
}

export class CommentDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  body!: string;

  @ApiProperty({ type: PostAuthorDto })
  author!: PostAuthorDto;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ description: 'True when the signed-in member wrote this comment.' })
  mine!: boolean;

  @ApiProperty({ description: 'True when the signed-in member may remove this comment (their own, or a moderator).' })
  canRemove!: boolean;
}

export class PostDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: PostKind })
  kind!: PostKind;

  @ApiProperty()
  body!: string;

  @ApiProperty({ type: PostAuthorDto })
  author!: PostAuthorDto;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ description: 'How many members have reacted.' })
  reactionCount!: number;

  @ApiProperty({ description: 'True when the signed-in member has reacted.' })
  reacted!: boolean;

  @ApiProperty({ description: 'Visible comments on this post.' })
  commentCount!: number;

  @ApiProperty({ type: [CommentDto] })
  comments!: CommentDto[];

  @ApiProperty({ description: 'True when the signed-in member wrote this post.' })
  mine!: boolean;

  @ApiProperty({ description: 'True when the signed-in member may remove this post.' })
  canRemove!: boolean;

  @ApiProperty({ description: 'True when the signed-in member has reported this post.' })
  reported!: boolean;
}

export class PostPageDto {
  @ApiProperty({ type: [PostDto] })
  posts!: PostDto[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Pass as `cursor` to fetch the next (older) page; null on the last page.'
  })
  nextCursor!: string | null;
}

export class ReactionDto {
  @ApiProperty()
  reacted!: boolean;

  @ApiProperty()
  count!: number;
}

export class RemovedContentDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  removedAt!: Date;
}

export class ReportFiledDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ReportReason })
  reason!: ReportReason;

  @ApiProperty()
  createdAt!: Date;
}

export class ReportReporterDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  fullName!: string;
}

export class ReportDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  postId!: string;

  @ApiProperty({ description: 'The reported post as it currently reads.' })
  postBody!: string;

  @ApiProperty({ type: PostAuthorDto })
  postAuthor!: PostAuthorDto;

  @ApiProperty({ type: ReportReporterDto })
  reporter!: ReportReporterDto;

  @ApiProperty({ enum: ReportReason })
  reason!: ReportReason;

  @ApiPropertyOptional({ type: String, nullable: true })
  note!: string | null;

  @ApiProperty()
  createdAt!: Date;
}

export class ReportResolvedDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: ReportStatus })
  status!: ReportStatus;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  reviewedAt!: Date | null;
}
