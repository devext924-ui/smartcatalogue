/**
 * DI token for the Google ID-token verifier. Resolves to a
 * `GoogleIdTokenVerifier` when GOOGLE_OAUTH_CLIENT_ID is configured, otherwise
 * to `null` (the Google sign-in route then responds 501).
 */
export const GOOGLE_VERIFIER = Symbol('GOOGLE_VERIFIER');
