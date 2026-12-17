import { createJbjClient } from '@jbj/shared';

/**
 * The typed client generated from the API's OpenAPI document. Requests go to
 * the same origin: Vite proxies `/api` in development and Caddy proxies it in
 * production, so the HttpOnly session cookie is first-party either way.
 */
export const api = createJbjClient('');

/** Unwraps an openapi-fetch result or throws the API's error body. */
export async function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): Promise<T> {
  if (result.error !== undefined || result.data === undefined) {
    throw result.error ?? new Error('The API returned no data.');
  }
  return result.data;
}
