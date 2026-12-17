import { Algorithm, hash, verify } from '@node-rs/argon2';

// OWASP's baseline Argon2id profile: 19 MiB memory, two passes, one lane.
const ARGON_OPTIONS = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1
} as const;

export function hashPassword(password: string) {
  return hash(password, ARGON_OPTIONS);
}

export async function verifyPassword(digest: string, password: string) {
  try {
    return await verify(digest, password);
  } catch {
    return false;
  }
}
