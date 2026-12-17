import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditInput {
  actorId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
}

type AuditWriter = Pick<Prisma.TransactionClient, 'auditLog'>;

/**
 * Append-only record of every privileged action: who approved whom, who
 * changed a role, who withdrew an invitation. Rows are never updated.
 *
 * Pass a transaction client to make the audit row commit or roll back with
 * the change it describes.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditInput, writer: AuditWriter = this.prisma) {
    await writer.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        metadata: input.metadata ? (input.metadata as Prisma.InputJsonValue) : undefined,
        ip: input.ip,
        userAgent: input.userAgent
      }
    });
  }
}
