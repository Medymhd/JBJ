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

/** An env var that .env files may leave as an empty line; empty means "not set". */
const optionalText = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().optional()
);
const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().url().optional()
);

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
    // Showroom only: enables the one-tap demo personas and forces automatic
    // payment channels and giving instructions off. The showcase entrypoint
    // refuses to boot unless this is true, and the production entrypoint does
    // not register the showcase routes at all.
    SHOWCASE_MODE: booleanFlag('false'),
    // Manual giving channels shown in the app. Left empty until the committee
    // publishes real collection details; the "I have paid" flow still works.
    GIVING_PAYBILL: z.string().trim().optional(),
    GIVING_TILL: z.string().trim().optional(),
    GIVING_BANK_NAME: z.string().trim().optional(),
    GIVING_BANK_ACCOUNT_NAME: z.string().trim().optional(),
    GIVING_BANK_ACCOUNT_NUMBER: z.string().trim().optional(),
    GIVING_BANK_BRANCH: z.string().trim().optional(),
    GIVING_BANK_SWIFT: z.string().trim().optional(),
    // Stripe (card, Apple Pay, Google Pay through hosted Checkout). The
    // channel is off until both the secret key and the webhook signing secret
    // are present. `sk_test_` keys run in test mode and the Give sheet says so.
    STRIPE_SECRET_KEY: optionalText,
    STRIPE_WEBHOOK_SECRET: optionalText,
    // Market prices: twice-daily metal spot and daily CBK indicative FX are
    // fetched server-side and stored as snapshots. Auto-refresh can be turned
    // off for tests; the base URLs are overridable only for local QA.
    MARKET_PRICES_AUTO: booleanFlag('true'),
    MARKET_FX_API_BASE: optionalUrl,
    // Primary metals feed (goldprice.dev, Cloudflare, 15-min delayed spot) and fallback (gold-api.com).
    MARKET_METALS_API_BASE: optionalUrl,
    MARKET_METALS_FALLBACK_API_BASE: optionalUrl,
    // Tests and local QA only: point the Stripe SDK at a local stand-in API.
    STRIPE_API_BASE: optionalUrl,
    // Daraja (M-Pesa STK push). Off until every value below is present.
    // sandbox uses Safaricom's sandbox; production uses the live shortcode.
    DARAJA_ENV: z.enum(['sandbox', 'production']).default('sandbox'),
    DARAJA_CONSUMER_KEY: optionalText,
    DARAJA_CONSUMER_SECRET: optionalText,
    DARAJA_SHORTCODE: optionalText,
    DARAJA_PASSKEY: optionalText,
    // CustomerPayBillOnline (paybill) or CustomerBuyGoodsOnline (till / Buy Goods).
    // The same shortcode and type are used for the prompt and the status query.
    DARAJA_STK_TYPE: z.enum(['paybill', 'till']).default('paybill'),
    // Tests and local QA only: point Daraja calls at a local stand-in API and
    // choose the public origin wrapped around callback paths.
    DARAJA_API_BASE: optionalUrl,
    DARAJA_CALLBACK_BASE: optionalUrl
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
    if (env.NODE_ENV === 'production' && (env.STRIPE_API_BASE || env.DARAJA_API_BASE)) {
      ctx.addIssue({
        code: 'custom',
        path: ['STRIPE_API_BASE'],
        message: 'Provider API base overrides are for tests and local QA only; unset them in production.'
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
