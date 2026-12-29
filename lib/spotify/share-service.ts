import 'server-only';
import crypto from 'node:crypto';
import { Redis } from '@upstash/redis';
import { getEnabledPublicShareByToken, SHARE_TOKEN_REGEX } from '@/lib/db/shares';
import { getUser } from '@/lib/db/users';
import { getEnv } from '@/lib/env';
import { log } from '@/lib/log';
import { getPlaybackState } from '@/lib/spotify/endpoints/player';
import { getUserPlaylists } from '@/lib/spotify/endpoints/playlists';
import { getRecentlyPlayed } from '@/lib/spotify/endpoints/recent';
import { getTopArtists, getTopTracks } from '@/lib/spotify/endpoints/top';
import type {
  ArtistDto,
  PlaylistSummaryDto,
  PublicShareDisplayDto,
  RecentPlayDto,
  TimeRange,
  TrackDto,
} from '@/lib/types/spotify-dto';

const TTL_NOW_PLAYING_SECONDS = 20;
const TTL_RECENT_SECONDS = 60;
const TTL_CATALOG_SECONDS = 300;

interface MemoryCacheEntry {
  value: unknown;
  expiresAtMs: number;
}

const memoryShareCache = new Map<string, MemoryCacheEntry>();
let cachedShareRedis: Redis | null = null;

function getShareRedis(): Redis | null {
  const env = getEnv();
  if (env.NODE_ENV === 'test') {
    return null;
  }
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    return null;
  }
  if (!cachedShareRedis) {
    cachedShareRedis = new Redis({
      url: env.UPSTASH_REDIS_REST_URL,
      token: env.UPSTASH_REDIS_REST_TOKEN,
    });
  }
  return cachedShareRedis;
}

function hashShareToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex').slice(0, 32);
}

function buildCacheKey(token: string, suffix: string): string {
  return `share_cache:${hashShareToken(token)}:${suffix}`;
}

async function getCached<T>(key: string): Promise<T | undefined> {
  const redis = getShareRedis();
  if (redis) {
    try {
      const val = await redis.get<T>(key);
      if (val !== null && val !== undefined) {
        return val;
      }
      return undefined;
    } catch {
      // Fall back gracefully if cache read fails
      return undefined;
    }
  }

  const entry = memoryShareCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAtMs <= Date.now()) {
    memoryShareCache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

async function setCached<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
  const redis = getShareRedis();
  if (redis) {
    try {
      await redis.set(key, value, { ex: ttlSeconds });
      return;
    } catch {
      return;
    }
  }

  memoryShareCache.set(key, {
    value,
    expiresAtMs: Date.now() + ttlSeconds * 1000,
  });
}

export function clearShareCacheForTest(): void {
  memoryShareCache.clear();
}

/**
 * Strips all PII and private playback details (device name, volume, controls, context)
 * from playback state for public display.
 */
async function fetchSanitizedNowPlaying(
  userId: string,
  token: string
): Promise<PublicShareDisplayDto['nowPlaying']> {
  const cacheKey = buildCacheKey(token, 'now-playing');
  const cached = await getCached<{ data: PublicShareDisplayDto['nowPlaying'] }>(cacheKey);
  if (cached) {
    return cached.data;
  }

  const state = await getPlaybackState(userId);
  const sanitized: PublicShareDisplayDto['nowPlaying'] =
    state && state.item && state.itemType
      ? {
          isPlaying: state.isPlaying,
          progressMs: state.progressMs,
          item: state.item,
          itemType: state.itemType,
        }
      : null;

  await setCached(cacheKey, { data: sanitized }, TTL_NOW_PLAYING_SECONDS);
  return sanitized;
}

async function fetchSanitizedRecent(
  userId: string,
  token: string
): Promise<RecentPlayDto[]> {
  const cacheKey = buildCacheKey(token, 'recent');
  const cached = await getCached<RecentPlayDto[]>(cacheKey);
  if (cached) return cached;

  const page = await getRecentlyPlayed(userId, { limit: 20 });
  // Strip playback context from recent plays to avoid leaking private playlist contexts
  const sanitized: RecentPlayDto[] = page.items.map((item) => ({
    playedAt: item.playedAt,
    track: item.track,
    context: null,
  }));

  await setCached(cacheKey, sanitized, TTL_RECENT_SECONDS);
  return sanitized;
}

async function fetchSanitizedPublicPlaylists(
  userId: string,
  token: string
): Promise<PlaylistSummaryDto[]> {
  const cacheKey = buildCacheKey(token, 'playlists');
  const cached = await getCached<PlaylistSummaryDto[]>(cacheKey);
  if (cached) return cached;

  const page = await getUserPlaylists(userId, { limit: 50, offset: 0 });
  // Strictly allow ONLY explicitly public, non-collaborative playlists
  const publicOnly = page.items.filter(
    (playlist) => playlist.isPublic === true && !playlist.collaborative
  );

  await setCached(cacheKey, publicOnly, TTL_CATALOG_SECONDS);
  return publicOnly;
}

async function fetchSanitizedTopItems(
  userId: string,
  token: string,
  type: 'tracks' | 'artists',
  range: TimeRange
): Promise<TrackDto[] | ArtistDto[]> {
  const cacheKey = buildCacheKey(token, `top:${type}:${range}`);
  const cached = await getCached<TrackDto[] | ArtistDto[]>(cacheKey);
  if (cached) return cached;

  if (type === 'tracks') {
    const res = await getTopTracks(userId, {
      range,
      limit: 20,
      offset: 0,
      includeDeltas: false,
    });
    await setCached(cacheKey, res.items, TTL_CATALOG_SECONDS);
    return res.items;
  }

  const res = await getTopArtists(userId, {
    range,
    limit: 20,
    offset: 0,
    includeDeltas: false,
  });
  await setCached(cacheKey, res.items, TTL_CATALOG_SECONDS);
  return res.items;
}

/**
 * Returns the full public share display payload for `/share/[token]`.
 * Returns `null` if the token is invalid, not found, or disabled.
 * Strictly strips all PII: no email, no country, no device name, no private/collaborative playlists, no controls.
 */
export async function getPublicShareDisplay(
  token: string
): Promise<PublicShareDisplayDto | null> {
  if (!SHARE_TOKEN_REGEX.test(token)) {
    return null;
  }

  const share = await getEnabledPublicShareByToken(token);
  if (!share) {
    return null;
  }

  const owner = await getUser(share.user_id);
  if (!owner) {
    return null;
  }

  // Keyed by share.updated_at so toggling any section or editing headline invalidates immediately.
  const summaryCacheKey = buildCacheKey(token, `summary:${share.updated_at}`);
  const cachedSummary = await getCached<PublicShareDisplayDto>(summaryCacheKey);
  if (cachedSummary) {
    // Refresh now-playing at its shorter 20s TTL if enabled
    if (share.show_now_playing) {
      try {
        const nowPlaying = await fetchSanitizedNowPlaying(share.user_id, token);
        return { ...cachedSummary, nowPlaying };
      } catch (err) {
        log.warn('share_now_playing_refresh_failed', {
          error: err instanceof Error ? err.message : 'unknown',
        });
      }
    }
    return cachedSummary;
  }

  const [nowPlayingRes, recentRes, topTracksRes, topArtistsRes, playlistsRes] =
    await Promise.allSettled([
      share.show_now_playing
        ? fetchSanitizedNowPlaying(share.user_id, token)
        : Promise.resolve(null),
      share.show_recent
        ? fetchSanitizedRecent(share.user_id, token)
        : Promise.resolve<RecentPlayDto[]>([]),
      share.show_top_tracks
        ? (fetchSanitizedTopItems(
            share.user_id,
            token,
            'tracks',
            share.default_time_range
          ) as Promise<TrackDto[]>)
        : Promise.resolve<TrackDto[]>([]),
      share.show_top_artists
        ? (fetchSanitizedTopItems(
            share.user_id,
            token,
            'artists',
            share.default_time_range
          ) as Promise<ArtistDto[]>)
        : Promise.resolve<ArtistDto[]>([]),
      share.show_playlists
        ? fetchSanitizedPublicPlaylists(share.user_id, token)
        : Promise.resolve<PlaylistSummaryDto[]>([]),
    ]);

  const payload: PublicShareDisplayDto = {
    ownerDisplayName: owner.display_name || 'spotify listener',
    ownerAvatarUrl: owner.avatar_url,
    headline: share.headline,
    defaultTimeRange: share.default_time_range,
    generatedAt: new Date().toISOString(),
    sections: {
      nowPlaying: share.show_now_playing,
      recent: share.show_recent,
      topTracks: share.show_top_tracks,
      topArtists: share.show_top_artists,
      playlists: share.show_playlists,
    },
    nowPlaying: nowPlayingRes.status === 'fulfilled' ? nowPlayingRes.value : null,
    recent: recentRes.status === 'fulfilled' ? recentRes.value : [],
    topTracks: topTracksRes.status === 'fulfilled' ? topTracksRes.value : [],
    topArtists: topArtistsRes.status === 'fulfilled' ? topArtistsRes.value : [],
    playlists: playlistsRes.status === 'fulfilled' ? playlistsRes.value : [],
  };

  await setCached(summaryCacheKey, payload, TTL_CATALOG_SECONDS);
  return payload;
}

export async function getPublicShareNowPlaying(
  token: string
): Promise<{ enabled: boolean; nowPlaying: PublicShareDisplayDto['nowPlaying'] } | null> {
  if (!SHARE_TOKEN_REGEX.test(token)) {
    return null;
  }

  const share = await getEnabledPublicShareByToken(token);
  if (!share) {
    return null;
  }

  if (!share.show_now_playing) {
    return { enabled: false, nowPlaying: null };
  }

  const nowPlaying = await fetchSanitizedNowPlaying(share.user_id, token);
  return { enabled: true, nowPlaying };
}

export async function getPublicShareTop(
  token: string,
  type: 'tracks' | 'artists',
  range: TimeRange
): Promise<{ items: TrackDto[] | ArtistDto[]; range: TimeRange } | null> {
  if (!SHARE_TOKEN_REGEX.test(token)) {
    return null;
  }

  const share = await getEnabledPublicShareByToken(token);
  if (!share) {
    return null;
  }

  const sectionAllowed = type === 'tracks' ? share.show_top_tracks : share.show_top_artists;
  if (!sectionAllowed) {
    return { items: [], range };
  }

  const items = await fetchSanitizedTopItems(share.user_id, token, type, range);
  return { items, range };
}
