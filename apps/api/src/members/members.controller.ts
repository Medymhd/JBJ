import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DirectoryPageDto, ListDirectoryQueryDto } from './dto/directory.dto';
import { BranchDto } from './dto/profile.dto';
import { MembersService } from './members.service';

@ApiTags('members')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@Controller('members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  @ApiOperation({
    summary: 'The member directory: active members only, no phone numbers or emails',
    description: 'Supports free-text search across name, household, town and branch, plus an optional branch filter.'
  })
  @ApiOkResponse({ type: DirectoryPageDto })
  @ApiBadRequestResponse({ description: 'Validation error' })
  listDirectory(@Query() query: ListDirectoryQueryDto) {
    return this.members.listDirectory(query);
  }

  @Get('branches')
  @ApiOperation({ summary: 'Branches a member can choose from' })
  @ApiOkResponse({ type: [BranchDto] })
  listBranches() {
    return this.members.listBranches();
  }

  @Get(':id/avatar')
  @ApiOperation({ summary: 'Profile photo of an active member (or your own)' })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiOkResponse({ description: 'The image bytes', schema: { type: 'string', format: 'binary' } })
  @ApiNotFoundResponse({ description: 'No profile photo was found' })
  async avatar(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const photo = await this.members.getAvatar(viewer, id);
    res.setHeader('Content-Type', photo.mime);
    res.setHeader('Content-Length', String(photo.data.length));
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(photo.data);
  }
}
