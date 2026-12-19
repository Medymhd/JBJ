import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configureApp } from './app.setup';
import { ShowcaseAppModule } from './showcase/showcase-app.module';

/**
 * Showcase entrypoint. Built separately from the production `main.ts` and
 * served by the showroom Render service only. It requires SHOWCASE_MODE=true
 * and a seeded showcase database; it is never pointed at production data.
 */
async function bootstrap() {
  if (process.env.SHOWCASE_MODE !== 'true') {
    throw new Error('The showcase entrypoint requires SHOWCASE_MODE=true. Use dist/main.js for production.');
  }
  const app = await NestFactory.create<NestExpressApplication>(ShowcaseAppModule, { bodyParser: false });
  configureApp(app);
  app.enableShutdownHooks();

  const config = app.get(ConfigService);
  const logger = new Logger('Showcase');
  if (config.get<boolean>('SHOWCASE_MODE') !== true) {
    await app.close();
    throw new Error('SHOWCASE_MODE must be true to start the showcase build.');
  }
  const port = config.getOrThrow<number>('PORT');
  await app.listen(port, '0.0.0.0');
  logger.log(`JBJ showcase listening on http://127.0.0.1:${port}/api`);
  logger.warn('Showcase mode: one-tap demo personas are enabled; automatic payments and giving instructions are forced off.');
}

bootstrap().catch((error: unknown) => {
  const logger = new Logger('Showcase');
  logger.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
