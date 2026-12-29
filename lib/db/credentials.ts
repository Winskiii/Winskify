import 'server-only';
import { CURRENT_KEY_VERSION, encryptSecret } from '@/lib/crypto/vault';
import { getDbClient } from '@/lib/db/client';
import type { SpotifyCredentials } from '@/lib/db/types';

export interface SaveCredentialsInput {
  accessToken: string;
  expiresInSeconds: number;
  refreshToken: string;
  grantedScopes: string[];
  isInitialAuthorization: boolean;
}

const CREDENTIAL_COLUMNS =
  'user_id, access_token_enc, access_token_expires_at, refresh_token_enc, refresh_token_issued_at, granted_scopes, key_version, refresh_lock_until, updated_at';

const CREDENTIALS_CACHE_TTL_MS = 45_000;
const credentialsCache = new Map<string, { value: SpotifyCredentials; expiresAtMs: number }>();

function isCredCacheEnabled(): boolean {
  return process.env.NODE_ENV !== 'test';
}

export function clearCredentialsCache(userId: string): void {
  credentialsCache.delete(userId);
}

export async function saveCredentials(
  userId: string,
  input: SaveCredentialsInput
): Promise<SpotifyCredentials> {
  const db = getDbClient();
  const now = new Date();
  const accessExpiresAt = new Date(now.getTime() + input.expiresInSeconds * 1000).toISOString();
  const accessTokenEnc = encryptSecret(input.accessToken, userId, CURRENT_KEY_VERSION);
  const refreshTokenEnc = encryptSecret(input.refreshToken, userId, CURRENT_KEY_VERSION);

  const existing = input.isInitialAuthorization ? null : await getCredentials(userId);
  const refreshIssuedAt = input.isInitialAuthorization
    ? now.toISOString()
    : (existing?.refresh_token_issued_at ?? now.toISOString());

  const scopes = input.grantedScopes.slice(0, 40);

  const { data, error } = await db
    .from('spotify_credentials')
    .upsert(
      {
        user_id: userId,
        access_token_enc: accessTokenEnc,
        access_token_expires_at: accessExpiresAt,
        refresh_token_enc: refreshTokenEnc,
        refresh_token_issued_at: refreshIssuedAt,
        granted_scopes: scopes,
        key_version: CURRENT_KEY_VERSION,
        refresh_lock_until: null,
      },
      { onConflict: 'user_id' }
    )
    .select(CREDENTIAL_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(`Failed to save Spotify credentials: ${error?.message ?? 'unknown error'}`);
  }

  const saved = data as SpotifyCredentials;
  if (isCredCacheEnabled()) {
    credentialsCache.set(userId, {
      value: saved,
      expiresAtMs: Date.now() + CREDENTIALS_CACHE_TTL_MS,
    });
  }
  return saved;
}

export async function getCredentials(userId: string): Promise<SpotifyCredentials | null> {
  const now = Date.now();
  if (isCredCacheEnabled()) {
    const cached = credentialsCache.get(userId);
    if (cached && cached.expiresAtMs > now) {
      return cached.value;
    }
    if (cached) credentialsCache.delete(userId);
  }

  const db = getDbClient();
  const { data, error } = await db
    .from('spotify_credentials')
    .select(CREDENTIAL_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read Spotify credentials: ${error.message}`);
  }

  const creds = (data as SpotifyCredentials | null) ?? null;
  if (creds && isCredCacheEnabled()) {
    credentialsCache.set(userId, {
      value: creds,
      expiresAtMs: now + CREDENTIALS_CACHE_TTL_MS,
    });
  }
  return creds;
}

export async function claimRefreshLock(userId: string, ttlSeconds = 15): Promise<boolean> {
  const db = getDbClient();
  const { data, error } = await db.rpc('claim_refresh_lock', {
    p_user_id: userId,
    p_ttl_seconds: ttlSeconds,
  });

  if (error) {
    throw new Error(`Failed to claim refresh lock: ${error.message}`);
  }

  return data === true;
}

export interface UpdateAccessTokenInput {
  accessToken: string;
  expiresInSeconds: number;
  newRefreshToken?: string;
  grantedScopes?: string[];
}

export async function updateAccessToken(
  userId: string,
  input: UpdateAccessTokenInput
): Promise<SpotifyCredentials> {
  const db = getDbClient();
  const accessExpiresAt = new Date(Date.now() + input.expiresInSeconds * 1000).toISOString();

  const patch: Record<string, unknown> = {
    access_token_enc: encryptSecret(input.accessToken, userId, CURRENT_KEY_VERSION),
    access_token_expires_at: accessExpiresAt,
    key_version: CURRENT_KEY_VERSION,
    refresh_lock_until: null,
  };

  if (input.newRefreshToken) {
    patch.refresh_token_enc = encryptSecret(input.newRefreshToken, userId, CURRENT_KEY_VERSION);
  }
  if (input.grantedScopes && input.grantedScopes.length > 0) {
    patch.granted_scopes = input.grantedScopes.slice(0, 40);
  }

  const { data, error } = await db
    .from('spotify_credentials')
    .update(patch)
    .eq('user_id', userId)
    .select(CREDENTIAL_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(`Failed to update access token: ${error?.message ?? 'unknown error'}`);
  }

  const updated = data as SpotifyCredentials;
  if (isCredCacheEnabled()) {
    credentialsCache.set(userId, {
      value: updated,
      expiresAtMs: Date.now() + CREDENTIALS_CACHE_TTL_MS,
    });
  }
  return updated;
}

export async function clearRefreshLock(userId: string): Promise<void> {
  credentialsCache.delete(userId);
  const db = getDbClient();
  const { error } = await db
    .from('spotify_credentials')
    .update({ refresh_lock_until: null })
    .eq('user_id', userId);

  if (error) {
    throw new Error(`Failed to clear refresh lock: ${error.message}`);
  }
}

export async function deleteCredentials(userId: string): Promise<void> {
  credentialsCache.delete(userId);
  const db = getDbClient();
  const { error } = await db.from('spotify_credentials').delete().eq('user_id', userId);
  if (error) {
    throw new Error(`Failed to delete Spotify credentials: ${error.message}`);
  }
}

export async function listAllCredentialsForReencrypt(): Promise<SpotifyCredentials[]> {
  const db = getDbClient();
  const { data, error } = await db.from('spotify_credentials').select(CREDENTIAL_COLUMNS);
  if (error) {
    throw new Error(`Failed to list credentials: ${error.message}`);
  }
  return (data as SpotifyCredentials[]) ?? [];
}
