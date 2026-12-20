import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvitationStatus, OtpPurpose, Prisma, UserStatus } from '@prisma/client';
import { randomInt } from 'node:crypto';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service';
import { requestMeta } from '../common/auth-user';
import { maskPhone } from '../common/phone';
import { profileInclude, toProfile } from '../members/profile';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../sms/sms.service';
import type { CompleteRegistrationDto, LoginDto } from './dto/auth.dto';
import { hashPassword, verifyPassword } from './password';
import { extractSessionToken, hmacHex, randomToken, safeEqualHex, sha256 } from './session.util';

const MAX_OTP_ATTEMPTS = 5;
const TICKET_TTL_MS = 20 * 60_000;

// Verifying against a throwaway digest when the phone is unknown keeps the
// response time close to a real password check, so timing does not reveal
// which numbers belong to members.
const dummyPasswordHash = hashPassword('not-a-real-member-password');

function newOtpCode() {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly sms: SmsService,
    private readonly audit: AuditService
  ) {}

  private get secret() {
    return this.config.getOrThrow<string>('AUTH_SECRET');
  }

  /**
   * Codes are echoed in API responses only outside production (console SMS
   * driver), unless the concept-only CONCEPT_AUTH_CODES flag is on: a public
   * demo with no SMS adapter still relies on invite links and phone codes.
   * Never enable that flag for real members.
   */
  private get exposeDevOtp() {
    return (
      this.config.getOrThrow<string>('NODE_ENV') !== 'production' ||
      this.config.getOrThrow<boolean>('CONCEPT_AUTH_CODES')
    );
  }

  private get otpTtlMs() {
    return this.config.getOrThrow<number>('OTP_TTL_MINUTES') * 60_000;
  }

  private otpTtlSeconds() {
    return Math.round(this.otpTtlMs / 1000);
  }

  private hashOtp(purpose: OtpPurpose, phone: string, code: string) {
    return hmacHex(this.secret, `${purpose}:${phone}:${code}`);
  }

  private async invitationByToken(token: string) {
    const invite = await this.prisma.invitation.findUnique({
      where: { tokenHash: sha256(token) },
      include: { branch: true }
    });
    if (!invite) throw new NotFoundException('This invitation link is not valid.');
    if (invite.status === InvitationStatus.ACCEPTED) {
      throw new BadRequestException('This invitation has already been used.');
    }
    if (invite.status === InvitationStatus.REVOKED) {
      throw new BadRequestException('This invitation was withdrawn. Ask the committee for a new one.');
    }
    if (invite.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('This invitation has expired. Ask the committee for a new one.');
    }
    return invite;
  }

  async getInviteInfo(token: string) {
    const invite = await this.prisma.invitation.findUnique({
      where: { tokenHash: sha256(token) },
      include: { branch: true }
    });
    if (!invite) throw new NotFoundException('This invitation link is not valid.');
    return {
      fullName: invite.fullName,
      phoneMasked: maskPhone(invite.phone),
      branch: invite.branch?.name ?? null,
      role: invite.role,
      status: invite.status,
      expired: invite.expiresAt.getTime() <= Date.now(),
      expiresAt: invite.expiresAt
    };
  }

  async startRegistration(token: string) {
    const invite = await this.invitationByToken(token);
    if (await this.prisma.user.findUnique({ where: { phone: invite.phone } })) {
      throw new ConflictException('A member with this phone number already exists.');
    }

    const code = newOtpCode();
    const now = new Date();

    await this.prisma.$transaction([
      this.prisma.otpChallenge.updateMany({
        where: { phone: invite.phone, purpose: OtpPurpose.REGISTRATION, consumedAt: null },
        data: { consumedAt: now }
      }),
      this.prisma.otpChallenge.create({
        data: {
          phone: invite.phone,
          purpose: OtpPurpose.REGISTRATION,
          codeHash: this.hashOtp(OtpPurpose.REGISTRATION, invite.phone, code),
          invitationId: invite.id,
          expiresAt: new Date(now.getTime() + this.otpTtlMs)
        }
      })
    ]);

    await this.sms.sendOtp(invite.phone, code);
    return {
      sent: true,
      expiresInSeconds: this.otpTtlSeconds(),
      ...(this.exposeDevOtp ? { devCode: code } : {})
    };
  }

  private async checkOtp(phone: string, purpose: OtpPurpose, code: string) {
    const challenge = await this.prisma.otpChallenge.findFirst({
      where: { phone, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' }
    });
    if (!challenge || challenge.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException('That code has expired. Request a new one.');
    }
    if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
      throw new BadRequestException('Too many attempts. Request a new code.');
    }

    const matches = safeEqualHex(challenge.codeHash, this.hashOtp(purpose, phone, code));
    if (!matches) {
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } }
      });
      throw new BadRequestException('That code is not right.');
    }
    return challenge;
  }

  async verifyRegistration(token: string, code: string) {
    const invite = await this.invitationByToken(token);
    const challenge = await this.checkOtp(invite.phone, OtpPurpose.REGISTRATION, code);

    const ticket = randomToken(32);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + TICKET_TTL_MS);

    await this.prisma.$transaction([
      this.prisma.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: now } }),
      this.prisma.invitation.update({
        where: { id: invite.id },
        data: { verifiedAt: now, ticketHash: sha256(ticket), ticketExpiresAt: expiresAt }
      })
    ]);

    return { ticket, expiresAt };
  }

  async completeRegistration(dto: CompleteRegistrationDto) {
    const ticketHash = sha256(dto.ticket);
    const now = new Date();
    const invite = await this.prisma.invitation.findUnique({ where: { ticketHash } });
    if (
      !invite ||
      invite.status !== InvitationStatus.PENDING ||
      !invite.ticketExpiresAt ||
      invite.ticketExpiresAt.getTime() <= now.getTime() ||
      invite.expiresAt.getTime() <= now.getTime()
    ) {
      throw new BadRequestException('This registration session has expired. Start again from your invitation link.');
    }

    if (await this.prisma.user.findUnique({ where: { phone: invite.phone } })) {
      throw new ConflictException('A member with this phone number already exists.');
    }
    if (dto.email && (await this.prisma.user.findUnique({ where: { email: dto.email } }))) {
      throw new ConflictException('That email is already used by another member.');
    }

    const passwordHash = await hashPassword(dto.password);

    try {
      const user = await this.prisma.$transaction(async (tx) => {
        // Claim the invitation first so two concurrent submissions cannot both
        // create a member from the same ticket.
        const claimed = await tx.invitation.updateMany({
          where: {
            id: invite.id,
            status: InvitationStatus.PENDING,
            ticketHash,
            ticketExpiresAt: { gt: now },
            expiresAt: { gt: now }
          },
          data: { status: InvitationStatus.ACCEPTED, acceptedAt: now, ticketHash: null, ticketExpiresAt: null }
        });
        if (claimed.count !== 1) {
          throw new BadRequestException('This registration session has expired. Start again from your invitation link.');
        }

        const created = await tx.user.create({
          data: {
            phone: invite.phone,
            email: dto.email ?? null,
            fullName: dto.fullName?.trim() || invite.fullName,
            passwordHash,
            role: invite.role,
            status: UserStatus.PENDING_APPROVAL,
            branchId: invite.branchId,
            household: dto.household?.trim() || null,
            location: dto.location?.trim() || null,
            phoneVerifiedAt: now,
            invitedById: invite.invitedById
          },
          include: profileInclude
        });

        await this.audit.record(
          {
            actorId: created.id,
            action: 'auth.registered',
            targetType: 'user',
            targetId: created.id,
            metadata: { invitationId: invite.id, role: invite.role }
          },
          tx
        );
        return created;
      });

      return toProfile(user);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That phone number or email is already in use.');
      }
      throw error;
    }
  }

  private assertActive(status: UserStatus) {
    if (status === UserStatus.ACTIVE) return;
    if (status === UserStatus.PENDING_APPROVAL) {
      throw new ForbiddenException({
        message: 'Your membership is waiting for committee approval. You can sign in once it is approved.',
        code: 'PENDING_APPROVAL'
      });
    }
    if (status === UserStatus.REJECTED) {
      throw new ForbiddenException({
        message: 'Your membership request was not approved. Speak to a committee member.',
        code: 'REJECTED'
      });
    }
    throw new ForbiddenException({
      message: 'Your account is suspended. Speak to a committee member.',
      code: 'SUSPENDED'
    });
  }

  private async createSession(
    userId: string,
    req: Request,
    writer: Pick<Prisma.TransactionClient, 'session'> = this.prisma
  ) {
    const token = randomToken(32);
    const days = this.config.getOrThrow<number>('SESSION_TTL_DAYS');
    const expiresAt = new Date(Date.now() + days * 86_400_000);
    const meta = requestMeta(req);

    await writer.session.create({
      data: {
        userId,
        tokenHash: sha256(token),
        expiresAt,
        ip: meta.ip,
        userAgent: meta.userAgent
      }
    });

    return { token, expiresAt };
  }

  async login(dto: LoginDto, req: Request) {
    const user = await this.prisma.user.findUnique({
      where: { phone: dto.phone },
      include: profileInclude
    });
    const digest = user?.passwordHash ?? (await dummyPasswordHash);
    const valid = await verifyPassword(digest, dto.password);
    if (!user || !user.passwordHash || !valid) {
      throw new UnauthorizedException('Phone number or password is not correct.');
    }

    this.assertActive(user.status);

    const session = await this.prisma.$transaction(async (tx) => {
      const created = await this.createSession(user.id, req, tx);
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await this.audit.record(
        {
          actorId: user.id,
          action: 'auth.login',
          targetType: 'user',
          targetId: user.id,
          metadata: { method: 'password' },
          ...requestMeta(req)
        },
        tx
      );
      return created;
    });

    return { user: toProfile(user), session };
  }

  async requestLoginOtp(phone: string) {
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (user && user.status !== UserStatus.ACTIVE) this.assertActive(user.status);
    if (!user) return { sent: true, expiresInSeconds: this.otpTtlSeconds() };

    const now = new Date();
    const code = newOtpCode();
    await this.prisma.$transaction([
      this.prisma.otpChallenge.updateMany({
        where: { phone, purpose: OtpPurpose.LOGIN, consumedAt: null },
        data: { consumedAt: now }
      }),
      this.prisma.otpChallenge.create({
        data: {
          phone,
          purpose: OtpPurpose.LOGIN,
          codeHash: this.hashOtp(OtpPurpose.LOGIN, phone, code),
          expiresAt: new Date(now.getTime() + this.otpTtlMs)
        }
      })
    ]);

    await this.sms.sendOtp(phone, code);
    return {
      sent: true,
      expiresInSeconds: this.otpTtlSeconds(),
      ...(this.exposeDevOtp ? { devCode: code } : {})
    };
  }

  async verifyLoginOtp(phone: string, code: string, req: Request) {
    const user = await this.prisma.user.findUnique({ where: { phone }, include: profileInclude });
    if (!user) throw new BadRequestException('That code is not right.');
    this.assertActive(user.status);

    const challenge = await this.checkOtp(phone, OtpPurpose.LOGIN, code);

    const session = await this.prisma.$transaction(async (tx) => {
      await tx.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } });
      const created = await this.createSession(user.id, req, tx);
      await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      await this.audit.record(
        {
          actorId: user.id,
          action: 'auth.login',
          targetType: 'user',
          targetId: user.id,
          metadata: { method: 'otp' },
          ...requestMeta(req)
        },
        tx
      );
      return created;
    });

    return { user: toProfile(user), session };
  }

  async logout(req: Request) {
    const token = extractSessionToken(req);
    if (token) {
      const session = await this.prisma.session.findUnique({
        where: { tokenHash: sha256(token) },
        select: { id: true, userId: true, revokedAt: true }
      });
      if (session && !session.revokedAt) {
        await this.prisma.$transaction(async (tx) => {
          await tx.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
          await this.audit.record(
            {
              actorId: session.userId,
              action: 'auth.logout',
              targetType: 'session',
              targetId: session.id,
              ...requestMeta(req)
            },
            tx
          );
        });
      }
    }
    return { ok: true };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: profileInclude });
    if (!user) throw new UnauthorizedException('Your account could not be found.');
    return toProfile(user);
  }
}
