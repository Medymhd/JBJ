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
  AdminMemberListDto,
  AuditEntryDto,
  ChangeRoleDto,
  CreateInvitationDto,
  CreateRoleMotionDto,
  InvitationCreatedDto,
  InvitationDto,
  ListAdminMembersQueryDto,
  ListAuditQueryDto,
  ListInvitationsQueryDto,
  ListRoleMotionsQueryDto,
  PendingApprovalDto,
  RoleChangeRequestDto,
  RoleChangeResultDto,
  RoleMotionDto,
  RoleMotionListDto,
  VoteRoleMotionDto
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
  @ApiOperation({ summary: 'Create an invitation with a role; the link token is returned once' })
  @ApiCreatedResponse({ type: InvitationCreatedDto })
  @ApiBadRequestResponse({ description: 'Validation error' })
  @ApiForbiddenResponse({ description: 'Only a super admin can invite a super admin' })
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
  @ApiOperation({ summary: 'Members waiting for committee approval, oldest first, with whether you may decide each' })
  @ApiOkResponse({ type: [PendingApprovalDto] })
  listPendingApprovals(@CurrentUser() viewer: AuthUser) {
    return this.admin.listPendingApprovals(viewer);
  }

  @Post('approvals/:id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Approve a pending member so they can sign in. Committee and treasurer invitations need a different approver from the inviter; super-admin invitations need a super admin (another one when one exists).'
  })
  @ApiOkResponse({ type: ProfileDto })
  @ApiForbiddenResponse({ description: 'You cannot decide this invitation; a different approver is required' })
  @ApiNotFoundResponse({ description: 'Member not found' })
  @ApiConflictResponse({ description: 'Member is not waiting for approval' })
  approveMember(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.admin.approveMember(actor, id, req);
  }

  @Post('approvals/:id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline a pending member (same second-approver rule as approval)' })
  @ApiOkResponse({ type: ProfileDto })
  @ApiForbiddenResponse({ description: 'You cannot decide this invitation; a different approver is required' })
  @ApiNotFoundResponse({ description: 'Member not found' })
  @ApiConflictResponse({ description: 'Member is not waiting for approval' })
  rejectMember(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.admin.rejectMember(actor, id, req);
  }

  @Get('members')
  @ApiOperation({ summary: 'Active members with their roles, for the Members & roles desk' })
  @ApiOkResponse({ type: AdminMemberListDto })
  listMembers(@Query() query: ListAdminMembersQueryDto) {
    return this.admin.listMembers(query);
  }

  @Patch('users/:id/role')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({
    summary:
      'Change an active member’s role with a written reason (super admin only). Demoting another super admin needs confirmation — another super admin’s when a third exists, otherwise your explicit confirmSuperAdmin flag.'
  })
  @ApiOkResponse({ type: RoleChangeResultDto })
  @ApiBadRequestResponse({ description: 'Invalid role, missing reason, attempted self-change or missing super-admin confirmation' })
  @ApiForbiddenResponse({ description: 'Only a super admin can change roles' })
  @ApiNotFoundResponse({ description: 'Member not found' })
  @ApiConflictResponse({ description: 'Only active members can be changed, a request is already pending, or the last super admin would be removed' })
  changeRole(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() dto: ChangeRoleDto,
    @Req() req: Request
  ) {
    return this.admin.changeRole(actor, id, dto, req);
  }

  @Get('role-change-requests')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Recent super-admin demotion requests awaiting a second super admin’s confirmation' })
  @ApiOkResponse({ type: [RoleChangeRequestDto] })
  listRoleChangeRequests(@CurrentUser() actor: AuthUser) {
    return this.admin.listRoleChangeRequests(actor);
  }

  @Post('role-change-requests/:id/confirm')
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm a pending super-admin demotion as another active super admin' })
  @ApiOkResponse({ type: RoleChangeResultDto })
  @ApiForbiddenResponse({ description: 'You cannot confirm this request' })
  @ApiNotFoundResponse({ description: 'Request not found' })
  @ApiConflictResponse({ description: 'Request is no longer pending or the member changed' })
  confirmRoleChange(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.admin.confirmRoleChange(actor, id, req);
  }

  @Post('role-change-requests/:id/decline')
  @Roles(Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Decline a pending super-admin demotion as another active super admin' })
  @ApiOkResponse({ type: RoleChangeResultDto })
  @ApiForbiddenResponse({ description: 'You cannot decline this request' })
  @ApiNotFoundResponse({ description: 'Request not found' })
  @ApiConflictResponse({ description: 'Request is no longer pending' })
  declineRoleChange(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.admin.declineRoleChange(actor, id, req);
  }

  @Get('role-motions')
  @ApiOperation({ summary: 'Committee role motions with live vote counts and what you may do' })
  @ApiOkResponse({ type: RoleMotionListDto })
  listRoleMotions(@CurrentUser() viewer: AuthUser, @Query() query: ListRoleMotionsQueryDto) {
    return this.admin.listMotions(viewer, query);
  }

  @Post('role-motions')
  @ApiOperation({
    summary:
      'Open a committee motion to appoint an active member to committee (simple majority) or demote a committee member (two-thirds excluding the subject); three-day window (committee members only)'
  })
  @ApiCreatedResponse({ type: RoleMotionDto })
  @ApiBadRequestResponse({ description: 'Member not eligible for that motion' })
  @ApiForbiddenResponse({ description: 'Only committee members open motions' })
  @ApiConflictResponse({ description: 'An open motion about this member already exists' })
  createRoleMotion(@CurrentUser() viewer: AuthUser, @Body() dto: CreateRoleMotionDto, @Req() req: Request) {
    return this.admin.openMotion(viewer, dto, req);
  }

  @Post('role-motions/:id/votes')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Cast or change a vote on an open motion. The role changes automatically when the threshold is reached; a demotion subject cannot vote on their own demotion.'
  })
  @ApiOkResponse({ type: RoleMotionDto })
  @ApiForbiddenResponse({ description: 'Only eligible committee members may vote' })
  @ApiNotFoundResponse({ description: 'Motion not found' })
  @ApiConflictResponse({ description: 'Motion is closed, expired or no longer applicable' })
  voteRoleMotion(
    @CurrentUser() viewer: AuthUser,
    @Param('id') id: string,
    @Body() dto: VoteRoleMotionDto,
    @Req() req: Request
  ) {
    return this.admin.voteMotion(viewer, id, dto, req);
  }

  @Get('audit')
  @Roles(Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Audit trail, newest first (super admin only)' })
  @ApiOkResponse({ type: [AuditEntryDto] })
  listAudit(@Query() query: ListAuditQueryDto) {
    return this.admin.listAudit(query);
  }
}
