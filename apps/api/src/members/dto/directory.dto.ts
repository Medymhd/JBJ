import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { BranchDto } from './profile.dto';

export class ListDirectoryQueryDto {
  @ApiPropertyOptional({
    example: 'Baloch Mombasa',
    description: 'Matches name, household, town or branch; each word must match one of them.'
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  q?: string;

  @ApiPropertyOptional({ description: 'Branch id from GET /api/members/branches.' })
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

/**
 * What active members may see about each other. Deliberately has no phone,
 * email or account status: those stay private to the member and the committee.
 */
export class DirectoryMemberDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: 'Amina Abdalla' })
  fullName!: string;

  @ApiProperty({ example: 'AA' })
  initials!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ enum: Role })
  role!: Role;

  @ApiPropertyOptional({ type: BranchDto, nullable: true })
  branch!: BranchDto | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Abdalla household' })
  household!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  bio!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Mombasa' })
  location!: string | null;

  @ApiProperty()
  joinedAt!: Date;
}

export class DirectoryPageDto {
  @ApiProperty({ type: [DirectoryMemberDto] })
  members!: DirectoryMemberDto[];

  @ApiProperty({ description: 'How many active members match the search.' })
  total!: number;

  @ApiProperty({ description: 'True when more members match than were returned; narrow the search.' })
  truncated!: boolean;
}
