import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiCookieAuth,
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
import { CommunityService } from './community.service';
import {
  AcknowledgementDto,
  CommentDto,
  CreateCommentDto,
  CreatePostDto,
  ListPostsQueryDto,
  PinPostDto,
  PollDto,
  PollReminderDto,
  PostDto,
  PostPageDto,
  ReactionDto,
  RemovedContentDto,
  ReportDto,
  ReportFiledDto,
  ReportPostDto,
  ReportResolvedDto,
  ResolvePostDto,
  ResolveReportDto,
  ToggleReactionDto,
  VotePollDto
} from './dto/community.dto';

@ApiTags('community')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@ApiForbiddenResponse({ description: 'Signed in, but this action is not allowed for this member' })
@Controller('community')
export class CommunityController {
  constructor(private readonly community: CommunityService) {}

  @Get('posts')
  @ApiOperation({
    summary:
      'The community feed, newest first with pinned notices ahead; supports `q` (text search), `filter=notices`, `cursor` and `limit`'
  })
  @ApiOkResponse({ type: PostPageDto })
  listPosts(@CurrentUser() viewer: AuthUser, @Query() query: ListPostsQueryDto) {
    return this.community.listPosts(viewer, query);
  }

  @Post('posts')
  @ApiOperation({ summary: 'Share a note, recommendation or poll — or a notice from the committee or a super admin' })
  @ApiCreatedResponse({ type: PostDto })
  @ApiBadRequestResponse({
    description: 'Validation error, a POLL without a `poll`, or `poll` sent with another kind'
  })
  @ApiForbiddenResponse({ description: 'Only the committee and super admins can post a notice' })
  createPost(@CurrentUser() viewer: AuthUser, @Body() dto: CreatePostDto, @Req() req: Request) {
    return this.community.createPost(viewer, dto, req);
  }

  @Get('posts/:id')
  @ApiOperation({ summary: 'One post by id, for permalinks and notifications (`/community?post=…`)' })
  @ApiOkResponse({ type: PostDto })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  getPost(@CurrentUser() viewer: AuthUser, @Param('id') id: string) {
    return this.community.getPost(viewer, id);
  }

  @Delete('posts/:id')
  @ApiOperation({ summary: 'Remove your own post, or any post as a moderator' })
  @ApiOkResponse({ type: RemovedContentDto })
  @ApiNotFoundResponse({ description: 'Post not found or already removed' })
  @ApiForbiddenResponse({ description: 'Not your post' })
  removePost(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.community.removePost(viewer, id, req);
  }

  @Post('posts/:id/comments')
  @ApiOperation({
    summary: 'Comment on a post or reply to a comment; `@Full Name` mentions notify members, with deep links'
  })
  @ApiCreatedResponse({ type: CommentDto })
  @ApiBadRequestResponse({ description: 'Validation error or the parent comment is gone' })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  createComment(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: CreateCommentDto) {
    return this.community.createComment(viewer, id, dto);
  }

  @Delete('comments/:id')
  @ApiOperation({ summary: 'Remove your own comment, or any comment as a moderator' })
  @ApiOkResponse({ type: RemovedContentDto })
  @ApiNotFoundResponse({ description: 'Comment not found or already removed' })
  @ApiForbiddenResponse({ description: 'Not your comment' })
  removeComment(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.community.removeComment(viewer, id, req);
  }

  @Post('comments/:id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Undo removing a comment (only the member who removed it, within five minutes)' })
  @ApiOkResponse({ type: CommentDto })
  @ApiBadRequestResponse({ description: 'The post has been removed' })
  @ApiNotFoundResponse({ description: 'Comment not found' })
  @ApiForbiddenResponse({ description: 'Someone else removed this comment' })
  @ApiConflictResponse({ description: 'The comment is already visible or the undo window has passed' })
  restoreComment(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.community.restoreComment(viewer, id, req);
  }

  @Post('posts/:id/reaction')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Add, change or remove your reaction (Du‘a, Mashallah, JazakAllah khair or Congratulate)'
  })
  @ApiOkResponse({ type: ReactionDto })
  @ApiBadRequestResponse({ description: 'Unknown reaction type' })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  toggleReaction(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: ToggleReactionDto) {
    return this.community.toggleReaction(viewer, id, dto);
  }

  @Post('posts/:id/acknowledgement')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Acknowledge reading a committee notice, or take the acknowledgement back' })
  @ApiOkResponse({ type: AcknowledgementDto })
  @ApiBadRequestResponse({ description: 'Not a committee notice' })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  toggleAcknowledgement(@CurrentUser() viewer: AuthUser, @Param('id') id: string) {
    return this.community.toggleAcknowledgement(viewer, id);
  }

  @Post('posts/:id/pin')
  @Roles(Role.COMMITTEE, Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Pin or unpin a committee notice (at most three pinned at once)' })
  @ApiOkResponse({ type: PostDto })
  @ApiBadRequestResponse({ description: 'Not a committee notice' })
  @ApiConflictResponse({ description: 'Three notices are already pinned' })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  setPinned(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: PinPostDto, @Req() req: Request) {
    return this.community.setPinned(viewer, id, dto, req);
  }

  @Post('posts/:id/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a recommendation resolved or reopen it (its author or a moderator)' })
  @ApiOkResponse({ type: PostDto })
  @ApiBadRequestResponse({ description: 'Not a recommendation' })
  @ApiForbiddenResponse({ description: 'Only its author or a moderator' })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  setResolved(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: ResolvePostDto, @Req() req: Request) {
    return this.community.setResolved(viewer, id, dto, req);
  }

  @Post('posts/:id/poll/vote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cast or change your secret-ballot vote until the poll closes' })
  @ApiOkResponse({ type: PollDto })
  @ApiBadRequestResponse({ description: 'Not a poll, unknown option or wrong number of choices' })
  @ApiConflictResponse({ description: 'The poll has closed' })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  votePoll(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: VotePollDto) {
    return this.community.votePoll(viewer, id, dto);
  }

  @Post('posts/:id/poll/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Close a poll early (the member who asked, or a moderator)' })
  @ApiOkResponse({ type: PollDto })
  @ApiBadRequestResponse({ description: 'Not a poll' })
  @ApiForbiddenResponse({ description: 'Only the member who asked or a moderator' })
  @ApiConflictResponse({ description: 'The poll has already closed' })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  closePoll(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.community.closePoll(viewer, id, req);
  }

  @Post('posts/:id/poll/remind')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send the one-time reminder to members who have not voted (the member who asked only)' })
  @ApiOkResponse({ type: PollReminderDto })
  @ApiBadRequestResponse({ description: 'Not a poll' })
  @ApiForbiddenResponse({ description: 'Only the member who asked' })
  @ApiConflictResponse({ description: 'The poll has closed or a reminder was already sent' })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  remindPoll(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.community.remindPoll(viewer, id, req);
  }

  @Post('posts/:id/report')
  @ApiOperation({ summary: 'Report a post to the committee' })
  @ApiCreatedResponse({ type: ReportFiledDto })
  @ApiBadRequestResponse({ description: 'Validation error or your own post' })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  @ApiConflictResponse({ description: 'You have already reported this post' })
  reportPost(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: ReportPostDto, @Req() req: Request) {
    return this.community.reportPost(viewer, id, dto, req);
  }

  @Get('reports')
  @Roles(Role.COMMITTEE, Role.SUPER_ADMIN)
  @ApiOperation({ summary: 'Open post reports, newest first (committee and super admins)' })
  @ApiOkResponse({ type: [ReportDto] })
  listReports(@CurrentUser() viewer: AuthUser) {
    return this.community.listReports(viewer);
  }

  @Post('reports/:id/resolve')
  @Roles(Role.COMMITTEE, Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Settle an open report as resolved or dismissed (committee and super admins)' })
  @ApiOkResponse({ type: ReportResolvedDto })
  @ApiNotFoundResponse({ description: 'Report not found' })
  @ApiConflictResponse({ description: 'Report was already reviewed' })
  resolveReport(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: ResolveReportDto, @Req() req: Request) {
    return this.community.resolveReport(viewer, id, dto, req);
  }
}
