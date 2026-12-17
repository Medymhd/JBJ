import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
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
import { AdminService } from './admin.service';
import type { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { BranchDto, ProfileDto } from '../members/dto/profile.dto';
import {
  AuditEntryDto,
  ChangeRoleDto,
  CreateInvitationDto,
  InvitationCreatedDto,
  InvitationDto,
  ListAuditQueryDto,
  ListInvitationsQueryDto
} from './dto/admin.dto';

@ApiTags('admin')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@ApiForbiddenResponse({ description: 'Signed in, but this role is not allowed to do that' })
@Controller('admin')
@Roles(Role.COMMITTEE, Role.SUPER_ADMIN)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('branches')
  @ApiOperation({ summary: 'Branches available when inviting or approving a member' })
  @ApiOkResponse({ type: [BranchDto] })
  listBranches() {
    return this.admin.listBranches();
  }

  @Get('invitations')
  @ApiOperation({ summary: 'List invitations, newest first' })
  @ApiOkResponse({ type: [InvitationDto] })
  listInvitations(@Query() query: ListInvitationsQueryDto) {
    return this.admin.listInvitations(query);
  }

  @Post('invitations')
  @ApiOperation({ summary: 'Create an invitation; the link token is returned once' })
  @ApiCreatedResponse({ type: InvitationCreatedDto })
  @ApiBadRequestResponse({ description: 'Validation error' })
  @ApiNotFoundResponse({ description: 'Branch not found' })
  @ApiConflictResponse({ description: 'Phone already belongs to a member or has an open invitation' })
  createInvitation(@CurrentUser() actor: AuthUser, @Body() dto: CreateInvitationDto, @Req() req: Request) {
    return this.admin.createInvitation(actor, dto, req);
  }

  @Post('invitations/:id/revoke')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Withdraw a pending invitation' })
  @ApiOkResponse({ type: InvitationDto })
  @ApiNotFoundResponse({ description: 'Invitation not found' })
  @ApiConflictResponse({ description: 'Invitation is no longer pending' })
  revokeInvitation(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.admin.revokeInvitation(actor, id, req);
  }

  @Get('approvals')
  @ApiOperation({ summary: 'Members waiting for committee approval, oldest first' })
  @ApiOkResponse({ type: [ProfileDto] })
  listPendingApprovals() {
    return this.admin.listPendingApprovals();
  }

  @Post('approvals/:id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a pending member so they can sign in' })
  @ApiOkResponse({ type: ProfileDto })
  @ApiNotFoundResponse({ description: 'Member not found' })
  @ApiConflictResponse({ description: 'Member is not waiting for approval' })
  approveMember(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.admin.approveMember(actor, id, req);
  }

  @Post('approvals/:id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline a pending member' })
  @ApiOkResponse({ type: ProfileDto })
  @ApiNotFoundResponse({ description: 'Member not found' })
  @ApiConflictResponse({ description: 'Member is not waiting for approval' })
  rejectMember(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.admin.rejectMember(actor, id, req);
  }

  @Patch('users/:id/role')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Change a member’s role (super admin only)' })
  @ApiOkResponse({ type: ProfileDto })
  @ApiBadRequestResponse({ description: 'Invalid role or attempted self-change' })
  @ApiNotFoundResponse({ description: 'Member not found' })
  @ApiConflictResponse({ description: 'Would leave no active super admin' })
  changeRole(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() dto: ChangeRoleDto,
    @Req() req: Request
  ) {
    return this.admin.changeRole(actor, id, dto, req);
  }

  @Get('audit')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Audit trail, newest first (super admin only)' })
  @ApiOkResponse({ type: [AuditEntryDto] })
  listAudit(@Query() query: ListAuditQueryDto) {
    return this.admin.listAudit(query);
  }
}
