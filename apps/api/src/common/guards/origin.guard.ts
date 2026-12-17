import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defence in depth on top of the SameSite=Lax session cookie: when a browser
 * sends an Origin header on a state-changing request, it has to be one of the
 * web origins we know about. Requests without an Origin (curl, server-to-
 * server, mobile bearer clients) pass through to the auth guard.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly allowedOrigins: Set<string>;

  constructor(config: ConfigService) {
    this.allowedOrigins = new Set(
      config
        .getOrThrow<string>('WEB_ORIGIN')
        .split(',')
        .map((origin) => origin.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    );
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method)) return true;

    const origin = request.get('origin');
    if (!origin) return true;
    if (this.allowedOrigins.has(origin.replace(/\/+$/, ''))) return true;

    throw new ForbiddenException('This request came from an origin that is not allowed.');
  }
}
