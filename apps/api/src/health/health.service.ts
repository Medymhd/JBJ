import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import type { HealthDto } from './dto/health.dto';

export const API_VERSION = '0.1.0';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService
  ) {}

  async check(): Promise<HealthDto> {
    const [database, redis] = await Promise.all([this.databaseHealth(), this.jobs.redisHealth()]);
    const healthy = database === 'up' && redis !== 'down';

    const body: HealthDto = {
      status: healthy ? 'ok' : 'error',
      service: 'jbj-api',
      version: API_VERSION,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      checks: {
        database,
        redis,
        jobs: this.jobs.driverName
      }
    };

    if (!healthy) throw new ServiceUnavailableException(body);
    return body;
  }

  private async databaseHealth(): Promise<'up' | 'down'> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return 'up';
    } catch {
      return 'down';
    }
  }
}
