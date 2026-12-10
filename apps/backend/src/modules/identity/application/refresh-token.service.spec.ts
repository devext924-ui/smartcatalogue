import {
  type CreateRefreshTokenInput,
  RefreshTokenError,
  type RefreshTokenRecord,
  RefreshTokenService,
  type RefreshTokenStore,
} from './refresh-token.service';

class FakeStore implements RefreshTokenStore {
  readonly records = new Map<string, RefreshTokenRecord>();

  create(input: CreateRefreshTokenInput): Promise<void> {
    this.records.set(input.id, { ...input, revokedAt: null });
    return Promise.resolve();
  }

  findByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return Promise.resolve([...this.records.values()].find((r) => r.tokenHash === tokenHash) ?? null);
  }

  revoke(id: string, at: Date): Promise<number> {
    const record = this.records.get(id);
    if (!record || record.revokedAt !== null) return Promise.resolve(0);
    record.revokedAt = at;
    return Promise.resolve(1);
  }

  revokeFamily(familyId: string, at: Date): Promise<void> {
    for (const record of this.records.values()) {
      if (record.familyId === familyId && record.revokedAt === null) record.revokedAt = at;
    }
    return Promise.resolve();
  }
}

describe('RefreshTokenService', () => {
  let store: FakeStore;
  let service: RefreshTokenService;

  beforeEach(() => {
    store = new FakeStore();
    service = new RefreshTokenService(store, 30);
  });

  it('issues a token and persists exactly one active record', async () => {
    const issued = await service.issue('user-1');
    expect(issued.token).toBeTruthy();
    expect(store.records.size).toBe(1);
    expect([...store.records.values()][0]?.revokedAt).toBeNull();
  });

  it('rotates: old token revoked, new token active, same family', async () => {
    const first = await service.issue('user-1');
    const rotated = await service.rotate(first.token);

    expect(rotated.userId).toBe('user-1');
    expect(rotated.token).not.toBe(first.token);
    expect(rotated.familyId).toBe(first.familyId);

    const all = [...store.records.values()];
    expect(all.filter((r) => r.revokedAt === null)).toHaveLength(1);
    expect(all.filter((r) => r.revokedAt !== null)).toHaveLength(1);
  });

  it('detects reuse of a rotated token and burns the whole family', async () => {
    const first = await service.issue('user-1');
    const second = await service.rotate(first.token);

    // Replay the already-rotated first token.
    await expect(service.rotate(first.token)).rejects.toMatchObject({ reason: 'reuse' });

    // The family is fully revoked — the legitimately-rotated token is dead too.
    const active = [...store.records.values()].filter((r) => r.revokedAt === null);
    expect(active).toHaveLength(0);
    await expect(service.rotate(second.token)).rejects.toBeInstanceOf(RefreshTokenError);
  });

  it('rejects an unrecognised token', async () => {
    await expect(service.rotate('not-a-real-token')).rejects.toMatchObject({ reason: 'invalid' });
  });

  it('treats a lost rotation race (revoke affects 0 rows) as reuse and burns the family', async () => {
    const burned: string[] = [];
    const raceStore: RefreshTokenStore = {
      create: () => Promise.resolve(),
      // Found active at read time, but another concurrent request already revoked it.
      findByHash: () =>
        Promise.resolve({
          id: 'r1',
          userId: 'u1',
          familyId: 'fam1',
          tokenHash: 'h',
          expiresAt: new Date(Date.now() + 10_000),
          revokedAt: null,
        }),
      revoke: () => Promise.resolve(0),
      revokeFamily: (familyId) => {
        burned.push(familyId);
        return Promise.resolve();
      },
    };
    const raceService = new RefreshTokenService(raceStore, 30);
    await expect(raceService.rotate('whatever')).rejects.toMatchObject({ reason: 'reuse' });
    expect(burned).toContain('fam1');
  });

  it('rejects an expired token', async () => {
    const issued = await service.issue('user-1');
    const record = [...store.records.values()][0];
    if (record) record.expiresAt = new Date(Date.now() - 1000);
    await expect(service.rotate(issued.token)).rejects.toMatchObject({ reason: 'expired' });
  });
});
