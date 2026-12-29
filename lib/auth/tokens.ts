import 'server-only';
import { decryptSecret, VaultError } from '@/lib/crypto/vault';
import { audit } from '@/lib/db/audit';
import {
  claimRefreshLock,
  clearCredentialsCache,
  clearRefreshLock,
  deleteCredentials,
  getCredentials,
  updateAccessToken,
} from '@/lib/db/credentials';
import { revokeAll } from '@/lib/db/sessions';
import { InvalidGrantError, refreshSpotifyAccessToken } from '@/lib/auth/oauth';
import { log } from '@/lib/log';

const EXPIRY_BUFFER_MS = 60_000;
const REFRESH_LOCK_TTL_SECONDS = 15;
const MAX_WAIT_ATTEMPTS = 10;
const DEFAULT_WAIT_MS = 300;
const REFRESH_LIFETIME_DAYS = 180;
const REFRESH_WARN_DAYS = 7;

export class ReauthRequiredError extends Error {
  readonly code = 'reauth_required' as const;
  constructor(message = 'Spotify re-authorization required') {
    super(message);
    this.name = 'ReauthRequiredError';
  }
}

export interface AccessTokenResult {
  accessToken: string;
  expiresAt: string;
}

export interface GetAccessTokenOptions {
  forceRefresh?: boolean;
  /** Override wait interval between lock retries (for unit testing). */
  waitMs?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTokenStillFresh(expiresAtIso: string, nowMs = Date.now()): boolean {
  return Date.parse(expiresAtIso) - EXPIRY_BUFFER_MS > nowMs;
}

/**
 * Returns a valid decrypted Spotify access token for `userId`.
 * Performs DB-backed single-flight refresh when expired (TRD §4.3), rotates refresh_token
 * if Spotify issues a new one, and revokes sessions + throws ReauthRequiredError on invalid_grant.
 */
export async function getAccessToken(
  userId: string,
  options: GetAccessTokenOptions = {}
): Promise<AccessTokenResult> {
  const { forceRefresh = false, waitMs = DEFAULT_WAIT_MS } = options;

  if (forceRefresh) {
    clearCredentialsCache(userId);
  }
  const creds = await getCredentials(userId);
  if (!creds) {
    throw new ReauthRequiredError('No Spotify credentials stored');
  }

  if (!forceRefresh && isTokenStillFresh(creds.access_token_expires_at)) {
    try {
      return {
        accessToken: decryptSecret(creds.access_token_enc, userId),
        expiresAt: creds.access_token_expires_at,
      };
    } catch (err) {
      if (err instanceof VaultError) {
        log.warn('spotify_token_vault_key_mismatch', { userId });
        await Promise.allSettled([
          deleteCredentials(userId),
          revokeAll(userId),
          audit('reauth_required', { userId, metadata: { reason: 'vault_key_mismatch' } }),
        ]);
        throw new ReauthRequiredError('Encryption key rotated — reconnect Spotify');
      }
      throw err;
    }
  }

  // Attempt single-flight refresh lock
  const gotLock = await claimRefreshLock(userId, REFRESH_LOCK_TTL_SECONDS);
  if (gotLock) {
    let lockCleared = false;
    try {
      const refreshToken = decryptSecret(creds.refresh_token_enc, userId);
      const refreshed = await refreshSpotifyAccessToken(refreshToken);
      const grantedScopes = refreshed.scope
        ? refreshed.scope.split(/\s+/).filter(Boolean)
        : undefined;

      const updated = await updateAccessToken(userId, {
        accessToken: refreshed.access_token,
        expiresInSeconds: refreshed.expires_in,
        newRefreshToken: refreshed.refresh_token,
        grantedScopes,
      });
      lockCleared = true;

      return {
        accessToken: refreshed.access_token,
        expiresAt: updated.access_token_expires_at,
      };
    } catch (err) {
      if (err instanceof InvalidGrantError || err instanceof VaultError) {
        const reason = err instanceof VaultError ? 'vault_key_mismatch' : 'invalid_grant';
        await Promise.allSettled([
          deleteCredentials(userId),
          revokeAll(userId),
          audit('token_refresh_failed', { userId, metadata: { reason } }),
          audit('reauth_required', { userId, metadata: { reason } }),
        ]);
        lockCleared = true;
        throw new ReauthRequiredError('Spotify refresh token expired or key rotated');
      }

      log.error('spotify_token_refresh_error', {
        userId,
        error: err instanceof Error ? err.message : 'unknown',
      });
      throw err;
    } finally {
      if (!lockCleared) {
        await clearRefreshLock(userId).catch(() => undefined);
      }
    }
  }

  // Another worker holds the refresh lock — wait and re-read up to 10 tries
  for (let attempt = 0; attempt < MAX_WAIT_ATTEMPTS; attempt += 1) {
    await sleep(waitMs);
    clearCredentialsCache(userId);
    const latest = await getCredentials(userId);
    if (!latest) {
      throw new ReauthRequiredError('Spotify credentials were cleared during refresh');
    }
    if (isTokenStillFresh(latest.access_token_expires_at)) {
      return {
        accessToken: decryptSecret(latest.access_token_enc, userId),
        expiresAt: latest.access_token_expires_at,
      };
    }
  }

  throw new Error('Timed out waiting for single-flight Spotify token refresh');
}

export function getRefreshTokenExpiryInfo(refreshTokenIssuedAt: string | null): {
  expiresAt: string | null;
  expiringSoon: boolean;
} {
  if (!refreshTokenIssuedAt) {
    return { expiresAt: null, expiringSoon: false };
  }
  const issuedMs = Date.parse(refreshTokenIssuedAt);
  if (Number.isNaN(issuedMs)) {
    return { expiresAt: null, expiringSoon: false };
  }
  const expiresMs = issuedMs + REFRESH_LIFETIME_DAYS * 86_400_000;
  const warnThresholdMs = expiresMs - REFRESH_WARN_DAYS * 86_400_000;
  return {
    expiresAt: new Date(expiresMs).toISOString(),
    expiringSoon: Date.now() >= warnThresholdMs,
  };
}
