import { describe, it, expect } from 'vitest';

describe('field encryption', () => {
  it('round-trips a plaintext value', async () => {
    const { encryptField, decryptField } = await import('../src/utils/crypto');
    const plaintext = 'P1234567';
    const encrypted = encryptField(plaintext);
    expect(encrypted).not.toEqual(plaintext);
    expect(decryptField(encrypted)).toEqual(plaintext);
  });

  it('produces different ciphertext for the same plaintext on repeated calls (random IV)', async () => {
    const { encryptField } = await import('../src/utils/crypto');
    const a = encryptField('same-value');
    const b = encryptField('same-value');
    expect(a).not.toEqual(b);
  });
});

describe('timingSafeEqual', () => {
  it('returns true for identical strings', async () => {
    const { timingSafeEqual } = await import('../src/utils/crypto');
    expect(timingSafeEqual('abc123', 'abc123')).toBe(true);
  });

  it('returns false for different strings', async () => {
    const { timingSafeEqual } = await import('../src/utils/crypto');
    expect(timingSafeEqual('abc123', 'abc124')).toBe(false);
  });

  it('returns false for different-length strings without throwing', async () => {
    const { timingSafeEqual } = await import('../src/utils/crypto');
    expect(timingSafeEqual('short', 'a-much-longer-string')).toBe(false);
  });
});