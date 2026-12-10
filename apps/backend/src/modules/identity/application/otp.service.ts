import { Injectable } from '@nestjs/common';
import { uuidv7 } from '../../../common/ids/uuid';
import { hmacSha256Hex, randomNumericCode, timingSafeEqualHex } from './crypto.util';

export type OtpChannel = 'phone' | 'email';

export interface OtpConfig {
  pepper: string;
  ttlSeconds: number;
  maxAttempts: number;
  /** Non-production only: echo the code back so the flow is testable. */
  devEcho: boolean;
}

export interface OtpRecord {
  id: string;
  phoneE164: string | null;
  email: string | null;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface CreateOtpInput {
  id: string;
  phoneE164: string | null;
  email: string | null;
  codeHash: string;
  expiresAt: Date;
}

/** Persistence port for OTP challenges (implemented by IdentityRepository). */
export interface OtpStore {
  create(input: CreateOtpInput): Promise<void>;
  findById(id: string): Promise<OtpRecord | null>;
  incrementAttempts(id: string): Promise<void>;
  consume(id: string, at: Date): Promise<void>;
}

export type OtpFailureReason =
  | 'invalid'
  | 'consumed'
  | 'expired'
  | 'too_many_attempts'
  | 'mismatch';

export class OtpError extends Error {
  constructor(readonly reason: OtpFailureReason) {
    super(`OTP verification failed: ${reason}`);
    this.name = 'OtpError';
  }
}

export interface OtpRequestResult {
  challengeId: string;
  /** Present only when devEcho is enabled (non-production). */
  code?: string;
}

export interface OtpTarget {
  phoneE164: string | null;
  email: string | null;
}

/**
 * One-time-passcode challenges for phone/email sign-in.
 *
 * Defense: codes are cryptographically random; stored as HMAC-SHA-256 with a
 * server pepper (so a DB leak is not offline-brute-forceable); bound to their
 * challenge id (a code is valid only for the challenge it was issued for);
 * attempt-capped and short-lived; verified in constant time.
 *
 * NOTE: delivery (SMS/email) is out of scope for this slice — the caller is
 * responsible for sending `code` when devEcho is off (a provider adapter lands
 * with the notifications context). This service only mints and verifies.
 */
@Injectable()
export class OtpService {
  constructor(
    private readonly store: OtpStore,
    private readonly config: OtpConfig,
  ) {}

  async request(channel: OtpChannel, identifier: string): Promise<OtpRequestResult> {
    const id = uuidv7();
    const code = randomNumericCode(6);
    const expiresAt = new Date(Date.now() + this.config.ttlSeconds * 1000);
    await this.store.create({
      id,
      phoneE164: channel === 'phone' ? identifier : null,
      email: channel === 'email' ? identifier : null,
      codeHash: this.hash(id, code),
      expiresAt,
    });
    return this.config.devEcho ? { challengeId: id, code } : { challengeId: id };
  }

  async verify(challengeId: string, code: string): Promise<OtpTarget> {
    const record = await this.store.findById(challengeId);
    if (!record) throw new OtpError('invalid');
    if (record.consumedAt !== null) throw new OtpError('consumed');
    if (record.attempts >= this.config.maxAttempts) throw new OtpError('too_many_attempts');
    if (record.expiresAt.getTime() <= Date.now()) throw new OtpError('expired');

    const expected = this.hash(challengeId, code);
    if (!timingSafeEqualHex(expected, record.codeHash)) {
      await this.store.incrementAttempts(challengeId);
      throw new OtpError('mismatch');
    }

    await this.store.consume(challengeId, new Date());
    return { phoneE164: record.phoneE164, email: record.email };
  }

  private hash(challengeId: string, code: string): string {
    return hmacSha256Hex(`${challengeId}:${code}`, this.config.pepper);
  }
}
