import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  configureApp(app);
  app.enableShutdownHooks();

  const config = app.get(ConfigService);
  const logger = new Logger('Bootstrap');
  const port = config.getOrThrow<number>('PORT');
  await app.listen(port, '0.0.0.0');

  logger.log(`JBJ API listening on http://127.0.0.1:${port}/api`);
  if (config.getOrThrow<boolean>('SERVE_WEB')) {
    logger.log('Single-origin mode: the API is also serving the built web app.');
  }
  if (config.getOrThrow<boolean>('SWAGGER_ENABLED')) {
    logger.log(`OpenAPI reference at http://127.0.0.1:${port}/api/docs`);
  }
  if (config.getOrThrow<boolean>('CONCEPT_AUTH_CODES')) {
    logger.warn(
      'CONCEPT_AUTH_CODES is on: one-time codes are returned to the browser and written to this log. Concept demos only — never enable this for real members.'
    );
  }
}

bootstrap().catch((error: unknown) => {
  const logger = new Logger('Bootstrap');
  logger.error(error instanceof Error ? error.stack ?? error.message : String(error));
  process.exit(1);
});
