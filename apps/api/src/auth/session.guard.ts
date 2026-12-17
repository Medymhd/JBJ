import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserStatus } from '@prisma/client';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import type { AuthedRequest } from '../common/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { extractSessionToken, sha256 } from './session.util';

const TOUCH_INTERVAL_MS = 5 * 60_000;

/**
 * Global authentication guard. Resolves the session from the HttpOnly cookie
 * (or a bearer token for mobile clients) and attaches the member to the
 * request. Only ACTIVE members get through protected routes.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass()
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const token = extractSessionToken(request);
    if (!token) throw new UnauthorizedException('Sign in to continue.');

    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true }
    });

    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Your session has ended. Sign in again.');
    }

    if (session.user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('Your membership is not active.');
    }

    if (Date.now() - session.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
      void this.prisma.session
        .update({ where: { id: session.id }, data: { lastUsedAt: new Date() } })
        .catch(() => undefined);
    }

    request.user = {
      id: session.user.id,
      phone: session.user.phone,
      fullName: session.user.fullName,
      role: session.user.role,
      status: session.user.status,
      branchId: session.user.branchId,
      sessionId: session.id
    };
    return true;
  }
}
