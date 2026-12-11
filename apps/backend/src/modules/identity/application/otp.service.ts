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

export interface CreateOtpInput {
  id: string;
  phoneE164: string | null;
  email: string | null;
  codeHash: string;
  expiresAt: Date;
}

/** The code hash + target of a challenge, returned when an attempt is registered. */
export interface OtpAttempt {
  codeHash: string;
  phoneE164: string | null;
  email: string | null;
}

/** Advisory status of a challenge, used ONLY to choose an error code. */
export interface OtpStatus {
  consumed: boolean;
  expired: boolean;
  attempts: number;
}

/**
 * Persistence port for OTP challenges (implemented by IdentityRepository).
 *
 * The verification-critical operations are ATOMIC in the database so the
 * attempt cap and single-use consumption hold under concurrent requests (a
 * read-check-then-write split is brute-forceable via a TOCTOU race).
 */
export interface OtpStore {
  create(input: CreateOtpInput): Promise<void>;
  /**
   * Atomically, in one statement: if the challenge is active (not consumed, not
   * expired) AND under the attempt cap, increment attempts and return the row;
   * otherwise return null. This is the brute-force gate — it must be a single
   * conditional UPDATE, not a read followed by an increment.
   */
  registerAttempt(id: string, maxAttempts: number): Promise<OtpAttempt | null>;
  /** Atomically consume the challenge if still unconsumed; null if already consumed. */
  consumeIfActive(id: string): Promise<OtpTarget | null>;
  /** Advisory status for error mapping only — never the security decision. */
  describe(id: string): Promise<OtpStatus | null>;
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
    // Atomic gate: consumes one attempt iff the challenge is active and under the
    // cap. A null result means the challenge is gone/expired/consumed/over-cap —
    // the security decision is made here, atomically, before we touch the code.
    const attempt = await this.store.registerAttempt(challengeId, this.config.maxAttempts);
    if (!attempt) {
      throw this.classifyFailure(await this.store.describe(challengeId));
    }

    if (!timingSafeEqualHex(this.hash(challengeId, code), attempt.codeHash)) {
      throw new OtpError('mismatch');
    }

    // Atomic single-use: only one concurrent correct guess may consume.
    const target = await this.store.consumeIfActive(challengeId);
    if (!target) throw new OtpError('consumed');
    return target;
  }

  private classifyFailure(status: OtpStatus | null): OtpError {
    if (!status) return new OtpError('invalid');
    if (status.consumed) return new OtpError('consumed');
    if (status.expired) return new OtpError('expired');
    if (status.attempts >= this.config.maxAttempts) return new OtpError('too_many_attempts');
    return new OtpError('invalid');
  }

  private hash(challengeId: string, code: string): string {
    return hmacSha256Hex(`${challengeId}:${code}`, this.config.pepper);
  }
}
