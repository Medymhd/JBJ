import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { NotificationKind, PostKind, Prisma, ReactionType, ReportStatus, Role, UserStatus } from '@prisma/client';
import type { Request } from 'express';
import { PINNED_NOTICE_LIMIT, POLL_DEFAULT_DURATION_DAYS, REACTION_TYPES } from '@jbj/shared';
import { AuditService } from '../audit/audit.service';
import { requestMeta, type AuthUser } from '../common/auth-user';
import { initialsOf } from '../members/profile';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  AcknowledgementDto,
  CommentDto,
  CreateCommentDto,
  CreatePostDto,
  ListPostsQueryDto,
  PinPostDto,
  PollDto,
  PollReminderDto,
  PostAuthorDto,
  PostDto,
  PostPageDto,
  ReactionDto,
  ReactionTallyDto,
  RemovedContentDto,
  ReportDto,
  ReportFiledDto,
  ReportResolvedDto,
  ResolvePostDto,
  ResolveReportDto,
  ReportPostDto,
  ToggleReactionDto,
  VotePollDto
} from './dto/community.dto';

/** Committee members and super admins moderate posts, comments and reports. */
function isModerator(role: Role): boolean {
  return role === Role.COMMITTEE || role === Role.SUPER_ADMIN;
}

/** How long a member may undo removing their own comment. Mirrors the Undo toast. */
const COMMENT_UNDO_WINDOW_MS = 5 * 60_000;

const authorSelect = {
  id: true,
  fullName: true,
  role: true,
  status: true,
  photo: { select: { updatedAt: true } }
} satisfies Prisma.UserSelect;

type AuthorRow = Prisma.UserGetPayload<{ select: typeof authorSelect }>;

/**
 * The photo route serves only active members (or the viewer's own), so a
 * suspended member's author row deliberately carries no photo URL.
 */
function toAuthor(user: AuthorRow, viewerId: string): PostAuthorDto {
  return {
    id: user.id,
    fullName: user.fullName,
    initials: initialsOf(user.fullName),
    avatarUrl:
      user.photo && (user.status === UserStatus.ACTIVE || user.id === viewerId)
        ? `/api/members/${encodeURIComponent(user.id)}/avatar?v=${user.photo.updatedAt.getTime()}`
        : null,
    role: user.role
  };
}

function previewOf(text: string, max = 140): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Active members whose exact `@Full Name` appears in a comment (case-insensitive).
 * Longer names claim their text first so “@Fatma Said Ali” is not also counted
 * as “@Fatma Said”.
 */
function mentionedMembers(body: string, members: Array<{ id: string; fullName: string }>): string[] {
  if (!body.includes('@')) return [];
  const claimed: Array<[number, number]> = [];
  const found: string[] = [];
  const ordered = [...members].sort((a, b) => b.fullName.length - a.fullName.length);
  for (const member of ordered) {
    if (!member.fullName) continue;
    const pattern = new RegExp(`(^|[^A-Za-z0-9_])@${escapeRegExp(member.fullName)}(?![A-Za-z0-9_])`, 'gi');
    let hit = false;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(body)) !== null) {
      const start = match.index + match[1]!.length;
      const end = start + 1 + member.fullName.length;
      if (claimed.some(([claimedStart, claimedEnd]) => start < claimedEnd && end > claimedStart)) continue;
      claimed.push([start, end]);
      hit = true;
    }
    if (hit) found.push(member.id);
  }
  return found;
}

function postIncludeFor(viewerId: string) {
  return {
    author: { select: authorSelect },
    reactions: {
      orderBy: { createdAt: 'asc' as const },
      include: { user: { select: authorSelect } }
    },
    acknowledgements: { select: { userId: true } },
    poll: {
      include: {
        options: { orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }] },
        ballots: { select: { userId: true, selections: { select: { optionId: true } } } }
      }
    },
    comments: {
      where: { removedAt: null },
      orderBy: { createdAt: 'asc' as const },
      include: { author: { select: authorSelect } }
    },
    // The viewer's own reports (open or settled): a member holds one report per
    // post for good, so the UI keeps "Reported" once they have filed one.
    reports: { where: { reporterId: viewerId }, select: { id: true } }
  } satisfies Prisma.PostInclude;
}

type PostRow = Prisma.PostGetPayload<{ include: ReturnType<typeof postIncludeFor> }>;
type CommentRow = PostRow['comments'][number];
type PollRow = NonNullable<PostRow['poll']>;
type ReactionRow = PostRow['reactions'][number];

/** Newest-first pages, with pinned notices ahead of everything else. */
const feedOrderBy = [
  { pinnedAt: { sort: 'desc' as const, nulls: 'last' as const } },
  { createdAt: 'desc' as const },
  { id: 'desc' as const }
] satisfies Prisma.PostOrderByWithRelationInput[];

@Injectable()
export class CommunityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService
  ) {}

  private toComment(comment: CommentRow, viewer: AuthUser, moderator: boolean): CommentDto {
    return {
      id: comment.id,
      body: comment.body,
      author: toAuthor(comment.author, viewer.id),
      createdAt: comment.createdAt,
      mine: comment.authorId === viewer.id,
      canRemove: moderator || comment.authorId === viewer.id,
      parentId: comment.parentId
    };
  }

  /** Tallies only the reactions present on the post, in the shared vocabulary order. */
  private reactionTallies(reactions: ReactionRow[], viewerId: string): ReactionTallyDto[] {
    return REACTION_TYPES.flatMap((type) => {
      const reactors = reactions.filter((reaction) => reaction.type === type).map((reaction) => toAuthor(reaction.user, viewerId));
      return reactors.length > 0 ? [{ type, count: reactors.length, reactors }] : [];
    });
  }

  /**
   * Counts and the viewer's own choices are all the poll DTO ever carries:
   * never which member chose which option. Counts stay hidden until the viewer
   * has voted, the poll has closed, or they asked it / moderate the room.
   */
  private toPoll(poll: PollRow, viewer: AuthUser, postAuthorId: string): PollDto {
    const moderator = isModerator(viewer.role);
    const closed = poll.closedAt !== null || poll.closesAt.getTime() <= Date.now();
    const myBallot = poll.ballots.find((ballot) => ballot.userId === viewer.id);
    const resultsVisible = Boolean(myBallot) || closed || moderator || postAuthorId === viewer.id;
    const totalBallots = poll.ballots.length;
    const myOptionIds = new Set(myBallot?.selections.map((selection) => selection.optionId) ?? []);
    const options = poll.options.map((option) => {
      const count = resultsVisible
        ? poll.ballots.filter((ballot) => ballot.selections.some((selection) => selection.optionId === option.id)).length
        : 0;
      return {
        id: option.id,
        label: option.label,
        count,
        percent: resultsVisible && totalBallots > 0 ? Math.round((count / totalBallots) * 100) : 0,
        selected: myOptionIds.has(option.id)
      };
    });
    return {
      closesAt: poll.closesAt,
      closed,
      closedAt: poll.closedAt,
      allowMultiple: poll.allowMultiple,
      maxSelections: poll.maxSelections,
      totalVotes: resultsVisible ? totalBallots : 0,
      options,
      voted: Boolean(myBallot),
      yourOptionIds: [...myOptionIds],
      resultsVisible,
      canClose: !closed && (postAuthorId === viewer.id || moderator),
      canRemind: !closed && postAuthorId === viewer.id && poll.remindedAt === null,
      remindedAt: poll.remindedAt
    };
  }

  private toPost(post: PostRow, viewer: AuthUser, moderator: boolean): PostDto {
    const myReaction = post.reactions.find((reaction) => reaction.userId === viewer.id)?.type ?? null;
    const isAnnouncement = post.kind === PostKind.ANNOUNCEMENT;
    return {
      id: post.id,
      kind: post.kind,
      body: post.body,
      author: toAuthor(post.author, viewer.id),
      createdAt: post.createdAt,
      reactionCount: post.reactions.length,
      reacted: myReaction !== null,
      myReaction,
      reactions: this.reactionTallies(post.reactions, viewer.id),
      commentCount: post.comments.length,
      comments: post.comments.map((comment) => this.toComment(comment, viewer, moderator)),
      mine: post.authorId === viewer.id,
      canRemove: moderator || post.authorId === viewer.id,
      reported: post.reports.length > 0,
      pinned: post.pinnedAt !== null,
      canPin: moderator && isAnnouncement,
      acknowledged: post.acknowledgements.some((acknowledgement) => acknowledgement.userId === viewer.id),
      acknowledgementCount: post.acknowledgements.length,
      canAcknowledge: isAnnouncement,
      canResolve: post.kind === PostKind.RECOMMENDATION && (moderator || post.authorId === viewer.id),
      resolved: post.resolvedAt !== null,
      poll: post.poll ? this.toPoll(post.poll, viewer, post.authorId) : null
    };
  }

  /** Newest-first pages walked with a post id cursor. Removed posts never appear; pinned notices come first. */
  async listPosts(viewer: AuthUser, query: ListPostsQueryDto): Promise<PostPageDto> {
    const limit = query.limit ?? 10;
    const rows = await this.prisma.post.findMany({
      where: {
        removedAt: null,
        ...(query.filter === 'notices' ? { kind: PostKind.ANNOUNCEMENT } : {}),
        ...(query.q ? { body: { contains: query.q, mode: 'insensitive' as const } } : {})
      },
      orderBy: feedOrderBy,
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      include: postIncludeFor(viewer.id)
    });

    let nextCursor: string | null = null;
    if (rows.length > limit) {
      rows.pop();
      nextCursor = rows[rows.length - 1]?.id ?? null;
    }

    const moderator = isModerator(viewer.role);
    return { posts: rows.map((post) => this.toPost(post, viewer, moderator)), nextCursor };
  }

  /** One post by id for permalinks (`/community?post=…`). Removed posts are 404. */
  async getPost(viewer: AuthUser, postId: string): Promise<PostDto> {
    const post = await this.prisma.post.findFirst({
      where: { id: postId, removedAt: null },
      include: postIncludeFor(viewer.id)
    });
    if (!post) throw new NotFoundException('That post could not be found.');
    return this.toPost(post, viewer, isModerator(viewer.role));
  }

  async createPost(viewer: AuthUser, dto: CreatePostDto, req: Request): Promise<PostDto> {
    const kind = dto.kind ?? PostKind.NOTE;
    if (kind === PostKind.ANNOUNCEMENT && !isModerator(viewer.role)) {
      throw new ForbiddenException('Only the committee and super admins can post a notice.');
    }
    if (kind === PostKind.POLL && !dto.poll) {
      throw new BadRequestException('Add at least two poll options.');
    }
    if (kind !== PostKind.POLL && dto.poll) {
      throw new BadRequestException('Only a poll post can carry poll options.');
    }

    let pollSetup: {
      allowMultiple: boolean;
      maxSelections: number | null;
      closesAt: Date;
      options: string[];
      durationDays: number;
    } | null = null;
    if (kind === PostKind.POLL && dto.poll) {
      const labels = dto.poll.options.map((option) => option.trim());
      if (labels.length < 2) throw new BadRequestException('Add at least two poll options.');
      if (new Set(labels.map((label) => label.toLocaleLowerCase())).size !== labels.length) {
        throw new BadRequestException('Each option needs its own wording.');
      }
      const allowMultiple = dto.poll.allowMultiple ?? false;
      if (!allowMultiple && dto.poll.maxSelections !== undefined) {
        throw new BadRequestException('Allow multiple answers before setting a selection limit.');
      }
      const maxSelections = allowMultiple ? (dto.poll.maxSelections ?? null) : null;
      if (maxSelections !== null && maxSelections > labels.length) {
        throw new BadRequestException('The selection limit cannot be more than the number of options.');
      }
      const durationDays = dto.poll.durationDays ?? POLL_DEFAULT_DURATION_DAYS;
      pollSetup = {
        allowMultiple,
        maxSelections,
        closesAt: new Date(Date.now() + durationDays * 86_400_000),
        options: labels,
        durationDays
      };
    }

    const moderator = isModerator(viewer.role);
    const created = await this.prisma.$transaction(async (tx) => {
      const post = await tx.post.create({
        data: {
          authorId: viewer.id,
          kind,
          body: dto.body,
          ...(pollSetup
            ? {
                poll: {
                  create: {
                    allowMultiple: pollSetup.allowMultiple,
                    maxSelections: pollSetup.maxSelections,
                    closesAt: pollSetup.closesAt,
                    options: {
                      create: pollSetup.options.map((label, index) => ({ label, sortOrder: index }))
                    }
                  }
                }
              }
            : {})
        },
        include: postIncludeFor(viewer.id)
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'community.post_created',
          targetType: 'post',
          targetId: post.id,
          metadata: pollSetup
            ? {
                kind,
                options: pollSetup.options.length,
                allowMultiple: pollSetup.allowMultiple,
                durationDays: pollSetup.durationDays
              }
            : { kind },
          ...requestMeta(req)
        },
        tx
      );
      // A notice goes to every other active member's notification centre; an
      // ordinary note stays in the feed and does not buzz anyone's phone.
      if (kind === PostKind.ANNOUNCEMENT) {
        const recipients = await tx.user.findMany({
          where: { status: UserStatus.ACTIVE, id: { not: viewer.id } },
          select: { id: true }
        });
        await this.notifications.notify(
          {
            userIds: recipients.map((user) => user.id),
            kind: NotificationKind.COMMUNITY,
            title: 'New notice from the committee',
            body: previewOf(post.body),
            link: `/community?post=${post.id}`
          },
          tx
        );
      }
      return post;
    });
    return this.toPost(created, viewer, moderator);
  }

  async removePost(viewer: AuthUser, postId: string, req: Request): Promise<RemovedContentDto> {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, authorId: true, kind: true, removedAt: true }
    });
    if (!post || post.removedAt) throw new NotFoundException('That post could not be found.');

    const moderator = isModerator(viewer.role);
    const byAuthor = post.authorId === viewer.id;
    if (!moderator && !byAuthor) throw new ForbiddenException('You can only remove your own posts.');

    const removedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.post.updateMany({
        where: { id: postId, removedAt: null },
        data: { removedAt, removedById: viewer.id }
      });
      if (moved.count !== 1) throw new NotFoundException('That post could not be found.');

      // Open reports on a post that is gone are settled by its removal. When
      // the author deletes their own post no moderator reviewed it, so the
      // reviewer stays empty.
      const closed = await tx.postReport.updateMany({
        where: { postId, status: ReportStatus.OPEN },
        data: { status: ReportStatus.RESOLVED, reviewedById: moderator ? viewer.id : null, reviewedAt: removedAt }
      });

      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'community.post_removed',
          targetType: 'post',
          targetId: postId,
          metadata: { kind: post.kind, byAuthor, reportsClosed: closed.count },
          ...requestMeta(req)
        },
        tx
      );
    });
    return { id: postId, removedAt };
  }

  async createComment(viewer: AuthUser, postId: string, dto: CreateCommentDto): Promise<CommentDto> {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, authorId: true, kind: true, removedAt: true }
    });
    if (!post || post.removedAt) throw new NotFoundException('That post could not be found.');

    // Replies live one level deep: replying to a reply joins its top-level thread.
    let rootParentId: string | null = null;
    let replyTarget: { authorId: string } | null = null;
    if (dto.parentId) {
      const parent = await this.prisma.comment.findUnique({
        where: { id: dto.parentId },
        select: { id: true, postId: true, authorId: true, removedAt: true, parentId: true }
      });
      if (!parent || parent.removedAt || parent.postId !== postId) {
        throw new BadRequestException('The comment you are replying to is no longer there.');
      }
      rootParentId = parent.parentId ?? parent.id;
      replyTarget = { authorId: parent.authorId };
    }

    const comment = await this.prisma.comment.create({
      data: { postId, authorId: viewer.id, body: dto.body, parentId: rootParentId },
      include: { author: { select: authorSelect } }
    });

    await this.notifyComment({
      viewer,
      postId: post.id,
      postAuthorId: post.authorId,
      postKind: post.kind,
      commentId: comment.id,
      body: comment.body,
      replyTargetAuthorId: replyTarget?.authorId ?? null
    });

    return this.toComment(comment, viewer, isModerator(viewer.role));
  }

  /**
   * One notification per member, with the most specific reason winning:
   * a mention beats “replied to your comment”, which beats “commented on your
   * post”. Every link lands on the post and opens the new comment directly.
   */
  private async notifyComment(input: {
    viewer: AuthUser;
    postId: string;
    postAuthorId: string;
    postKind: PostKind;
    commentId: string;
    body: string;
    replyTargetAuthorId: string | null;
  }): Promise<void> {
    const members = await this.prisma.user.findMany({
      where: { status: UserStatus.ACTIVE },
      select: { id: true, fullName: true }
    });
    const activeIds = new Set(members.map((member) => member.id));
    const mentioned = mentionedMembers(input.body, members).filter((id) => id !== input.viewer.id && activeIds.has(id));
    const link = `/community?post=${input.postId}&comment=${input.commentId}`;
    const preview = previewOf(input.body);
    const sent = new Set<string>();

    const send = async (userId: string, title: string) => {
      if (userId === input.viewer.id || !activeIds.has(userId) || sent.has(userId)) return;
      sent.add(userId);
      await this.notifications.notify({
        userIds: [userId],
        kind: NotificationKind.COMMUNITY,
        title,
        body: preview,
        link
      });
    };

    for (const id of mentioned) {
      await send(id, `${input.viewer.fullName} mentioned you in a comment`);
    }
    if (input.replyTargetAuthorId) {
      await send(input.replyTargetAuthorId, `${input.viewer.fullName} replied to your comment`);
    }
    const postWord = input.postKind === PostKind.ANNOUNCEMENT ? 'notice' : input.postKind === PostKind.POLL ? 'poll' : 'post';
    await send(input.postAuthorId, `${input.viewer.fullName} commented on your ${postWord}`);
  }

  async removeComment(viewer: AuthUser, commentId: string, req: Request): Promise<RemovedContentDto> {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: { id: true, postId: true, authorId: true, removedAt: true, parentId: true }
    });
    if (!comment || comment.removedAt) throw new NotFoundException('That comment could not be found.');

    const moderator = isModerator(viewer.role);
    const byAuthor = comment.authorId === viewer.id;
    if (!moderator && !byAuthor) throw new ForbiddenException('You can only remove your own comments.');

    const removedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.comment.updateMany({
        where: { id: commentId, removedAt: null },
        data: { removedAt, removedById: viewer.id }
      });
      if (moved.count !== 1) throw new NotFoundException('That comment could not be found.');
      // Replies sit one level under a top-level comment, so they leave and
      // return with it (same remover, same timestamp) instead of going orphaned.
      let repliesRemoved = 0;
      if (comment.parentId === null) {
        const replies = await tx.comment.updateMany({
          where: { parentId: commentId, removedAt: null },
          data: { removedAt, removedById: viewer.id }
        });
        repliesRemoved = replies.count;
      }
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'community.comment_removed',
          targetType: 'comment',
          targetId: commentId,
          metadata: { postId: comment.postId, byAuthor, ...(repliesRemoved > 0 ? { repliesRemoved } : {}) },
          ...requestMeta(req)
        },
        tx
      );
    });
    return { id: commentId, removedAt };
  }

  /**
   * The Undo behind a removed comment. Only the member who removed it can put
   * it back, only within the undo window, and only while its post is still up.
   */
  async restoreComment(viewer: AuthUser, commentId: string, req: Request): Promise<CommentDto> {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: {
        id: true,
        postId: true,
        removedAt: true,
        removedById: true,
        post: { select: { removedAt: true } }
      }
    });
    if (!comment) throw new NotFoundException('That comment could not be found.');
    if (!comment.removedAt) throw new ConflictException('That comment is already visible.');
    if (comment.post.removedAt) throw new BadRequestException('The post has been removed.');
    if (comment.removedById !== viewer.id) throw new ForbiddenException('Only the member who removed a comment can undo it.');
    if (Date.now() - comment.removedAt.getTime() > COMMENT_UNDO_WINDOW_MS) {
      throw new ConflictException('The undo window has passed.');
    }

    const restored = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.comment.updateMany({
        where: { id: commentId, removedAt: { not: null }, removedById: viewer.id },
        data: { removedAt: null, removedById: null }
      });
      if (moved.count !== 1) throw new ConflictException('That comment is already visible.');
      // Replies that left with the top-level comment (same remover, same removal
      // timestamp) come back with it.
      const repliesRestored = await tx.comment.updateMany({
        where: { parentId: commentId, removedAt: comment.removedAt, removedById: viewer.id },
        data: { removedAt: null, removedById: null }
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'community.comment_restored',
          targetType: 'comment',
          targetId: commentId,
          metadata: { postId: comment.postId, ...(repliesRestored.count > 0 ? { repliesRestored: repliesRestored.count } : {}) },
          ...requestMeta(req)
        },
        tx
      );
      return tx.comment.findUniqueOrThrow({
        where: { id: commentId },
        include: { author: { select: authorSelect } }
      });
    });
    return this.toComment(restored, viewer, isModerator(viewer.role));
  }

  /**
   * Adds, changes or removes the viewer's one reaction on a post.
   * Picking the reaction you already hold removes it; picking another swaps it.
   */
  async toggleReaction(viewer: AuthUser, postId: string, dto: ToggleReactionDto | undefined): Promise<ReactionDto> {
    const type = dto?.type ?? ReactionType.DUA;
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, removedAt: true }
    });
    if (!post || post.removedAt) throw new NotFoundException('That post could not be found.');

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.reaction.findUnique({
        where: { postId_userId: { postId, userId: viewer.id } },
        select: { type: true }
      });
      if (existing && existing.type === type) {
        await tx.reaction.deleteMany({ where: { postId, userId: viewer.id } });
      } else {
        await tx.reaction.upsert({
          where: { postId_userId: { postId, userId: viewer.id } },
          create: { postId, userId: viewer.id, type },
          update: { type }
        });
      }
    });

    const fresh = await this.prisma.post.findUniqueOrThrow({
      where: { id: postId },
      select: {
        reactions: { orderBy: { createdAt: 'asc' }, include: { user: { select: authorSelect } } }
      }
    });
    const mine = fresh.reactions.find((reaction) => reaction.userId === viewer.id)?.type ?? null;
    return {
      reacted: mine !== null,
      count: fresh.reactions.length,
      myReaction: mine,
      reactions: this.reactionTallies(fresh.reactions, viewer.id)
    };
  }

  /** Toggles “I’ve read this” on a committee notice. Counts, never rankings. */
  async toggleAcknowledgement(viewer: AuthUser, postId: string): Promise<AcknowledgementDto> {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, kind: true, removedAt: true }
    });
    if (!post || post.removedAt) throw new NotFoundException('That post could not be found.');
    if (post.kind !== PostKind.ANNOUNCEMENT) {
      throw new BadRequestException('Only committee notices can be acknowledged.');
    }

    const key = { postId_userId: { postId, userId: viewer.id } };
    const existing = await this.prisma.postAcknowledgement.findUnique({ where: key, select: { postId: true } });
    if (existing) {
      await this.prisma.postAcknowledgement.deleteMany({ where: { postId, userId: viewer.id } });
    } else {
      await this.prisma.postAcknowledgement.createMany({
        data: [{ postId, userId: viewer.id }],
        skipDuplicates: true
      });
    }
    const [acknowledged, count] = await Promise.all([
      this.prisma.postAcknowledgement.findUnique({ where: key, select: { postId: true } }),
      this.prisma.postAcknowledgement.count({ where: { postId } })
    ]);
    return { acknowledged: Boolean(acknowledged), count };
  }

  /** Pins or unpins a notice (moderators only, notices only, at most three pinned). */
  async setPinned(viewer: AuthUser, postId: string, dto: PinPostDto, req: Request): Promise<PostDto> {
    if (!isModerator(viewer.role)) {
      throw new ForbiddenException('Only the committee and super admins can pin notices.');
    }
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, kind: true, removedAt: true, pinnedAt: true }
    });
    if (!post || post.removedAt) throw new NotFoundException('That post could not be found.');
    if (post.kind !== PostKind.ANNOUNCEMENT) throw new BadRequestException('Only committee notices can be pinned.');

    if (Boolean(post.pinnedAt) === dto.pinned) return this.getPost(viewer, postId);

    if (dto.pinned) {
      const pinnedCount = await this.prisma.post.count({
        where: { kind: PostKind.ANNOUNCEMENT, removedAt: null, pinnedAt: { not: null } }
      });
      if (pinnedCount >= PINNED_NOTICE_LIMIT) {
        throw new ConflictException(`Up to ${PINNED_NOTICE_LIMIT} notices can be pinned at once. Unpin one first.`);
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.post.updateMany({
        where: { id: postId, removedAt: null },
        data: { pinnedAt: dto.pinned ? new Date() : null }
      });
      if (moved.count !== 1) throw new NotFoundException('That post could not be found.');
      await this.audit.record(
        {
          actorId: viewer.id,
          action: dto.pinned ? 'community.post_pinned' : 'community.post_unpinned',
          targetType: 'post',
          targetId: postId,
          metadata: {},
          ...requestMeta(req)
        },
        tx
      );
      return tx.post.findUniqueOrThrow({ where: { id: postId }, include: postIncludeFor(viewer.id) });
    });
    return this.toPost(updated, viewer, true);
  }

  /** Marks a recommendation resolved (or reopens it): its author or a moderator. */
  async setResolved(viewer: AuthUser, postId: string, dto: ResolvePostDto, req: Request): Promise<PostDto> {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, kind: true, authorId: true, removedAt: true, resolvedAt: true }
    });
    if (!post || post.removedAt) throw new NotFoundException('That post could not be found.');
    if (post.kind !== PostKind.RECOMMENDATION) {
      throw new BadRequestException('Only recommendations can be marked resolved.');
    }
    const moderator = isModerator(viewer.role);
    if (!moderator && post.authorId !== viewer.id) {
      throw new ForbiddenException('Only the member who asked or a moderator can mark this resolved.');
    }
    if (Boolean(post.resolvedAt) === dto.resolved) {
      return this.getPost(viewer, postId);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const moved = await tx.post.updateMany({
        where: { id: postId, removedAt: null },
        data: { resolvedAt: dto.resolved ? new Date() : null, resolvedById: dto.resolved ? viewer.id : null }
      });
      if (moved.count !== 1) throw new NotFoundException('That post could not be found.');
      await this.audit.record(
        {
          actorId: viewer.id,
          action: dto.resolved ? 'community.post_resolved' : 'community.post_reopened',
          targetType: 'post',
          targetId: postId,
          metadata: {},
          ...requestMeta(req)
        },
        tx
      );
      return tx.post.findUniqueOrThrow({ where: { id: postId }, include: postIncludeFor(viewer.id) });
    });
    return this.toPost(updated, viewer, moderator);
  }

  /* ------------------------------- polls ------------------------------- */

  private async loadPollPost(postId: string) {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: {
        id: true,
        body: true,
        authorId: true,
        kind: true,
        removedAt: true,
        poll: {
          include: {
            options: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
            ballots: { select: { userId: true, selections: { select: { optionId: true } } } }
          }
        }
      }
    });
    if (!post || post.removedAt) throw new NotFoundException('That post could not be found.');
    if (post.kind !== PostKind.POLL || !post.poll) throw new BadRequestException('This post does not have a poll.');
    return { ...post, poll: post.poll };
  }

  /** Casts or changes a secret-ballot vote until the poll closes. */
  async votePoll(viewer: AuthUser, postId: string, dto: VotePollDto): Promise<PollDto> {
    const { poll } = await this.loadPollPost(postId);
    if (poll.closedAt !== null || poll.closesAt.getTime() <= Date.now()) {
      throw new ConflictException('This poll has closed.');
    }

    const optionIds = [...new Set(dto.optionIds)];
    const validIds = new Set(poll.options.map((option) => option.id));
    if (optionIds.some((id) => !validIds.has(id))) {
      throw new BadRequestException('Choose one of the poll options.');
    }
    if (!poll.allowMultiple && optionIds.length !== 1) {
      throw new BadRequestException('This poll takes one answer.');
    }
    if (poll.allowMultiple && poll.maxSelections !== null && optionIds.length > poll.maxSelections) {
      throw new BadRequestException(`Choose up to ${poll.maxSelections} options.`);
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const existing = await tx.pollBallot.findUnique({
          where: { pollId_userId: { pollId: poll.id, userId: viewer.id } },
          select: { id: true }
        });
        if (existing) {
          await tx.pollSelection.deleteMany({ where: { ballotId: existing.id } });
          await tx.pollSelection.createMany({
            data: optionIds.map((optionId) => ({ ballotId: existing.id, optionId }))
          });
          await tx.pollBallot.update({ where: { id: existing.id }, data: { updatedAt: new Date() } });
        } else {
          await tx.pollBallot.create({
            data: {
              pollId: poll.id,
              userId: viewer.id,
              selections: { create: optionIds.map((optionId) => ({ optionId })) }
            }
          });
        }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Your vote could not be saved. Try again.');
      }
      throw error;
    }

    const fresh = await this.loadPollPost(postId);
    return this.toPoll(fresh.poll, viewer, fresh.authorId);
  }

  /** Closes a poll early: the member who asked, or a moderator. */
  async closePoll(viewer: AuthUser, postId: string, req: Request): Promise<PollDto> {
    const { poll, authorId } = await this.loadPollPost(postId);
    if (poll.closedAt !== null || poll.closesAt.getTime() <= Date.now()) {
      throw new ConflictException('This poll has already closed.');
    }
    if (authorId !== viewer.id && !isModerator(viewer.role)) {
      throw new ForbiddenException('Only the member who asked can close this poll.');
    }

    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.poll.updateMany({ where: { id: poll.id, closedAt: null }, data: { closedAt: new Date() } });
      if (moved.count !== 1) throw new ConflictException('This poll has already closed.');
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'community.poll_closed',
          targetType: 'post',
          targetId: postId,
          // Only the turnout is recorded; who chose what stays secret.
          metadata: { votes: poll.ballots.length },
          ...requestMeta(req)
        },
        tx
      );
    });

    const fresh = await this.loadPollPost(postId);
    return this.toPoll(fresh.poll, viewer, fresh.authorId);
  }

  /** The one-time reminder to members who have not voted yet (the member who asked only). */
  async remindPoll(viewer: AuthUser, postId: string, req: Request): Promise<PollReminderDto> {
    const { body, poll, authorId } = await this.loadPollPost(postId);
    if (poll.closedAt !== null || poll.closesAt.getTime() <= Date.now()) {
      throw new ConflictException('This poll has already closed.');
    }
    if (authorId !== viewer.id) {
      throw new ForbiddenException('Only the member who asked can send a reminder.');
    }
    if (poll.remindedAt) throw new ConflictException('You have already sent a reminder for this poll.');

    const voters = new Set(poll.ballots.map((ballot) => ballot.userId));
    const recipients = await this.prisma.user.findMany({
      where: { status: UserStatus.ACTIVE, id: { notIn: [...voters, viewer.id] } },
      select: { id: true }
    });
    if (recipients.length === 0) return { notified: 0, remindedAt: null };

    const remindedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.poll.updateMany({
        where: { id: poll.id, remindedAt: null, closedAt: null },
        data: { remindedAt }
      });
      if (moved.count !== 1) throw new ConflictException('You have already sent a reminder for this poll.');
      await this.notifications.notify(
        {
          userIds: recipients.map((recipient) => recipient.id),
          kind: NotificationKind.COMMUNITY,
          title: `${viewer.fullName} asked you to vote`,
          body: previewOf(body),
          link: `/community?post=${postId}`
        },
        tx
      );
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'community.poll_reminded',
          targetType: 'post',
          targetId: postId,
          metadata: { notified: recipients.length },
          ...requestMeta(req)
        },
        tx
      );
    });
    return { notified: recipients.length, remindedAt };
  }

  /* ------------------------------ reports ------------------------------ */

  async reportPost(viewer: AuthUser, postId: string, dto: ReportPostDto, req: Request): Promise<ReportFiledDto> {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, authorId: true, removedAt: true }
    });
    if (!post || post.removedAt) throw new NotFoundException('That post could not be found.');
    if (post.authorId === viewer.id) throw new BadRequestException('You cannot report your own post.');

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.postReport.create({
          data: { postId, reporterId: viewer.id, reason: dto.reason, note: dto.note || null }
        });
        await this.audit.record(
          {
            actorId: viewer.id,
            action: 'community.report_filed',
            targetType: 'post',
            targetId: postId,
            // The note can hold personal detail; the audit row records only the category.
            metadata: { reason: dto.reason },
            ...requestMeta(req)
          },
          tx
        );
        return { id: created.id, reason: created.reason, createdAt: created.createdAt };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('You have already reported this post.');
      }
      throw error;
    }
  }

  /** Open reports, newest first. Committee and super admins only. */
  async listReports(viewer: AuthUser): Promise<ReportDto[]> {
    const rows = await this.prisma.postReport.findMany({
      where: { status: ReportStatus.OPEN },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        post: { select: { id: true, body: true, author: { select: authorSelect } } },
        reporter: { select: { id: true, fullName: true } }
      }
    });
    return rows.map((report) => ({
      id: report.id,
      postId: report.postId,
      postBody: report.post.body,
      postAuthor: toAuthor(report.post.author, viewer.id),
      reporter: { id: report.reporter.id, fullName: report.reporter.fullName },
      reason: report.reason,
      note: report.note,
      createdAt: report.createdAt
    }));
  }

  async resolveReport(viewer: AuthUser, reportId: string, dto: ResolveReportDto, req: Request): Promise<ReportResolvedDto> {
    const report = await this.prisma.postReport.findUnique({
      where: { id: reportId },
      select: { id: true, status: true, postId: true, reason: true }
    });
    if (!report) throw new NotFoundException('That report could not be found.');
    if (report.status !== ReportStatus.OPEN) throw new ConflictException('This report has already been reviewed.');

    const reviewedAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      const moved = await tx.postReport.updateMany({
        where: { id: reportId, status: ReportStatus.OPEN },
        data: { status: dto.status, reviewedById: viewer.id, reviewedAt }
      });
      if (moved.count !== 1) throw new ConflictException('This report has already been reviewed.');
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'community.report_resolved',
          targetType: 'post',
          targetId: report.postId,
          metadata: { reportId, status: dto.status, reason: report.reason },
          ...requestMeta(req)
        },
        tx
      );
    });
    return { id: reportId, status: dto.status, reviewedAt };
  }
}
