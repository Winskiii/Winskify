/**
 * Key-rotation utility: re-encrypts all `spotify_credentials` rows from TOKEN_ENC_KEY_PREVIOUS
 * (or current key) to the active TOKEN_ENC_KEY and CURRENT_KEY_VERSION.
 *
 * Usage:
 *   TOKEN_ENC_KEY=<new> TOKEN_ENC_KEY_PREVIOUS=<old> SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     tsx scripts/reencrypt-tokens.ts
 */
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const TARGET_KEY_VERSION = Number.parseInt(process.env.TARGET_KEY_VERSION ?? '1', 10);
const CIPHERTEXT_FORMAT = /^v([0-9]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/;

function decodeKey(b64: string, name: string): Buffer {
  const buf = Buffer.from(b64, 'base64');
  if (buf.length !== 32) {
    throw new Error(`${name} must decode to exactly 32 bytes`);
  }
  return buf;
}

function decryptWithCandidates(ciphertext: string, aad: string, keys: Buffer[]): string {
  const match = CIPHERTEXT_FORMAT.exec(ciphertext);
  if (!match || !match[2] || !match[3] || !match[4]) {
    throw new Error('Malformed ciphertext');
  }
  const iv = Buffer.from(match[2], 'base64url');
  const tag = Buffer.from(match[3], 'base64url');
  const ct = Buffer.from(match[4], 'base64url');

  for (const key of keys) {
    try {
      const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
      decipher.setAAD(Buffer.from(aad, 'utf8'));
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
    } catch {
      // try next key
    }
  }
  throw new Error('Failed to decrypt with any configured key');
}

function encryptWithKey(plaintext: string, aad: string, key: Buffer, version: number): string {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [`v${version}`, iv.toString('base64url'), tag.toString('base64url'), ct.toString('base64url')].join('.');
}

async function run(): Promise<void> {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const newKeyB64 = process.env.TOKEN_ENC_KEY;
  const prevKeyB64 = process.env.TOKEN_ENC_KEY_PREVIOUS;

  if (!supabaseUrl || !serviceKey || !newKeyB64) {
    console.error('Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or TOKEN_ENC_KEY.');
    process.exit(1);
  }

  const newKey = decodeKey(newKeyB64, 'TOKEN_ENC_KEY');
  const candidateKeys = prevKeyB64 ? [decodeKey(prevKeyB64, 'TOKEN_ENC_KEY_PREVIOUS'), newKey] : [newKey];

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: rows, error } = await db
    .from('spotify_credentials')
    .select('user_id, access_token_enc, refresh_token_enc, key_version');

  if (error) {
    throw new Error(`Failed to fetch credentials: ${error.message}`);
  }

  let rotated = 0;
  for (const row of rows ?? []) {
    const r = row as {
      user_id: string;
      access_token_enc: string;
      refresh_token_enc: string;
      key_version: number;
    };

    const accessPlain = decryptWithCandidates(r.access_token_enc, r.user_id, candidateKeys);
    const refreshPlain = decryptWithCandidates(r.refresh_token_enc, r.user_id, candidateKeys);

    const nextAccessEnc = encryptWithKey(accessPlain, r.user_id, newKey, TARGET_KEY_VERSION);
    const nextRefreshEnc = encryptWithKey(refreshPlain, r.user_id, newKey, TARGET_KEY_VERSION);

    const { error: updateErr } = await db
      .from('spotify_credentials')
      .update({
        access_token_enc: nextAccessEnc,
        refresh_token_enc: nextRefreshEnc,
        key_version: TARGET_KEY_VERSION,
      })
      .eq('user_id', r.user_id);

    if (updateErr) {
      throw new Error(`Failed updating credentials for user ${r.user_id}: ${updateErr.message}`);
    }
    rotated += 1;
  }

  console.info(`Re-encrypted ${rotated} credential record(s) to key_version=${TARGET_KEY_VERSION}.`);
}

run().catch((err) => {
  console.error('Re-encryption failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
