import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, UserStatus } from '@prisma/client';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { hashPassword } from '../auth/password';
import { extractSessionToken, sha256 } from '../auth/session.util';
import { requestMeta, type AuthUser } from '../common/auth-user';
import { MarketPricesService } from '../market/market-prices.service';
import { PrismaService } from '../prisma/prisma.service';
import type { DirectoryPageDto, ListDirectoryQueryDto } from './dto/directory.dto';
import type { PasswordChangedDto } from './dto/password.dto';
import type { BranchDto } from './dto/profile.dto';
import type { UpdateMeDto } from './dto/update-me.dto';
import { initialsOf, profileInclude, toProfile } from './profile';

/** Largest decoded photo the API stores; the web app sends far less than this. */
export const MAX_AVATAR_BYTES = 1_200_000;

const AVATAR_DATA_URL = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Trust the bytes, not the label: a data URL that claims image/png but holds
 * anything else is rejected. Returns the real MIME type, or null.
 */
function sniffImageMime(bytes: Buffer): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= PNG_SIGNATURE.length && bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('latin1') === 'RIFF' &&
    bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly marketPrices: MarketPricesService
  ) {}

  private async ownProfile(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: profileInclude });
    if (!user) throw new NotFoundException('Your account could not be found.');
    return toProfile(user);
  }

  listBranches(): Promise<BranchDto[]> {
    return this.prisma.branch.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, location: true }
    });
  }

  /**
   * The member directory: active members only, alphabetical, and without any
   * contact details. Every word in `q` must appear in the name, household,
   * town or branch.
   */
  async listDirectory(query: ListDirectoryQueryDto): Promise<DirectoryPageDto> {
    const tokens = (query.q ?? '').split(/\s+/).filter(Boolean).slice(0, 5);
    const where: Prisma.UserWhereInput = {
      status: UserStatus.ACTIVE,
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(tokens.length > 0
        ? {
            AND: tokens.map((token) => {
              const match = { contains: token, mode: 'insensitive' as const };
              return {
                OR: [
                  { fullName: match },
                  { household: match },
                  { location: match },
                  { branch: { is: { name: match } } }
                ]
              };
            })
          }
        : {})
    };

    const limit = query.limit ?? 100;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: { fullName: 'asc' },
        take: limit,
        include: { branch: true, photo: { select: { updatedAt: true } } }
      }),
      this.prisma.user.count({ where })
    ]);

    return {
      members: rows.map((member) => ({
        id: member.id,
        fullName: member.fullName,
        initials: initialsOf(member.fullName),
        avatarUrl: member.photo
          ? `/api/members/${encodeURIComponent(member.id)}/avatar?v=${member.photo.updatedAt.getTime()}`
          : null,
        role: member.role,
        branch: member.branch
          ? { id: member.branch.id, name: member.branch.name, location: member.branch.location }
          : null,
        household: member.household,
        bio: member.bio,
        location: member.location,
        joinedAt: member.createdAt
      })),
      total,
      truncated: total > rows.length
    };
  }

  /** PATCH /api/me: members edit their own profile; role and phone stay with the committee. */
  /**
   * A signed-in member sets a new password (the recovery path after signing in
   * with a one-time code). The current session stays open; every other open
   * session for the account is revoked in the same transaction.
   */
  async setPassword(userId: string, newPassword: string, req: Request): Promise<PasswordChangedDto> {
    const passwordHash = await hashPassword(newPassword);
    const token = extractSessionToken(req);
    const currentHash = token ? sha256(token) : null;
    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      const revoked = await tx.session.updateMany({
        where: { userId, revokedAt: null, ...(currentHash ? { tokenHash: { not: currentHash } } : {}) },
        data: { revokedAt: new Date() }
      });
      await this.audit.record(
        {
          actorId: userId,
          action: 'auth.password_changed',
          targetType: 'user',
          targetId: userId,
          metadata: { otherSessionsSignedOut: revoked.count },
          ...requestMeta(req)
        },
        tx
      );
      return { changed: true, otherSessionsSignedOut: revoked.count };
    });
  }

  async updateProfile(userId: string, dto: UpdateMeDto, req: Request) {
    const data: Prisma.UserUpdateInput = {};
    const changed: string[] = [];

    if (dto.fullName !== undefined) {
      data.fullName = dto.fullName;
      changed.push('fullName');
    }
    if (dto.household !== undefined) {
      data.household = dto.household;
      changed.push('household');
    }
    if (dto.location !== undefined) {
      data.location = dto.location;
      changed.push('location');
    }
    if (dto.bio !== undefined) {
      data.bio = dto.bio;
      changed.push('bio');
    }
    if (dto.email !== undefined) {
      if (dto.email !== null) {
        const taken = await this.prisma.user.findUnique({ where: { email: dto.email }, select: { id: true } });
        if (taken && taken.id !== userId) {
          throw new ConflictException('That email is already used by another member.');
        }
      }
      data.email = dto.email;
      changed.push('email');
    }
    if (dto.branchId !== undefined) {
      if (dto.branchId === null) {
        data.branch = { disconnect: true };
      } else {
        const branch = await this.prisma.branch.findUnique({ where: { id: dto.branchId }, select: { id: true } });
        if (!branch) throw new BadRequestException('That branch could not be found.');
        data.branch = { connect: { id: branch.id } };
      }
      changed.push('branch');
    }
    if (dto.preferredCurrency !== undefined) {
      if (dto.preferredCurrency !== 'KES') {
        const available = await this.marketPrices.isFxAvailable(dto.preferredCurrency);
        if (!available) throw new BadRequestException('That currency is not available yet. Choose one the Jammat offers.');
      }
      data.preferredCurrency = dto.preferredCurrency;
      changed.push('preferredCurrency');
    }

    if (changed.length === 0) return this.ownProfile(userId);

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.user.update({ where: { id: userId }, data });
        await this.audit.record(
          {
            actorId: userId,
            action: 'profile.updated',
            targetType: 'user',
            targetId: userId,
            metadata: { fields: changed },
            ...requestMeta(req)
          },
          tx
        );
        return tx.user.findUniqueOrThrow({ where: { id: userId }, include: profileInclude });
      });
      return toProfile(updated);
    } catch (error) {
      // Two members saving the same email at once: the unique index wins.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That email is already used by another member.');
      }
      throw error;
    }
  }

  /** PUT /api/me/avatar: replace the caller's photo with a validated image data URL. */
  async setAvatar(userId: string, image: string, req: Request) {
    const match = AVATAR_DATA_URL.exec(image.trim());
    if (!match) {
      throw new BadRequestException('That image could not be read. Choose a JPEG, PNG or WebP picture.');
    }
    const bytes = Buffer.from(match[2] ?? '', 'base64');
    if (bytes.length === 0) {
      throw new BadRequestException('That image is empty. Choose another picture.');
    }
    if (bytes.length > MAX_AVATAR_BYTES) {
      throw new BadRequestException('That image is too large. Choose one under 1.2 MB.');
    }
    const mime = sniffImageMime(bytes);
    if (!mime) {
      throw new BadRequestException('That file is not a JPEG, PNG or WebP image.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.userPhoto.upsert({
        where: { userId },
        create: { userId, mime, data: bytes },
        update: { mime, data: bytes }
      });
      await this.audit.record(
        {
          actorId: userId,
          action: 'profile.avatar_updated',
          targetType: 'user',
          targetId: userId,
          metadata: { mime, bytes: bytes.length },
          ...requestMeta(req)
        },
        tx
      );
      return tx.user.findUniqueOrThrow({ where: { id: userId }, include: profileInclude });
    });
    return toProfile(updated);
  }

  async removeAvatar(userId: string, req: Request) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const removed = await tx.userPhoto.deleteMany({ where: { userId } });
      if (removed.count > 0) {
        await this.audit.record(
          {
            actorId: userId,
            action: 'profile.avatar_removed',
            targetType: 'user',
            targetId: userId,
            ...requestMeta(req)
          },
          tx
        );
      }
      return tx.user.findUniqueOrThrow({ where: { id: userId }, include: profileInclude });
    });
    return toProfile(updated);
  }

  /**
   * A member's photo is visible to other active members only. Pending or
   * rejected accounts look the same as a missing photo, so nothing leaks.
   */
  async getAvatar(viewer: AuthUser, targetId: string) {
    const target = await this.prisma.user.findUnique({
      where: { id: targetId },
      select: { id: true, status: true, photo: { select: { mime: true, data: true } } }
    });
    if (!target?.photo || (target.id !== viewer.id && target.status !== UserStatus.ACTIVE)) {
      throw new NotFoundException('No profile photo was found.');
    }
    return { mime: target.photo.mime, data: Buffer.from(target.photo.data) };
  }
}
