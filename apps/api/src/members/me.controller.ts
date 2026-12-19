import { Body, Controller, Delete, Patch, Put, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import type { Request } from 'express';
import type { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PasswordChangedDto, SetPasswordDto } from './dto/password.dto';
import { ProfileDto } from './dto/profile.dto';
import { UpdateMeDto, UploadAvatarDto } from './dto/update-me.dto';
import { MembersService } from './members.service';

@ApiTags('me')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@Controller('me')
export class MeController {
  constructor(private readonly members: MembersService) {}

  @Patch()
  @ApiOperation({ summary: 'Update your own profile' })
  @ApiOkResponse({ type: ProfileDto })
  @ApiBadRequestResponse({ description: 'Validation error or unknown branch' })
  @ApiConflictResponse({ description: 'Email already belongs to another member' })
  update(@CurrentUser() actor: AuthUser, @Body() dto: UpdateMeDto, @Req() req: Request) {
    return this.members.updateProfile(actor.id, dto, req);
  }

  @Put('password')
  @ApiOperation({ summary: 'Set a new password for your own account; signs out your other sessions' })
  @ApiOkResponse({ type: PasswordChangedDto })
  @ApiBadRequestResponse({ description: 'Password does not meet the policy, or unknown fields' })
  setPassword(@CurrentUser() actor: AuthUser, @Body() dto: SetPasswordDto, @Req() req: Request) {
    return this.members.setPassword(actor.id, dto.newPassword, req);
  }

  @Put('avatar')
  @ApiOperation({ summary: 'Upload or replace your profile photo (JPEG, PNG or WebP data URL)' })
  @ApiOkResponse({ type: ProfileDto })
  @ApiBadRequestResponse({ description: 'Not a JPEG, PNG or WebP image, or larger than 1.2 MB' })
  uploadAvatar(@CurrentUser() actor: AuthUser, @Body() dto: UploadAvatarDto, @Req() req: Request) {
    return this.members.setAvatar(actor.id, dto.image, req);
  }

  @Delete('avatar')
  @ApiOperation({ summary: 'Remove your profile photo' })
  @ApiOkResponse({ type: ProfileDto })
  removeAvatar(@CurrentUser() actor: AuthUser, @Req() req: Request) {
    return this.members.removeAvatar(actor.id, req);
  }
}
