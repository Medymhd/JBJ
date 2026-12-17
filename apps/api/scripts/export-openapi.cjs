/**
 * Writes the API contract to packages/shared/openapi.json without needing a
 * database, Redis or a listening port. Runs against the compiled app in dist,
 * so `pnpm build` (or `pnpm generate:api` at the root) has to run first.
 */
require('reflect-metadata');

process.env.DATABASE_URL ||= 'postgresql://openapi:openapi@127.0.0.1:5432/openapi';
process.env.AUTH_SECRET ||= 'openapi-export-only-secret-0123456789abcdef';
process.env.NODE_ENV ||= 'development';
process.env.JOBS_DRIVER ||= 'inline';
process.env.SMS_DRIVER ||= 'console';

const fs = require('node:fs');
const path = require('node:path');
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const { buildOpenApiDocument } = require('../dist/app.setup');

async function main() {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    // Matches app.setup.ts: the served document carries the /api prefix.
    app.setGlobalPrefix('api');
    const document = buildOpenApiDocument(app);
    const target = path.resolve(__dirname, '../../../packages/shared/openapi.json');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
    console.log(`OpenAPI document written to ${path.relative(process.cwd(), target)}`);
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error);
  process.exitCode = 1;
});
