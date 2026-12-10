import { Inject, Injectable } from '@nestjs/common';
import { GOOGLE_VERIFIER } from '../identity.constants';
import { IdentityRepository, type UserRecord } from '../infrastructure/identity.repository';
import { sha256Hex } from './crypto.util';
import type { GoogleIdTokenVerifier } from './google-verifier';
import { type OtpChannel, OtpService } from './otp.service';
import { RefreshTokenService } from './refresh-token.service';
import { TokenService } from './token.service';

const GOOGLE_PROVIDER = 'google';

export interface AuthTokens {
  tokenType: 'Bearer';
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
}

export class GoogleOAuthNotConfiguredError extends Error {
  constructor() {
    super('Google OAuth is not configured.');
    this.name = 'GoogleOAuthNotConfiguredError';
  }
}

/**
 * Orchestrates sign-in flows and token issuance. Transport-agnostic: it throws
 * domain errors (OtpError, RefreshTokenError, GoogleOAuthNotConfiguredError)
 * which the controller maps to HTTP responses.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly repo: IdentityRepository,
    private readonly tokens: TokenService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly otp: OtpService,
    @Inject(GOOGLE_VERIFIER) private readonly googleVerifier: GoogleIdTokenVerifier | null,
  ) {}

  requestOtp(channel: OtpChannel, identifier: string): Promise<{ challengeId: string; code?: string }> {
    return this.otp.request(channel, this.normalize(channel, identifier));
  }

  async verifyOtp(challengeId: string, code: string): Promise<AuthTokens> {
    const target = await this.otp.verify(challengeId, code);
    const user = await this.resolveOtpUser(target);
    return this.issueTokens(user.id);
  }

  async googleSignIn(idToken: string): Promise<AuthTokens> {
    if (!this.googleVerifier) throw new GoogleOAuthNotConfiguredError();
    const profile = await this.googleVerifier.verify(idToken);

    const linked = await this.repo.findOAuthIdentity(GOOGLE_PROVIDER, profile.providerUid);
    if (linked) return this.issueTokens(linked.userId);

    let user: UserRecord | null = null;
    if (profile.email && profile.emailVerified) {
      user = await this.repo.findUserByEmail(profile.email);
    }
    user ??= await this.repo.createUser({
      email: profile.email,
      displayName: profile.name,
      emailVerified: profile.emailVerified,
    });
    await this.repo.linkOAuthIdentity(user.id, GOOGLE_PROVIDER, profile.providerUid);
    return this.issueTokens(user.id);
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    const rotated = await this.refreshTokens.rotate(refreshToken);
    const access = await this.tokens.signAccessToken(rotated.userId);
    return {
      tokenType: 'Bearer',
      accessToken: access.token,
      expiresIn: access.expiresInSeconds,
      refreshToken: rotated.token,
    };
  }

  /** Revokes the whole family the presented token belongs to. Idempotent. */
  async logout(refreshToken: string): Promise<void> {
    const record = await this.repo.findRefreshByHash(sha256Hex(refreshToken));
    if (record) await this.refreshTokens.revokeFamily(record.familyId);
  }

  private async issueTokens(userId: string): Promise<AuthTokens> {
    const access = await this.tokens.signAccessToken(userId);
    const refresh = await this.refreshTokens.issue(userId);
    return {
      tokenType: 'Bearer',
      accessToken: access.token,
      expiresIn: access.expiresInSeconds,
      refreshToken: refresh.token,
    };
  }

  private async resolveOtpUser(target: { phoneE164: string | null; email: string | null }): Promise<UserRecord> {
    if (target.phoneE164) {
      const existing = await this.repo.findUserByPhone(target.phoneE164);
      return existing ?? this.repo.createUser({ phoneE164: target.phoneE164, phoneVerified: true });
    }
    if (target.email) {
      const existing = await this.repo.findUserByEmail(target.email);
      return existing ?? this.repo.createUser({ email: target.email, emailVerified: true });
    }
    throw new Error('OTP challenge has no phone or email target.');
  }

  private normalize(channel: OtpChannel, identifier: string): string {
    return channel === 'email' ? identifier.trim().toLowerCase() : identifier.trim();
  }
}
