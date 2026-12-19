import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PostKind, ReactionType, ReportReason, ReportStatus, Role } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested
} from 'class-validator';
import {
  COMMENT_BODY_MAX,
  POLL_DEFAULT_DURATION_DAYS,
  POLL_DURATION_DAYS,
  POLL_OPTION_LABEL_MAX,
  POLL_OPTION_MAX,
  POLL_OPTION_MIN,
  POST_BODY_MAX,
  REPORT_NOTE_MAX
} from '@jbj/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimEach = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((item) => (typeof item === 'string' ? item.trim() : item)) : value;
const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? (value.trim() === '' ? undefined : value.trim()) : value;
const uniqueStrings = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? [...new Set(value)] : value;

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

export class CreatePollDto {
  @ApiProperty({
    type: [String],
    minItems: POLL_OPTION_MIN,
    maxItems: POLL_OPTION_MAX,
    example: ['Saturday 26 December', 'Saturday 2 January', 'Saturday 9 January'],
    description: 'Between two and six answers; each must have its own wording.'
  })
  @Transform(trimEach)
  @IsArray()
  @ArrayMinSize(POLL_OPTION_MIN, { message: `Add at least ${POLL_OPTION_MIN} options.` })
  @ArrayMaxSize(POLL_OPTION_MAX, { message: `Keep polls to ${POLL_OPTION_MAX} options or fewer.` })
  @IsString({ each: true })
  @Length(1, POLL_OPTION_LABEL_MAX, {
    each: true,
    message: `Each option needs between 1 and ${POLL_OPTION_LABEL_MAX} characters.`
  })
  options!: string[];

  @ApiPropertyOptional({ default: false, description: 'Let members pick more than one option.' })
  @IsOptional()
  @IsBoolean()
  allowMultiple?: boolean;

  @ApiPropertyOptional({
    minimum: 2,
    maximum: POLL_OPTION_MAX,
    description: 'Most options one member may pick. Only allowed with `allowMultiple` and never more than the number of options.'
  })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(POLL_OPTION_MAX)
  maxSelections?: number;

  @ApiPropertyOptional({
    enum: [...POLL_DURATION_DAYS],
    default: POLL_DEFAULT_DURATION_DAYS,
    description: 'Days until the poll closes on its own (1, 3, 7 or 14).'
  })
  @IsOptional()
  @IsIn([...POLL_DURATION_DAYS], { message: 'Choose 1, 3, 7 or 14 days.' })
  durationDays?: number;
}

export class CreatePostDto {
  @ApiProperty({
    maxLength: POST_BODY_MAX,
    example: 'The monthly food drive is this Saturday after Maghrib.',
    description: 'The note or notice text; for a poll, the question itself.'
  })
  @Transform(trim)
  @IsString()
  @Length(1, POST_BODY_MAX, { message: `Write something between 1 and ${POST_BODY_MAX.toLocaleString('en-US')} characters.` })
  body!: string;

  @ApiPropertyOptional({
    enum: PostKind,
    default: PostKind.NOTE,
    description:
      'POLL needs `poll`; ANNOUNCEMENT is accepted only from the committee or a super admin. NOTE and RECOMMENDATION are open to every approved member.'
  })
  @IsOptional()
  @IsEnum(PostKind, { message: 'Choose a valid post type.' })
  kind?: PostKind;

  @ApiPropertyOptional({
    type: CreatePollDto,
    description: 'Required when `kind` is POLL and rejected for every other kind.'
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => CreatePollDto)
  poll?: CreatePollDto;
}

export class CreateCommentDto {
  @ApiProperty({ maxLength: COMMENT_BODY_MAX })
  @Transform(trim)
  @IsString()
  @Length(1, COMMENT_BODY_MAX, {
    message: `Write a comment between 1 and ${COMMENT_BODY_MAX.toLocaleString('en-US')} characters.`
  })
  body!: string;

  @ApiPropertyOptional({
    maxLength: 50,
    description:
      'The comment being replied to. Replies sit one level under the top-level comment; mention a member with `@Full Name` to notify them.'
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  @MaxLength(50)
  parentId?: string;
}

export class ToggleReactionDto {
  @ApiPropertyOptional({
    enum: ReactionType,
    default: ReactionType.DUA,
    description: 'Picking your current reaction again removes it; picking another changes it.'
  })
  @IsOptional()
  @IsEnum(ReactionType, { message: 'Choose Du‘a, Mashallah, JazakAllah khair or Congratulate.' })
  type?: ReactionType;
}

export class PinPostDto {
  @ApiProperty({ description: 'True to pin the notice to the top; false to unpin it.' })
  @IsBoolean()
  pinned!: boolean;
}

export class ResolvePostDto {
  @ApiProperty({ description: 'True to mark the recommendation resolved; false to reopen it.' })
  @IsBoolean()
  resolved!: boolean;
}

export class VotePollDto {
  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: POLL_OPTION_MAX,
    description: 'The option ids you are choosing. One for a single-answer poll; up to the limit for a multiple-answer poll.'
  })
  @Transform(uniqueStrings)
  @IsArray()
  @ArrayMinSize(1, { message: 'Choose an option first.' })
  @ArrayMaxSize(POLL_OPTION_MAX, { message: `Choose at most ${POLL_OPTION_MAX} options.` })
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  optionIds!: string[];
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

export class ReactionTallyDto {
  @ApiProperty({ enum: ReactionType })
  type!: ReactionType;

  @ApiProperty({ description: 'Members who chose this reaction.' })
  count!: number;

  @ApiProperty({ type: [PostAuthorDto], description: 'The members behind this reaction, oldest first — names for the who-reacted popover.' })
  reactors!: PostAuthorDto[];
}

export class PollOptionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Saturday 2 January' })
  label!: string;

  @ApiProperty({ description: 'How many members chose this option. Zero while results are hidden.' })
  count!: number;

  @ApiProperty({ description: 'Share of voters who chose this option, rounded to a whole percent. Zero while results are hidden.' })
  percent!: number;

  @ApiProperty({ description: 'True when this is one of your choices.' })
  selected!: boolean;
}

export class PollDto {
  @ApiProperty({ type: String, format: 'date-time', description: 'When the poll closes on its own.' })
  closesAt!: Date;

  @ApiProperty({ description: 'True once the poll has closed, early or at `closesAt`.' })
  closed!: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When it was closed early; null if it has not been.' })
  closedAt!: Date | null;

  @ApiProperty({ description: 'True when members may pick more than one option.' })
  allowMultiple!: boolean;

  @ApiProperty({ type: Number, nullable: true, description: 'Most options one member may pick, or null for no limit beyond the options.' })
  maxSelections!: number | null;

  @ApiProperty({ description: 'How many members have voted. Zero while results are hidden.' })
  totalVotes!: number;

  @ApiProperty({ type: [PollOptionDto] })
  options!: PollOptionDto[];

  @ApiProperty({ description: 'True when you have voted.' })
  voted!: boolean;

  @ApiProperty({ type: [String], description: 'The option ids you chose; empty when you have not voted.' })
  yourOptionIds!: string[];

  @ApiProperty({
    description: 'Counts are returned only once you have voted, the poll has closed, or you asked it or moderate the room.'
  })
  resultsVisible!: boolean;

  @ApiProperty({ description: 'True when you may close it early (the member who asked, or a moderator).' })
  canClose!: boolean;

  @ApiProperty({ description: 'True when you may send the one-time reminder (the member who asked, still open, not yet reminded).' })
  canRemind!: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When the one-time reminder was sent, or null.' })
  remindedAt!: Date | null;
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

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Top-level comment this reply belongs to; null for top-level comments.'
  })
  parentId!: string | null;
}

export class PostDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ enum: PostKind })
  kind!: PostKind;

  @ApiProperty({ description: 'The note or notice text; for a poll, the question itself.' })
  body!: string;

  @ApiProperty({ type: PostAuthorDto })
  author!: PostAuthorDto;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty({ description: 'How many members have reacted (any reaction).' })
  reactionCount!: number;

  @ApiProperty({ description: 'True when the signed-in member has reacted.' })
  reacted!: boolean;

  @ApiProperty({ enum: ReactionType, nullable: true, description: 'The signed-in member’s reaction, or null.' })
  myReaction!: ReactionType | null;

  @ApiProperty({ type: [ReactionTallyDto], description: 'Reactions present on the post, with the members behind them.' })
  reactions!: ReactionTallyDto[];

  @ApiProperty({ description: 'Visible comments on this post, oldest first; replies carry `parentId`.' })
  commentCount!: number;

  @ApiProperty({ type: [CommentDto] })
  comments!: CommentDto[];

  @ApiProperty({ description: 'True when the signed-in member wrote this post.' })
  mine!: boolean;

  @ApiProperty({ description: 'True when the signed-in member may remove this post.' })
  canRemove!: boolean;

  @ApiProperty({ description: 'True when the signed-in member has reported this post.' })
  reported!: boolean;

  @ApiProperty({ description: 'True when a moderator has pinned this notice to the top of the feed.' })
  pinned!: boolean;

  @ApiProperty({ description: 'True when the signed-in member may pin or unpin it (moderators, on notices).' })
  canPin!: boolean;

  @ApiProperty({ description: 'True when the signed-in member has acknowledged reading this notice.' })
  acknowledged!: boolean;

  @ApiProperty({ description: 'How many members have acknowledged this notice.' })
  acknowledgementCount!: number;

  @ApiProperty({ description: 'True on notices, where members can tap “I’ve read this”.' })
  canAcknowledge!: boolean;

  @ApiProperty({ description: 'True when the signed-in member may mark a recommendation resolved (author or moderator).' })
  canResolve!: boolean;

  @ApiProperty({ description: 'True when a recommendation has been marked resolved.' })
  resolved!: boolean;

  @ApiProperty({ type: PollDto, nullable: true, description: 'Present on POLL posts.' })
  poll!: PollDto | null;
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

  @ApiProperty({ description: 'How many members have reacted (any reaction).' })
  count!: number;

  @ApiProperty({ enum: ReactionType, nullable: true, description: 'Your reaction after the toggle, or null.' })
  myReaction!: ReactionType | null;

  @ApiProperty({ type: [ReactionTallyDto] })
  reactions!: ReactionTallyDto[];
}

export class AcknowledgementDto {
  @ApiProperty()
  acknowledged!: boolean;

  @ApiProperty({ description: 'How many members have acknowledged the notice.' })
  count!: number;
}

export class PollReminderDto {
  @ApiProperty({ description: 'How many members who had not voted were notified.' })
  notified!: number;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When the reminder was sent; null when nobody needed one.' })
  remindedAt!: Date | null;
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
