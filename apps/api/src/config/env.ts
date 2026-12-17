import { z } from 'zod';

const DEFAULT_WEB_ORIGINS = [
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'http://127.0.0.1:4173',
  'http://localhost:4173'
].join(',');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required.'),
    WEB_ORIGIN: z.string().default(DEFAULT_WEB_ORIGINS),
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
    SWAGGER_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true')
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
  });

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
