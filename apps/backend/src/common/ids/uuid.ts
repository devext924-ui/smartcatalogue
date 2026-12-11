import { randomFillSync } from 'node:crypto';

/**
 * Generates a UUIDv7 (RFC 9562): a 48-bit big-endian Unix-millisecond timestamp
 * followed by random bits, with the version (7) and variant (10xx) set.
 *
 * Time-ordered PKs give B-tree index locality on insert (no random-UUID write
 * amplification) while remaining globally unique and safe to expose in URLs —
 * the rationale in DATABASE.md §1.
 */
export function uuidv7(): string {
  const bytes = new Uint8Array(16);
  randomFillSync(bytes);

  const view = new DataView(bytes.buffer);
  const timestampMs = Date.now();

  // 48-bit timestamp, big-endian, across bytes 0..5.
  view.setUint16(0, Math.floor(timestampMs / 2 ** 32)); // high 16 bits
  view.setUint32(2, timestampMs >>> 0); // low 32 bits

  // Version 7 in the high nibble of byte 6.
  view.setUint8(6, (view.getUint8(6) & 0x0f) | 0x70);
  // Variant 10xx in the two high bits of byte 8.
  view.setUint8(8, (view.getUint8(8) & 0x3f) | 0x80);

  const hex = Buffer.from(bytes).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const UUID_V7_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** True if `value` is a well-formed UUIDv7 string. */
export function isUuidV7(value: string): boolean {
  return UUID_V7_PATTERN.test(value);
}
