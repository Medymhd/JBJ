import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { NotificationKind, Prisma, UserStatus } from '@prisma/client';
import { MESSAGE_PREVIEW_MAX } from '@jbj/shared';
import { initialsOf } from '../members/profile';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  ConversationDetailDto,
  ConversationDto,
  ConversationListDto,
  MemberMiniDto,
  MessageDto,
  ReadStateDto,
  SendMessageDto,
  StartConversationDto,
  UnreadDto
} from './dto/message.dto';

const memberSelect = {
  id: true,
  fullName: true,
  role: true,
  status: true,
  branch: { select: { name: true } },
  photo: { select: { updatedAt: true } }
} satisfies Prisma.UserSelect;

type MemberRow = Prisma.UserGetPayload<{ select: typeof memberSelect }>;

const messageSelect = {
  id: true,
  conversationId: true,
  senderId: true,
  body: true,
  createdAt: true
} satisfies Prisma.MessageSelect;

type MessageRow = Prisma.MessageGetPayload<{ select: typeof messageSelect }>;

const conversationInclude = {
  participants: { include: { user: { select: memberSelect } } },
  messages: { orderBy: { createdAt: 'desc' as const }, take: 1, select: messageSelect }
} satisfies Prisma.ConversationInclude;

type ConversationRow = Prisma.ConversationGetPayload<{ include: typeof conversationInclude }>;

function toMini(user: MemberRow, viewerId: string): MemberMiniDto {
  return {
    id: user.id,
    fullName: user.fullName,
    initials: initialsOf(user.fullName),
    avatarUrl:
      user.photo && (user.status === UserStatus.ACTIVE || user.id === viewerId)
        ? `/api/members/${encodeURIComponent(user.id)}/avatar?v=${user.photo.updatedAt.getTime()}`
        : null,
    role: user.role,
    branch: user.branch?.name ?? null
  };
}

function toMessage(row: MessageRow, viewerId: string): MessageDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    body: row.body,
    senderId: row.senderId,
    mine: row.senderId === viewerId,
    createdAt: row.createdAt
  };
}

function previewOf(body: string): string {
  return body.length > MESSAGE_PREVIEW_MAX ? `${body.slice(0, MESSAGE_PREVIEW_MAX - 1)}…` : body;
}

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  private partnerOf(row: { participants: { userId: string; user: MemberRow }[] }, viewerId: string) {
    return row.participants.find((participant) => participant.userId !== viewerId)?.user ?? null;
  }

  private summary(row: ConversationRow, viewerId: string, unread: number): ConversationDto {
    const partner = this.partnerOf(row, viewerId);
    if (!partner) throw new NotFoundException('That conversation could not be found.');
    const last = row.messages[0] ?? null;
    return {
      id: row.id,
      partner: toMini(partner, viewerId),
      lastMessage: last ? toMessage(last, viewerId) : null,
      lastMessageAt: row.lastMessageAt,
      unread
    };
  }

  private async unreadFor(conversationId: string, viewerId: string, lastReadAt: Date | null): Promise<number> {
    return this.prisma.message.count({
      where: {
        conversationId,
        senderId: { not: viewerId },
        ...(lastReadAt ? { createdAt: { gt: lastReadAt } } : {})
      }
    });
  }

  async list(viewerId: string): Promise<ConversationListDto> {
    const rows = await this.prisma.conversation.findMany({
      where: { directKey: { not: null }, participants: { some: { userId: viewerId } } },
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      include: conversationInclude
    });

    const conversations: ConversationDto[] = [];
    for (const row of rows) {
      if (!this.partnerOf(row, viewerId)) continue;
      const mine = row.participants.find((participant) => participant.userId === viewerId);
      const last = row.messages[0] ?? null;
      const maybeUnread =
        last && last.senderId !== viewerId && (!mine?.lastReadAt || last.createdAt > mine.lastReadAt);
      const unread = maybeUnread ? await this.unreadFor(row.id, viewerId, mine?.lastReadAt ?? null) : 0;
      conversations.push(this.summary(row, viewerId, unread));
    }
    return { conversations };
  }

  async start(viewerId: string, dto: StartConversationDto): Promise<ConversationDto> {
    if (dto.memberId === viewerId) throw new BadRequestException('Choose another member to message.');
    const partner = await this.prisma.user.findFirst({
      where: { id: dto.memberId, status: UserStatus.ACTIVE },
      select: memberSelect
    });
    if (!partner) throw new NotFoundException('That member could not be found.');

    const directKey = [viewerId, partner.id].sort().join(':');
    const row = await this.prisma.conversation.upsert({
      where: { directKey },
      update: {},
      create: {
        directKey,
        createdById: viewerId,
        participants: {
          create: [{ userId: viewerId, lastReadAt: new Date() }, { userId: partner.id }]
        }
      },
      include: conversationInclude
    });
    const mine = row.participants.find((participant) => participant.userId === viewerId);
    const unread = await this.unreadFor(row.id, viewerId, mine?.lastReadAt ?? null);
    return this.summary(row, viewerId, unread);
  }

  private async loadForViewer(viewerId: string, conversationId: string) {
    const row = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        directKey: { not: null },
        participants: { some: { userId: viewerId } }
      },
      include: {
        participants: { include: { user: { select: memberSelect } } }
      }
    });
    if (!row || !this.partnerOf(row, viewerId)) {
      throw new NotFoundException('That conversation could not be found.');
    }
    return row;
  }

  async detail(viewerId: string, conversationId: string): Promise<ConversationDetailDto> {
    const conversation = await this.loadForViewer(viewerId, conversationId);
    const [rows, mine] = await Promise.all([
      this.prisma.message.findMany({
        where: { conversationId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: messageSelect
      }),
      Promise.resolve(conversation.participants.find((participant) => participant.userId === viewerId))
    ]);
    const messages = [...rows].reverse();
    const last = messages[messages.length - 1] ?? null;
    const unread = await this.unreadFor(conversationId, viewerId, mine?.lastReadAt ?? null);
    const summaryRow: ConversationRow = {
      ...conversation,
      messages: last ? [last] : []
    };
    return {
      conversation: this.summary(summaryRow, viewerId, unread),
      messages: messages.map((row) => toMessage(row, viewerId))
    };
  }

  async send(viewer: { id: string; fullName: string }, conversationId: string, dto: SendMessageDto): Promise<MessageDto> {
    const conversation = await this.loadForViewer(viewer.id, conversationId);
    const partner = this.partnerOf(conversation, viewer.id);
    if (!partner) throw new NotFoundException('That conversation could not be found.');
    if (partner.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('This member is no longer active.');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const message = await tx.message.create({
        data: { conversationId, senderId: viewer.id, body: dto.body },
        select: messageSelect
      });
      await tx.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: message.createdAt }
      });
      await tx.conversationParticipant.update({
        where: { conversationId_userId: { conversationId, userId: viewer.id } },
        data: { lastReadAt: message.createdAt }
      });
      await this.notifications.notify(
        {
          userIds: [partner.id],
          kind: NotificationKind.MESSAGES,
          title: `${viewer.fullName} sent you a message`,
          body: previewOf(message.body),
          link: `/messages?c=${conversationId}`
        },
        tx
      );
      return message;
    });

    return toMessage(created, viewer.id);
  }

  async markRead(viewerId: string, conversationId: string): Promise<ReadStateDto> {
    await this.loadForViewer(viewerId, conversationId);
    const readAt = new Date();
    await this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: viewerId } },
      data: { lastReadAt: readAt }
    });
    return { readAt };
  }

  async unread(viewerId: string): Promise<UnreadDto> {
    const participants = await this.prisma.conversationParticipant.findMany({
      where: { userId: viewerId, conversation: { directKey: { not: null } } },
      select: { conversationId: true, lastReadAt: true }
    });
    const counts = await Promise.all(
      participants.map((participant) =>
        this.unreadFor(participant.conversationId, viewerId, participant.lastReadAt)
      )
    );
    return { unread: counts.reduce((total, count) => total + count, 0) };
  }
}
