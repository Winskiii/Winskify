import 'server-only';
import crypto from 'node:crypto';
import { encryptSecret, decryptSecret } from '@/lib/crypto/vault';
import { getDbClient, toPgBytea } from '@/lib/db/client';
import { isSafeInternalPath } from '@/lib/security';

export function hashOAuthState(state: string): Buffer {
  return crypto.createHash('sha256').update(state, 'utf8').digest();
}

export async function createOAuthState(
  state: string,
  codeVerifier: string,
  nextPath: string
): Promise<void> {
  const db = getDbClient();
  const stateHash = hashOAuthState(state);
  const safeNext = isSafeInternalPath(nextPath) ? nextPath : '/dashboard';
  // Bind verifier encryption to the hex state hash
  const codeVerifierEnc = encryptSecret(codeVerifier, stateHash.toString('hex'));

  const { error } = await db.from('oauth_states').insert({
    state_hash: toPgBytea(stateHash),
    code_verifier_enc: codeVerifierEnc,
    next_path: safeNext,
  });

  if (error) {
    throw new Error(`Failed to store OAuth state: ${error.message}`);
  }
}

export interface ConsumedOAuthState {
  codeVerifier: string;
  nextPath: string;
}

export async function consumeOAuthState(state: string): Promise<ConsumedOAuthState | null> {
  const db = getDbClient();
  const stateHash = hashOAuthState(state);

  const { data, error } = await db.rpc('consume_oauth_state', {
    p_state_hash: toPgBytea(stateHash),
  });

  if (error) {
    throw new Error(`Failed to consume OAuth state: ${error.message}`);
  }

  const rows = Array.isArray(data)
    ? (data as Array<{ code_verifier_enc: string; next_path: string }>)
    : [];
  const row = rows[0];
  if (!row) {
    return null;
  }

  const codeVerifier = decryptSecret(row.code_verifier_enc, stateHash.toString('hex'));
  const nextPath = isSafeInternalPath(row.next_path) ? row.next_path : '/dashboard';

  return { codeVerifier, nextPath };
}
