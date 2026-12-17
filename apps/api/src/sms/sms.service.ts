import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { maskPhone } from '../common/phone';

/**
 * SMS port. The console driver is the only adapter in v0.1 — it logs the
 * message instead of sending it, and OTP codes are echoed to the caller in
 * non-production environments. In production the console driver only logs a
 * masked line, unless CONCEPT_AUTH_CODES is on for a concept demo (then codes
 * and links are logged so the demo can be walked without an SMS provider).
 * A real adapter (Africa's Talking, Twilio, etc.) plugs in behind these same
 * methods.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly config: ConfigService) {}

  private get isProduction() {
    return this.config.getOrThrow<string>('NODE_ENV') === 'production';
  }

  /** Codes and links are written to the log outside production or in a concept demo. */
  private get canEcho() {
    return !this.isProduction || this.config.getOrThrow<boolean>('CONCEPT_AUTH_CODES');
  }

  async sendOtp(phone: string, code: string) {
    if (!this.canEcho) {
      this.logger.warn(`OTP requested for ${maskPhone(phone)}, but SMS_DRIVER=console is local-only.`);
      return;
    }
    this.logger.log(`OTP for ${phone}: ${code}`);
  }

  async sendInvitation(phone: string, fullName: string, inviteUrl: string) {
    if (!this.canEcho) {
      this.logger.warn(`Invitation for ${fullName} (${maskPhone(phone)}) not sent: SMS_DRIVER=console is local-only.`);
      return;
    }
    this.logger.log(`Invitation for ${fullName} (${phone}): ${inviteUrl}`);
  }

  async sendApproved(phone: string, fullName: string) {
    if (!this.canEcho) {
      this.logger.warn(`Approval notice for ${fullName} (${maskPhone(phone)}) not sent: SMS_DRIVER=console is local-only.`);
      return;
    }
    this.logger.log(`Membership approved for ${fullName} (${phone})`);
  }

  async sendRejected(phone: string, fullName: string) {
    if (!this.canEcho) {
      this.logger.warn(`Decline notice for ${fullName} (${maskPhone(phone)}) not sent: SMS_DRIVER=console is local-only.`);
      return;
    }
    this.logger.log(`Membership declined for ${fullName} (${phone})`);
  }
}
