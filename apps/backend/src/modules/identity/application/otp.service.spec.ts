import {
  type CreateOtpInput,
  OtpError,
  type OtpRecord,
  OtpService,
  type OtpStore,
} from './otp.service';

class FakeOtpStore implements OtpStore {
  readonly records = new Map<string, OtpRecord>();

  create(input: CreateOtpInput): Promise<void> {
    this.records.set(input.id, {
      id: input.id,
      phoneE164: input.phoneE164,
      email: input.email,
      codeHash: input.codeHash,
      attempts: 0,
      expiresAt: input.expiresAt,
      consumedAt: null,
    });
    return Promise.resolve();
  }

  findById(id: string): Promise<OtpRecord | null> {
    return Promise.resolve(this.records.get(id) ?? null);
  }

  incrementAttempts(id: string): Promise<void> {
    const record = this.records.get(id);
    if (record) record.attempts += 1;
    return Promise.resolve();
  }

  consume(id: string, at: Date): Promise<void> {
    const record = this.records.get(id);
    if (record) record.consumedAt = at;
    return Promise.resolve();
  }
}

const config = { pepper: 'unit-test-pepper-value', ttlSeconds: 600, maxAttempts: 5, devEcho: true };

function wrongCode(code: string): string {
  const firstDigit = Number(code[0]);
  return `${(firstDigit + 1) % 10}${code.slice(1)}`;
}

describe('OtpService', () => {
  let store: FakeOtpStore;
  let service: OtpService;

  beforeEach(() => {
    store = new FakeOtpStore();
    service = new OtpService(store, config);
  });

  it('issues a 6-digit code (echoed in dev) and verifies it once', async () => {
    const { challengeId, code } = await service.request('email', 'a@b.com');
    expect(code).toMatch(/^\d{6}$/);
    const target = await service.verify(challengeId, code!);
    expect(target).toEqual({ phoneE164: null, email: 'a@b.com' });
    expect(store.records.get(challengeId)?.consumedAt).not.toBeNull();
  });

  it('rejects a wrong code and counts the attempt', async () => {
    const { challengeId, code } = await service.request('phone', '+919876543210');
    await expect(service.verify(challengeId, wrongCode(code!))).rejects.toMatchObject({
      reason: 'mismatch',
    });
    expect(store.records.get(challengeId)?.attempts).toBe(1);
  });

  it('rejects once the attempt cap is reached', async () => {
    const { challengeId, code } = await service.request('email', 'a@b.com');
    const record = store.records.get(challengeId);
    if (record) record.attempts = config.maxAttempts;
    await expect(service.verify(challengeId, code!)).rejects.toMatchObject({
      reason: 'too_many_attempts',
    });
  });

  it('rejects an expired challenge', async () => {
    const { challengeId, code } = await service.request('email', 'a@b.com');
    const record = store.records.get(challengeId);
    if (record) record.expiresAt = new Date(Date.now() - 1000);
    await expect(service.verify(challengeId, code!)).rejects.toMatchObject({ reason: 'expired' });
  });

  it('rejects reuse of an already-consumed challenge', async () => {
    const { challengeId, code } = await service.request('email', 'a@b.com');
    await service.verify(challengeId, code!);
    await expect(service.verify(challengeId, code!)).rejects.toMatchObject({ reason: 'consumed' });
  });

  it('rejects an unknown challenge id', async () => {
    await expect(service.verify('nope', '123456')).rejects.toBeInstanceOf(OtpError);
  });
});
