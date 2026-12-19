import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, Matches } from 'class-validator';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@jbj/shared';

/** PUT /api/me/password — a signed-in member sets a new password for their own account. */
export class SetPasswordDto {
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
  newPassword!: string;
}

export class PasswordChangedDto {
  @ApiProperty({ example: true })
  changed!: boolean;

  @ApiProperty({ example: 2, description: 'Other open sessions for this member that were signed out.' })
  otherSessionsSignedOut!: number;
}
