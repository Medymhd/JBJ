import { z } from 'zod';

const DEFAULT_WEB_ORIGINS = [
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:4173',
  'http://localhost:4173'
].join(',');

const booleanFlag = (fallback: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(fallback)
    .transform((value) => value === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required.'),
    WEB_ORIGIN: z.string().optional(),
    // Injected automatically by Render for web services (https://<name>.onrender.com).
    RENDER_EXTERNAL_URL: z.string().optional(),
    AUTH_SECRET: z.string().min(32, 'AUTH_SECRET must be at least 32 characters long.'),
    SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
    INVITE_TTL_DAYS: z.coerce.number().int().positive().default(14),
    OTP_TTL_MINUTES: z.coerce.number().int().positive().default(10),
    SMS_DRIVER: z.enum(['console']).default('console'),
    JOBS_DRIVER: z.enum(['inline', 'bullmq']).default('inline'),
    THROTTLE_STORAGE: z.enum(['memory', 'redis']).default('memory'),
    REDIS_URL: z.string().optional(),
    COOKIE_DOMAIN: z.string().optional(),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    SWAGGER_ENABLED: booleanFlag('true'),
    // Single-origin mode: the API also serves the built web app (apps/web/dist).
    SERVE_WEB: booleanFlag('false'),
    WEB_DIST_DIR: z.string().optional(),
    // Concept demos only: echoes one-time codes even with NODE_ENV=production.
    CONCEPT_AUTH_CODES: booleanFlag('false'),
    // Manual giving channels shown in the app. Left empty until the committee
    // publishes real collection details; the "I have paid" flow still works.
    GIVING_PAYBILL: z.string().trim().optional(),
    GIVING_TILL: z.string().trim().optional(),
    GIVING_BANK_NAME: z.string().trim().optional(),
    GIVING_BANK_ACCOUNT_NAME: z.string().trim().optional(),
    GIVING_BANK_ACCOUNT_NUMBER: z.string().trim().optional(),
    GIVING_BANK_BRANCH: z.string().trim().optional(),
    GIVING_BANK_SWIFT: z.string().trim().optional()
  })
  .superRefine((env, ctx) => {
    if (env.JOBS_DRIVER === 'bullmq' && !env.REDIS_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['REDIS_URL'],
        message: 'REDIS_URL is required when JOBS_DRIVER=bullmq.'
      });
    }
    if (env.THROTTLE_STORAGE === 'redis' && !env.REDIS_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['REDIS_URL'],
        message: 'REDIS_URL is required when THROTTLE_STORAGE=redis.'
      });
    }
    if (env.NODE_ENV === 'production' && env.AUTH_SECRET.includes('replace-me')) {
      ctx.addIssue({
        code: 'custom',
        path: ['AUTH_SECRET'],
        message: 'Generate a real AUTH_SECRET before running in production.'
      });
    }
  })
  .transform((env) => ({
    ...env,
    // An explicit WEB_ORIGIN wins; otherwise Render's service URL; otherwise
    // the local Vite origins. A single-origin concept deploy needs no setup.
    WEB_ORIGIN:
      env.WEB_ORIGIN?.trim() ||
      env.RENDER_EXTERNAL_URL?.trim().replace(/\/+$/, '') ||
      DEFAULT_WEB_ORIGINS
  }));

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `- ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return parsed.data;
}
