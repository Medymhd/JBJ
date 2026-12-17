import { Global, Module } from '@nestjs/common';
import { RedisThrottlerStorage } from './redis-throttler.storage';

/**
 * Global so the async throttler options factory (which runs inside
 * ThrottlerModule's own injector) can resolve the shared storage provider.
 */
@Global()
@Module({
  providers: [RedisThrottlerStorage],
  exports: [RedisThrottlerStorage]
})
export class ThrottlerStorageModule {}
