import { Injectable } from '@nestjs/common';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { DatabaseService } from '../../../common/database/database.service';
import { uuidv7 } from '../../../common/ids/uuid';
import type { CreateOtpInput, OtpAttempt, OtpStatus, OtpTarget } from '../application/otp.service';
import type { CreateRefreshTokenInput, RefreshTokenRecord } from '../application/refresh-token.service';
import { oauthIdentities, otpChallenges, refreshTokens, users } from './identity.schema';

export interface UserRecord {
  id: string;
  phoneE164: string | null;
  email: string | null;
  displayName: string | null;
  status: string;
}

export interface CreateUserInput {
  phoneE164?: string | null;
  email?: string | null;
  displayName?: string | null;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

const USER_COLUMNS = {
  id: users.id,
  phoneE164: users.phoneE164,
  email: users.email,
  displayName: users.displayName,
  status: users.status,
} as const;

/**
 * Data access for the Identity context. The auth tables (users, oauth_identities,
 * refresh_tokens, otp_challenges) are NOT tenant-scoped (RLS) — authentication
 * happens before any business scope exists — so this repository uses the root
 * client. Its methods are adapted into the RefreshTokenStore / OtpStore ports in
 * identity.module.ts (the two ports share a `create` name, hence distinct names
 * here).
 */
@Injectable()
export class IdentityRepository {
  constructor(private readonly database: DatabaseService) {}

  private get db() {
    return this.database.root;
  }

  // --- Users ---

  async findUserById(id: string): Promise<UserRecord | null> {
    const rows = await this.db.select(USER_COLUMNS).from(users).where(eq(users.id, id)).limit(1);
    return rows[0] ?? null;
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const rows = await this.db.select(USER_COLUMNS).from(users).where(eq(users.email, email)).limit(1);
    return rows[0] ?? null;
  }

  async findUserByPhone(phoneE164: string): Promise<UserRecord | null> {
    const rows = await this.db
      .select(USER_COLUMNS)
      .from(users)
      .where(eq(users.phoneE164, phoneE164))
      .limit(1);
    return rows[0] ?? null;
  }

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    const rows = await this.db
      .insert(users)
      .values({
        id: uuidv7(),
        phoneE164: input.phoneE164 ?? null,
        email: input.email ?? null,
        displayName: input.displayName ?? null,
        emailVerified: input.emailVerified ?? false,
        phoneVerified: input.phoneVerified ?? false,
      })
      .returning(USER_COLUMNS);
    const created = rows[0];
    if (!created) throw new Error('Failed to create user.');
    return created;
  }

  // --- OAuth identities ---

  async findOAuthIdentity(provider: string, providerUid: string): Promise<{ userId: string } | null> {
    const rows = await this.db
      .select({ userId: oauthIdentities.userId })
      .from(oauthIdentities)
      .where(and(eq(oauthIdentities.provider, provider), eq(oauthIdentities.providerUid, providerUid)))
      .limit(1);
    return rows[0] ?? null;
  }

  async linkOAuthIdentity(userId: string, provider: string, providerUid: string): Promise<void> {
    await this.db.insert(oauthIdentities).values({ id: uuidv7(), userId, provider, providerUid });
  }

  // --- Refresh tokens (adapted to RefreshTokenStore) ---

  async createRefreshToken(input: CreateRefreshTokenInput): Promise<void> {
    await this.db.insert(refreshTokens).values({
      id: input.id,
      userId: input.userId,
      familyId: input.familyId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
    });
  }

  async findRefreshByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const rows = await this.db
      .select({
        id: refreshTokens.id,
        userId: refreshTokens.userId,
        familyId: refreshTokens.familyId,
        tokenHash: refreshTokens.tokenHash,
        expiresAt: refreshTokens.expiresAt,
        revokedAt: refreshTokens.revokedAt,
      })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);
    return rows[0] ?? null;
  }

  async revokeRefresh(id: string, at: Date): Promise<number> {
    const rows = await this.db
      .update(refreshTokens)
      .set({ revokedAt: at })
      .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });
    return rows.length;
  }

  async revokeRefreshFamily(familyId: string, at: Date): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: at })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  }

  // --- OTP challenges (adapted to OtpStore) ---

  async createOtp(input: CreateOtpInput): Promise<void> {
    await this.db.insert(otpChallenges).values({
      id: input.id,
      phoneE164: input.phoneE164,
      email: input.email,
      codeHash: input.codeHash,
      expiresAt: input.expiresAt,
    });
  }

  async registerOtpAttempt(id: string, maxAttempts: number): Promise<OtpAttempt | null> {
    // Single atomic conditional UPDATE: the row lock serialises concurrent
    // verifies, so at most `maxAttempts` guesses can ever pass the gate.
    const rows = await this.db
      .update(otpChallenges)
      .set({ attempts: sql`${otpChallenges.attempts} + 1` })
      .where(
        and(
          eq(otpChallenges.id, id),
          isNull(otpChallenges.consumedAt),
          gt(otpChallenges.expiresAt, sql`now()`),
          lt(otpChallenges.attempts, maxAttempts),
        ),
      )
      .returning({
        codeHash: otpChallenges.codeHash,
        phoneE164: otpChallenges.phoneE164,
        email: otpChallenges.email,
      });
    return rows[0] ?? null;
  }

  async consumeOtpIfActive(id: string): Promise<OtpTarget | null> {
    const rows = await this.db
      .update(otpChallenges)
      .set({ consumedAt: sql`now()` })
      .where(and(eq(otpChallenges.id, id), isNull(otpChallenges.consumedAt)))
      .returning({ phoneE164: otpChallenges.phoneE164, email: otpChallenges.email });
    return rows[0] ?? null;
  }

  async describeOtp(id: string): Promise<OtpStatus | null> {
    const rows = await this.db
      .select({
        consumedAt: otpChallenges.consumedAt,
        expiresAt: otpChallenges.expiresAt,
        attempts: otpChallenges.attempts,
      })
      .from(otpChallenges)
      .where(eq(otpChallenges.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    return {
      consumed: row.consumedAt !== null,
      expired: row.expiresAt.getTime() <= Date.now(),
      attempts: row.attempts,
    };
  }
}
