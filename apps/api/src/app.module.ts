import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CommunityModule } from './community/community.module';
import { DailyModule } from './daily/daily.module';
import { RolesGuard } from './auth/roles.guard';
import { SessionGuard } from './auth/session.guard';
import { OriginGuard } from './common/guards/origin.guard';
import { RedisThrottlerStorage } from './common/throttler/redis-throttler.storage';
import { ThrottlerStorageModule } from './common/throttler/throttler-storage.module';
import { validateEnv } from './config/env';
import { HealthModule } from './health/health.module';
import { JobsModule } from './jobs/jobs.module';
import { MembersModule } from './members/members.module';
import { MessagesModule } from './messages/messages.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProjectsModule } from './projects/projects.module';
import { EventsModule } from './events/events.module';
import { GivingModule } from './giving/giving.module';
import { MarketModule } from './market/market.module';
import { SmsModule } from './sms/sms.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
      // Both src/config and dist resolve `..` to apps/api.
      envFilePath: [join(__dirname, '..', '.env.local'), join(__dirname, '..', '.env')]
    }),
    ThrottlerStorageModule,
    ThrottlerModule.forRootAsync({
      inject: [ConfigService, RedisThrottlerStorage],
      useFactory: (config: ConfigService, redisStorage: RedisThrottlerStorage) => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
        // The e2e suite drives every flow from one loopback address in seconds.
        skipIf: () => config.get<string>('NODE_ENV') === 'test',
        // Single node: in-process counters. Multi-node: set THROTTLE_STORAGE=redis.
        ...(config.get<string>('THROTTLE_STORAGE') === 'redis' ? { storage: redisStorage } : {})
      })
    }),
    PrismaModule,
    AuditModule,
    SmsModule,
    JobsModule,
    HealthModule,
    AuthModule,
    AdminModule,
    MembersModule,
    CommunityModule,
    NotificationsModule,
    ProjectsModule,
    EventsModule,
    MarketModule,
    GivingModule,
    MessagesModule,
    DailyModule
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: RolesGuard }
  ]
})
export class AppModule {}
