import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { EventStatus, NotificationKind, Prisma, Role, RsvpStatus, UserStatus } from '@prisma/client';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { requestMeta, type AuthUser } from '../common/auth-user';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type { EventDto, EventListDto, RsvpDto, SuggestEventDto } from './dto/event.dto';

const NAIROBI = 'Africa/Nairobi';

function isModerator(role: Role): boolean {
  return role === Role.COMMITTEE || role === Role.SUPER_ADMIN;
}

function nairobiDayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: NAIROBI,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
}

/** Human date and EAT time for notification copy; the web app formats its own. */
export function formatEventWhen(startsAt: Date, allDay: boolean): string {
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: NAIROBI,
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  }).format(startsAt);
  if (allDay) return date;
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: NAIROBI,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(startsAt);
  return `${date}, ${time} EAT`;
}

const eventInclude = {
  createdBy: { select: { fullName: true } },
  rsvps: { select: { userId: true, status: true } }
} satisfies Prisma.EventInclude;

type EventRow = Prisma.EventGetPayload<{ include: typeof eventInclude }>;

function toEventDto(event: EventRow, viewer: AuthUser): EventDto {
  const attending = event.rsvps.filter((rsvp) => rsvp.status === RsvpStatus.ATTENDING).length;
  const maybe = event.rsvps.filter((rsvp) => rsvp.status === RsvpStatus.MAYBE).length;
  const unable = event.rsvps.filter((rsvp) => rsvp.status === RsvpStatus.UNABLE).length;
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    venue: event.venue,
    tag: event.tag,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    allDay: event.allDay,
    capacity: event.capacity,
    status: event.status,
    publishedAt: event.publishedAt,
    createdByName: event.createdBy?.fullName ?? null,
    attending,
    maybe,
    unable,
    myRsvp: event.rsvps.find((rsvp) => rsvp.userId === viewer.id)?.status ?? null,
    mine: event.createdById === viewer.id,
    canManage: isModerator(viewer.role),
    createdAt: event.createdAt
  };
}

@Injectable()
export class EventsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService
  ) {}

  /**
   * Lazy in-app reminder for tomorrow's published gatherings the member replied
   * Going or Maybe to. Runs when the calendar or Home loads; one notification
   * per member, event and day (checked by its deep link and title).
   */
  private async sendTomorrowReminders(userId: string): Promise<void> {
    const startOfToday = new Date(`${nairobiDayKey(new Date())}T00:00:00+03:00`);
    const tomorrowStart = new Date(startOfToday.getTime() + 86_400_000);
    const tomorrowEnd = new Date(tomorrowStart.getTime() + 86_400_000);
    const upcoming = await this.prisma.event.findMany({
      where: { status: EventStatus.PUBLISHED, startsAt: { gte: tomorrowStart, lt: tomorrowEnd } },
      select: { id: true, title: true, startsAt: true, allDay: true, venue: true }
    });
    if (upcoming.length === 0) return;
    const rsvps = await this.prisma.eventRsvp.findMany({
      where: {
        userId,
        eventId: { in: upcoming.map((event) => event.id) },
        status: { in: [RsvpStatus.ATTENDING, RsvpStatus.MAYBE] }
      },
      select: { eventId: true, status: true }
    });
    for (const rsvp of rsvps) {
      const event = upcoming.find((item) => item.id === rsvp.eventId);
      if (!event) continue;
      const link = `/events?event=${event.id}&date=${nairobiDayKey(event.startsAt)}`;
      const title = `Tomorrow: ${event.title}`;
      const existing = await this.prisma.notification.findFirst({ where: { userId, link, title }, select: { id: true } });
      if (existing) continue;
      await this.notifications.notify({
        userIds: [userId],
        kind: NotificationKind.EVENTS,
        title,
        body: `${formatEventWhen(event.startsAt, event.allDay)} · ${event.venue} — you replied ${rsvp.status === RsvpStatus.ATTENDING ? 'Going' : 'Maybe'}.`,
        link
      });
    }
  }

  private async notifyPublished(tx: Prisma.TransactionClient, event: EventRow, actorId: string) {
    const recipients = await tx.user.findMany({
      where: { status: UserStatus.ACTIVE, id: { not: actorId } },
      select: { id: true }
    });
    await this.notifications.notify(
      {
        userIds: recipients.map((user) => user.id),
        kind: NotificationKind.EVENTS,
        title: `New family event: ${event.title}`,
        body: `${formatEventWhen(event.startsAt, event.allDay)} · ${event.venue}`,
        link: `/events?event=${event.id}&date=${nairobiDayKey(event.startsAt)}`
      },
      tx
    );
  }

  private async findByViewer(viewer: AuthUser, eventId: string): Promise<EventRow> {
    const event = await this.prisma.event.findUnique({ where: { id: eventId }, include: eventInclude });
    const visible =
      event &&
      (event.status !== EventStatus.PROPOSED ||
        isModerator(viewer.role) ||
        event.createdById === viewer.id);
    if (!event || !visible) throw new NotFoundException('That event could not be found.');
    return event;
  }

  /**
   * Members see published and cancelled events, plus their own suggestions.
   * Committee members and super admins also see every pending suggestion.
   */
  async list(viewer: AuthUser): Promise<EventListDto> {
    // Opening the calendar (or Home) quietly reminds the member about tomorrow's gatherings they replied to.
    await this.sendTomorrowReminders(viewer.id).catch(() => undefined);
    const moderator = isModerator(viewer.role);
    const events = await this.prisma.event.findMany({
      where: {
        OR: [
          { status: { in: [EventStatus.PUBLISHED, EventStatus.CANCELLED] } },
          moderator
            ? { status: EventStatus.PROPOSED }
            : { status: EventStatus.PROPOSED, createdById: viewer.id }
        ]
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      include: eventInclude
    });
    return { events: events.map((event) => toEventDto(event, viewer)) };
  }

  async detail(viewer: AuthUser, eventId: string): Promise<EventDto> {
    return toEventDto(await this.findByViewer(viewer, eventId), viewer);
  }

  async suggest(viewer: AuthUser, dto: SuggestEventDto): Promise<EventDto> {
    const startsAt = new Date(dto.startsAt);
    if (Number.isNaN(startsAt.getTime())) throw new BadRequestException('Choose a valid date and time.');
    const now = new Date();
    if (dto.allDay) {
      if (nairobiDayKey(startsAt) < nairobiDayKey(now)) {
        throw new BadRequestException('Choose today or a future date.');
      }
    } else if (startsAt.getTime() < now.getTime() - 5 * 60_000) {
      throw new BadRequestException('Choose a date and time in the future.');
    }

    const moderator = isModerator(viewer.role);
    const status = moderator ? EventStatus.PUBLISHED : EventStatus.PROPOSED;
    const created = await this.prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          title: dto.title,
          venue: dto.venue,
          tag: dto.tag,
          startsAt,
          allDay: dto.allDay,
          description: dto.description ?? null,
          capacity: dto.capacity ?? null,
          status,
          createdById: viewer.id,
          publishedAt: moderator ? now : null
        },
        include: eventInclude
      });
      if (moderator) await this.notifyPublished(tx, event, viewer.id);
      return event;
    });
    return toEventDto(created, viewer);
  }

  async rsvp(viewer: AuthUser, eventId: string, dto: RsvpDto): Promise<EventDto> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, status: true, capacity: true }
    });
    if (!event) throw new NotFoundException('That event could not be found.');
    if (event.status !== EventStatus.PUBLISHED) throw new ConflictException('RSVPs are closed for this event.');

    await this.prisma.$transaction(async (tx) => {
      if (dto.status === RsvpStatus.ATTENDING && event.capacity != null) {
        const existing = await tx.eventRsvp.findUnique({
          where: { eventId_userId: { eventId, userId: viewer.id } },
          select: { status: true }
        });
        if (existing?.status !== RsvpStatus.ATTENDING) {
          const attending = await tx.eventRsvp.count({
            where: { eventId, status: RsvpStatus.ATTENDING }
          });
          if (attending >= event.capacity) throw new ConflictException('This event is full.');
        }
      }
      await tx.eventRsvp.upsert({
        where: { eventId_userId: { eventId, userId: viewer.id } },
        update: { status: dto.status },
        create: { eventId, userId: viewer.id, status: dto.status }
      });
    });

    return this.detail(viewer, eventId);
  }

  async publish(viewer: AuthUser, eventId: string, req: Request): Promise<EventDto> {
    const existing = await this.prisma.event.findUnique({ where: { id: eventId }, include: eventInclude });
    if (!existing) throw new NotFoundException('That event could not be found.');
    if (existing.status !== EventStatus.PROPOSED) {
      throw new ConflictException('This event is not waiting for review.');
    }
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.event.updateMany({
        where: { id: eventId, status: EventStatus.PROPOSED },
        data: { status: EventStatus.PUBLISHED, publishedAt: now }
      });
      if (moved.count !== 1) throw new ConflictException('This event was already reviewed.');
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'event.published',
          targetType: 'event',
          targetId: eventId,
          metadata: { suggested: true },
          ...requestMeta(req)
        },
        tx
      );
      await this.notifyPublished(tx, { ...existing, status: EventStatus.PUBLISHED, publishedAt: now }, viewer.id);
    });
    return toEventDto(await this.findByViewer(viewer, eventId), viewer);
  }

  async cancel(viewer: AuthUser, eventId: string, req: Request): Promise<EventDto> {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundException('That event could not be found.');
    const moderator = isModerator(viewer.role);
    if (!moderator && event.createdById !== viewer.id) {
      throw new ForbiddenException('Only the committee can cancel this event.');
    }
    if (event.status === EventStatus.CANCELLED) {
      throw new ConflictException('This event is already cancelled.');
    }
    const wasPublished = event.status === EventStatus.PUBLISHED;

    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.event.updateMany({
        where: { id: eventId, status: event.status },
        data: { status: EventStatus.CANCELLED }
      });
      if (moved.count !== 1) throw new ConflictException('This event changed while you were looking at it.');
      if (moderator) {
        await this.audit.record(
          {
            actorId: viewer.id,
            action: 'event.cancelled',
            targetType: 'event',
            targetId: eventId,
            metadata: { wasPublished },
            ...requestMeta(req)
          },
          tx
        );
      }
      if (wasPublished) {
        const rsvps = await tx.eventRsvp.findMany({
          where: { eventId, status: { in: [RsvpStatus.ATTENDING, RsvpStatus.MAYBE] } },
          select: { userId: true }
        });
        const recipients = new Set(rsvps.map((rsvp) => rsvp.userId));
        if (event.createdById) recipients.add(event.createdById);
        recipients.delete(viewer.id);
        await this.notifications.notify(
          {
            userIds: [...recipients],
            kind: NotificationKind.EVENTS,
            title: `Cancelled: ${event.title}`,
            body: `${formatEventWhen(event.startsAt, event.allDay)} · ${event.venue} has been cancelled.`,
            link: `/events?event=${eventId}&date=${nairobiDayKey(event.startsAt)}`
          },
          tx
        );
      }
    });
    return toEventDto(await this.findByViewer(viewer, eventId), viewer);
  }
}
