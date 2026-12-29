import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CURRENT_KEY_VERSION,
  VaultError,
  decryptSecret,
  encryptSecret,
  getCiphertextKeyVersion,
} from '@/lib/crypto/vault';
import { resetEnvCacheForTest } from '@/lib/env';

describe('lib/crypto/vault', () => {
  const keyA = crypto.randomBytes(32).toString('base64');
  const keyB = crypto.randomBytes(32).toString('base64');
  const userId = '550e8400-e29b-41d4-a716-446655440000';

  beforeEach(() => {
    process.env.TOKEN_ENC_KEY = keyA;
    delete process.env.TOKEN_ENC_KEY_PREVIOUS;
    resetEnvCacheForTest();
  });

  afterEach(() => {
    delete process.env.TOKEN_ENC_KEY;
    delete process.env.TOKEN_ENC_KEY_PREVIOUS;
    resetEnvCacheForTest();
  });

  it('round-trips plaintext with AES-256-GCM and random IVs', () => {
    const token = 'BQA-spotify-access-token-sample-1234567890';
    const ct1 = encryptSecret(token, userId);
    const ct2 = encryptSecret(token, userId);

    expect(ct1).not.toBe(ct2); // random 12-byte IV every time
    expect(ct1).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(getCiphertextKeyVersion(ct1)).toBe(CURRENT_KEY_VERSION);
    expect(decryptSecret(ct1, userId)).toBe(token);
    expect(decryptSecret(ct2, userId)).toBe(token);
  });

  it('rejects wrong AAD (prevents cross-user ciphertext swap)', () => {
    const ct = encryptSecret('secret-refresh-token', userId);
    expect(() => decryptSecret(ct, 'other-user-id')).toThrow(VaultError);
  });

  it('rejects tampered ciphertext, tag, or IV', () => {
    const ct = encryptSecret('secret-refresh-token', userId);
    const [ver, iv, tag, body] = ct.split('.');

    const flipByte = (b64: string) => {
      const buf = Buffer.from(b64, 'base64url');
      buf[0] = (buf[0] ?? 0) ^ 0xff;
      return buf.toString('base64url');
    };

    expect(() => decryptSecret([ver, flipByte(iv!), tag, body].join('.'), userId)).toThrow(
      VaultError
    );
    expect(() => decryptSecret([ver, iv, flipByte(tag!), body].join('.'), userId)).toThrow(
      VaultError
    );
    expect(() => decryptSecret([ver, iv, tag, flipByte(body!)].join('.'), userId)).toThrow(
      VaultError
    );
  });

  it('rejects malformed ciphertexts and unknown versions', () => {
    expect(() => decryptSecret('not-a-ciphertext', userId)).toThrow(VaultError);
    expect(() => decryptSecret('v99.aaaa.bbbb.cccc', userId)).toThrow(VaultError);
    expect(() => encryptSecret('x', '')).toThrow(VaultError);
  });

  it('supports key rotation via TOKEN_ENC_KEY_PREVIOUS', () => {
    const ctWithOldKey = encryptSecret('rotated-token', userId);

    // Rotate: keyB becomes active TOKEN_ENC_KEY, keyA becomes TOKEN_ENC_KEY_PREVIOUS
    process.env.TOKEN_ENC_KEY = keyB;
    process.env.TOKEN_ENC_KEY_PREVIOUS = keyA;
    resetEnvCacheForTest();

    // Old ciphertext still decrypts seamlessly
    expect(decryptSecret(ctWithOldKey, userId)).toBe('rotated-token');

    // Newly encrypted ciphertexts use keyB
    const ctWithNewKey = encryptSecret('fresh-token', userId);
    expect(decryptSecret(ctWithNewKey, userId)).toBe('fresh-token');

    // Once previous key is removed, old ciphertext fails while new ciphertext succeeds
    delete process.env.TOKEN_ENC_KEY_PREVIOUS;
    resetEnvCacheForTest();
    expect(() => decryptSecret(ctWithOldKey, userId)).toThrow(VaultError);
    expect(decryptSecret(ctWithNewKey, userId)).toBe('fresh-token');
  });
});
