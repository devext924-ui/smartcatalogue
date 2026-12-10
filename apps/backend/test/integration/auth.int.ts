import { drizzle } from 'drizzle-orm/postgres-js';
import { eq } from 'drizzle-orm';
import postgres from 'postgres';
import { DatabaseService } from '../../src/common/database/database.service';
import type { Database } from '../../src/common/database/database.types';
import * as schema from '../../src/common/database/schema';
import { users } from '../../src/common/database/schema';
import { AuthService, GoogleOAuthNotConfiguredError } from '../../src/modules/identity/application/auth.service';
import type { OtpStore } from '../../src/modules/identity/application/otp.service';
import { OtpService } from '../../src/modules/identity/application/otp.service';
import type { RefreshTokenStore } from '../../src/modules/identity/application/refresh-token.service';
import { RefreshTokenService } from '../../src/modules/identity/application/refresh-token.service';
import { TokenService } from '../../src/modules/identity/application/token.service';
import { IdentityRepository } from '../../src/modules/identity/infrastructure/identity.repository';
import type { CheckResult } from './rls.int';

function wrongCode(code: string): string {
  const firstDigit = Number(code[0]);
  return `${(firstDigit + 1) % 10}${code.slice(1)}`;
}

function rejectionReason(outcome: PromiseSettledResult<unknown>): string {
  if (outcome.status !== 'rejected') return 'fulfilled';
  const { reason } = outcome;
  if (reason && typeof reason === 'object' && 'reason' in reason) {
    return String((reason as { reason: unknown }).reason);
  }
  return 'other';
}

/**
 * Exercises the full auth stack against a real database: OTP sign-in mints
 * tokens, refresh rotates them, and reuse of a rotated token burns the family.
 */
export async function runAuthChecks(appUrl: string): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  const record = (name: string, ok: boolean, detail?: string): void => {
    results.push(detail === undefined ? { name, ok } : { name, ok, detail });
  };

  const client = postgres(appUrl, { max: 4, prepare: false, onnotice: () => undefined });
  const db = drizzle(client, { schema }) as Database;
  const database = new DatabaseService(db);
  const repo = new IdentityRepository(database);

  const tokens = new TokenService({
    secret: 'integration-test-access-secret-at-least-32c',
    issuer: 'smartcatalogue-int',
    ttlSeconds: 900,
  });
  const refreshStore: RefreshTokenStore = {
    create: (i) => repo.createRefreshToken(i),
    findByHash: (h) => repo.findRefreshByHash(h),
    revoke: (id, at) => repo.revokeRefresh(id, at),
    revokeFamily: (fam, at) => repo.revokeRefreshFamily(fam, at),
  };
  const refresh = new RefreshTokenService(refreshStore, 30);
  const otpStore: OtpStore = {
    create: (i) => repo.createOtp(i),
    registerAttempt: (id, max) => repo.registerOtpAttempt(id, max),
    consumeIfActive: (id) => repo.consumeOtpIfActive(id),
    describe: (id) => repo.describeOtp(id),
  };
  const otp = new OtpService(otpStore, {
    pepper: 'integration-test-otp-pepper',
    ttlSeconds: 600,
    maxAttempts: 5,
    devEcho: true,
  });
  const auth = new AuthService(repo, tokens, refresh, otp, null);

  try {
    // 1. OTP request echoes a code (dev), verify mints a token pair.
    const requested = await auth.requestOtp('email', 'Auth-User@Example.test');
    const code = requested.code;
    record('otp request returns a dev code', typeof code === 'string' && /^\d{6}$/.test(code), `code=${code ?? 'none'}`);

    const pair = await auth.verifyOtp(requested.challengeId, code ?? '');
    const claims = await tokens.verifyAccessToken(pair.accessToken);
    record('otp verify mints a verifiable access token', pair.tokenType === 'Bearer' && claims.userId.length > 0);

    // 2. A user was created (email normalised to lowercase).
    const created = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.email, 'auth-user@example.test'));
    record('sign-in created exactly one user (lowercased email)', created.length === 1 && created[0]?.id === claims.userId, `rows=${created.length}`);

    // 3. Re-requesting OTP for the same identity reuses the same user.
    const again = await auth.requestOtp('email', 'auth-user@example.test');
    const pair2 = await auth.verifyOtp(again.challengeId, again.code ?? '');
    const claims2 = await tokens.verifyAccessToken(pair2.accessToken);
    record('second sign-in reuses the same user', claims2.userId === claims.userId);

    // 4. Refresh rotates: new token works.
    const rotated = await auth.refresh(pair.refreshToken);
    record('refresh rotates to a new refresh token', rotated.refreshToken !== pair.refreshToken && rotated.accessToken.length > 0);

    // 5. Reuse of the original (now rotated) refresh token is detected & rejected.
    let reuseDetected = false;
    try {
      await auth.refresh(pair.refreshToken);
    } catch (error) {
      reuseDetected = error instanceof Error && 'reason' in error && (error as { reason: unknown }).reason === 'reuse';
    }
    record('reuse of a rotated refresh token is detected', reuseDetected);

    // 6. The whole family is burned — the legitimately-rotated token is dead too.
    let familyBurned = false;
    try {
      await auth.refresh(rotated.refreshToken);
    } catch {
      familyBurned = true;
    }
    record('reuse burns the whole token family', familyBurned);

    // 7. Google sign-in is disabled when unconfigured.
    let googleDisabled = false;
    try {
      await auth.googleSignIn('any-token');
    } catch (error) {
      googleDisabled = error instanceof GoogleOAuthNotConfiguredError;
    }
    record('google sign-in 501s when unconfigured', googleDisabled);

    // 8. OTP attempt cap holds under concurrency (atomic gate — no TOCTOU).
    //    Fire 20 concurrent WRONG guesses: with the bug, all 20 reach the code
    //    compare ('mismatch'); fixed, at most maxAttempts (5) pass the gate and
    //    the rest are rejected 'too_many_attempts'.
    const brute = await auth.requestOtp('email', 'brute@example.test');
    const wrong = wrongCode(brute.code ?? '000000');
    const concurrentVerifies = await Promise.allSettled(
      Array.from({ length: 20 }, () => auth.verifyOtp(brute.challengeId, wrong)),
    );
    const passedGate = concurrentVerifies.filter((o) => rejectionReason(o) === 'mismatch').length;
    const allRejected = concurrentVerifies.every((o) => o.status === 'rejected');
    record(
      'OTP cap holds under 20 concurrent verifies (<= maxAttempts reach compare)',
      allRejected && passedGate >= 1 && passedGate <= 5,
      `reachedCompare=${passedGate}/20`,
    );

    // 9. Concurrent rotation of ONE refresh token never yields two live tokens.
    const raceSignin = await auth.requestOtp('phone', '+911234509876');
    const racePair = await auth.verifyOtp(raceSignin.challengeId, raceSignin.code ?? '');
    const concurrentRefresh = await Promise.allSettled([
      auth.refresh(racePair.refreshToken),
      auth.refresh(racePair.refreshToken),
    ]);
    const fulfilled = concurrentRefresh.filter((o) => o.status === 'fulfilled').length;
    const reuseRejected = concurrentRefresh.filter((o) => rejectionReason(o) === 'reuse').length;
    record(
      'concurrent refresh of one token yields at most one rotation',
      fulfilled <= 1 && reuseRejected >= 1,
      `fulfilled=${fulfilled} reuse=${reuseRejected}`,
    );
  } finally {
    await client.end({ timeout: 5 });
  }

  return results;
}
