import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ContributionFrequency, ContributionStatus, FundKind, PaymentMethod } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import {
  CONTRIBUTION_NOTE_MAX,
  DECLINE_REASON_MAX,
  MAX_CONTRIBUTION_MINOR,
  MIN_CONTRIBUTION_MINOR,
  PAYMENT_REFERENCE_MAX
} from '@jbj/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class CreateContributionDto {
  @ApiProperty({
    enum: FundKind,
    description: 'ZAKAT is its own fund and takes no cause or project; SADAQAH needs a causeId; PROJECT needs a projectId.'
  })
  @IsEnum(FundKind)
  fundKind!: FundKind;

  @ApiPropertyOptional({ maxLength: 50, description: 'Required when fundKind is SADAQAH.' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(50)
  causeId?: string;

  @ApiPropertyOptional({ maxLength: 50, description: 'Required when fundKind is PROJECT.' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(50)
  projectId?: string;

  @ApiProperty({ minimum: MIN_CONTRIBUTION_MINOR, maximum: MAX_CONTRIBUTION_MINOR, description: 'Amount in minor units (pence).' })
  @IsInt({ message: 'Enter a valid amount.' })
  @Min(MIN_CONTRIBUTION_MINOR, { message: 'Minimum gift is £1.' })
  @Max(MAX_CONTRIBUTION_MINOR, { message: 'For a gift over £100,000, speak to the treasurer.' })
  amountMinor!: number;

  @ApiPropertyOptional({ enum: ContributionFrequency, default: ContributionFrequency.ONE_OFF })
  @IsOptional()
  @IsEnum(ContributionFrequency)
  frequency?: ContributionFrequency;

  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @ApiPropertyOptional({ maxLength: CONTRIBUTION_NOTE_MAX })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(CONTRIBUTION_NOTE_MAX, { message: `Keep the note under ${CONTRIBUTION_NOTE_MAX} characters.` })
  note?: string;
}

export class MarkPaidDto {
  @ApiProperty({
    minLength: 3,
    maxLength: PAYMENT_REFERENCE_MAX,
    example: 'SJ12AB34CD',
    description: 'The M-Pesa confirmation code or the bank transfer reference from your payment.'
  })
  @Transform(trim)
  @IsString()
  @Length(3, PAYMENT_REFERENCE_MAX, {
    message: `Enter the payment reference from your M-Pesa message or bank receipt (3 to ${PAYMENT_REFERENCE_MAX} characters).`
  })
  paymentReference!: string;

  @ApiPropertyOptional({ maxLength: CONTRIBUTION_NOTE_MAX, description: 'Anything the treasurer should know when matching the payment.' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(CONTRIBUTION_NOTE_MAX, { message: `Keep the note under ${CONTRIBUTION_NOTE_MAX} characters.` })
  note?: string;
}

export class DeclineContributionDto {
  @ApiPropertyOptional({ maxLength: DECLINE_REASON_MAX, example: 'No payment with that code was received.' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(DECLINE_REASON_MAX, { message: `Keep the reason under ${DECLINE_REASON_MAX} characters.` })
  reason?: string;
}

/* ------------------------------ responses ------------------------------ */

export class CauseDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
}

export class CauseListDto {
  @ApiProperty({ type: [CauseDto] }) causes!: CauseDto[];
}

export class PaymentInstructionsDto {
  @ApiPropertyOptional({ type: String, nullable: true, description: 'M-Pesa Paybill number, when published by the treasurer.' })
  paybill!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'M-Pesa Till number, when published by the treasurer.' })
  till!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) bankName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) bankAccountName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) bankAccountNumber!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) bankBranch!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) bankSwift!: string | null;
}

export class ContributionCauseDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

export class ContributionProjectDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
}

export class ContributionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ example: 'JBJ-4F8A21CD', description: 'Your private gift reference; quote it with your payment.' })
  reference!: string;
  @ApiProperty({ enum: FundKind }) fundKind!: FundKind;
  @ApiPropertyOptional({ type: ContributionCauseDto, nullable: true }) cause!: ContributionCauseDto | null;
  @ApiPropertyOptional({ type: ContributionProjectDto, nullable: true }) project!: ContributionProjectDto | null;
  @ApiProperty({ description: 'Amount in minor units (pence).' }) amountMinor!: number;
  @ApiProperty({ example: 'GBP' }) currency!: string;
  @ApiProperty({ enum: ContributionFrequency }) frequency!: ContributionFrequency;
  @ApiProperty({ enum: PaymentMethod }) method!: PaymentMethod;
  @ApiProperty({ enum: ContributionStatus }) status!: ContributionStatus;
  @ApiPropertyOptional({ type: String, nullable: true }) paymentReference!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) note!: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) paidAt!: Date | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) confirmedAt!: Date | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) declinedAt!: Date | null;
  @ApiPropertyOptional({ type: String, nullable: true }) declineReason!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Issued when the treasurer confirms the gift.' })
  receiptNumber!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class ContributionListDto {
  @ApiProperty({ type: [ContributionDto] }) contributions!: ContributionDto[];
}

export class TreasurerGiverDto {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() phone!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) branch!: string | null;
}

export class TreasurerContributionDto extends ContributionDto {
  @ApiProperty({ type: TreasurerGiverDto }) giver!: TreasurerGiverDto;
}

export class GivingQueueDto {
  @ApiProperty({ type: [TreasurerContributionDto], description: 'Oldest claim first.' })
  contributions!: TreasurerContributionDto[];
}
