import { Body, Controller, HttpCode, HttpStatus, Param, Post, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { GivingService } from './giving.service';

/**
 * Server-to-server callbacks from Stripe and Safaricom. These routes are
 * public because the providers have no JBJ session; they are safe because
 * every call is verified before it can change anything: Stripe by its
 * signature over the raw body, Daraja by the per-attempt secret token in the
 * URL plus the status query that follows. Neither is throttled - a throttled
 * webhook would just be a payment that never confirms.
 */
@ApiExcludeController()
@SkipThrottle()
@Controller('webhooks')
export class GivingWebhooksController {
  constructor(private readonly giving: GivingService) {}

  @Post('stripe')
  @Public()
  @HttpCode(HttpStatus.OK)
  stripe(@Req() req: Request) {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    return this.giving.handleStripeWebhook(rawBody, req.get('stripe-signature'));
  }

  @Post('daraja/stk/:token')
  @Public()
  @HttpCode(HttpStatus.OK)
  darajaStk(@Param('token') token: string, @Body() body: unknown) {
    return this.giving.handleDarajaCallback(token, body);
  }
}
