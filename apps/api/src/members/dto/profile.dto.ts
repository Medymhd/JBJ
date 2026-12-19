import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role, UserStatus } from '@prisma/client';

export class BranchDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Mombasa' })
  name!: string;

  @ApiPropertyOptional({ type: String, example: 'Kenya', nullable: true })
  location!: string | null;
}

export class ProfileDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Amina Abdalla' })
  fullName!: string;

  @ApiProperty({ example: 'AA' })
  initials!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Same-origin URL of the profile photo, versioned so a new upload is fetched immediately',
    example: '/api/members/ckx123/avatar?v=1797600000000'
  })
  avatarUrl!: string | null;

  @ApiProperty({ example: '+254712345678' })
  phone!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'amina@example.com' })
  email!: string | null;

  @ApiProperty({ enum: Role })
  role!: Role;

  @ApiProperty({ enum: UserStatus })
  status!: UserStatus;

  @ApiPropertyOptional({ type: BranchDto, nullable: true })
  branch!: BranchDto | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  household!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  bio!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Mombasa' })
  location!: string | null;

  @ApiProperty({
    example: 'KES',
    description: 'The currency this member thinks and pays in. KES is the books’ currency; card gifts are charged in this currency.'
  })
  preferredCurrency!: string;

  @ApiProperty()
  phoneVerified!: boolean;

  @ApiProperty()
  joinedAt!: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  lastLoginAt!: Date | null;
}
