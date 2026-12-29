import 'server-only';
import type { z } from 'zod';
import { getAccessToken } from '@/lib/auth/tokens';
import { log } from '@/lib/log';
import {
  getSpotifyRetryAfterRemaining,
  setSpotifyRetryAfter,
} from '@/lib/rate-limit';
import {
  isPremiumRequiredError,
  markForbiddenIfTierError,
} from '@/lib/spotify/capabilities';
import { SpotifyApiError } from '@/lib/spotify/errors';
import type { CapabilityName } from '@/lib/types/spotify-dto';

const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';
const PATH_GUARD_REGEX = /^\/[a-zA-Z0-9/_\-]+$/;
const FETCH_TIMEOUT_MS = 8_000;
const INLINE_RETRY_AFTER_MAX_SECONDS = 5;
const READ_CACHE_TTL_MS = 25_000;
const READ_CACHE_MAX_ENTRIES = 200;

interface ReadCacheEntry {
  value: unknown;
  expiresAtMs: number;
  userId: string;
}

const spotifyReadCache = new Map<string, ReadCacheEntry>();

function isReadCacheEligible(method: SpotifyHttpMethod, path: string, isPlayerEndpoint: boolean): boolean {
  if (process.env.NODE_ENV === 'test') return false;
  if (method !== 'GET') return false;
  if (isPlayerEndpoint || path.startsWith('/me/player')) return false;
  return true;
}

export function invalidateSpotifyReadCacheForUser(userId: string): void {
  for (const [key, entry] of spotifyReadCache.entries()) {
    if (entry.userId === userId) {
      spotifyReadCache.delete(key);
    }
  }
}

function setReadCache(key: string, userId: string, value: unknown): void {
  if (spotifyReadCache.size >= READ_CACHE_MAX_ENTRIES) {
    const oldestKey = spotifyReadCache.keys().next().value;
    if (oldestKey) spotifyReadCache.delete(oldestKey);
  }
  spotifyReadCache.set(key, {
    value,
    userId,
    expiresAtMs: Date.now() + READ_CACHE_TTL_MS,
  });
}

export type SpotifyHttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface SpotifyFetchOptions<T> {
  method?: SpotifyHttpMethod;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  rawBody?: string;
  contentType?: string;
  schema?: z.ZodType<T>;
  capability?: CapabilityName;
  isPlayerEndpoint?: boolean;
  /** Override sleep function in tests for 429 inline retry. */
  sleepMs?: (ms: number) => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterSeconds(headerValue: string | null): number {
  if (!headerValue) return 5;
  const parsed = Number.parseInt(headerValue, 10);
  if (Number.isFinite(parsed) && parsed > 0) {
    return parsed;
  }
  const dateMs = Date.parse(headerValue);
  if (!Number.isNaN(dateMs)) {
    const diff = Math.ceil((dateMs - Date.now()) / 1000);
    if (diff > 0) return diff;
  }
  return 5;
}

function buildSpotifyUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined>
): string {
  if (!PATH_GUARD_REGEX.test(path) || path.includes('..')) {
    throw new SpotifyApiError('validation', 400, 'Invalid Spotify API path');
  }

  const url = new URL(`${SPOTIFY_API_BASE}${path}`);
  if (url.origin !== 'https://api.spotify.com') {
    throw new SpotifyApiError('validation', 400, 'Disallowed Spotify API host');
  }

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return url.toString();
}

/**
 * Hardened server-only Spotify Web API client (TRD §5, Security Bible SB-4).
 * - Hardcoded host `https://api.spotify.com/v1` + strict path regex guard
 * - Always `cache: 'no-store'` + 8s AbortSignal timeout
 * - Redis `ra:{uid}` 429 gate checked before calling
 * - 401 -> force-refresh access token & retry ONCE
 * - 429 -> if Retry-After <= 5s sleep & retry ONCE; else record `ra:{uid}` & throw `rate_limited`
 * - 403 -> distinguishes PREMIUM_REQUIRED vs tier restriction (`markForbiddenIfTierError`)
 * - 404 on player -> `no_active_device`
 * - 204 -> `null`
 */
export async function spotifyFetch<T>(
  userId: string,
  path: string,
  opts: SpotifyFetchOptions<T> = {}
): Promise<T> {
  const {
    method = 'GET',
    query,
    body,
    rawBody,
    contentType,
    schema,
    capability,
    isPlayerEndpoint = path.startsWith('/me/player'),
    sleepMs = defaultSleep,
  } = opts;

  const url = buildSpotifyUrl(path, query);
  const canUseReadCache = isReadCacheEligible(method, path, isPlayerEndpoint);
  const readCacheKey = `${userId}:${url}`;

  if (canUseReadCache) {
    const cached = spotifyReadCache.get(readCacheKey);
    if (cached && cached.expiresAtMs > Date.now()) {
      return cached.value as T;
    }
    if (cached) spotifyReadCache.delete(readCacheKey);
  } else if (method !== 'GET') {
    invalidateSpotifyReadCacheForUser(userId);
  }

  // Check per-user 429 Retry-After gate and fetch access token in parallel
  const [gatedSeconds, tokenResult] = await Promise.all([
    getSpotifyRetryAfterRemaining(userId),
    getAccessToken(userId),
  ]);
  if (gatedSeconds > 0) {
    throw new SpotifyApiError('rate_limited', 429, 'Spotify rate limit active', {
      retryAfterSeconds: gatedSeconds,
    });
  }

  let { accessToken } = tokenResult;
  let retriedAuth = false;
  let retriedRateLimit = false;

  for (;;) {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    };

    let requestBody: string | undefined;
    if (rawBody !== undefined) {
      requestBody = rawBody;
      headers['Content-Type'] = contentType ?? 'text/plain';
    } else if (body !== undefined) {
      requestBody = JSON.stringify(body);
      headers['Content-Type'] = contentType ?? 'application/json';
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: requestBody,
        cache: 'no-store',
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
    } catch (err) {
      log.error('spotify_fetch_network_error', {
        path,
        method,
        error: err instanceof Error ? err.message : 'unknown',
      });
      throw new SpotifyApiError('upstream', 502, 'Spotify did not respond', {
        cause: err,
      });
    }

    // 204 No Content
    if (response.status === 204) {
      return null as T;
    }

    // 401 Unauthorized -> force-refresh once and retry
    if (response.status === 401) {
      if (!retriedAuth) {
        retriedAuth = true;
        const refreshed = await getAccessToken(userId, { forceRefresh: true });
        accessToken = refreshed.accessToken;
        continue;
      }
      log.warn('spotify_fetch_401_after_refresh', { path, method, userId });
      throw new SpotifyApiError('reauth_required', 401, 'Reconnect Spotify to continue');
    }

    // 429 Too Many Requests -> inline sleep & retry once if <= 5s, else gate in Redis
    if (response.status === 429) {
      const retryAfterSeconds = parseRetryAfterSeconds(response.headers.get('retry-after'));
      if (retryAfterSeconds <= INLINE_RETRY_AFTER_MAX_SECONDS && !retriedRateLimit) {
        retriedRateLimit = true;
        await sleepMs(retryAfterSeconds * 1000);
        continue;
      }
      await setSpotifyRetryAfter(userId, retryAfterSeconds);
      log.warn('spotify_fetch_rate_limited', {
        path,
        method,
        userId,
        retryAfterSeconds,
      });
      throw new SpotifyApiError('rate_limited', 429, 'Spotify rate limit reached', {
        retryAfterSeconds,
      });
    }

    // Non-2xx error responses
    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      log.warn('spotify_fetch_http_error', {
        path,
        method,
        status: response.status,
        bodyPreview: errorText.slice(0, 300),
      });

      if (response.status === 403) {
        if (isPremiumRequiredError(errorText)) {
          throw new SpotifyApiError(
            'premium_required',
            403,
            'Playback control requires Spotify Premium'
          );
        }
        const isTierError = await markForbiddenIfTierError(capability, 403, errorText);
        if (isTierError) {
          throw new SpotifyApiError(
            'forbidden_tier',
            403,
            'Unavailable on this Spotify API tier'
          );
        }
        throw new SpotifyApiError('forbidden', 403, 'Spotify denied this request');
      }

      if (response.status === 404) {
        if (isPlayerEndpoint) {
          throw new SpotifyApiError('no_active_device', 404, 'No active playback device');
        }
        throw new SpotifyApiError('not_found', 404, 'Spotify resource not found');
      }

      if (response.status === 400) {
        throw new SpotifyApiError('validation', 400, 'Invalid request');
      }

      if (response.status === 409) {
        throw new SpotifyApiError('conflict', 409, 'Resource conflict');
      }

      if (response.status === 413) {
        throw new SpotifyApiError('payload_too_large', 413, 'Payload too large');
      }

      throw new SpotifyApiError('upstream', 502, 'Spotify returned an error');
    }

    // 2xx success
    const rawText = await response.text();
    if (!rawText) {
      return null as T;
    }

    let json: unknown;
    try {
      json = JSON.parse(rawText);
    } catch {
      if (!schema) {
        return rawText as unknown as T;
      }
      log.error('spotify_fetch_invalid_json', { path, method });
      throw new SpotifyApiError('upstream', 502, 'Invalid response from Spotify');
    }

    if (!schema) {
      if (canUseReadCache) setReadCache(readCacheKey, userId, json);
      return json as T;
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      log.error('spotify_fetch_schema_mismatch', {
        path,
        method,
        issues: parsed.error.issues.slice(0, 5),
      });
      throw new SpotifyApiError('upstream', 502, 'Unexpected response from Spotify');
    }

    if (canUseReadCache) {
      setReadCache(readCacheKey, userId, parsed.data);
    }
    return parsed.data;
  }
}
