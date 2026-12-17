import type { Request } from 'express';
import type { Role, UserStatus } from '@prisma/client';

export interface AuthUser {
  id: string;
  phone: string;
  fullName: string;
  role: Role;
  status: UserStatus;
  branchId: string | null;
  sessionId: string;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function requestMeta(req: Request) {
  return {
    ip: req.ip,
    userAgent: req.get('user-agent') ?? undefined
  };
}
