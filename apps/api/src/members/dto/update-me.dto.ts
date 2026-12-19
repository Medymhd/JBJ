import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upperTrim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

const trimToNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

const emailToNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().toLowerCase();
  return trimmed === '' ? null : trimmed;
};

/**
 * PATCH /api/me. Omitted fields stay as they are; sending null (or an empty
 * string for the text fields) clears that field. Phone, role and status are
 * deliberately absent: identity belongs to the committee, not to this form.
 */
export class UpdateMeDto {
  @ApiPropertyOptional({ example: 'Medy Baloch', description: '2 to 120 characters' })
  @Transform(trim)
  @IsOptional()
  @IsString({ message: 'Enter your full name.' })
  @Length(2, 120, { message: 'Enter your full name (2 to 120 characters).' })
  fullName?: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'amina@example.com', description: 'Send null or an empty string to remove the email' })
  @Transform(emailToNull)
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254, { message: 'That email address is too long.' })
  email?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Send null or an empty string to clear' })
  @Transform(trimToNull)
  @IsOptional()
  @IsString({ message: 'That household name is not valid.' })
  @MaxLength(120, { message: 'Keep this under 120 characters.' })
  household?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Mombasa', description: 'Town or city. Send null or an empty string to clear' })
  @Transform(trimToNull)
  @IsOptional()
  @IsString({ message: 'That location is not valid.' })
  @MaxLength(120, { message: 'Keep this under 120 characters.' })
  location?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'A short introduction. Send null or an empty string to clear' })
  @Transform(trimToNull)
  @IsOptional()
  @IsString({ message: 'That introduction is not valid.' })
  @MaxLength(500, { message: 'Keep your introduction under 500 characters.' })
  bio?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Branch id, or null to clear the branch' })
  @Transform(trimToNull)
  @IsOptional()
  @IsString({ message: 'That branch is not valid.' })
  @MaxLength(50, { message: 'That branch is not valid.' })
  branchId?: string | null;

  @ApiPropertyOptional({
    example: 'GBP',
    description: 'ISO code of the currency you think and pay in. Must be KES or a currency the treasurer has published a rate for.'
  })
  @Transform(upperTrim)
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'Choose a supported currency.' })
  preferredCurrency?: string;
}

export class UploadAvatarDto {
  @ApiProperty({
    description:
      'A square JPEG, PNG or WebP picture as a data URL. The web app crops and resizes to 512px before sending; the API accepts up to 1.2 MB decoded.',
    example: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ…'
  })
  @IsString({ message: 'Choose an image to upload.' })
  @MaxLength(1_650_000, { message: 'That image is too large. Choose one under 1.2 MB.' })
  image!: string;
}
