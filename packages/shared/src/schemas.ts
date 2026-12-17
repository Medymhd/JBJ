import { z } from 'zod';
import { passwordSchema } from './password';
import { phoneSchema } from './phone';
import { ROLES } from './roles';

/** Every form schema lives here so web, API and (later) mobile agree on the rules. */

const trimmed = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === '' ? undefined : value));

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Enter the 6-digit code.');

export const optionalEmailSchema = z
  .union([z.literal(''), z.email('Enter a valid email address.')])
  .transform((value) => (value === '' ? undefined : value));

export const signInSchema = z.object({
  phone: phoneSchema,
  password: z
    .string()
    .min(1, 'Enter your password.')
    .max(128, 'That password is too long.')
});

export const requestLoginOtpSchema = z.object({
  phone: phoneSchema
});

export const verifyLoginOtpSchema = requestLoginOtpSchema.extend({
  code: otpCodeSchema
});

export const registerStartSchema = z.object({
  inviteToken: z.string().min(1, 'The invitation token is missing.').max(200)
});

export const registerVerifySchema = registerStartSchema.extend({
  code: otpCodeSchema
});

export const completeRegistrationSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Enter your full name.')
      .max(120, 'That name is too long.'),
    household: trimmed(120, 'Keep this under 120 characters.'),
    location: trimmed(120, 'Keep this under 120 characters.'),
    email: optionalEmailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Repeat your password.')
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'The two passwords do not match.'
  });

export const createInvitationSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter the full name of the person you are inviting.')
    .max(120, 'That name is too long.'),
  phone: phoneSchema,
  role: z.enum(ROLES),
  branchId: z
    .string()
    .max(50)
    .transform((value) => (value === '' ? undefined : value))
});

export type SignInValues = z.output<typeof signInSchema>;
export type RequestLoginOtpValues = z.output<typeof requestLoginOtpSchema>;
export type VerifyLoginOtpValues = z.output<typeof verifyLoginOtpSchema>;
export type CompleteRegistrationValues = z.output<typeof completeRegistrationSchema>;
export type CreateInvitationValues = z.output<typeof createInvitationSchema>;
