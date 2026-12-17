import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { SESSION_COOKIE } from './auth/session.util';

/**
 * The single OpenAPI contract for web, Android and the committed client types.
 * The export script reuses this so the served document and the generated
 * client can never drift apart.
 */
export function buildOpenApiDocument(app: NestExpressApplication): OpenAPIObject {
  return SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('JBJ API')
      .setDescription(
        'The JBJ platform API: invite-only identity, members, community, events and the giving ledger. One contract for web and Android.'
      )
      .setVersion('0.1.0')
      .addCookieAuth(SESSION_COOKIE, { type: 'apiKey', in: 'cookie' }, 'cookie')
      .addBearerAuth({ type: 'http', scheme: 'bearer' }, 'bearer')
      .build()
  );
}

/**
 * Shared between main.ts and the e2e tests so both boot the exact same stack:
 * security headers, CORS, cookie parsing, validation, guards and OpenAPI.
 */
export function configureApp(app: NestExpressApplication) {
  const config = app.get(ConfigService);

  const origins = config
    .getOrThrow<string>('WEB_ORIGIN')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.set('trust proxy', config.getOrThrow<number>('TRUST_PROXY'));
  // Swagger UI uses inline scripts, so the API does not set a page CSP here.
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());
  app.enableCors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS']
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      stopAtFirstError: true
    })
  );

  if (config.getOrThrow<boolean>('SWAGGER_ENABLED')) {
    const document = buildOpenApiDocument(app);

    SwaggerModule.setup('api/docs', app, document, {
      customSiteTitle: 'JBJ API reference',
      jsonDocumentUrl: 'api/docs/openapi.json',
      yamlDocumentUrl: 'api/docs/openapi.yaml',
      swaggerOptions: { persistAuthorization: true }
    });
  }
}
