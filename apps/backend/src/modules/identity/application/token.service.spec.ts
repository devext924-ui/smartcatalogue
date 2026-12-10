import { TokenService } from './token.service';

const config = {
  secret: 'unit-test-access-secret-at-least-32-chars-long',
  issuer: 'smartcatalogue-test',
  ttlSeconds: 900,
};

describe('TokenService', () => {
  const service = new TokenService(config);

  it('signs and verifies an access token round-trip', async () => {
    const signed = await service.signAccessToken('user-123');
    expect(signed.expiresInSeconds).toBe(900);
    const claims = await service.verifyAccessToken(signed.token);
    expect(claims.userId).toBe('user-123');
    expect(claims.tokenId).toBe(signed.tokenId);
  });

  it('rejects a tampered token', async () => {
    const { token } = await service.signAccessToken('user-123');
    const tampered = `${token.slice(0, -2)}xx`;
    await expect(service.verifyAccessToken(tampered)).rejects.toBeDefined();
  });

  it('rejects a token signed with a different secret', async () => {
    const other = new TokenService({ ...config, secret: 'a-totally-different-secret-value-32-ch' });
    const { token } = await other.signAccessToken('user-123');
    await expect(service.verifyAccessToken(token)).rejects.toBeDefined();
  });

  it('rejects a token with the wrong issuer', async () => {
    const other = new TokenService({ ...config, issuer: 'someone-else' });
    const { token } = await other.signAccessToken('user-123');
    await expect(service.verifyAccessToken(token)).rejects.toBeDefined();
  });
});
