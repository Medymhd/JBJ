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
import { Role } from '@prisma/client';
import type { Request } from 'express';
import type { AuthUser } from '../common/auth-user';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { EventDto, EventListDto, RsvpDto, SuggestEventDto } from './dto/event.dto';
import { EventsService } from './events.service';

@ApiTags('events')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ description: 'No valid session' })
@ApiForbiddenResponse({ description: 'Signed in, but this action is not allowed for this member' })
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @ApiOperation({ summary: 'Family calendar: published events, cancelled ones, and your own suggestions' })
  @ApiOkResponse({ type: EventListDto })
  list(@CurrentUser() viewer: AuthUser) {
    return this.events.list(viewer);
  }

  @Post()
  @ApiOperation({
    summary: 'Suggest an event; committee and super admin suggestions publish immediately'
  })
  @ApiCreatedResponse({ type: EventDto })
  @ApiBadRequestResponse({ description: 'Validation error or a date in the past' })
  suggest(@CurrentUser() viewer: AuthUser, @Body() dto: SuggestEventDto) {
    return this.events.suggest(viewer, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One visible event with its RSVP counts' })
  @ApiOkResponse({ type: EventDto })
  @ApiNotFoundResponse({ description: 'Event not found or not visible' })
  detail(@CurrentUser() viewer: AuthUser, @Param('id') id: string) {
    return this.events.detail(viewer, id);
  }

  @Post(':id/rsvp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record or change your RSVP' })
  @ApiOkResponse({ type: EventDto })
  @ApiNotFoundResponse({ description: 'Event not found or not visible' })
  @ApiConflictResponse({ description: 'RSVPs are closed or the event is full' })
  rsvp(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Body() dto: RsvpDto) {
    return this.events.rsvp(viewer, id, dto);
  }

  @Post(':id/publish')
  @Roles(Role.COMMITTEE, Role.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish a member-suggested event (committee and super admins)' })
  @ApiOkResponse({ type: EventDto })
  @ApiNotFoundResponse({ description: 'Event not found' })
  @ApiConflictResponse({ description: 'Event is not waiting for review' })
  publish(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.events.publish(viewer, id, req);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an event (committee, super admins, or the member who suggested it)' })
  @ApiOkResponse({ type: EventDto })
  @ApiNotFoundResponse({ description: 'Event not found' })
  @ApiConflictResponse({ description: 'Event is already cancelled' })
  cancel(@CurrentUser() viewer: AuthUser, @Param('id') id: string, @Req() req: Request) {
    return this.events.cancel(viewer, id, req);
  }
}
