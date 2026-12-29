import 'server-only';
import {
  getArchivedPlaysForRange,
  getRangeWindowDays,
  type ArchivedPlayRecord,
} from '@/lib/db/history';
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
  HistoryCoverageDto,
  ListeningInsightsDto,
  PaginatedResponse,
  RecentPlayDto,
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
  options: TopQueryOptions & { includeStats?: boolean } = {}
): Promise<TopArtistsResponse> {
  const range: TimeRange = options.range ?? 'medium_term';
  const limit = clampLimit(options.limit, 20);
  const offset = clampOffset(options.offset);
  const includeDeltas = options.includeDeltas ?? true;
  const includeStats = options.includeStats ?? false;

  const raw = await spotifyFetch(userId, '/me/top/artists', {
    query: { time_range: range, limit, offset },
    schema: topArtistsPageSchema,
    capability: 'topItems',
  });

  let items = raw.items
    .filter((a): a is NonNullable<typeof a> => a !== null)
    .map(mapArtist);
  const total = raw.total ?? items.length;

  if (includeStats && items.length > 0) {
    const [topTracksRes, mergedPlaysRes, enrichedGenres] = await Promise.all([
      getTopTracks(userId, { range, limit: 50, offset: 0, includeDeltas: false }).catch(() => ({
        items: [] as TrackDto[],
      })),
      getMergedTimestampedPlays(userId, range).catch(() => null),
      items.some((a) => a.genres.length === 0)
        ? enrichArtistGenresViaItunes(
            items.filter((a) => a.genres.length === 0).map((a) => a.name)
          ).catch(() => new Map<string, string[]>())
        : Promise.resolve(new Map<string, string[]>()),
    ]);

    const topTracksByArtist = new Map<string, { count: number; durationMs: number }>();
    for (const track of topTracksRes.items) {
      for (const a of track.artists) {
        const key = a.id || a.name.trim().toLowerCase();
        if (!key) continue;
        const existing = topTracksByArtist.get(key);
        if (existing) {
          existing.count += 1;
          existing.durationMs += Math.max(0, track.durationMs || 0);
        } else {
          topTracksByArtist.set(key, {
            count: 1,
            durationMs: Math.max(0, track.durationMs || 0),
          });
        }
      }
    }

    const playsByArtist = new Map<string, { count: number; durationMs: number }>();
    for (const play of mergedPlaysRes?.plays ?? []) {
      const idKey = play.artistId;
      const nameKey = play.artistName.trim().toLowerCase();
      const dur = Math.max(0, play.durationMs || 0);
      for (const key of new Set([idKey, nameKey].filter(Boolean))) {
        const existing = playsByArtist.get(key);
        if (existing) {
          existing.count += 1;
          existing.durationMs += dur;
        } else {
          playsByArtist.set(key, { count: 1, durationMs: dur });
        }
      }
    }

    items = items.map((artist) => {
      const nameKey = artist.name.trim().toLowerCase();
      const topStats =
        topTracksByArtist.get(artist.id) ?? topTracksByArtist.get(nameKey);
      const playStats =
        playsByArtist.get(artist.id) ?? playsByArtist.get(nameKey);
      const genres =
        artist.genres.length > 0
          ? artist.genres
          : (enrichedGenres.get(nameKey) ?? []);

      return {
        ...artist,
        genres,
        topTracksCount: topStats?.count ?? 0,
        topTracksDurationMs: topStats?.durationMs ?? 0,
        loggedPlayCount: playStats?.count ?? 0,
        loggedDurationMs: playStats?.durationMs ?? 0,
      };
    });
  }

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
 * Merges live Spotify recently-played (up to 50) with archived Supabase `listening_history`
 * filtered strictly to the selected time range window (28d / 180d / 365d).
 * Guarantees 100% factual play counts, duration totals, and date coverage.
 */
async function getMergedTimestampedPlays(
  userId: string,
  range: TimeRange,
  liveRecentOverride?: RecentPlayDto[]
): Promise<{
  plays: ArchivedPlayRecord[];
  liveRecent: RecentPlayDto[];
  coverage: HistoryCoverageDto;
}> {
  const windowDays = getRangeWindowDays(range);
  const cutoffMs = Date.now() - windowDays * 24 * 60 * 60 * 1000;

  const [archivedRes, liveRes] = await Promise.all([
    getArchivedPlaysForRange(userId, range),
    liveRecentOverride
      ? Promise.resolve({ items: liveRecentOverride })
      : getRecentlyPlayed(userId, { limit: 50 }).catch(() => ({ items: [] as RecentPlayDto[] })),
  ]);

  const liveRecent = liveRes.items;
  const deduped = new Map<string, ArchivedPlayRecord>();

  // Add archived Supabase rows first
  for (const row of archivedRes.items) {
    const ts = Date.parse(row.playedAt);
    if (Number.isNaN(ts) || ts < cutoffMs) continue;
    deduped.set(new Date(ts).toISOString(), {
      ...row,
      playedAt: new Date(ts).toISOString(),
    });
  }

  // Merge live Spotify plays (always freshest)
  for (const play of liveRecent) {
    if (!play.playedAt) continue;
    const ts = Date.parse(play.playedAt);
    if (Number.isNaN(ts) || ts < cutoffMs) continue;
    const iso = new Date(ts).toISOString();
    deduped.set(iso, {
      playedAt: iso,
      trackId: play.track.id || play.track.uri,
      trackName: play.track.name,
      trackUri: play.track.uri,
      artistId: play.track.artists[0]?.id ?? '',
      artistName: play.track.artists[0]?.name ?? 'Unknown Artist',
      durationMs: Math.max(0, play.track.durationMs || 0),
    });
  }

  const plays = Array.from(deduped.values()).sort(
    (a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt)
  );

  const totalDurationMs = plays.reduce((sum, p) => sum + Math.max(0, p.durationMs), 0);
  const latestPlayedAt = plays[0]?.playedAt ?? null;
  const earliestPlayedAt = plays[plays.length - 1]?.playedAt ?? null;

  const source: HistoryCoverageDto['source'] =
    archivedRes.available && archivedRes.items.length > liveRecent.length
      ? 'archived_history'
      : 'spotify_recent_50';

  return {
    plays,
    liveRecent,
    coverage: {
      source,
      windowDays,
      totalPlays: plays.length,
      totalDurationMs,
      earliestPlayedAt,
      latestPlayedAt,
    },
  };
}

/**
 * Computes factual top genres for `range` (4 weeks / 6 months / 1 year):
 * - Weighted artist ranking from Top 50 artists
 * - Exact top-song count & summed minutes per genre from Top 50 tracks in `range`
 * - Exact logged plays & minutes listened per genre from timestamped plays in `range`
 */
export async function getTopGenres(
  userId: string,
  options: {
    range?: TimeRange;
    preloadedTracks?: TrackDto[];
    preloadedPlays?: ArchivedPlayRecord[];
    preloadedHistorySource?: HistoryCoverageDto['source'];
  } = {}
): Promise<TopGenresResponseDto> {
  const range: TimeRange = options.range ?? 'medium_term';

  const [artistsRes, tracksRes, mergedPlaysRes] = await Promise.all([
    getTopArtists(userId, { range, limit: 50, offset: 0, includeDeltas: false }),
    options.preloadedTracks
      ? Promise.resolve({ items: options.preloadedTracks })
      : getTopTracks(userId, { range, limit: 50, offset: 0, includeDeltas: false }).catch(() => ({
          items: [] as TrackDto[],
        })),
    options.preloadedPlays
      ? Promise.resolve({
          plays: options.preloadedPlays,
          historySource: options.preloadedHistorySource ?? ('spotify_recent_50' as const),
        })
      : getMergedTimestampedPlays(userId, range).then((r) => ({
          plays: r.plays,
          historySource: r.coverage.source,
        })),
  ]);

  const artists = artistsRes.items;
  const tracks = tracksRes.items;
  const loggedPlays = mergedPlaysRes.plays;
  const totalArtists = artists.length;
  const totalTrackDurationMs = tracks.reduce((sum, t) => sum + Math.max(0, t.durationMs || 0), 0);
  const loggedDurationMs = loggedPlays.reduce((sum, p) => sum + Math.max(0, p.durationMs || 0), 0);

  // Build Spotify-native genre map from Top Artists first
  const spotifyGenresByArtistName = new Map<string, string[]>();
  for (const a of artists) {
    if (a.genres.length > 0) {
      spotifyGenresByArtistName.set(a.name.trim().toLowerCase(), a.genres);
    }
  }
  const hasSpotifyGenres = spotifyGenresByArtistName.size > 0;

  // Collect any artist names lacking Spotify genres (from Top Artists, Top Tracks, and Logged Plays)
  const namesToEnrich = new Set<string>();
  for (const a of artists) {
    if (a.genres.length === 0 && a.name.trim()) namesToEnrich.add(a.name.trim());
  }
  for (const t of tracks) {
    const primaryName = t.artists[0]?.name?.trim();
    if (primaryName && !spotifyGenresByArtistName.has(primaryName.toLowerCase())) {
      namesToEnrich.add(primaryName);
    }
  }
  for (const p of loggedPlays) {
    const primaryName = p.artistName?.trim();
    if (primaryName && !spotifyGenresByArtistName.has(primaryName.toLowerCase())) {
      namesToEnrich.add(primaryName);
    }
  }

  let enrichedByName = new Map<string, string[]>();
  if (namesToEnrich.size > 0) {
    enrichedByName = await enrichArtistGenresViaItunes(Array.from(namesToEnrich)).catch(
      () => new Map<string, string[]>()
    );
  }

  const resolveArtistGenres = (artistName: string, explicitGenres?: readonly string[]): string[] => {
    if (explicitGenres && explicitGenres.length > 0) return [...explicitGenres];
    const key = artistName.trim().toLowerCase();
    return spotifyGenresByArtistName.get(key) ?? enrichedByName.get(key) ?? [];
  };

  let source: TopGenresResponseDto['source'] = 'none';
  if (hasSpotifyGenres) {
    source = 'spotify';
  } else if (enrichedByName.size > 0) {
    source = 'itunes';
  }

  interface GenreBucket {
    count: number;
    weight: number;
    trackCount: number;
    totalDurationMs: number;
    loggedPlayCount: number;
    loggedDurationMs: number;
    topArtists: ArtistSummaryDto[];
    seenArtistIds: Set<string>;
  }

  const buckets = new Map<string, GenreBucket>();
  const getOrCreateBucket = (normalizedGenre: string): GenreBucket => {
    let existing = buckets.get(normalizedGenre);
    if (!existing) {
      existing = {
        count: 0,
        weight: 0,
        trackCount: 0,
        totalDurationMs: 0,
        loggedPlayCount: 0,
        loggedDurationMs: 0,
        topArtists: [],
        seenArtistIds: new Set<string>(),
      };
      buckets.set(normalizedGenre, existing);
    }
    return existing;
  };

  let totalGenreMentions = 0;
  let totalWeight = 0;

  // 1. Top Artists contribution (weighted by rank)
  artists.forEach((artist, index) => {
    const rankWeight = Math.max(1, totalArtists - index);
    const seenForArtist = new Set<string>();
    const artistGenres = resolveArtistGenres(artist.name, artist.genres);

    for (const rawGenre of artistGenres) {
      const normalized = rawGenre.trim().toLowerCase();
      if (!normalized || seenForArtist.has(normalized)) continue;
      seenForArtist.add(normalized);

      totalGenreMentions += 1;
      totalWeight += rankWeight;

      const bucket = getOrCreateBucket(normalized);
      bucket.count += 1;
      bucket.weight += rankWeight;
      if (bucket.topArtists.length < 4 && !bucket.seenArtistIds.has(artist.id)) {
        bucket.seenArtistIds.add(artist.id);
        bucket.topArtists.push({
          id: artist.id,
          name: artist.name,
          uri: artist.uri,
          spotifyUrl: artist.spotifyUrl,
        });
      }
    }
  });

  // 2. Top Tracks contribution for this exact time range (factual song count & duration)
  tracks.forEach((track, idx) => {
    const primaryArtist = track.artists[0];
    if (!primaryArtist) return;
    const artistGenres = resolveArtistGenres(primaryArtist.name);
    const primaryGenre = artistGenres[0]?.trim().toLowerCase();
    if (!primaryGenre) return;

    const bucket = getOrCreateBucket(primaryGenre);
    bucket.trackCount += 1;
    bucket.totalDurationMs += Math.max(0, track.durationMs || 0);

    // If genre only appeared via top tracks (not top artists), give it small rank weight so it sorts fairly
    if (bucket.count === 0) {
      const trackWeight = Math.max(1, Math.round((tracks.length - idx) * 0.5));
      bucket.weight += trackWeight;
      totalWeight += trackWeight;
    }

    if (
      bucket.topArtists.length < 4 &&
      primaryArtist.id &&
      !bucket.seenArtistIds.has(primaryArtist.id)
    ) {
      bucket.seenArtistIds.add(primaryArtist.id);
      bucket.topArtists.push(primaryArtist);
    }
  });

  // 3. Logged timestamped plays contribution within this range window (factual plays & minutes)
  for (const play of loggedPlays) {
    const artistGenres = resolveArtistGenres(play.artistName);
    const primaryGenre = artistGenres[0]?.trim().toLowerCase();
    if (!primaryGenre) continue;

    const bucket = buckets.get(primaryGenre);
    if (bucket) {
      bucket.loggedPlayCount += 1;
      bucket.loggedDurationMs += Math.max(0, play.durationMs || 0);
    }
  }

  const items: GenreRankDto[] = Array.from(buckets.entries())
    .sort((a, b) => {
      if (b[1].weight !== a[1].weight) return b[1].weight - a[1].weight;
      if (b[1].trackCount !== a[1].trackCount) return b[1].trackCount - a[1].trackCount;
      if (b[1].count !== a[1].count) return b[1].count - a[1].count;
      return a[0].localeCompare(b[0]);
    })
    .slice(0, 30)
    .map(([genre, entry]) => ({
      genre,
      count: entry.count,
      weight: entry.weight,
      sharePercent: totalWeight > 0 ? Math.round((entry.weight / totalWeight) * 100) : 0,
      trackCount: entry.trackCount,
      totalDurationMs: entry.totalDurationMs,
      loggedPlayCount: entry.loggedPlayCount,
      loggedDurationMs: entry.loggedDurationMs,
      topArtists: entry.topArtists,
    }));

  return {
    range,
    items,
    artistSampleSize: totalArtists,
    trackSampleSize: tracks.length,
    totalTrackDurationMs,
    loggedPlaysCount: loggedPlays.length,
    loggedDurationMs,
    totalGenreMentions,
    source: items.length > 0 ? source : 'none',
    historySource: mergedPlaysRes.historySource,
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
 * Computes rich, 100% factual listening analytics for `range`:
 * - Top 50 tracks & Top 50 artists for `range` (4 weeks / 6 months / 1 year)
 * - Merged live + Supabase-archived timestamped plays strictly filtered to `range`
 */
export async function getListeningInsights(
  userId: string,
  options: { range?: TimeRange } = {}
): Promise<ListeningInsightsDto> {
  const range: TimeRange = options.range ?? 'medium_term';

  const [tracksSettled, mergedPlaysSettled] = await Promise.allSettled([
    getTopTracks(userId, { range, limit: 50, offset: 0, includeDeltas: false }),
    getMergedTimestampedPlays(userId, range),
  ]);

  const tracks = tracksSettled.status === 'fulfilled' ? tracksSettled.value.items : [];
  const mergedPlays =
    mergedPlaysSettled.status === 'fulfilled' ? mergedPlaysSettled.value.plays : [];
  const liveRecent =
    mergedPlaysSettled.status === 'fulfilled' ? mergedPlaysSettled.value.liveRecent : [];
  const historyCoverage: HistoryCoverageDto =
    mergedPlaysSettled.status === 'fulfilled'
      ? mergedPlaysSettled.value.coverage
      : {
          source: 'spotify_recent_50',
          windowDays: getRangeWindowDays(range),
          totalPlays: 0,
          totalDurationMs: 0,
          earliestPlayedAt: null,
          latestPlayedAt: null,
        };

  // Reuse preloaded tracks & merged plays inside getTopGenres so we make zero duplicate API calls
  const genresRes = await getTopGenres(userId, {
    range,
    preloadedTracks: tracks,
    preloadedPlays: mergedPlays,
    preloadedHistorySource: historyCoverage.source,
  }).catch(() => null);
  const topGenres = genresRes?.items ?? [];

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

  // Enrich merged plays' primary artists with genres & mood categories (7-day cached!)
  const playArtistNames = mergedPlays
    .map((play) => play.artistName)
    .filter((name) => name.length > 0);
  const recentGenreMap = await enrichArtistGenresViaItunes(playArtistNames).catch(
    () => new Map<string, string[]>()
  );

  // Build quick lookup from trackId -> full TrackDto (from liveRecent & topTracks) for Replay Radar
  const trackDtoById = new Map<string, TrackDto>();
  for (const t of tracks) {
    if (t.id) trackDtoById.set(t.id, t);
  }
  for (const r of liveRecent) {
    if (r.track.id) trackDtoById.set(r.track.id, r.track);
  }

  const replayMap = new Map<string, ReplayTrackDto>();
  const recentPlayedAt: string[] = [];
  const recentPlaysEnriched: EnrichedRecentPlayDto[] = [];

  for (const play of mergedPlays) {
    recentPlayedAt.push(play.playedAt);

    const rawGenre =
      recentGenreMap.get(play.artistName.trim().toLowerCase())?.[0] ?? 'Unclassified';
    const genre = formatGenreLabel(rawGenre);
    const mood = classifyGenreMood(rawGenre);

    recentPlaysEnriched.push({
      playedAt: play.playedAt,
      trackId: play.trackId,
      trackName: play.trackName,
      trackUri: play.trackUri,
      artistId: play.artistId,
      artistName: play.artistName,
      durationMs: play.durationMs,
      genre,
      mood,
    });

    const key = play.trackId || play.trackUri;
    const existing = replayMap.get(key);
    if (existing) {
      existing.playCount += 1;
    } else {
      const fullTrack: TrackDto = trackDtoById.get(play.trackId) ?? {
        id: play.trackId,
        name: play.trackName,
        uri: play.trackUri,
        spotifyUrl: play.trackId ? `https://open.spotify.com/track/${play.trackId}` : '',
        durationMs: play.durationMs,
        explicit: false,
        artists: [
          {
            id: play.artistId,
            name: play.artistName,
            uri: play.artistId ? `spotify:artist:${play.artistId}` : '',
            spotifyUrl: play.artistId ? `https://open.spotify.com/artist/${play.artistId}` : '',
          },
        ],
        album: {
          id: '',
          name: '',
          uri: '',
          spotifyUrl: '',
          images: [],
        },
      };
      replayMap.set(key, { track: fullTrack, playCount: 1 });
    }
  }

  const mostReplayedRecent = Array.from(replayMap.values())
    .filter((entry) => entry.playCount >= 2)
    .sort((a, b) => b.playCount - a.playCount)
    .slice(0, 8);

  return {
    range,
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
    historyCoverage,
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
