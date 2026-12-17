import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import IORedis from 'ioredis';

export type JobsDriver = 'inline' | 'bullmq';

export interface EnqueuedJob {
  id: string;
  driver: JobsDriver;
}

/**
 * Background-work port. Features enqueue work through this service instead of
 * talking to a queue directly.
 *
 * - `inline` (local default): accepts the job, logs it and returns. No Redis
 *   or worker is needed to boot the API.
 * - `bullmq`: opens one Redis connection and adds jobs to the `jbj-jobs`
 *   queue. Point a worker at the same queue when background consumers land.
 */
@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private readonly driver: JobsDriver;
  private connection: IORedis | null = null;
  private queue: Queue | null = null;

  constructor(private readonly config: ConfigService) {
    this.driver = this.config.getOrThrow<JobsDriver>('JOBS_DRIVER');
  }

  async onModuleInit() {
    if (this.driver !== 'bullmq') return;

    const url = this.config.getOrThrow<string>('REDIS_URL');
    this.connection = new IORedis(url, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
      enableOfflineQueue: false
    });
    this.connection.on('error', (error: Error) => {
      this.logger.warn(`Redis connection error: ${error.message}`);
    });
    await this.connection.connect();
    this.queue = new Queue('jbj-jobs', { connection: this.connection });
    this.logger.log('BullMQ queue "jbj-jobs" connected.');
  }

  get driverName(): JobsDriver {
    return this.driver;
  }

  async enqueue(name: string, data: Record<string, unknown> = {}): Promise<EnqueuedJob> {
    if (!this.queue) {
      this.logger.log(`Inline job "${name}" accepted (JOBS_DRIVER=inline).`);
      return { id: `inline:${name}`, driver: this.driver };
    }

    const job = await this.queue.add(name, data, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: 500,
      removeOnFail: 1_000
    });
    return { id: String(job.id), driver: this.driver };
  }

  async redisHealth(): Promise<'disabled' | 'up' | 'down'> {
    if (this.driver !== 'bullmq' || !this.connection) return 'disabled';
    try {
      const pong = await this.connection.ping();
      return pong === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy() {
    if (this.queue) {
      await this.queue.close().catch(() => undefined);
      this.queue = null;
    }
    if (this.connection) {
      try {
        await this.connection.quit();
      } catch {
        this.connection.disconnect();
      }
      this.connection = null;
    }
  }
}
