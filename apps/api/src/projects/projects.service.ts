import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationKind, Prisma, Project, UserStatus } from '@prisma/client';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { requestMeta, type AuthUser } from '../common/auth-user';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateProjectUpdateDto,
  ListProjectsQueryDto,
  ProjectDetailDto,
  ProjectListDto,
  ProjectSummaryDto,
  ProjectUpdateDto
} from './dto/project.dto';

interface Raised {
  raisedMinor: number;
  contributors: number;
}

const updateInclude = { author: { select: { fullName: true, role: true } } } satisfies Prisma.ProjectUpdateInclude;
type UpdateRow = Prisma.ProjectUpdateGetPayload<{ include: typeof updateInclude }>;

function toUpdateDto(row: UpdateRow): ProjectUpdateDto {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    authorName: row.author?.fullName ?? null,
    authorRole: row.author?.role ?? null,
    createdAt: row.createdAt
  };
}

function toSummary(project: Project, raised: Raised | undefined): ProjectSummaryDto {
  return {
    id: project.id,
    title: project.title,
    category: project.category,
    status: project.status,
    description: project.description,
    purpose: project.purpose,
    objectives: project.objectives,
    targetMinor: project.targetMinor,
    budgetMinor: project.budgetMinor,
    currency: project.currency,
    imageUrl: project.imageUrl,
    startAt: project.startAt,
    endAt: project.endAt,
    raisedMinor: raised?.raisedMinor ?? 0,
    contributors: raised?.contributors ?? 0,
    updatedAt: project.updatedAt
  };
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService
  ) {}

  /**
   * Confirmed totals come from the append-only ledger, never from a stored
   * counter: refunds are negative entries and reduce the total by themselves.
   */
  private async totals(projectIds?: string[]): Promise<Map<string, Raised>> {
    const rows = await this.prisma.ledgerEntry.groupBy({
      by: ['projectId', 'userId'],
      where: { projectId: projectIds ? { in: projectIds } : { not: null } },
      _sum: { amountMinor: true }
    });
    const totals = new Map<string, Raised>();
    for (const row of rows) {
      if (!row.projectId) continue;
      const sum = row._sum.amountMinor ?? 0;
      const current = totals.get(row.projectId) ?? { raisedMinor: 0, contributors: 0 };
      current.raisedMinor += sum;
      if (sum > 0) current.contributors += 1;
      totals.set(row.projectId, current);
    }
    return totals;
  }

  async list(query: ListProjectsQueryDto): Promise<ProjectListDto> {
    const projects = await this.prisma.project.findMany({
      where: query.status ? { status: query.status } : undefined,
      // Enum order groups active fundraising first and completed work last.
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
    });
    const totals = await this.totals(projects.map((project) => project.id));
    return { projects: projects.map((project) => toSummary(project, totals.get(project.id))) };
  }

  async detail(projectId: string): Promise<ProjectDetailDto> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: {
        budgetItems: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
        updates: { orderBy: { createdAt: 'desc' }, include: updateInclude }
      }
    });
    if (!project) throw new NotFoundException('That project could not be found.');
    const totals = await this.totals([project.id]);
    return {
      ...toSummary(project, totals.get(project.id)),
      budgetItems: project.budgetItems.map((item) => ({
        id: item.id,
        label: item.label,
        amountMinor: item.amountMinor,
        sortOrder: item.sortOrder
      })),
      updates: project.updates.map(toUpdateDto)
    };
  }

  async addUpdate(viewer: AuthUser, projectId: string, dto: CreateProjectUpdateDto, req: Request): Promise<ProjectUpdateDto> {
    const created = await this.prisma.$transaction(async (tx) => {
      const project = await tx.project.findUnique({ where: { id: projectId }, select: { id: true, title: true } });
      if (!project) throw new NotFoundException('That project could not be found.');

      const update = await tx.projectUpdate.create({
        data: { projectId, authorId: viewer.id, kind: dto.kind, title: dto.title, body: dto.body },
        include: updateInclude
      });

      const recipients = await tx.user.findMany({
        where: { status: UserStatus.ACTIVE, id: { not: viewer.id } },
        select: { id: true }
      });
      const preview = dto.body.length > 140 ? `${dto.body.slice(0, 139)}…` : dto.body;
      await this.notifications.notify(
        {
          userIds: recipients.map((user) => user.id),
          kind: NotificationKind.PROJECTS,
          title: dto.title,
          body: `${project.title} — ${preview}`,
          link: `/projects/${project.id}?update=${update.id}`
        },
        tx
      );

      await this.audit.record(
        {
          actorId: viewer.id,
          action: 'project.update_posted',
          targetType: 'project',
          targetId: project.id,
          metadata: { kind: dto.kind, role: viewer.role },
          ...requestMeta(req)
        },
        tx
      );
      return update;
    });
    return toUpdateDto(created);
  }
}
