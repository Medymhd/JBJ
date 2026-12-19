import { z } from 'zod';

export const MESSAGE_BODY_MAX = 2000;
export const MESSAGE_PREVIEW_MAX = 120;

export const messageBodySchema = z
  .string()
  .trim()
  .min(1, 'Write a message first.')
  .max(MESSAGE_BODY_MAX, `Keep messages under ${MESSAGE_BODY_MAX.toLocaleString('en-US')} characters.`);
