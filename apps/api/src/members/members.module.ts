import { Module } from '@nestjs/common';
import { MeController } from './me.controller';
import { MembersController } from './members.controller';
import { MembersService } from './members.service';

@Module({
  controllers: [MeController, MembersController],
  providers: [MembersService]
})
export class MembersModule {}
