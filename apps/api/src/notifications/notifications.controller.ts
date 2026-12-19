import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import type { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ListNotificationsQueryDto, NotificationDto, NotificationListDto, ReadAllResponseDto } from './dto/notification.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Your in-app notifications, newest first, with the unread count; `limit` and `cursor` for older pages' })
  @ApiOkResponse({ type: NotificationListDto })
  list(@CurrentUser() viewer: AuthUser, @Query() query: ListNotificationsQueryDto) {
    return this.notifications.list(viewer.id, query);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark every notification as read' })
  @ApiOkResponse({ type: ReadAllResponseDto })
  markAllRead(@CurrentUser() viewer: AuthUser) {
    return this.notifications.markAllRead(viewer.id);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark one of your notifications as read' })
  @ApiOkResponse({ type: NotificationDto })
  @ApiNotFoundResponse({ description: 'Notification not found' })
  markRead(@CurrentUser() viewer: AuthUser, @Param('id') id: string) {
    return this.notifications.markRead(viewer.id, id);
  }

  @Post(':id/unread')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark one of your notifications as unread again' })
  @ApiOkResponse({ type: NotificationDto })
  @ApiNotFoundResponse({ description: 'Notification not found' })
  markUnread(@CurrentUser() viewer: AuthUser, @Param('id') id: string) {
    return this.notifications.markUnread(viewer.id, id);
  }
}
