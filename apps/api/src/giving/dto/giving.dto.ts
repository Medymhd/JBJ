import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ContributionFrequency,
  ContributionStatus,
  FundKind,
  PaymentChannel,
  PaymentMethod,
  PaymentStatus
} from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsObject, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import {
  CONTRIBUTION_NOTE_MAX,
  DECLINE_REASON_MAX,
  MAX_CONTRIBUTION_MINOR,
  MIN_FOREIGN_CONTRIBUTION_MINOR,
  MIN_CONTRIBUTION_MINOR,
  PAYMENT_REFERENCE_MAX
} from '@jbj/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upperTrim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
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

  @ApiProperty({
    minimum: MIN_FOREIGN_CONTRIBUTION_MINOR,
    maximum: MAX_CONTRIBUTION_MINOR,
    description:
      'Amount in cents of `currency`. KES gifts are at least 10,000 cents (KES 100); other currencies at least 100 cents. The per-currency minimum is enforced by the server.'
  })
  @IsInt({ message: 'Enter a valid amount.' })
  @Min(1, { message: 'Enter a valid amount.' })
  @Max(MAX_CONTRIBUTION_MINOR, { message: 'That amount is too large — speak to the treasurer.' })
  amountMinor!: number;

  @ApiPropertyOptional({
    example: 'KES',
    default: 'KES',
    description:
      'ISO code of the currency the member is paying in. KES for M-Pesa and bank transfers; for CARD, any currency the server currently offers (KES plus currencies with a treasurer-published rate that Stripe can present).'
  })
  @IsOptional()
  @Transform(upperTrim)
  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'Choose a supported currency.' })
  currency?: string;

  @ApiPropertyOptional({ enum: ContributionFrequency, default: ContributionFrequency.ONE_OFF })
  @IsOptional()
  @IsEnum(ContributionFrequency)
  frequency?: ContributionFrequency;

  @ApiProperty({
    enum: PaymentMethod,
    description: 'MPESA or BANK for the manual "I have paid" flow; CARD starts a Stripe Checkout payment attempt.'
  })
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
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'JBJ5K7QP',
    description: 'Short account reference for M-Pesa (Paybill account number / prompt reference); at most 8 characters.'
  })
  paymentCode!: string | null;
  @ApiProperty({ enum: FundKind }) fundKind!: FundKind;
  @ApiPropertyOptional({ type: ContributionCauseDto, nullable: true }) cause!: ContributionCauseDto | null;
  @ApiPropertyOptional({ type: ContributionProjectDto, nullable: true }) project!: ContributionProjectDto | null;
  @ApiProperty({ description: 'Amount in cents of `currency` — what the member pays.' }) amountMinor!: number;
  @ApiProperty({ example: 'KES', description: 'The currency the member pays in (KES on M-Pesa and bank transfers; their chosen currency on a card).' })
  currency!: string;
  @ApiProperty({ enum: ContributionFrequency }) frequency!: ContributionFrequency;
  @ApiProperty({ enum: PaymentMethod }) method!: PaymentMethod;
  @ApiProperty({ enum: PaymentChannel, description: 'How the gift was settled; MANUAL until an automatic channel confirms it.' })
  channel!: PaymentChannel;
  @ApiProperty({ enum: ContributionStatus }) status!: ContributionStatus;
  @ApiPropertyOptional({ type: String, nullable: true }) paymentReference!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) note!: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) paidAt!: Date | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) confirmedAt!: Date | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) declinedAt!: Date | null;
  @ApiPropertyOptional({ type: String, nullable: true }) declineReason!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Issued when the treasurer or the verified payment provider confirms the gift.'
  })
  receiptNumber!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class CurrenciesDto {
  @ApiProperty({ example: 'KES', description: 'The books’ currency. Every project budget and ledger total is kept in it.' })
  base!: string;
  @ApiProperty({
    example: 'GBP',
    description: 'The effective currency for this member: their saved preference when it is offered, otherwise KES.'
  })
  preferred!: string;
  @ApiProperty({ type: [String], example: ['KES', 'GBP', 'USD', 'EUR'], description: 'Currencies a member may choose right now.' })
  supported!: string[];
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    example: { GBP: 188.6, USD: 145 },
    description: 'Published rates: KES per one unit of each non-KES supported currency.'
  })
  rates!: Record<string, number>;
}

export class UpdateRatesDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    example: { GBP: 188.6, USD: 145 },
    description:
      'The complete set of published rates as KES per one unit of each currency (two-decimal currencies only, never KES). Currencies left out are withdrawn.'
  })
  @IsObject({ message: 'Send the rates as an object of currency codes to KES values.' })
  rates!: Record<string, number>;
}

export class GivingChannelsDto {
  @ApiProperty({ enum: ['off', 'sandbox', 'live'], description: 'M-Pesa prompt (Daraja STK) availability.' })
  mpesa!: 'off' | 'sandbox' | 'live';
  @ApiProperty({ enum: ['off', 'test', 'live'], description: 'Card (Stripe Checkout) availability; test means test keys.' })
  card!: 'off' | 'test' | 'live';
}

export class StartPaymentDto {
  @ApiProperty({
    enum: [PaymentChannel.STRIPE, PaymentChannel.DARAJA],
    description: 'STRIPE opens a hosted Checkout Session; DARAJA sends an M-Pesa prompt to your registered phone.'
  })
  @IsIn([PaymentChannel.STRIPE, PaymentChannel.DARAJA], { message: 'Choose card or M-Pesa.' })
  channel!: PaymentChannel;
}

export class StartedPaymentDto {
  @ApiProperty() paymentId!: string;
  @ApiProperty({ enum: PaymentChannel }) channel!: PaymentChannel;
  @ApiProperty({ enum: PaymentStatus }) status!: PaymentStatus;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Hosted Checkout URL to open for STRIPE payments.' })
  redirectUrl!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'What the member should do next (e.g. check their phone).' })
  message!: string | null;
}

export class PaymentSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: PaymentChannel }) channel!: PaymentChannel;
  @ApiProperty({ enum: PaymentStatus }) status!: PaymentStatus;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Checkout URL while a card session is still open.' })
  redirectUrl!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) failureReason!: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) expiresAt!: Date | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) succeededAt!: Date | null;
  @ApiProperty() createdAt!: Date;
}

export class ContributionDetailDto {
  @ApiProperty({ type: ContributionDto }) contribution!: ContributionDto;
  @ApiPropertyOptional({ type: PaymentSummaryDto, nullable: true, description: 'The latest payment attempt, when one exists.' })
  payment!: PaymentSummaryDto | null;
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

export class ReviewContributionDto {
  @ApiProperty() id!: string;
  @ApiProperty() reference!: string;
  @ApiProperty({ enum: FundKind }) fundKind!: FundKind;
  @ApiPropertyOptional({ type: ContributionCauseDto, nullable: true }) cause!: ContributionCauseDto | null;
  @ApiPropertyOptional({ type: ContributionProjectDto, nullable: true }) project!: ContributionProjectDto | null;
  @ApiProperty({ description: 'Amount of the gift in cents of `currency`.' }) amountMinor!: number;
  @ApiProperty({ example: 'KES' }) currency!: string;
  @ApiProperty({ enum: ContributionStatus }) status!: ContributionStatus;
  @ApiProperty({ type: TreasurerGiverDto }) giver!: TreasurerGiverDto;
}

/** A payment the automatic channels could not confirm on their own: the treasurer has to look at it. */
export class ReviewPaymentDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: PaymentChannel }) channel!: PaymentChannel;
  @ApiProperty({ enum: PaymentStatus }) status!: PaymentStatus;
  @ApiProperty({ description: 'Amount the provider reported, in cents of `currency`.' }) amountMinor!: number;
  @ApiProperty({ example: 'GBP' }) currency!: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Provider reference (receipt, PaymentIntent id) when known.' })
  providerRef!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: 'duplicate_payment' }) failureCode!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) failureReason!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ type: ReviewContributionDto }) contribution!: ReviewContributionDto;
}

export class GivingReviewDto {
  @ApiProperty({ type: [ReviewPaymentDto], description: 'Payments flagged NEEDS_REVIEW, newest first (up to 50).' })
  payments!: ReviewPaymentDto[];
}
