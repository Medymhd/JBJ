import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, PHONE_MESSAGE, PHONE_PATTERN, normalizePhone } from '@jbj/shared';

const toPhone = ({ value }: { value: unknown }) => (typeof value === 'string' ? normalizePhone(value) : value);
const toOptionalEmail = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().toLowerCase();
  return trimmed === '' ? undefined : trimmed;
};

export class RegisterStartDto {
  @ApiProperty({ description: 'Invitation token from the link the committee shared.' })
  @IsString()
  @IsNotEmpty({ message: 'The invitation token is missing.' })
  @MaxLength(200)
  inviteToken!: string;
}

export class RegisterVerifyDto extends RegisterStartDto {
  @ApiProperty({ example: '123456', description: 'The 6-digit code sent to the invited phone.' })
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  code!: string;
}

export class CompleteRegistrationDto {
  @ApiProperty({ description: 'Ticket returned by register/verify.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  ticket!: string;

  @ApiProperty({
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    description: `At least ${PASSWORD_MIN_LENGTH} characters with an uppercase letter and a number.`
  })
  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, {
    message: `Use at least ${PASSWORD_MIN_LENGTH} characters for your password.`
  })
  @Matches(/[A-Za-z]/, { message: 'Include at least one letter in your password.' })
  @Matches(/[A-Z]/, { message: 'Include at least one uppercase letter in your password.' })
  @Matches(/\d/, { message: 'Include at least one number in your password.' })
  password!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  household?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @ApiPropertyOptional({ example: 'amina@example.com' })
  @Transform(toOptionalEmail)
  @IsOptional()
  @IsEmail({}, { message: 'Enter a valid email address.' })
  email?: string;
}

export class LoginDto {
  @ApiProperty({ example: '+254712345678' })
  @Transform(toPhone)
  @IsString()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty({ message: 'Enter your password.' })
  @MaxLength(128)
  password!: string;
}

export class RequestLoginOtpDto {
  @ApiProperty({ example: '+254712345678' })
  @Transform(toPhone)
  @IsString()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone!: string;
}

export class VerifyLoginOtpDto extends RequestLoginOtpDto {
  @ApiProperty({ example: '123456' })
  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  code!: string;
}
