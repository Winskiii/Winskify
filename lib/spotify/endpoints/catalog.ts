import 'server-only';
import { z } from 'zod';
import { isCapabilityAvailable } from '@/lib/spotify/capabilities';
import { spotifyFetch } from '@/lib/spotify/client';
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

export interface ArtistDetailResult {
  artist: ArtistDto;
  albums: AlbumSummaryDto[];
  topTracks: TrackDto[];
  topTracksAvailable: boolean;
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

  const [rawArtist, rawAlbums, topTracksResult] = await Promise.all([
    spotifyFetch(userId, `/artists/${validId}`, {
      schema: rawArtistSchema,
    }),
    spotifyFetch(userId, `/artists/${validId}/albums`, {
      query: { include_groups: 'album,single', limit: 20 },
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
        if (err instanceof SpotifyApiError && err.code === 'forbidden_tier') {
          return { tracks: [], available: false };
        }
        throw err;
      }
    })(),
  ]);

  const albums = rawAlbums.items
    .filter((a): a is NonNullable<typeof a> => a !== null)
    .map(mapAlbumSummary);

  return {
    artist: mapArtist(rawArtist),
    albums,
    topTracks: topTracksResult.tracks,
    topTracksAvailable: topTracksResult.available,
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
