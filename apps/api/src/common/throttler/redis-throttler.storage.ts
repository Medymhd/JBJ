import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerStorageService } from '@nestjs/throttler';
import type { ThrottlerStorage } from '@nestjs/throttler';
import IORedis from 'ioredis';

type ThrottlerStorageRecord = Awaited<ReturnType<ThrottlerStorage['increment']>>;

/**
 * Counts hits and blocks atomically in Redis so every API node sees the same
 * rate-limit counters. One round trip per request.
 */
const SCRIPT = `
local hitsKey = KEYS[1]
local blockKey = KEYS[2]
local ttl = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local blockDuration = tonumber(ARGV[3])

local blockedFor = redis.call('PTTL', blockKey)
if blockedFor > 0 then
  return { limit + 1, redis.call('PTTL', hitsKey), 1, blockedFor }
end

local total = redis.call('INCR', hitsKey)
if total == 1 then
  redis.call('PEXPIRE', hitsKey, ttl)
end
local timeToExpire = redis.call('PTTL', hitsKey)

if total > limit then
  if blockDuration > 0 then
    redis.call('SET', blockKey, '1', 'PX', blockDuration)
    return { total, timeToExpire, 1, blockDuration }
  end
  return { total, timeToExpire, 1, timeToExpire }
end

return { total, timeToExpire, 0, 0 }
`;

/**
 * Rate-limit storage for more than one API node (THROTTLE_STORAGE=redis).
 *
 * The single-node default stays in-process. When Redis is switched on and then
 * becomes unreachable, limits fall back to this node's memory instead of
 * failing sign-in: the counters are briefly per-node, never absent.
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage, OnModuleDestroy {
  private readonly logger = new Logger(RedisThrottlerStorage.name);
  private readonly redis: IORedis | null;
  private readonly memory = new ThrottlerStorageService();
  private warned = false;

  constructor(config: ConfigService) {
    const url = config.get<string>('REDIS_URL');
    const enabled = config.get<string>('THROTTLE_STORAGE') === 'redis' && Boolean(url);
    this.redis = enabled
      ? new IORedis(url as string, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: true })
      : null;
    this.redis?.on('error', (error: Error) => this.warnOnce(error.message));
  }

  private warnOnce(message: string) {
    if (this.warned) return;
    this.warned = true;
    this.logger.warn(`Shared rate-limit storage unavailable (${message}); using per-node counters until Redis returns.`);
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string
  ): Promise<ThrottlerStorageRecord> {
    if (!this.redis) {
      return this.memory.increment(key, ttl, limit, blockDuration, throttlerName);
    }

    const prefix = `jbj:throttle:${throttlerName}:${key}`;
    try {
      const reply = (await this.redis.eval(
        SCRIPT,
        2,
        `${prefix}:hits`,
        `${prefix}:block`,
        String(ttl),
        String(limit),
        String(blockDuration)
      )) as [number, number, number, number];
      const [totalHits, ttlMs, blocked, blockMs] = reply;
      return {
        totalHits: Number(totalHits),
        timeToExpire: Math.max(0, Math.ceil(Number(ttlMs) / 1000)),
        isBlocked: Number(blocked) === 1,
        timeToBlockExpire: Number(blocked) === 1 ? Math.max(0, Math.ceil(Number(blockMs) / 1000)) : 0
      };
    } catch (error) {
      this.warnOnce(error instanceof Error ? error.message : 'unknown error');
      return this.memory.increment(key, ttl, limit, blockDuration, throttlerName);
    }
  }

  async onModuleDestroy() {
    await this.redis?.quit().catch(() => undefined);
  }
}
