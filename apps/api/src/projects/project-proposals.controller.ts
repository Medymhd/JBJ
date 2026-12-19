import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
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
import type { Request } from 'express';
import type { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  CreateProjectProposalDto,
  ProjectProposalDto,
  ProjectProposalListDto,
  ProposalReasonDto,
  ProposalReleaseDto,
  VoteProposalDto
} from './dto/proposal.dto';
import { ProjectProposalsService } from './project-proposals.service';

@ApiTags('projects')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@ApiForbiddenResponse({ description: 'Signed in, but this action is not allowed for this member' })
@Controller('project-proposals')
export class ProjectProposalsController {
  constructor(private readonly proposals: ProjectProposalsService) {}

  @Get()
  @ApiOperation({ summary: 'Project proposals with vote tallies, hold reasons and the viewer’s possible actions' })
  @ApiOkResponse({ type: ProjectProposalListDto })
  list(@CurrentUser() viewer: AuthUser) {
    return this.proposals.list(viewer);
  }

  @Post()
  @ApiOperation({ summary: 'Suggest a project (any active member); opens for the committee’s vote' })
  @ApiCreatedResponse({ type: ProjectProposalDto })
  @ApiBadRequestResponse({ description: 'Validation error, or budget lines above the target' })
  create(@CurrentUser() viewer: AuthUser, @Body() dto: CreateProjectProposalDto, @Req() req: Request) {
    return this.proposals.create(viewer, dto, req);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One project proposal' })
  @ApiOkResponse({ type: ProjectProposalDto })
  @ApiNotFoundResponse({ description: 'Proposal not found' })
  detail(@CurrentUser() viewer: AuthUser, @Param('id') id: string) {
    return this.proposals.detail(viewer, id);
  }

  @Post(':id/votes')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Vote APPROVE or REJECT as a committee member (changeable until a majority decides)' })
  @ApiOkResponse({ type: ProjectProposalDto })
  @ApiConflictResponse({ description: 'Voting on this proposal is closed' })
  @ApiNotFoundResponse({ description: 'Proposal not found' })
  vote(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: VoteProposalDto, @Req() req: Request) {
    return this.proposals.vote(viewer, id, dto, req);
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Withdraw your own proposal before it is published' })
  @ApiOkResponse({ type: ProjectProposalDto })
  @ApiConflictResponse({ description: 'The proposal can no longer be withdrawn' })
  @ApiNotFoundResponse({ description: 'Proposal not found' })
  withdraw(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.proposals.withdraw(viewer, id, req);
  }

  @Post(':id/budget/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Treasurer confirms the budget of a committee-approved proposal' })
  @ApiOkResponse({ type: ProjectProposalDto })
  @ApiConflictResponse({ description: 'The proposal is not waiting for the treasurer' })
  @ApiNotFoundResponse({ description: 'Proposal not found' })
  confirmBudget(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.proposals.confirmBudget(viewer, id, req);
  }

  @Post(':id/budget/decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Treasurer declines the budget with a public reason' })
  @ApiOkResponse({ type: ProjectProposalDto })
  @ApiBadRequestResponse({ description: 'Validation error' })
  @ApiConflictResponse({ description: 'The proposal is not waiting for the treasurer' })
  @ApiNotFoundResponse({ description: 'Proposal not found' })
  declineBudget(
    @CurrentUser() viewer: AuthUser,
    @Param('id') id: string,
    @Body() dto: ProposalReasonDto,
    @Req() req: Request
  ) {
    return this.proposals.declineBudget(viewer, id, dto, req);
  }

  @Post(':id/hold')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super admin places a proposal on hold with a public reason' })
  @ApiOkResponse({ type: ProjectProposalDto })
  @ApiBadRequestResponse({ description: 'Validation error' })
  @ApiConflictResponse({ description: 'The proposal cannot be put on hold now' })
  @ApiNotFoundResponse({ description: 'Proposal not found' })
  hold(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: ProposalReasonDto, @Req() req: Request) {
    return this.proposals.hold(viewer, id, dto, req);
  }

  @Post(':id/release')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super admin releases a hold with an optional note' })
  @ApiOkResponse({ type: ProjectProposalDto })
  @ApiConflictResponse({ description: 'The proposal is not on hold' })
  @ApiNotFoundResponse({ description: 'Proposal not found' })
  release(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: ProposalReleaseDto, @Req() req: Request) {
    return this.proposals.release(viewer, id, dto, req);
  }

  @Post(':id/override')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Committee member votes to override a hold (two-thirds of active committee members releases it)' })
  @ApiOkResponse({ type: ProjectProposalDto })
  @ApiConflictResponse({ description: 'The proposal is not on hold' })
  @ApiNotFoundResponse({ description: 'Proposal not found' })
  overrideHold(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.proposals.overrideHold(viewer, id, req);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super admin publishes a treasurer-approved proposal as a live fundraising project' })
  @ApiOkResponse({ type: ProjectProposalDto })
  @ApiConflictResponse({ description: 'The proposal is not ready to be published or already published' })
  @ApiNotFoundResponse({ description: 'Proposal not found' })
  publish(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.proposals.publish(viewer, id, req);
  }
}
