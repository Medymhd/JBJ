import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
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
import type { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  ConversationDetailDto,
  ConversationDto,
  ConversationListDto,
  MessageDto,
  ReadStateDto,
  SendMessageDto,
  StartConversationDto,
  UnreadDto
} from './dto/message.dto';
import { MessagesService } from './messages.service';

@ApiTags('messages')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@ApiForbiddenResponse({ description: 'Signed in, but this action is not allowed for this member' })
@Controller('messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get('conversations')
  @ApiOperation({ summary: 'Your direct conversations, most recently active first, with unread counts' })
  @ApiOkResponse({ type: ConversationListDto })
  list(@CurrentUser() viewer: AuthUser) {
    return this.messages.list(viewer.id);
  }

  @Post('conversations')
  @ApiOperation({ summary: 'Open the direct conversation with another active member (one thread per pair)' })
  @ApiCreatedResponse({ type: ConversationDto })
  @ApiBadRequestResponse({ description: 'You cannot message yourself' })
  @ApiNotFoundResponse({ description: 'Member not found or not active' })
  start(@CurrentUser() viewer: AuthUser, @Body() dto: StartConversationDto) {
    return this.messages.start(viewer.id, dto);
  }

  @Get('conversations/:id')
  @ApiOperation({ summary: 'One conversation with its latest messages (oldest first)' })
  @ApiOkResponse({ type: ConversationDetailDto })
  @ApiNotFoundResponse({ description: 'Conversation not found or you are not a participant' })
  detail(@CurrentUser() viewer: AuthUser, @Param('id') id: string) {
    return this.messages.detail(viewer.id, id);
  }

  @Post('conversations/:id/messages')
  @ApiOperation({ summary: 'Send a message in a conversation you belong to' })
  @ApiCreatedResponse({ type: MessageDto })
  @ApiBadRequestResponse({ description: 'Validation error' })
  @ApiNotFoundResponse({ description: 'Conversation not found or you are not a participant' })
  @ApiConflictResponse({ description: 'The other member is no longer active' })
  send(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: SendMessageDto) {
    return this.messages.send(viewer, id, dto);
  }

  @Post('conversations/:id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a conversation as read up to now' })
  @ApiOkResponse({ type: ReadStateDto })
  @ApiNotFoundResponse({ description: 'Conversation not found or you are not a participant' })
  read(@CurrentUser() viewer: AuthUser, @Param('id') id: string) {
    return this.messages.markRead(viewer.id, id);
  }

  @Get('unread')
  @ApiOperation({ summary: 'How many direct messages from others you have not read yet' })
  @ApiOkResponse({ type: UnreadDto })
  unread(@CurrentUser() viewer: AuthUser) {
    return this.messages.unread(viewer.id);
  }
}
