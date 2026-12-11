import * as jose from 'jose';

export interface GoogleProfile {
  providerUid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
}

/** Port for verifying a Google ID token. Injected so tests can supply a fake. */
export interface GoogleIdTokenVerifier {
  verify(idToken: string): Promise<GoogleProfile>;
}

const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

/**
 * Verifies Google ID tokens against Google's published JWKS (signature, issuer,
 * audience, expiry). The JWKS is fetched and cached by jose. `audience` is our
 * own OAuth client id — critical, so a token minted for a different app cannot
 * be replayed against us.
 */
export class JoseGoogleVerifier implements GoogleIdTokenVerifier {
  private readonly jwks: ReturnType<typeof jose.createRemoteJWKSet>;

  constructor(private readonly clientId: string) {
    this.jwks = jose.createRemoteJWKSet(new URL(GOOGLE_CERTS_URL));
  }

  async verify(idToken: string): Promise<GoogleProfile> {
    const { payload } = await jose.jwtVerify(idToken, this.jwks, {
      issuer: GOOGLE_ISSUERS,
      audience: this.clientId,
    });
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      throw new Error('Google ID token is missing a subject.');
    }
    return {
      providerUid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email.toLowerCase() : null,
      emailVerified: payload.email_verified === true,
      name: typeof payload.name === 'string' ? payload.name : null,
    };
  }
}
