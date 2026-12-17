import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { maskPhone } from '../common/phone';

/**
 * SMS port. The console driver is the only adapter in v0.1 — it logs the
 * message instead of sending it, and OTP codes are echoed to the caller in
 * non-production environments. In production the console driver only logs a
 * masked line; a real adapter (Africa's Talking, Twilio, etc.) plugs in behind
 * these same methods.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly config: ConfigService) {}

  private get isProduction() {
    return this.config.getOrThrow<string>('NODE_ENV') === 'production';
  }

  async sendOtp(phone: string, code: string) {
    if (this.isProduction) {
      this.logger.warn(`OTP requested for ${maskPhone(phone)}, but SMS_DRIVER=console is local-only.`);
      return;
    }
    this.logger.log(`OTP for ${phone}: ${code}`);
  }

  async sendInvitation(phone: string, fullName: string, inviteUrl: string) {
    if (this.isProduction) {
      this.logger.warn(`Invitation for ${fullName} (${maskPhone(phone)}) not sent: SMS_DRIVER=console is local-only.`);
      return;
    }
    this.logger.log(`Invitation for ${fullName} (${phone}): ${inviteUrl}`);
  }

  async sendApproved(phone: string, fullName: string) {
    if (this.isProduction) {
      this.logger.warn(`Approval notice for ${fullName} (${maskPhone(phone)}) not sent: SMS_DRIVER=console is local-only.`);
      return;
    }
    this.logger.log(`Membership approved for ${fullName} (${phone})`);
  }

  async sendRejected(phone: string, fullName: string) {
    if (this.isProduction) {
      this.logger.warn(`Decline notice for ${fullName} (${maskPhone(phone)}) not sent: SMS_DRIVER=console is local-only.`);
      return;
    }
    this.logger.log(`Membership declined for ${fullName} (${phone})`);
  }
}
