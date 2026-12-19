import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProposalHoldResolution, ProposalStatus, ProposalVoteChoice, Role } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
  ValidateNested
} from 'class-validator';
import {
  PROPOSAL_BUDGET_ITEMS_MAX,
  PROPOSAL_BUDGET_LABEL_MAX,
  PROPOSAL_CATEGORY_MAX,
  PROPOSAL_DESCRIPTION_MAX,
  PROPOSAL_NOTE_MAX,
  PROPOSAL_SUMMARY_MAX,
  PROPOSAL_TARGET_MAX_MINOR,
  PROPOSAL_TARGET_MIN_MINOR,
  PROPOSAL_TITLE_MAX
} from '@jbj/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/* ------------------------------ requests ------------------------------ */

export class ProposalBudgetItemInputDto {
  @ApiProperty({ maxLength: PROPOSAL_BUDGET_LABEL_MAX, example: 'Solar pump and panels' })
  @Transform(trim)
  @IsString()
  @Length(2, PROPOSAL_BUDGET_LABEL_MAX, {
    message: `Keep each budget line between 2 and ${PROPOSAL_BUDGET_LABEL_MAX} characters.`
  })
  label!: string;

  @ApiProperty({ minimum: 1, description: 'Budget line in minor units (cents), KES.' })
  @IsInt()
  @Min(1)
  @Max(PROPOSAL_TARGET_MAX_MINOR)
  amountMinor!: number;
}

export class CreateProjectProposalDto {
  @ApiProperty({ maxLength: PROPOSAL_TITLE_MAX, example: 'Solar water for the Mtwapa madrasa' })
  @Transform(trim)
  @IsString()
  @Length(4, PROPOSAL_TITLE_MAX, { message: `Keep the title between 4 and ${PROPOSAL_TITLE_MAX} characters.` })
  title!: string;

  @ApiProperty({ maxLength: PROPOSAL_CATEGORY_MAX, example: 'Water' })
  @Transform(trim)
  @IsString()
  @Length(2, PROPOSAL_CATEGORY_MAX, { message: `Keep the category between 2 and ${PROPOSAL_CATEGORY_MAX} characters.` })
  category!: string;

  @ApiProperty({ maxLength: PROPOSAL_SUMMARY_MAX, description: 'One or two sentences for the project card.' })
  @Transform(trim)
  @IsString()
  @Length(10, PROPOSAL_SUMMARY_MAX, { message: `Keep the summary between 10 and ${PROPOSAL_SUMMARY_MAX} characters.` })
  summary!: string;

  @ApiProperty({ maxLength: PROPOSAL_DESCRIPTION_MAX, description: 'The story: what will be done and why.' })
  @Transform(trim)
  @IsString()
  @Length(20, PROPOSAL_DESCRIPTION_MAX, {
    message: `Keep the story between 20 and ${PROPOSAL_DESCRIPTION_MAX.toLocaleString('en-US')} characters.`
  })
  description!: string;

  @ApiProperty({ minimum: PROPOSAL_TARGET_MIN_MINOR, maximum: PROPOSAL_TARGET_MAX_MINOR, description: 'Target in minor units (cents), KES.' })
  @IsInt()
  @Min(PROPOSAL_TARGET_MIN_MINOR, { message: 'Set a target of at least KES 1,000.' })
  @Max(PROPOSAL_TARGET_MAX_MINOR)
  targetMinor!: number;

  @ApiProperty({ type: [ProposalBudgetItemInputDto], minItems: 1, maxItems: PROPOSAL_BUDGET_ITEMS_MAX })
  @IsArray()
  @ArrayMinSize(1, { message: 'Add at least one budget line.' })
  @ArrayMaxSize(PROPOSAL_BUDGET_ITEMS_MAX, { message: `Keep proposals to ${PROPOSAL_BUDGET_ITEMS_MAX} budget lines or fewer.` })
  @ValidateNested({ each: true })
  @Type(() => ProposalBudgetItemInputDto)
  budgetItems!: ProposalBudgetItemInputDto[];
}

export class VoteProposalDto {
  @ApiProperty({ enum: ProposalVoteChoice, description: 'APPROVE or REJECT. Committee members may change their vote until the majority decides.' })
  @IsEnum(ProposalVoteChoice)
  choice!: ProposalVoteChoice;
}

export class ProposalReasonDto {
  @ApiProperty({ maxLength: PROPOSAL_NOTE_MAX, description: 'Public reason shown on the proposal (and in notifications).' })
  @Transform(trim)
  @IsString()
  @Length(3, PROPOSAL_NOTE_MAX, { message: `Write a note between 3 and ${PROPOSAL_NOTE_MAX} characters.` })
  reason!: string;
}

export class ProposalReleaseDto {
  @ApiPropertyOptional({ maxLength: PROPOSAL_NOTE_MAX, description: 'Optional note explaining why the hold was released.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, PROPOSAL_NOTE_MAX, { message: `Keep the note between 3 and ${PROPOSAL_NOTE_MAX} characters.` })
  note?: string;
}

/* ------------------------------ responses ------------------------------ */

export class ProposalUserDto {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() initials!: string;
  @ApiProperty({ enum: Role }) role!: Role;
}

export class ProposalBudgetItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ description: 'Amount in minor units (cents).' }) amountMinor!: number;
  @ApiProperty() sortOrder!: number;
}

export class ProposalVoteDto {
  @ApiProperty({ type: ProposalUserDto }) user!: ProposalUserDto;
  @ApiProperty({ enum: ProposalVoteChoice }) choice!: ProposalVoteChoice;
  @ApiProperty() createdAt!: Date;
}

export class ProposalVotesDto {
  @ApiProperty({ description: 'Active committee members who may vote.' }) committeeSize!: number;
  @ApiProperty({ description: 'Approvals needed to move to the treasurer (simple majority of all active committee members).' })
  required!: number;
  @ApiProperty() approve!: number;
  @ApiProperty() reject!: number;
  @ApiProperty({ type: [ProposalVoteDto], description: 'Recorded votes, oldest first.' }) cast!: ProposalVoteDto[];
}

export class ProposalOverrideDto {
  @ApiProperty({ description: 'Active committee members whose override would release a hold.' }) committeeSize!: number;
  @ApiProperty({ description: 'Override votes needed (two-thirds of active committee members, at least one).' }) required!: number;
  @ApiProperty() count!: number;
}

export class ProjectProposalDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() category!: string;
  @ApiProperty() summary!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ description: 'Funding target in minor units (cents), KES.' }) targetMinor!: number;
  @ApiProperty({ description: 'Sum of the proposal budget lines, in minor units.' }) budgetMinor!: number;
  @ApiProperty({ example: 'KES' }) currency!: string;
  @ApiProperty({ enum: ProposalStatus }) status!: ProposalStatus;
  @ApiProperty({ type: ProposalUserDto }) proposer!: ProposalUserDto;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) committeeDecidedAt!: Date | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) budgetDecidedAt!: Date | null;
  @ApiPropertyOptional({ type: ProposalUserDto, nullable: true }) budgetDecidedBy!: ProposalUserDto | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Treasurer’s public reason when the budget was declined.' })
  budgetNote!: string | null;
  @ApiPropertyOptional({ enum: ProposalStatus, nullable: true, description: 'The status the proposal had before it was placed on hold.' })
  heldFromStatus!: ProposalStatus | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) heldAt!: Date | null;
  @ApiPropertyOptional({ type: ProposalUserDto, nullable: true }) heldBy!: ProposalUserDto | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'The super admin’s public reason for the hold.' })
  holdReason!: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) holdResolvedAt!: Date | null;
  @ApiPropertyOptional({ enum: ProposalHoldResolution, nullable: true }) holdResolution!: ProposalHoldResolution | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) withdrawnAt!: Date | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) publishedAt!: Date | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'The Project created when this proposal was published.' })
  publishedProjectId!: string | null;
  @ApiProperty({ type: [ProposalBudgetItemDto] }) budgetItems!: ProposalBudgetItemDto[];
  @ApiProperty({ type: ProposalVotesDto }) votes!: ProposalVotesDto;
  @ApiProperty({ type: ProposalOverrideDto }) override!: ProposalOverrideDto;
  @ApiProperty({ enum: ProposalVoteChoice, nullable: true, description: 'Your committee vote, if you have one.' })
  myVote!: ProposalVoteChoice | null;
  @ApiProperty({ description: 'True when you have voted to override the current hold.' }) myOverride!: boolean;
  @ApiProperty({ description: 'True when you suggested this project.' }) mine!: boolean;
  @ApiProperty({ description: 'True when you are an active committee member and voting is open.' }) canVote!: boolean;
  @ApiProperty({ description: 'True when you may withdraw it (the proposer, before publication).' }) canWithdraw!: boolean;
  @ApiProperty({ description: 'True when the treasurer may confirm or decline the budget now.' }) canDecideBudget!: boolean;
  @ApiProperty({ description: 'True when a super admin may place this proposal on hold now.' }) canHold!: boolean;
  @ApiProperty({ description: 'True when a super admin may release the current hold.' }) canRelease!: boolean;
  @ApiProperty({ description: 'True when a committee member may vote to override the current hold.' }) canOverride!: boolean;
  @ApiProperty({ description: 'True when a super admin may publish this approved proposal now.' }) canPublish!: boolean;
}

export class ProjectProposalListDto {
  @ApiProperty({ type: [ProjectProposalDto] }) proposals!: ProjectProposalDto[];
  @ApiProperty({ description: 'Active committee members eligible to vote.' }) committeeSize!: number;
}
