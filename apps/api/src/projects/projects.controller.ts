import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import type { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CreateProjectUpdateDto,
  ListProjectsQueryDto,
  ProjectDetailDto,
  ProjectListDto,
  ProjectUpdateDto
} from './dto/project.dto';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@ApiForbiddenResponse({ description: 'Signed in, but this action is not allowed for this member' })
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  @ApiOperation({ summary: 'Every JBJ project with confirmed totals from the ledger' })
  @ApiOkResponse({ type: ProjectListDto })
  @ApiBadRequestResponse({ description: 'Unknown status filter' })
  list(@Query() query: ListProjectsQueryDto) {
    return this.projects.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One project with its budget lines and progress updates' })
  @ApiOkResponse({ type: ProjectDetailDto })
  @ApiNotFoundResponse({ description: 'Project not found' })
  detail(@Param('id') id: string) {
    return this.projects.detail(id);
  }

  @Post(':id/updates')
  @Roles(Role.COMMITTEE, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Post a progress or financial update (committee and super admins)' })
  @ApiCreatedResponse({ type: ProjectUpdateDto })
  @ApiBadRequestResponse({ description: 'Validation error' })
  @ApiNotFoundResponse({ description: 'Project not found' })
  addUpdate(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: CreateProjectUpdateDto, @Req() req: Request) {
    return this.projects.addUpdate(viewer, id, dto, req);
  }
}
