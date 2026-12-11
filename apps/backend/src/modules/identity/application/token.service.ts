import { Injectable } from '@nestjs/common';
import * as jose from 'jose';
import { randomToken } from './crypto.util';

export interface AccessTokenConfig {
  secret: string;
  issuer: string;
  ttlSeconds: number;
}

export interface AccessClaims {
  userId: string;
  tokenId: string;
}

export interface SignedAccessToken {
  token: string;
  tokenId: string;
  expiresInSeconds: number;
}

/**
 * Signs and verifies short-lived HS256 access tokens (jose).
 *
 * Access tokens are intentionally lean — they assert identity (`sub`) only, not
 * authorization. Roles/tenancy are resolved per-request from the database so a
 * revoked membership takes effect immediately (no stale claims baked into a
 * token that lives for minutes).
 *
 * Config is injected as a plain object (not Nest config), so the service is
 * trivially unit-testable in isolation.
 */
@Injectable()
export class TokenService {
  private readonly key: Uint8Array;

  constructor(private readonly config: AccessTokenConfig) {
    this.key = new TextEncoder().encode(config.secret);
  }

  async signAccessToken(userId: string): Promise<SignedAccessToken> {
    const tokenId = randomToken(16);
    const token = await new jose.SignJWT({ typ: 'access' })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(userId)
      .setIssuer(this.config.issuer)
      .setIssuedAt()
      .setExpirationTime(`${this.config.ttlSeconds}s`)
      .setJti(tokenId)
      .sign(this.key);
    return { token, tokenId, expiresInSeconds: this.config.ttlSeconds };
  }

  async verifyAccessToken(token: string): Promise<AccessClaims> {
    const { payload } = await jose.jwtVerify(token, this.key, {
      issuer: this.config.issuer,
      algorithms: ['HS256'],
    });
    if (payload.typ !== 'access' || typeof payload.sub !== 'string' || typeof payload.jti !== 'string') {
      throw new Error('Access token has invalid claims.');
    }
    return { userId: payload.sub, tokenId: payload.jti };
  }
}
