import { Module } from '@nestjs/common';
import { DarajaGateway } from './daraja.gateway';
import { StripeGateway } from './stripe.gateway';

/**
 * Payment provider adapters. Nothing in here knows about contributions or the
 * ledger; the giving domain decides what a verified result means.
 */
@Module({
  providers: [StripeGateway, DarajaGateway],
  exports: [StripeGateway, DarajaGateway]
})
export class PaymentsModule {}
