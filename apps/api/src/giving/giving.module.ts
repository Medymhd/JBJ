import { Module } from '@nestjs/common';
import { MarketModule } from '../market/market.module';
import { PaymentsModule } from '../payments/payments.module';
import { GivingController } from './giving.controller';
import { GivingService } from './giving.service';
import { GivingWebhooksController } from './giving-webhooks.controller';

@Module({
  imports: [PaymentsModule, MarketModule],
  controllers: [GivingController, GivingWebhooksController],
  providers: [GivingService]
})
export class GivingModule {}
