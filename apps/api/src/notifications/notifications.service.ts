import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationKind, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { ListNotificationsQueryDto, NotificationDto, NotificationListDto, ReadAllResponseDto } from './dto/notification.dto';

type NotificationRow = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string | null;
  readAt: Date | null;
  createdAt: Date;
};

export interface NotifyInput {
  userIds: string[];
  kind: NotificationKind;
  title: string;
  body: string;
  link?: string | null;
}

type NotificationWriter = Pick<Prisma.TransactionClient, 'notification'>;

function toDto(row: NotificationRow): NotificationDto {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: row.readAt,
    createdAt: row.createdAt,
    unread: row.readAt === null
  };
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Adds one notification per member. Pass the transaction client when the
   * notification should commit or roll back with the change it describes.
   */
  async notify(input: NotifyInput, writer: NotificationWriter = this.prisma): Promise<number> {
    const userIds = [...new Set(input.userIds)].filter(Boolean);
    if (userIds.length === 0) return 0;
    const created = await writer.notification.createMany({
      data: userIds.map((userId) => ({
        userId,
        kind: input.kind,
        title: input.title,
        body: input.body,
        link: input.link ?? null
      }))
    });
    return created.count;
  }

  async list(userId: string, query: ListNotificationsQueryDto = {}): Promise<NotificationListDto> {
    const limit = query.limit ?? 50;
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {})
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } })
    ]);
    let nextCursor: string | null = null;
    if (rows.length > limit) {
      rows.pop();
      nextCursor = rows[rows.length - 1]?.id ?? null;
    }
    return { notifications: rows.map(toDto), unreadCount, nextCursor };
  }

  async markRead(userId: string, id: string): Promise<NotificationDto> {
    const existing = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundException('That notification could not be found.');
    if (existing.readAt) return toDto(existing);
    const updated = await this.prisma.notification.update({ where: { id: existing.id }, data: { readAt: new Date() } });
    return toDto(updated);
  }

  /** Turns one notification back to unread (used for the Undo after Mark all read). */
  async markUnread(userId: string, id: string): Promise<NotificationDto> {
    const existing = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundException('That notification could not be found.');
    if (!existing.readAt) return toDto(existing);
    const updated = await this.prisma.notification.update({ where: { id: existing.id }, data: { readAt: null } });
    return toDto(updated);
  }

  async markAllRead(userId: string): Promise<ReadAllResponseDto> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() }
    });
    return { updated: result.count };
  }
}
