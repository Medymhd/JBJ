import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { InvitationStatus, Role } from '@prisma/client';
import { ProfileDto } from '../../members/dto/profile.dto';

export class InviteInfoDto {
  @ApiProperty({ example: 'Amina Abdalla' })
  fullName!: string;

  @ApiProperty({ example: '+254 ••• ••• 78' })
  phoneMasked!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Mombasa' })
  branch!: string | null;

  @ApiProperty({ enum: Role, description: 'The role this invitation offers; it is applied when the committee approves the member.' })
  role!: Role;

  @ApiProperty({ enum: InvitationStatus })
  status!: InvitationStatus;

  @ApiProperty()
  expired!: boolean;

  @ApiProperty()
  expiresAt!: Date;
}

export class OtpSentDto {
  @ApiProperty({ example: true })
  sent!: boolean;

  @ApiProperty({ example: 600, description: 'Seconds until the code expires.' })
  expiresInSeconds!: number;

  @ApiPropertyOptional({
    description: 'Only present outside production, with the local console SMS driver.'
  })
  devCode?: string;
}

export class RegistrationTicketDto {
  @ApiProperty({ description: 'Short-lived ticket proving the invited phone was verified.' })
  ticket!: string;

  @ApiProperty()
  expiresAt!: Date;
}

export class LoginResponseDto {
  @ApiProperty({ type: ProfileDto })
  user!: ProfileDto;
}

export class LogoutResponseDto {
  @ApiProperty({ example: true })
  ok!: boolean;
}
