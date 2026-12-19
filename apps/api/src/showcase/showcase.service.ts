import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { randomToken, sha256 } from '../auth/session.util';
import { requestMeta } from '../common/auth-user';
import { profileInclude, toProfile } from '../members/profile';
import { PrismaService } from '../prisma/prisma.service';
import { SHOWCASE_PERSONAS, type ShowcasePersonaKey } from './personas';

/**
 * One-tap demo entry for the showroom build only. Nothing here is registered by
 * the production entrypoint (`main.ts`), and the module is excluded from the
 * production TypeScript build. As a third guard it refuses to answer unless
 * SHOWCASE_MODE=true and the seeded persona actually exists.
 */
@Injectable()
export class ShowcaseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService
  ) {}

  private assertEnabled() {
    if (this.config.get<boolean>('SHOWCASE_MODE') !== true) {
      throw new NotFoundException('Not found.');
    }
  }

  personas() {
    this.assertEnabled();
    return {
      personas: SHOWCASE_PERSONAS.map((persona) => ({
        key: persona.key,
        label: persona.label,
        fullName: persona.fullName,
        description: persona.description
      }))
    };
  }

  async login(key: ShowcasePersonaKey, req: Request) {
    this.assertEnabled();
    const persona = SHOWCASE_PERSONAS.find((candidate) => candidate.key === key);
    if (!persona) throw new NotFoundException('That showcase persona does not exist.');

    const user = await this.prisma.user.findUnique({
      where: { phone: persona.phone },
      include: profileInclude
    });
    if (!user) {
      throw new NotFoundException('The showcase data has not been seeded yet.');
    }

    const token = randomToken(32);
    const days = this.config.getOrThrow<number>('SESSION_TTL_DAYS');
    const expiresAt = new Date(Date.now() + days * 86_400_000);
    const meta = requestMeta(req);

    await this.prisma.$transaction(async (tx) => {
      await tx.session.create({
        data: {
          userId: user.id,
          tokenHash: sha256(token),
          expiresAt,
          ip: meta.ip,
          userAgent: meta.userAgent
        }
      });
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await this.audit.record(
        {
          actorId: user.id,
          action: 'auth.showcase_login',
          targetType: 'user',
          targetId: user.id,
          metadata: { persona: key, role: persona.role },
          ...meta
        },
        tx
      );
    });

    return { user: toProfile(user), session: { token, expiresAt }, persona: key };
  }
}
