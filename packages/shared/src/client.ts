import createClient from 'openapi-fetch';
import type { paths } from './generated/openapi';

export type ApiPaths = paths;

/** Shape of Nest's error responses; `message` can be a string or a list from validation. */
export interface ApiErrorBody {
  message?: string | string[];
  error?: string;
  statusCode?: number;
  code?: string;
}

/**
 * Typed client generated from the API's OpenAPI document. The base URL is the
 * current origin by default: the browser talks to `/api` on the same origin
 * (Vite proxies it in development, Caddy in production), so the HttpOnly
 * session cookie is sent without any CORS setup.
 */
export function createJbjClient(baseUrl = '', fetchImpl?: typeof fetch) {
  const doFetch: typeof fetch = (input, init) =>
    (fetchImpl ?? globalThis.fetch)(input, { credentials: 'include', ...init });

  return createClient<paths>({ baseUrl, fetch: doFetch });
}

export type JbjClient = ReturnType<typeof createJbjClient>;

/** Pulls a human sentence out of an error body or an unknown failure. */
export function apiErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!error) return fallback;
  if (typeof error === 'string') return error;
  const body = error as ApiErrorBody;
  if (Array.isArray(body.message)) return body.message[0] ?? fallback;
  if (typeof body.message === 'string' && body.message.trim() !== '') return body.message;
  if (typeof body.error === 'string' && body.error.trim() !== '') return body.error;
  return fallback;
}

/** The machine-readable reason on a failed request, e.g. PENDING_APPROVAL or REJECTED. */
export function apiErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const code = (error as ApiErrorBody).code;
  return typeof code === 'string' ? code : undefined;
}
