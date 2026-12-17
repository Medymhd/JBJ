import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { InvitationStatus, Role } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min
} from 'class-validator';
import { normalizePhone } from '../../common/phone';
import { BranchDto } from '../../members/dto/profile.dto';

const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
const PHONE_MESSAGE = 'Enter a phone number with a country code, for example +254712345678.';

const toPhone = ({ value }: { value: unknown }) => (typeof value === 'string' ? normalizePhone(value) : value);

export class CreateInvitationDto {
  @ApiProperty({ example: '+254712345678' })
  @Transform(toPhone)
  @IsString()
  @Matches(PHONE_PATTERN, { message: PHONE_MESSAGE })
  phone!: string;

  @ApiProperty({ example: 'Amina Abdalla' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 120, { message: 'Enter the full name of the person you are inviting.' })
  fullName!: string;

  @ApiPropertyOptional({ enum: Role, default: Role.MEMBER, description: 'Only a super admin can invite above MEMBER.' })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({ description: 'Branch id from GET /api/admin/branches.' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  branchId?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 90, default: 14 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  expiresInDays?: number;
}

export class ListInvitationsQueryDto {
  @ApiPropertyOptional({ enum: InvitationStatus })
  @IsOptional()
  @IsEnum(InvitationStatus)
  status?: InvitationStatus;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ChangeRoleDto {
  @ApiProperty({ enum: Role })
  @IsEnum(Role)
  role!: Role;
}

export class ListAuditQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({ example: 'member.approved', description: 'Filter by exact action name.' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  action?: string;

  @ApiPropertyOptional({ description: 'Filter by the member who performed the action.' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  actorId?: string;
}

export class ActorDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Yusuf Mohamed' })
  fullName!: string;
}

export class InvitationDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: '+254712345678' })
  phone!: string;

  @ApiProperty({ example: 'Amina Abdalla' })
  fullName!: string;

  @ApiProperty({ enum: Role })
  role!: Role;

  @ApiProperty({ enum: InvitationStatus })
  status!: InvitationStatus;

  @ApiPropertyOptional({ type: BranchDto, nullable: true })
  branch!: BranchDto | null;

  @ApiPropertyOptional({ type: ActorDto, nullable: true })
  invitedBy!: ActorDto | null;

  @ApiProperty()
  expiresAt!: Date;

  @ApiProperty()
  createdAt!: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  verifiedAt!: Date | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  acceptedAt!: Date | null;

  @ApiProperty({ description: 'True when the invitation is still pending but past its expiry.' })
  expired!: boolean;
}

export class InvitationCreatedDto extends InvitationDto {
  @ApiProperty({ description: 'Share this token only in the invitation link. It is not stored in plain text.' })
  inviteToken!: string;

  @ApiProperty({ example: 'http://127.0.0.1:5173/join?invite=...' })
  inviteUrl!: string;
}

export class AuditEntryDto {
  @ApiProperty()
  id!: string;

  @ApiPropertyOptional({ type: ActorDto, nullable: true })
  actor!: ActorDto | null;

  @ApiProperty({ example: 'member.approved' })
  action!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'user' })
  targetType!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  targetId!: string | null;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true, nullable: true })
  metadata!: Record<string, unknown> | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  ip!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  userAgent!: string | null;

  @ApiProperty()
  createdAt!: Date;
}
