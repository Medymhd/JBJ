import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectStatus, Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { PROJECT_UPDATE_BODY_MAX, PROJECT_UPDATE_TITLE_MAX } from '@jbj/shared';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ListProjectsQueryDto {
  @ApiPropertyOptional({ enum: ProjectStatus, description: 'Only return projects in this stage.' })
  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;
}

export class CreateProjectUpdateDto {
  @ApiProperty({ maxLength: 40, example: 'Progress', description: 'A short label such as Progress or Financial update.' })
  @Transform(trim)
  @IsString()
  @Length(2, 40, { message: 'Add a short label, such as Progress.' })
  kind!: string;

  @ApiProperty({ maxLength: PROJECT_UPDATE_TITLE_MAX, example: 'Foundations complete and stone delivered' })
  @Transform(trim)
  @IsString()
  @Length(3, PROJECT_UPDATE_TITLE_MAX, {
    message: `Keep the title between 3 and ${PROJECT_UPDATE_TITLE_MAX} characters.`
  })
  title!: string;

  @ApiProperty({ maxLength: PROJECT_UPDATE_BODY_MAX })
  @Transform(trim)
  @IsString()
  @Length(3, PROJECT_UPDATE_BODY_MAX, {
    message: `Keep updates between 3 and ${PROJECT_UPDATE_BODY_MAX.toLocaleString('en-US')} characters.`
  })
  body!: string;
}

export class ProjectBudgetItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ description: 'Amount in minor units (pence).' }) amountMinor!: number;
  @ApiProperty() sortOrder!: number;
}

export class ProjectUpdateDto {
  @ApiProperty() id!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Name of the committee member who posted it.' })
  authorName!: string | null;
  @ApiPropertyOptional({ enum: Role, nullable: true })
  authorRole!: Role | null;
  @ApiProperty() createdAt!: Date;
}

export class ProjectSummaryDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() category!: string;
  @ApiProperty({ enum: ProjectStatus }) status!: ProjectStatus;
  @ApiProperty() description!: string;
  @ApiProperty() purpose!: string;
  @ApiProperty({ type: [String] }) objectives!: string[];
  @ApiProperty({ description: 'Funding target in minor units (pence).' }) targetMinor!: number;
  @ApiProperty({ description: 'Approved project budget in minor units (pence).' }) budgetMinor!: number;
  @ApiProperty({ example: 'GBP' }) currency!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) imageUrl!: string | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) startAt!: Date | null;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true }) endAt!: Date | null;
  @ApiProperty({ description: 'Sum of confirmed ledger entries for this project, in minor units.' })
  raisedMinor!: number;
  @ApiProperty({ description: 'Number of members with a positive confirmed total for this project.' })
  contributors!: number;
  @ApiProperty() updatedAt!: Date;
}

export class ProjectDetailDto extends ProjectSummaryDto {
  @ApiProperty({ type: [ProjectBudgetItemDto] }) budgetItems!: ProjectBudgetItemDto[];
  @ApiProperty({ type: [ProjectUpdateDto], description: 'Newest first.' }) updates!: ProjectUpdateDto[];
}

export class ProjectListDto {
  @ApiProperty({ type: [ProjectSummaryDto] }) projects!: ProjectSummaryDto[];
}
