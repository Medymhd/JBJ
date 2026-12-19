import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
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
 * Single-origin mode (SERVE_WEB=true): the API also serves the built web app.
 *
 * That keeps the session cookie first-party — one origin for `/` and `/api` —
 * which is what a concept deploy or a single Caddy box needs. Hashed `/assets`
 * are cached for a year; everything else revalidates so a fresh deploy lands
 * immediately. Client-side routes fall back to `index.html`, while `/api/*`
 * and missing files (any path with an extension) are left to the API and to
 * ordinary 404s.
 */
function serveWebApp(app: NestExpressApplication, config: ConfigService) {
  const logger = new Logger('WebStatic');
  const webDist = resolve(config.get<string>('WEB_DIST_DIR') || join(__dirname, '..', '..', 'web', 'dist'));
  const indexFile = join(webDist, 'index.html');

  if (!existsSync(indexFile)) {
    logger.warn(
      `SERVE_WEB is on but no web build was found at ${webDist}. Build it with "corepack pnpm build:web" or set WEB_DIST_DIR. Serving the API only.`
    );
    return;
  }

  app.useStaticAssets(webDist, {
    index: false,
    setHeaders: (res, filePath) => {
      const relative = filePath.slice(webDist.length).replace(/\\/g, '/');
      res.setHeader('Cache-Control', relative.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    }
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path === '/api' || req.path.startsWith('/api/')) return next();

    const lastSegment = req.path.slice(req.path.lastIndexOf('/') + 1);
    // A missing asset or file calls for a 404, not the application shell.
    if (lastSegment.includes('.')) return next();

    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });

  logger.log(`Serving the web app from ${webDist} for every non-/api route.`);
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
  // Created with bodyParser: false so these are the only parsers: a JSON body
  // may carry a profile photo data URL (the API caps it at 1.2 MB decoded).
  // The raw bytes are kept as well: Stripe signs the exact payload, so its
  // webhook can only be verified against what arrived on the wire.
  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      }
    })
  );
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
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

  if (config.getOrThrow<boolean>('SERVE_WEB')) {
    serveWebApp(app, config);
  }
}
