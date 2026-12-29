import 'server-only';
import { getPreferences } from '@/lib/db/preferences';
import {
  getNearestSnapshot,
  hasSnapshotToday,
  upsertSnapshot,
} from '@/lib/db/snapshots';
import { log } from '@/lib/log';
import { spotifyFetch } from '@/lib/spotify/client';
import { isSpotifyId } from '@/lib/spotify/ids';
import {
  mapArtist,
  mapTrack,
  rawArtistSchema,
  rawPageSchema,
  rawTrackSchema,
} from '@/lib/spotify/schemas';
import type {
  ArtistDto,
  ArtistSummaryDto,
  GenreRankDto,
  PaginatedResponse,
  SnapshotDeltaDto,
  TimeRange,
  TopGenresResponseDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

const topTracksPageSchema = rawPageSchema(rawTrackSchema);
const topArtistsPageSchema = rawPageSchema(rawArtistSchema);

export interface TopQueryOptions {
  range?: TimeRange;
  offset?: number;
  limit?: number;
  includeDeltas?: boolean;
}

export type TopTracksResponse = PaginatedResponse<TrackDto> & {
  deltas?: Record<string, SnapshotDeltaDto>;
};

export type TopArtistsResponse = PaginatedResponse<ArtistDto> & {
  deltas?: Record<string, SnapshotDeltaDto>;
};

function clampLimit(limit: number | undefined, defaultVal = 20): number {
  if (limit === undefined || !Number.isFinite(limit)) return defaultVal;
  return Math.min(Math.max(Math.trunc(limit), 1), 50);
}

function clampOffset(offset: number | undefined): number {
  if (offset === undefined || !Number.isFinite(offset)) return 0;
  return Math.min(Math.max(Math.trunc(offset), 0), 49);
}

async function computeDeltas(
  userId: string,
  itemType: 'track' | 'artist',
  range: TimeRange,
  itemIds: string[],
  offset: number
): Promise<Record<string, SnapshotDeltaDto> | undefined> {
  try {
    const prefs = await getPreferences(userId);
    if (!prefs.snapshots_enabled) {
      return undefined;
    }

    const previous = await getNearestSnapshot(userId, itemType, range, 7);
    if (!previous || previous.items.length === 0) {
      return undefined;
    }

    const prevRankById = new Map<string, number>();
    for (const entry of previous.items) {
      prevRankById.set(entry.id, entry.rank);
    }

    const deltas: Record<string, SnapshotDeltaDto> = {};
    itemIds.forEach((id, index) => {
      if (!id) return;
      const currentRank = offset + index + 1;
      const prevRank = prevRankById.get(id);
      if (prevRank === undefined) {
        deltas[id] = { delta: null, isNew: true };
      } else {
        const diff = prevRank - currentRank;
        deltas[id] = {
          delta: diff === 0 ? null : diff,
          isNew: false,
        };
      }
    });

    return deltas;
  } catch (err) {
    log.warn('snapshot_delta_failed', {
      userId,
      itemType,
      range,
      error: err instanceof Error ? err.message : 'unknown',
    });
    return undefined;
  }
}

export async function getTopTracks(
  userId: string,
  options: TopQueryOptions = {}
): Promise<TopTracksResponse> {
  const range: TimeRange = options.range ?? 'medium_term';
  const limit = clampLimit(options.limit, 20);
  const offset = clampOffset(options.offset);
  const includeDeltas = options.includeDeltas ?? true;

  const raw = await spotifyFetch(userId, '/me/top/tracks', {
    query: { time_range: range, limit, offset },
    schema: topTracksPageSchema,
    capability: 'topItems',
  });

  const items = raw.items
    .filter((t): t is NonNullable<typeof t> => t !== null)
    .map((t) => mapTrack(t));
  const total = raw.total ?? items.length;

  const deltas = includeDeltas
    ? await computeDeltas(
        userId,
        'track',
        range,
        items.map((t) => t.id),
        offset
      )
    : undefined;

  return {
    items,
    total,
    limit: raw.limit ?? limit,
    offset: raw.offset ?? offset,
    hasMore: Boolean(raw.next) || offset + items.length < total,
    ...(deltas ? { deltas } : {}),
  };
}

export async function getTopArtists(
  userId: string,
  options: TopQueryOptions = {}
): Promise<TopArtistsResponse> {
  const range: TimeRange = options.range ?? 'medium_term';
  const limit = clampLimit(options.limit, 20);
  const offset = clampOffset(options.offset);
  const includeDeltas = options.includeDeltas ?? true;

  const raw = await spotifyFetch(userId, '/me/top/artists', {
    query: { time_range: range, limit, offset },
    schema: topArtistsPageSchema,
    capability: 'topItems',
  });

  const items = raw.items
    .filter((a): a is NonNullable<typeof a> => a !== null)
    .map(mapArtist);
  const total = raw.total ?? items.length;

  const deltas = includeDeltas
    ? await computeDeltas(
        userId,
        'artist',
        range,
        items.map((a) => a.id),
        offset
      )
    : undefined;

  return {
    items,
    total,
    limit: raw.limit ?? limit,
    offset: raw.offset ?? offset,
    hasMore: Boolean(raw.next) || offset + items.length < total,
    ...(deltas ? { deltas } : {}),
  };
}

/**
 * Computes weighted top genres from up to 50 top artists for `range`.
 * Higher-ranked artists contribute proportionally more weight (`total - index`).
 */
export async function getTopGenres(
  userId: string,
  options: { range?: TimeRange } = {}
): Promise<TopGenresResponseDto> {
  const range: TimeRange = options.range ?? 'medium_term';
  const artistsRes = await getTopArtists(userId, {
    range,
    limit: 50,
    offset: 0,
    includeDeltas: false,
  });

  const artists = artistsRes.items;
  const totalArtists = artists.length;
  const buckets = new Map<
    string,
    { count: number; weight: number; topArtists: ArtistSummaryDto[] }
  >();

  let totalGenreMentions = 0;
  let totalWeight = 0;

  artists.forEach((artist, index) => {
    const rankWeight = Math.max(1, totalArtists - index);
    const seenForArtist = new Set<string>();

    for (const rawGenre of artist.genres) {
      const normalized = rawGenre.trim().toLowerCase();
      if (!normalized || seenForArtist.has(normalized)) continue;
      seenForArtist.add(normalized);

      totalGenreMentions += 1;
      totalWeight += rankWeight;

      const existing = buckets.get(normalized);
      const summary: ArtistSummaryDto = {
        id: artist.id,
        name: artist.name,
        uri: artist.uri,
        spotifyUrl: artist.spotifyUrl,
      };
      if (existing) {
        existing.count += 1;
        existing.weight += rankWeight;
        if (existing.topArtists.length < 4) {
          existing.topArtists.push(summary);
        }
      } else {
        buckets.set(normalized, {
          count: 1,
          weight: rankWeight,
          topArtists: [summary],
        });
      }
    }
  });

  const items: GenreRankDto[] = Array.from(buckets.entries())
    .sort((a, b) => {
      if (b[1].weight !== a[1].weight) return b[1].weight - a[1].weight;
      if (b[1].count !== a[1].count) return b[1].count - a[1].count;
      return a[0].localeCompare(b[0]);
    })
    .slice(0, 30)
    .map(([genre, entry]) => ({
      genre,
      count: entry.count,
      weight: entry.weight,
      sharePercent:
        totalWeight > 0 ? Math.max(1, Math.round((entry.weight / totalWeight) * 100)) : 0,
      topArtists: entry.topArtists,
    }));

  return {
    items,
    artistSampleSize: totalArtists,
    totalGenreMentions,
  };
}

const ALL_RANGES: readonly TimeRange[] = ['short_term', 'medium_term', 'long_term'];

/**
 * Opt-in daily snapshot capture (stores ONLY base62 IDs + ranks, never Spotify metadata).
 * Runs at most once per UTC day per (item_type, time_range) when `snapshots_enabled = true`.
 */
export async function captureDailySnapshotsIfEnabled(
  userId: string
): Promise<{ captured: number }> {
  const prefs = await getPreferences(userId);
  if (!prefs.snapshots_enabled) {
    return { captured: 0 };
  }

  let captured = 0;

  for (const range of ALL_RANGES) {
    const [hasTracks, hasArtists] = await Promise.all([
      hasSnapshotToday(userId, 'track', range),
      hasSnapshotToday(userId, 'artist', range),
    ]);

    if (!hasTracks) {
      try {
        const res = await getTopTracks(userId, {
          range,
          limit: 50,
          offset: 0,
          includeDeltas: false,
        });
        const entries = res.items
          .map((item, idx) => ({ id: item.id, rank: idx + 1 }))
          .filter((entry) => isSpotifyId(entry.id));
        if (entries.length > 0) {
          await upsertSnapshot(userId, 'track', range, entries);
          captured += 1;
        }
      } catch (err) {
        log.warn('capture_track_snapshot_failed', {
          userId,
          range,
          error: err instanceof Error ? err.message : 'unknown',
        });
      }
    }

    if (!hasArtists) {
      try {
        const res = await getTopArtists(userId, {
          range,
          limit: 50,
          offset: 0,
          includeDeltas: false,
        });
        const entries = res.items
          .map((item, idx) => ({ id: item.id, rank: idx + 1 }))
          .filter((entry) => isSpotifyId(entry.id));
        if (entries.length > 0) {
          await upsertSnapshot(userId, 'artist', range, entries);
          captured += 1;
        }
      } catch (err) {
        log.warn('capture_artist_snapshot_failed', {
          userId,
          range,
          error: err instanceof Error ? err.message : 'unknown',
        });
      }
    }
  }

  return { captured };
}
