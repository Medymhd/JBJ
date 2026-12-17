import { z } from 'zod';

export const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
export const PHONE_MESSAGE = 'Enter a phone number with a country code, for example +254712345678.';

/** Normalises Kenyan local formats to E.164; leaves other international numbers as typed. */
export function normalizePhone(input: string) {
  let value = input.replace(/[\s\-().]/g, '');
  if (/^0\d{9}$/.test(value)) value = `+254${value.slice(1)}`;
  else if (/^254\d{9}$/.test(value)) value = `+${value}`;
  else if (/^[17]\d{8}$/.test(value)) value = `+254${value}`;
  return value;
}

export function isValidPhone(input: string) {
  return PHONE_PATTERN.test(normalizePhone(input));
}

export function maskPhone(phone: string) {
  if (phone.length < 6) return '•••••';
  return `${phone.slice(0, 4)} ••• •• ${phone.slice(-2)}`;
}

/** Form schema that accepts local Kenyan shorthand and yields E.164. */
export const phoneSchema = z
  .string()
  .trim()
  .min(1, 'Enter your phone number.')
  .transform((value, ctx) => {
    const normalised = normalizePhone(value);
    if (!PHONE_PATTERN.test(normalised)) {
      ctx.addIssue({ code: 'custom', message: PHONE_MESSAGE });
      return z.NEVER;
    }
    return normalised;
  });

/** Display helper for E.164 numbers: +254712345678 → 0712 345 678. */
export function prettyPhone(phone: string) {
  const kenyan = /^\+254(\d{9})$/.exec(phone);
  if (!kenyan) return phone;
  const digits = kenyan[1] ?? '';
  return `0${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}
