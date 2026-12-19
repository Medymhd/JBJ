import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { NotificationKind, PostKind, Prisma, ReportStatus, Role, UserStatus } from '@prisma/client';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { requestMeta, type AuthUser } from '../common/auth-user';
import { initialsOf } from '../members/profile';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CommentDto,
  CreateCommentDto,
  CreatePostDto,
  ListPostsQueryDto,
  PostAuthorDto,
  PostDto,
  PostPageDto,
  ReactionDto,
  RemovedContentDto,
  ReportDto,
  ReportFiledDto,
  ReportResolvedDto,
  ResolveReportDto,
  ReportPostDto
} from './dto/community.dto';

/** Committee members and super admins moderate posts, comments and reports. */
function isModerator(role: Role): boolean {
  return role === Role.COMMITTEE || role === Role.SUPER_ADMIN;
}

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

function postIncludeFor(viewerId: string) {
  return {
    author: { select: authorSelect },
    reactions: { select: { userId: true } },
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
      canRemove: moderator || comment.authorId === viewer.id
    };
  }

  private toPost(post: PostRow, viewer: AuthUser, moderator: boolean): PostDto {
    return {
      id: post.id,
      kind: post.kind,
      body: post.body,
      author: toAuthor(post.author, viewer.id),
      createdAt: post.createdAt,
      reactionCount: post.reactions.length,
      reacted: post.reactions.some((reaction) => reaction.userId === viewer.id),
      commentCount: post.comments.length,
      comments: post.comments.map((comment) => this.toComment(comment, viewer, moderator)),
      mine: post.authorId === viewer.id,
      canRemove: moderator || post.authorId === viewer.id,
      reported: post.reports.length > 0
    };
  }

  /** Newest-first pages walked with a post id cursor. Removed posts never appear. */
  async listPosts(viewer: AuthUser, query: ListPostsQueryDto): Promise<PostPageDto> {
    const limit = query.limit ?? 10;
    const rows = await this.prisma.post.findMany({
      where: {
        removedAt: null,
        ...(query.filter === 'notices' ? { kind: PostKind.ANNOUNCEMENT } : {}),
        ...(query.q ? { body: { contains: query.q, mode: 'insensitive' as const } } : {})
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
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

  async createPost(viewer: AuthUser, dto: CreatePostDto, req: Request): Promise<PostDto> {
    const kind = dto.kind ?? PostKind.NOTE;
    if (kind === PostKind.ANNOUNCEMENT && !isModerator(viewer.role)) {
      throw new ForbiddenException('Only the committee and super admins can post a notice.');
    }
    const moderator = isModerator(viewer.role);
    const created = await this.prisma.$transaction(async (tx) => {
      const post = await tx.post.create({
        data: { authorId: viewer.id, kind, body: dto.body },
        include: postIncludeFor(viewer.id)
      });
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'community.post_created',
          targetType: 'post',
          targetId: post.id,
          metadata: { kind },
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
        const preview = post.body.length > 140 ? `${post.body.slice(0, 139)}…` : post.body;
        await this.notifications.notify(
          {
            userIds: recipients.map((user) => user.id),
            kind: NotificationKind.COMMUNITY,
            title: 'New notice from the committee',
            body: preview,
            link: '/community'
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
      select: { id: true, authorId: true, removedAt: true }
    });
    if (!post || post.removedAt) throw new NotFoundException('That post could not be found.');

    const comment = await this.prisma.comment.create({
      data: { postId, authorId: viewer.id, body: dto.body },
      include: { author: { select: authorSelect } }
    });
    if (post.authorId !== viewer.id) {
      const preview = comment.body.length > 120 ? `${comment.body.slice(0, 119)}…` : comment.body;
      await this.notifications.notify({
        userIds: [post.authorId],
        kind: NotificationKind.COMMUNITY,
        title: `${viewer.fullName} commented on your post`,
        body: preview,
        link: '/community'
      });
    }
    return this.toComment(comment, viewer, isModerator(viewer.role));
  }

  async removeComment(viewer: AuthUser, commentId: string, req: Request): Promise<RemovedContentDto> {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: { id: true, postId: true, authorId: true, removedAt: true }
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
      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'community.comment_removed',
          targetType: 'comment',
          targetId: commentId,
          metadata: { postId: comment.postId, byAuthor },
          ...requestMeta(req)
        },
        tx
      );
    });
    return { id: commentId, removedAt };
  }

  /** Toggles the viewer's reaction on a post and returns the fresh total. */
  async toggleReaction(viewer: AuthUser, postId: string): Promise<ReactionDto> {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, removedAt: true }
    });
    if (!post || post.removedAt) throw new NotFoundException('That post could not be found.');

    const key = { postId_userId: { postId, userId: viewer.id } };
    const existing = await this.prisma.reaction.findUnique({ where: key, select: { postId: true } });
    if (existing) {
      await this.prisma.reaction.deleteMany({ where: { postId, userId: viewer.id } });
    } else {
      await this.prisma.reaction.createMany({ data: [{ postId, userId: viewer.id }], skipDuplicates: true });
    }
    const [reacted, count] = await Promise.all([
      this.prisma.reaction.findUnique({ where: key, select: { postId: true } }),
      this.prisma.reaction.count({ where: { postId } })
    ]);
    return { reacted: Boolean(reacted), count };
  }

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
