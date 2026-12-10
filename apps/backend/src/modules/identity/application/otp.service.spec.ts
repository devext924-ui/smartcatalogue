import {
  type CreateOtpInput,
  type OtpAttempt,
  OtpError,
  OtpService,
  type OtpStatus,
  type OtpStore,
  type OtpTarget,
} from './otp.service';

interface StoredOtp {
  phoneE164: string | null;
  email: string | null;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  consumedAt: Date | null;
}

class FakeOtpStore implements OtpStore {
  readonly records = new Map<string, StoredOtp>();

  create(input: CreateOtpInput): Promise<void> {
    this.records.set(input.id, {
      phoneE164: input.phoneE164,
      email: input.email,
      codeHash: input.codeHash,
      attempts: 0,
      expiresAt: input.expiresAt,
      consumedAt: null,
    });
    return Promise.resolve();
  }

  registerAttempt(id: string, maxAttempts: number): Promise<OtpAttempt | null> {
    const record = this.records.get(id);
    if (!record || record.consumedAt !== null) return Promise.resolve(null);
    if (record.expiresAt.getTime() <= Date.now()) return Promise.resolve(null);
    if (record.attempts >= maxAttempts) return Promise.resolve(null);
    record.attempts += 1;
    return Promise.resolve({
      codeHash: record.codeHash,
      phoneE164: record.phoneE164,
      email: record.email,
    });
  }

  consumeIfActive(id: string): Promise<OtpTarget | null> {
    const record = this.records.get(id);
    if (!record || record.consumedAt !== null) return Promise.resolve(null);
    record.consumedAt = new Date();
    return Promise.resolve({ phoneE164: record.phoneE164, email: record.email });
  }

  describe(id: string): Promise<OtpStatus | null> {
    const record = this.records.get(id);
    if (!record) return Promise.resolve(null);
    return Promise.resolve({
      consumed: record.consumedAt !== null,
      expired: record.expiresAt.getTime() <= Date.now(),
      attempts: record.attempts,
    });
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
