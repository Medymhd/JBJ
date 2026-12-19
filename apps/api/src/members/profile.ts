import type { Branch, Prisma, User } from '@prisma/client';
import type { ProfileDto } from './dto/profile.dto';

/**
 * Everything a profile needs, and never the photo bytes: the image is served
 * by its own route so ordinary profile reads stay small.
 */
export const profileInclude = {
  branch: true,
  photo: { select: { updatedAt: true } }
} satisfies Prisma.UserInclude;

export function initialsOf(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

/** The shape returned for a member profile. Never includes secrets. */
export function toProfile(
  user: User & { branch: Branch | null; photo?: { updatedAt: Date } | null }
): ProfileDto {
  return {
    id: user.id,
    fullName: user.fullName,
    initials: initialsOf(user.fullName),
    avatarUrl: user.photo
      ? `/api/members/${encodeURIComponent(user.id)}/avatar?v=${user.photo.updatedAt.getTime()}`
      : null,
    phone: user.phone,
    email: user.email,
    role: user.role,
    status: user.status,
    branch: user.branch
      ? { id: user.branch.id, name: user.branch.name, location: user.branch.location }
      : null,
    household: user.household,
    bio: user.bio,
    location: user.location,
    preferredCurrency: user.preferredCurrency,
    phoneVerified: Boolean(user.phoneVerifiedAt),
    joinedAt: user.createdAt,
    lastLoginAt: user.lastLoginAt
  };
}
