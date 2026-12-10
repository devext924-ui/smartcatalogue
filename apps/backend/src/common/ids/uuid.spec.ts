import { isUuidV7, uuidv7 } from './uuid';

describe('uuidv7', () => {
  it('produces a well-formed UUIDv7 (version 7, variant 10xx)', () => {
    for (let i = 0; i < 100; i++) {
      expect(isUuidV7(uuidv7())).toBe(true);
    }
  });

  it('generates unique values', () => {
    const set = new Set<string>();
    for (let i = 0; i < 10_000; i++) set.add(uuidv7());
    expect(set.size).toBe(10_000);
  });

  it('is time-ordered: ids created later sort lexicographically later', async () => {
    const first = uuidv7();
    await new Promise((r) => setTimeout(r, 5));
    const second = uuidv7();
    expect(first < second).toBe(true);
  });

  it('rejects non-v7 strings', () => {
    expect(isUuidV7('not-a-uuid')).toBe(false);
    // A v4 UUID (version nibble 4) must be rejected.
    expect(isUuidV7('f47ac10b-58cc-4372-a567-0e02b2c3d479')).toBe(false);
  });
});
