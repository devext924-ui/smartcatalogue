import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

/** A high-entropy, URL-safe opaque token (default 256 bits). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/**
 * SHA-256 hex digest. Used for refresh tokens: they are 256-bit random, so a
 * fast hash is sufficient (no offline brute-force risk) and lets us look them
 * up by hash. Never used for low-entropy secrets.
 */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Keyed HMAC-SHA-256 hex digest. Used for OTP codes: the server-side pepper
 * means a stolen `otp_challenges` table cannot be brute-forced offline without
 * also stealing the pepper (which lives only in the app's environment).
 */
export function hmacSha256Hex(value: string, pepper: string): string {
  return createHmac('sha256', pepper).update(value, 'utf8').digest('hex');
}

/** Constant-time comparison of two equal-length hex digests. */
export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return timingSafeEqual(bufA, bufB);
}

/** A uniformly-random, zero-padded numeric code (unbiased via crypto.randomInt). */
export function randomNumericCode(digits = 6): string {
  const max = 10 ** digits;
  return randomInt(0, max)
    .toString()
    .padStart(digits, '0');
}
