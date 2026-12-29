import 'server-only';
import crypto from 'node:crypto';
import { getEnv } from '@/lib/env';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;

export const CURRENT_KEY_VERSION = 1;

const CIPHERTEXT_FORMAT = /^v([0-9]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/;

export class VaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VaultError';
  }
}

function getKeyForVersion(version: number): Buffer {
  const env = getEnv();
  if (version === CURRENT_KEY_VERSION) {
    return Buffer.from(env.TOKEN_ENC_KEY, 'base64');
  }
  if (version === CURRENT_KEY_VERSION - 1 && env.TOKEN_ENC_KEY_PREVIOUS) {
    return Buffer.from(env.TOKEN_ENC_KEY_PREVIOUS, 'base64');
  }
  // Support rotating from v1 -> v2 when TOKEN_ENC_KEY_PREVIOUS holds v1
  if (version === 1 && env.TOKEN_ENC_KEY_PREVIOUS) {
    return Buffer.from(env.TOKEN_ENC_KEY_PREVIOUS, 'base64');
  }
  throw new VaultError(`Unsupported or unavailable key version: v${version}`);
}

/**
 * Encrypts a secret using AES-256-GCM with a random 12-byte IV and AAD bound to owner/context.
 * Output format: `v<keyVersion>.<iv_b64url>.<tag_b64url>.<ct_b64url>`.
 */
export function encryptSecret(
  plaintext: string,
  aad: string,
  keyVersion = CURRENT_KEY_VERSION
): string {
  if (!aad) {
    throw new VaultError('AAD is required for vault encryption');
  }

  const key = getKeyForVersion(keyVersion);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, 'utf8'));

  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    `v${keyVersion}`,
    iv.toString('base64url'),
    tag.toString('base64url'),
    ct.toString('base64url'),
  ].join('.');
}

/**
 * Decrypts a vault ciphertext verifying GCM auth tag and AAD binding.
 * Supports decrypting ciphertexts encrypted with `TOKEN_ENC_KEY_PREVIOUS` during key rotation.
 */
export function decryptSecret(ciphertext: string, aad: string): string {
  if (!aad) {
    throw new VaultError('AAD is required for vault decryption');
  }

  const match = CIPHERTEXT_FORMAT.exec(ciphertext);
  if (!match) {
    throw new VaultError('Malformed vault ciphertext');
  }

  const versionStr = match[1];
  const ivB64 = match[2];
  const tagB64 = match[3];
  const ctB64 = match[4];

  if (!versionStr || !ivB64 || !tagB64 || !ctB64) {
    throw new VaultError('Incomplete vault ciphertext');
  }

  const version = Number.parseInt(versionStr, 10);
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const ct = Buffer.from(ctB64, 'base64url');

  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
    throw new VaultError('Invalid vault IV or authentication tag length');
  }

  const env = getEnv();
  const candidateKeys: Buffer[] = [];

  if (version === CURRENT_KEY_VERSION) {
    candidateKeys.push(Buffer.from(env.TOKEN_ENC_KEY, 'base64'));
    if (env.TOKEN_ENC_KEY_PREVIOUS) {
      candidateKeys.push(Buffer.from(env.TOKEN_ENC_KEY_PREVIOUS, 'base64'));
    }
  } else if (env.TOKEN_ENC_KEY_PREVIOUS && version === CURRENT_KEY_VERSION - 1) {
    candidateKeys.push(Buffer.from(env.TOKEN_ENC_KEY_PREVIOUS, 'base64'));
  } else {
    throw new VaultError(`Unknown vault key version: v${version}`);
  }

  for (const key of candidateKeys) {
    try {
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
      decipher.setAAD(Buffer.from(aad, 'utf8'));
      decipher.setAuthTag(tag);
      const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
      return plain.toString('utf8');
    } catch {
      // Try next candidate key if rotating
    }
  }

  throw new VaultError('Failed to decrypt vault ciphertext (tampered data or wrong AAD)');
}

/**
 * Inspects the key version embedded in a vault ciphertext.
 */
export function getCiphertextKeyVersion(ciphertext: string): number {
  const match = CIPHERTEXT_FORMAT.exec(ciphertext);
  if (!match || !match[1]) {
    throw new VaultError('Malformed vault ciphertext');
  }
  return Number.parseInt(match[1], 10);
}
