import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  InvitationStatus,
  MotionVoteChoice,
  Role,
  RoleChangeRequestStatus,
  RoleMotionStatus,
  RoleMotionType,
  UserStatus
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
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
import {
  PHONE_MESSAGE,
  PHONE_PATTERN,
  ROLE_CHANGE_REASON_MAX,
  ROLE_MOTION_REASON_MAX,
  normalizePhone
} from '@jbj/shared';
import { BranchDto, ProfileDto } from '../../members/dto/profile.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};
const upperTrim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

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

  @ApiPropertyOptional({
    enum: Role,
    default: Role.MEMBER,
    description:
      'Committee and super admins may invite MEMBER, COMMITTEE or TREASURER; only a super admin may invite SUPER_ADMIN. Elevated roles need a different approver.'
  })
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

  @ApiProperty({ maxLength: ROLE_CHANGE_REASON_MAX, example: 'Taking over as treasurer after the AGM.' })
  @Transform(trim)
  @IsString()
  @Length(3, ROLE_CHANGE_REASON_MAX, { message: `Write a short reason (3 to ${ROLE_CHANGE_REASON_MAX} characters).` })
  reason!: string;

  @ApiPropertyOptional({
    description:
      'Required when demoting another super admin while only the acting super admin would remain. With three or more active super admins the change waits for another super admin to confirm instead.'
  })
  @IsOptional()
  @IsBoolean()
  confirmSuperAdmin?: boolean;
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

/* ------------------------------ Members & roles ----------------------------- */

export class ListAdminMembersQueryDto {
  @ApiPropertyOptional({ example: 'Amina', description: 'Search by name, phone or email.' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ enum: Role })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({ description: 'Branch id from GET /api/admin/branches.' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  branchId?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class PendingApprovalDto extends ProfileDto {
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Who sent the invitation; null on legacy rows.' })
  invitedById!: string | null;

  @ApiProperty({ description: 'True when you are allowed to approve or decline this request.' })
  canDecide!: boolean;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Why you cannot decide this request (for example, you sent an elevated invitation).'
  })
  decisionHint!: string | null;
}

export class AdminMemberListDto {
  @ApiProperty({ type: [ProfileDto], description: 'Active members, newest first.' })
  members!: ProfileDto[];

  @ApiProperty({ example: 3, description: 'Active committee members right now.' })
  activeCommittee!: number;

  @ApiProperty({ example: 2, description: 'Active super admins right now.' })
  activeSuperAdmins!: number;
}

export class RolePersonDto {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() initials!: string;
  @ApiProperty({ enum: Role }) role!: Role;
}

export class RoleChangeRequestDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: RolePersonDto }) target!: RolePersonDto;
  @ApiProperty({ type: RolePersonDto }) requestedBy!: RolePersonDto;
  @ApiProperty({ enum: Role }) fromRole!: Role;
  @ApiProperty({ enum: Role }) toRole!: Role;
  @ApiProperty() reason!: string;
  @ApiProperty({ enum: RoleChangeRequestStatus }) status!: RoleChangeRequestStatus;
  @ApiPropertyOptional({ type: RolePersonDto, nullable: true }) confirmedBy!: RolePersonDto | null;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) decidedAt!: Date | null;
  @ApiProperty({ description: 'True when you are an active super admin who may confirm or decline this request.' })
  canDecide!: boolean;
}

export class RoleChangeResultDto {
  @ApiProperty({ description: 'True when the role changed now; false when another super admin must confirm first.' })
  applied!: boolean;
  @ApiPropertyOptional({ type: ProfileDto, nullable: true })
  profile!: ProfileDto | null;
  @ApiPropertyOptional({ type: RoleChangeRequestDto, nullable: true })
  request!: RoleChangeRequestDto | null;
  @ApiProperty({ example: 'Role updated.' })
  message!: string;
}

export class CreateRoleMotionDto {
  @ApiProperty({ enum: RoleMotionType })
  @IsEnum(RoleMotionType)
  type!: RoleMotionType;

  @ApiProperty({ description: 'The active member the motion is about.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  userId!: string;

  @ApiProperty({ maxLength: ROLE_MOTION_REASON_MAX, description: 'Why the committee should vote on this.' })
  @Transform(trim)
  @IsString()
  @Length(3, ROLE_MOTION_REASON_MAX, { message: `Write a reason between 3 and ${ROLE_MOTION_REASON_MAX} characters.` })
  reason!: string;
}

export class VoteRoleMotionDto {
  @ApiProperty({ enum: MotionVoteChoice })
  @IsEnum(MotionVoteChoice)
  choice!: MotionVoteChoice;
}

export class ListRoleMotionsQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class RoleMotionVoteDto {
  @ApiProperty({ type: RolePersonDto }) user!: RolePersonDto;
  @ApiProperty({ enum: MotionVoteChoice }) choice!: MotionVoteChoice;
  @ApiProperty() createdAt!: Date;
}

export class RoleMotionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: RoleMotionType }) type!: RoleMotionType;
  @ApiProperty({ type: RolePersonDto }) target!: RolePersonDto;
  @ApiProperty({ type: RolePersonDto }) openedBy!: RolePersonDto;
  @ApiProperty() reason!: string;
  @ApiProperty({ enum: RoleMotionStatus }) status!: RoleMotionStatus;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() expiresAt!: Date;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) decidedAt!: Date | null;
  @ApiProperty({ description: 'Active committee members who may vote on this motion (the subject is excluded on a demotion).' })
  eligibleVoters!: number;
  @ApiProperty({ description: 'Approvals needed to apply the motion.' })
  required!: number;
  @ApiProperty() approve!: number;
  @ApiProperty() reject!: number;
  @ApiProperty({ type: [RoleMotionVoteDto] }) votes!: RoleMotionVoteDto[];
  @ApiPropertyOptional({ enum: MotionVoteChoice, nullable: true }) myVote!: MotionVoteChoice | null;
  @ApiProperty({ description: 'True when you are an eligible committee member and the motion is still open.' })
  canVote!: boolean;
}

export class RoleMotionListDto {
  @ApiProperty({ type: [RoleMotionDto] }) motions!: RoleMotionDto[];
  @ApiProperty({ description: 'Active committee members right now.' }) activeCommittee!: number;
  @ApiProperty({ description: 'True when you are a committee member (only committee members open motions).' })
  canOpen!: boolean;
  @ApiProperty({ example: 3, description: 'Days a motion stays open.' }) motionDays!: number;
}
