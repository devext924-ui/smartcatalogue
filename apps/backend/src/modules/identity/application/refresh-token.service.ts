import { Injectable } from '@nestjs/common';
import { uuidv7 } from '../../../common/ids/uuid';
import { randomToken, sha256Hex } from './crypto.util';

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface CreateRefreshTokenInput {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
}

/** Persistence port for refresh tokens (implemented by IdentityRepository). */
export interface RefreshTokenStore {
  create(input: CreateRefreshTokenInput): Promise<void>;
  findByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  /**
   * Atomically revokes the token ONLY if it is currently active. Returns the
   * number of rows affected (1 = this call won the rotation, 0 = another
   * concurrent request already revoked it). This atomicity is what makes
   * rotation single-use under concurrency.
   */
  revoke(id: string, at: Date): Promise<number>;
  revokeFamily(familyId: string, at: Date): Promise<void>;
}

export type RefreshFailureReason = 'invalid' | 'expired' | 'reuse';

export class RefreshTokenError extends Error {
  constructor(
    readonly reason: RefreshFailureReason,
    message: string,
  ) {
    super(message);
    this.name = 'RefreshTokenError';
  }
}

export interface IssuedRefreshToken {
  token: string;
  familyId: string;
  expiresAt: Date;
}

/**
 * Rotating refresh tokens with reuse detection (automatic-reuse-detection, the
 * OAuth BCP pattern).
 *
 * - Each refresh rotates: the presented token is revoked and a new one is
 *   issued in the SAME family.
 * - The raw token is never stored — only its SHA-256 (256-bit random, so a fast
 *   hash is safe and lets us look it up).
 * - If an ALREADY-ROTATED (revoked) token is presented again, that means the
 *   token was stolen and replayed. We revoke the ENTIRE family, forcing a fresh
 *   login and invalidating the attacker's branch and the victim's alike.
 */
@Injectable()
export class RefreshTokenService {
  constructor(
    private readonly store: RefreshTokenStore,
    private readonly ttlDays: number,
  ) {}

  async issue(userId: string, familyId?: string): Promise<IssuedRefreshToken> {
    const token = randomToken(32);
    const family = familyId ?? uuidv7();
    const expiresAt = new Date(Date.now() + this.ttlDays * 24 * 60 * 60 * 1000);
    await this.store.create({
      id: uuidv7(),
      userId,
      familyId: family,
      tokenHash: sha256Hex(token),
      expiresAt,
    });
    return { token, familyId: family, expiresAt };
  }

  async rotate(presentedToken: string): Promise<{ userId: string } & IssuedRefreshToken> {
    const record = await this.store.findByHash(sha256Hex(presentedToken));
    if (!record) {
      throw new RefreshTokenError('invalid', 'Refresh token is not recognised.');
    }

    const now = new Date();

    if (record.revokedAt !== null) {
      // Replay of a rotated token => likely theft. Burn the whole family.
      await this.store.revokeFamily(record.familyId, now);
      throw new RefreshTokenError(
        'reuse',
        'Refresh token reuse detected; the session has been revoked.',
      );
    }

    if (record.expiresAt.getTime() <= now.getTime()) {
      throw new RefreshTokenError('expired', 'Refresh token has expired.');
    }

    // Atomic single-use: only the request that actually flips revoked_at (1 row)
    // may rotate. If two requests race with the same token, the loser sees 0
    // rows — that is a concurrent double-spend of one token, so we treat it like
    // reuse and burn the family rather than minting a second live token.
    const revoked = await this.store.revoke(record.id, now);
    if (revoked === 0) {
      await this.store.revokeFamily(record.familyId, now);
      throw new RefreshTokenError(
        'reuse',
        'Refresh token was already used; the session has been revoked.',
      );
    }

    const next = await this.issue(record.userId, record.familyId);
    return { userId: record.userId, ...next };
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.store.revokeFamily(familyId, new Date());
  }
}
