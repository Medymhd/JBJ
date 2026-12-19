import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Query, Req } from '@nestjs/common';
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
import type { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CommunityService } from './community.service';
import {
  CommentDto,
  CreateCommentDto,
  CreatePostDto,
  ListPostsQueryDto,
  PostDto,
  PostPageDto,
  ReactionDto,
  RemovedContentDto,
  ReportDto,
  ReportFiledDto,
  ReportResolvedDto,
  ReportPostDto,
  ResolveReportDto
} from './dto/community.dto';

@ApiTags('community')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@ApiForbiddenResponse({ description: 'Signed in, but this action is not allowed for this member' })
@Controller('community')
export class CommunityController {
  constructor(private readonly community: CommunityService) {}

  @Get('posts')
  @ApiOperation({ summary: 'The community feed, newest first; supports `q` (text search), `filter=notices`, `cursor` and `limit`' })
  @ApiOkResponse({ type: PostPageDto })
  listPosts(@CurrentUser() viewer: AuthUser, @Query() query: ListPostsQueryDto) {
    return this.community.listPosts(viewer, query);
  }

  @Post('posts')
  @ApiOperation({ summary: 'Share a note, or a notice from the committee or a super admin' })
  @ApiCreatedResponse({ type: PostDto })
  @ApiBadRequestResponse({ description: 'Validation error' })
  @ApiForbiddenResponse({ description: 'Only the committee and super admins can post a notice' })
  createPost(@CurrentUser() viewer: AuthUser, @Body() dto: CreatePostDto, @Req() req: Request) {
    return this.community.createPost(viewer, dto, req);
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
  @ApiOperation({ summary: 'Comment on a post' })
  @ApiCreatedResponse({ type: CommentDto })
  @ApiBadRequestResponse({ description: 'Validation error' })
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

  @Post('posts/:id/reaction')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Toggle your reaction on a post' })
  @ApiOkResponse({ type: ReactionDto })
  @ApiNotFoundResponse({ description: 'Post not found or removed' })
  toggleReaction(@CurrentUser() viewer: AuthUser, @Param('id') id: string) {
    return this.community.toggleReaction(viewer, id);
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
