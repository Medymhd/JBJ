import { Module } from '@nestjs/common';
import { MarketModule } from '../market/market.module';
import { MeController } from './me.controller';
import { MembersController } from './members.controller';
import { MembersService } from './members.service';

@Module({
  imports: [MarketModule],
  controllers: [MeController, MembersController],
  providers: [MembersService]
})
export class MembersModule {}
