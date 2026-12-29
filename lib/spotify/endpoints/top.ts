import 'server-only';
import { getPreferences } from '@/lib/db/preferences';
import {
  getNearestSnapshot,
  hasSnapshotToday,
  upsertSnapshot,
} from '@/lib/db/snapshots';
import { enrichArtistGenresViaItunes } from '@/lib/enrichment/genres';
import { classifyGenreMood, formatGenreLabel } from '@/lib/enrichment/moods';
import { log } from '@/lib/log';
import { spotifyFetch } from '@/lib/spotify/client';
import { getRecentlyPlayed } from '@/lib/spotify/endpoints/recent';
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
  DecadeCountDto,
  EnrichedRecentPlayDto,
  GenreRankDto,
  ListeningInsightsDto,
  PaginatedResponse,
  ReplayTrackDto,
  SnapshotDeltaDto,
  TimeRange,
  TopAlbumInsightDto,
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
 * Uses Spotify's `artist.genres` first; when Spotify's 2026 Personal tier omits genres,
 * automatically enriches via Apple's iTunes Music catalog (cached 7 days).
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
  const hasSpotifyGenres = artists.some((a) => a.genres.length > 0);

  let source: TopGenresResponseDto['source'] = 'none';
  let enrichedByName = new Map<string, string[]>();

  if (hasSpotifyGenres) {
    source = 'spotify';
  } else if (artists.length > 0) {
    enrichedByName = await enrichArtistGenresViaItunes(artists.map((a) => a.name));
    if (enrichedByName.size > 0) {
      source = 'itunes';
    }
  }

  const buckets = new Map<
    string,
    { count: number; weight: number; topArtists: ArtistSummaryDto[] }
  >();

  let totalGenreMentions = 0;
  let totalWeight = 0;

  artists.forEach((artist, index) => {
    const rankWeight = Math.max(1, totalArtists - index);
    const seenForArtist = new Set<string>();
    const artistGenres =
      artist.genres.length > 0
        ? artist.genres
        : (enrichedByName.get(artist.name.trim().toLowerCase()) ?? []);

    for (const rawGenre of artistGenres) {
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
    source: items.length > 0 ? source : 'none',
  };
}

function parseReleaseYear(releaseDate: string | undefined): number | null {
  if (!releaseDate) return null;
  const match = /^(\d{4})/.exec(releaseDate);
  if (!match?.[1]) return null;
  const yr = Number.parseInt(match[1], 10);
  if (!Number.isFinite(yr) || yr < 1900 || yr > 2100) return null;
  return yr;
}

/**
 * Computes rich listening analytics purely from available 2026 Spotify endpoints:
 * Top 50 tracks + last 50 recently played tracks.
 */
export async function getListeningInsights(
  userId: string,
  options: { range?: TimeRange } = {}
): Promise<ListeningInsightsDto> {
  const range: TimeRange = options.range ?? 'medium_term';

  const [tracksSettled, recentSettled, genresSettled] = await Promise.allSettled([
    getTopTracks(userId, { range, limit: 50, offset: 0, includeDeltas: false }),
    getRecentlyPlayed(userId, { limit: 50 }),
    getTopGenres(userId, { range }),
  ]);

  const tracks = tracksSettled.status === 'fulfilled' ? tracksSettled.value.items : [];
  const recent = recentSettled.status === 'fulfilled' ? recentSettled.value.items : [];
  const topGenres = genresSettled.status === 'fulfilled' ? genresSettled.value.items : [];

  const artistIds = new Set<string>();
  const albumMap = new Map<string, TopAlbumInsightDto>();
  const decadeCounts = new Map<number, number>();

  let totalDurationMs = 0;
  let explicitCount = 0;
  let shortestTrack: ListeningInsightsDto['shortestTrack'] = null;
  let longestTrack: ListeningInsightsDto['longestTrack'] = null;
  let oldestTrack: ListeningInsightsDto['oldestTrack'] = null;
  let newestTrack: ListeningInsightsDto['newestTrack'] = null;

  tracks.forEach((track, idx) => {
    const primaryArtist = track.artists.map((a) => a.name).join(', ') || 'Unknown';
    for (const artist of track.artists) {
      if (artist.id) artistIds.add(artist.id);
    }

    if (track.explicit) explicitCount += 1;

    if (track.durationMs > 0) {
      totalDurationMs += track.durationMs;
      if (!shortestTrack || track.durationMs < shortestTrack.durationMs) {
        shortestTrack = {
          id: track.id,
          name: track.name,
          artist: primaryArtist,
          durationMs: track.durationMs,
        };
      }
      if (!longestTrack || track.durationMs > longestTrack.durationMs) {
        longestTrack = {
          id: track.id,
          name: track.name,
          artist: primaryArtist,
          durationMs: track.durationMs,
        };
      }
    }

    const year = parseReleaseYear(track.album.releaseDate);
    if (year !== null) {
      const decade = Math.floor(year / 10) * 10;
      decadeCounts.set(decade, (decadeCounts.get(decade) ?? 0) + 1);
      if (!oldestTrack || year < oldestTrack.releaseYear) {
        oldestTrack = { id: track.id, name: track.name, artist: primaryArtist, releaseYear: year };
      }
      if (!newestTrack || year > newestTrack.releaseYear) {
        newestTrack = { id: track.id, name: track.name, artist: primaryArtist, releaseYear: year };
      }
    }

    if (track.album.id) {
      const weight = Math.max(1, tracks.length - idx);
      const existing = albumMap.get(track.album.id);
      if (existing) {
        existing.trackCount += 1;
        existing.score += weight;
      } else {
        albumMap.set(track.album.id, {
          id: track.album.id,
          name: track.album.name,
          uri: track.album.uri,
          spotifyUrl: track.album.spotifyUrl,
          artistNames: primaryArtist,
          releaseDate: track.album.releaseDate ?? '',
          imageUrl: track.album.images[0]?.url ?? null,
          trackCount: 1,
          score: weight,
        });
      }
    }
  });

  const decadeTotal = Array.from(decadeCounts.values()).reduce((sum, n) => sum + n, 0);
  const decades: DecadeCountDto[] = Array.from(decadeCounts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([decade, count]) => ({
      decade: `${decade}s`,
      count,
      percent: decadeTotal > 0 ? Math.round((count / decadeTotal) * 100) : 0,
    }));

  const topAlbums = Array.from(albumMap.values())
    .sort((a, b) => {
      if (b.trackCount !== a.trackCount) return b.trackCount - a.trackCount;
      return b.score - a.score;
    })
    .slice(0, 9);

  // Enrich recent plays' primary artists with genres & mood categories (7-day cached!)
  const recentArtistNames = recent
    .map((play) => play.track.artists[0]?.name ?? '')
    .filter((name) => name.length > 0);
  const recentGenreMap = await enrichArtistGenresViaItunes(recentArtistNames).catch(
    () => new Map<string, string[]>()
  );

  // Recent replay intensity + enriched chronological mood/genre timeline
  const replayMap = new Map<string, ReplayTrackDto>();
  const recentPlayedAt: string[] = [];
  const recentPlaysEnriched: EnrichedRecentPlayDto[] = [];

  for (const play of recent) {
    if (play.playedAt) recentPlayedAt.push(play.playedAt);

    const primaryArtist = play.track.artists[0];
    const artistName = primaryArtist?.name ?? 'Unknown Artist';
    const artistId = primaryArtist?.id ?? '';
    const rawGenre =
      recentGenreMap.get(artistName.trim().toLowerCase())?.[0] ?? 'Unclassified';
    const genre = formatGenreLabel(rawGenre);
    const mood = classifyGenreMood(rawGenre);

    if (play.playedAt) {
      recentPlaysEnriched.push({
        playedAt: play.playedAt,
        trackId: play.track.id,
        trackName: play.track.name,
        trackUri: play.track.uri,
        artistId,
        artistName,
        genre,
        mood,
      });
    }

    const key = play.track.id || play.track.uri;
    const existing = replayMap.get(key);
    if (existing) {
      existing.playCount += 1;
    } else {
      replayMap.set(key, { track: play.track, playCount: 1 });
    }
  }

  const mostReplayedRecent = Array.from(replayMap.values())
    .filter((entry) => entry.playCount >= 2)
    .sort((a, b) => b.playCount - a.playCount)
    .slice(0, 8);

  return {
    sampleTracks: tracks.length,
    uniqueArtists: artistIds.size,
    uniqueAlbums: albumMap.size,
    averageDurationMs: tracks.length > 0 ? Math.round(totalDurationMs / tracks.length) : 0,
    totalDurationMs,
    explicitPercent: tracks.length > 0 ? Math.round((explicitCount / tracks.length) * 100) : 0,
    shortestTrack,
    longestTrack,
    oldestTrack,
    newestTrack,
    decades,
    topAlbums,
    mostReplayedRecent,
    recentPlayedAt,
    recentPlaysEnriched,
    topGenres,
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
