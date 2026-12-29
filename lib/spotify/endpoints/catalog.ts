import 'server-only';
import { z } from 'zod';
import { getArchivedPlaysForRange } from '@/lib/db/history';
import {
  enrichArtistGenresViaItunes,
  fetchArtistTopSongsViaItunes,
} from '@/lib/enrichment/genres';
import { isCapabilityAvailable } from '@/lib/spotify/capabilities';
import { spotifyFetch } from '@/lib/spotify/client';
import { getRecentlyPlayed } from '@/lib/spotify/endpoints/recent';
import { searchCatalog } from '@/lib/spotify/endpoints/search';
import { SpotifyApiError } from '@/lib/spotify/errors';
import { spotifyIdSchema } from '@/lib/spotify/ids';
import {
  mapAlbumDetail,
  mapAlbumSummary,
  mapArtist,
  mapAudiobook,
  mapEpisode,
  mapShowDetail,
  mapTrack,
  rawAlbumDetailSchema,
  rawAlbumSummarySchema,
  rawArtistSchema,
  rawAudiobookSchema,
  rawEpisodeSchema,
  rawPageSchema,
  rawShowDetailSchema,
  rawTrackSchema,
} from '@/lib/spotify/schemas';
import type {
  AlbumDto,
  AlbumSummaryDto,
  ArtistDto,
  AudiobookDto,
  EpisodeDto,
  ShowDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

const artistAlbumsPageSchema = rawPageSchema(rawAlbumSummarySchema);
const artistTopTracksResponseSchema = z.object({
  tracks: z.array(rawTrackSchema),
});

export type ArtistTopTracksSource = 'spotify' | 'spotify_search' | 'itunes' | 'none';

export interface ArtistListeningStats {
  loggedPlayCount: number;
  loggedDurationMs: number;
}

export interface ArtistDetailResult {
  artist: ArtistDto;
  albums: AlbumSummaryDto[];
  topTracks: TrackDto[];
  topTracksAvailable: boolean;
  topTracksSource: ArtistTopTracksSource;
  listeningStats: ArtistListeningStats;
}

export async function getAlbum(userId: string, albumId: string): Promise<AlbumDto> {
  const validId = spotifyIdSchema.parse(albumId);
  const raw = await spotifyFetch(userId, `/albums/${validId}`, {
    schema: rawAlbumDetailSchema,
  });
  return mapAlbumDetail(raw);
}

export async function getArtist(
  userId: string,
  artistId: string
): Promise<ArtistDetailResult> {
  const validId = spotifyIdSchema.parse(artistId);
  const canFetchTopTracks = await isCapabilityAvailable('artistTopTracks');

  const [artistSettled, albumsSettled, topTracksSettled, archivedSettled, recentSettled] =
    await Promise.allSettled([
      spotifyFetch(userId, `/artists/${validId}`, {
        schema: rawArtistSchema,
      }),
      spotifyFetch(userId, `/artists/${validId}/albums`, {
        // Spotify 2026 Personal-tier caps /artists/{id}/albums limit at 10
        query: { include_groups: 'album,single', limit: 10 },
        schema: artistAlbumsPageSchema,
      }),
      (async (): Promise<{ tracks: TrackDto[]; available: boolean }> => {
        if (!canFetchTopTracks) {
          return { tracks: [], available: false };
        }
        try {
          const rawTop = await spotifyFetch(userId, `/artists/${validId}/top-tracks`, {
            schema: artistTopTracksResponseSchema,
            capability: 'artistTopTracks',
          });
          return {
            tracks: rawTop.tracks.map((t) => mapTrack(t)),
            available: true,
          };
        } catch (err) {
          if (
            err instanceof SpotifyApiError &&
            (err.code === 'forbidden_tier' || err.code === 'forbidden' || err.code === 'not_found')
          ) {
            return { tracks: [], available: false };
          }
          throw err;
        }
      })(),
      getArchivedPlaysForRange(userId, 'long_term'),
      getRecentlyPlayed(userId, { limit: 50 }),
    ]);

  if (artistSettled.status === 'rejected') {
    throw artistSettled.reason;
  }

  let artist = mapArtist(artistSettled.value);
  if (artist.genres.length === 0 && artist.name) {
    const enriched = await enrichArtistGenresViaItunes([artist.name]).catch(
      () => new Map<string, string[]>()
    );
    const genres = enriched.get(artist.name.trim().toLowerCase()) ?? [];
    if (genres.length > 0) {
      artist = { ...artist, genres };
    }
  }

  const albums =
    albumsSettled.status === 'fulfilled'
      ? albumsSettled.value.items
          .filter((a): a is NonNullable<typeof a> => a !== null)
          .map(mapAlbumSummary)
      : [];

  let topTracks: TrackDto[] = [];
  let topTracksAvailable = false;
  let topTracksSource: ArtistTopTracksSource = 'none';

  if (
    topTracksSettled.status === 'fulfilled' &&
    topTracksSettled.value.available &&
    topTracksSettled.value.tracks.length > 0
  ) {
    topTracks = topTracksSettled.value.tracks;
    topTracksAvailable = true;
    topTracksSource = 'spotify';
  } else if (artist.name) {
    // Fallback 1: Spotify Catalog Search (works on Personal tier & returns directly playable tracks!)
    const targetNameLower = artist.name.trim().toLowerCase();
    try {
      const searchRes = await searchCatalog(userId, {
        query: `artist:"${artist.name.slice(0, 80)}"`,
        types: ['track'],
        limit: 10,
      });

      const seenTitles = new Set<string>();
      const matched = searchRes.tracks.filter((track) => {
        const belongsToArtist = track.artists.some(
          (a) =>
            a.id === artist.id ||
            a.name.trim().toLowerCase() === targetNameLower
        );
        if (!belongsToArtist) return false;
        const titleKey = track.name.trim().toLowerCase();
        if (seenTitles.has(titleKey)) return false;
        seenTitles.add(titleKey);
        return true;
      });

      if (matched.length > 0) {
        topTracks = matched;
        topTracksAvailable = true;
        topTracksSource = 'spotify_search';
      }
    } catch {
      // Fall through cleanly to free Apple iTunes catalog
    }

    // Fallback 2: Free Apple iTunes Music Catalog (zero API key, SB-4 safe, 24h cached)
    if (topTracks.length === 0) {
      const itunesSongs = await fetchArtistTopSongsViaItunes(artist.name, 10).catch(() => []);
      if (itunesSongs.length > 0) {
        topTracks = itunesSongs.map((song) => ({
          id: song.id,
          name: song.name,
          uri: `itunes:track:${song.id}`,
          spotifyUrl: artist.spotifyUrl,
          durationMs: song.durationMs,
          explicit: song.explicit,
          isLocal: true,
          artists: [
            {
              id: artist.id,
              name: song.artistName || artist.name,
              uri: artist.uri,
              spotifyUrl: artist.spotifyUrl,
            },
          ],
          album: {
            id: '',
            name: song.albumName,
            uri: '',
            spotifyUrl: artist.spotifyUrl,
            images: artist.images,
            releaseDate: song.releaseDate,
          },
        }));
        topTracksAvailable = true;
        topTracksSource = 'itunes';
      }
    }
  }

  // Compute factual logged listening plays & minutes for this artist (deduplicated by playedAt)
  const seenPlayedAt = new Set<string>();
  let loggedPlayCount = 0;
  let loggedDurationMs = 0;
  const artistNameKey = artist.name.trim().toLowerCase();

  if (archivedSettled.status === 'fulfilled') {
    for (const row of archivedSettled.value.items) {
      if (
        row.artistId === artist.id ||
        row.artistName.trim().toLowerCase() === artistNameKey
      ) {
        const ts = Date.parse(row.playedAt);
        const key = Number.isNaN(ts) ? row.playedAt : new Date(ts).toISOString();
        if (seenPlayedAt.has(key)) continue;
        seenPlayedAt.add(key);
        loggedPlayCount += 1;
        loggedDurationMs += Math.max(0, row.durationMs || 0);
      }
    }
  }

  if (recentSettled.status === 'fulfilled') {
    for (const play of recentSettled.value.items) {
      const matches = play.track.artists.some(
        (a) => a.id === artist.id || a.name.trim().toLowerCase() === artistNameKey
      );
      if (!matches) continue;
      const ts = Date.parse(play.playedAt);
      const key = Number.isNaN(ts) ? play.playedAt : new Date(ts).toISOString();
      if (seenPlayedAt.has(key)) continue;
      seenPlayedAt.add(key);
      loggedPlayCount += 1;
      loggedDurationMs += Math.max(0, play.track.durationMs || 0);
    }
  }

  return {
    artist,
    albums,
    topTracks,
    topTracksAvailable,
    topTracksSource,
    listeningStats: {
      loggedPlayCount,
      loggedDurationMs,
    },
  };
}

export async function getShow(userId: string, showId: string): Promise<ShowDto> {
  const validId = spotifyIdSchema.parse(showId);
  const raw = await spotifyFetch(userId, `/shows/${validId}`, {
    schema: rawShowDetailSchema,
  });
  return mapShowDetail(raw);
}

export async function getAudiobook(
  userId: string,
  audiobookId: string
): Promise<AudiobookDto> {
  const validId = spotifyIdSchema.parse(audiobookId);
  const raw = await spotifyFetch(userId, `/audiobooks/${validId}`, {
    schema: rawAudiobookSchema,
    capability: 'audiobooks',
  });
  return mapAudiobook(raw);
}

export async function getTrack(userId: string, trackId: string): Promise<TrackDto> {
  const validId = spotifyIdSchema.parse(trackId);
  const raw = await spotifyFetch(userId, `/tracks/${validId}`, {
    schema: rawTrackSchema,
  });
  return mapTrack(raw);
}

export async function getEpisode(userId: string, episodeId: string): Promise<EpisodeDto> {
  const validId = spotifyIdSchema.parse(episodeId);
  const raw = await spotifyFetch(userId, `/episodes/${validId}`, {
    schema: rawEpisodeSchema,
    capability: 'episodes',
  });
  return mapEpisode(raw);
}
