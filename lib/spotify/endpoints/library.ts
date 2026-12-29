import 'server-only';
import { z } from 'zod';
import { getCapabilityStatus } from '@/lib/spotify/capabilities';
import { spotifyFetch } from '@/lib/spotify/client';
import { SpotifyApiError } from '@/lib/spotify/errors';
import {
  parseSpotifyUri,
  spotifyUriSchema,
  type SpotifyUriType,
} from '@/lib/spotify/ids';
import {
  mapAlbumDetail,
  mapAudiobook,
  mapEpisode,
  mapShowDetail,
  mapTrack,
  rawAlbumDetailSchema,
  rawAudiobookSchema,
  rawEpisodeSchema,
  rawPageSchema,
  rawShowDetailSchema,
  rawTrackSchema,
} from '@/lib/spotify/schemas';
import type {
  AlbumDto,
  AudiobookDto,
  EpisodeDto,
  PaginatedResponse,
  ShowDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

const savedTrackEntrySchema = z.object({
  added_at: z.string().optional(),
  track: rawTrackSchema,
});
const savedAlbumEntrySchema = z.object({
  added_at: z.string().optional(),
  album: rawAlbumDetailSchema,
});
const savedShowEntrySchema = z.object({
  added_at: z.string().optional(),
  show: rawShowDetailSchema,
});
const savedEpisodeEntrySchema = z.object({
  added_at: z.string().optional(),
  episode: rawEpisodeSchema,
});
const savedAudiobookEntrySchema = z.union([
  z.object({
    added_at: z.string().optional(),
    audiobook: rawAudiobookSchema,
  }),
  rawAudiobookSchema,
]);

const savedTracksPageSchema = rawPageSchema(savedTrackEntrySchema);
const savedAlbumsPageSchema = rawPageSchema(savedAlbumEntrySchema);
const savedShowsPageSchema = rawPageSchema(savedShowEntrySchema);
const savedEpisodesPageSchema = rawPageSchema(savedEpisodeEntrySchema);
const savedAudiobooksPageSchema = rawPageSchema(savedAudiobookEntrySchema);
const booleanArraySchema = z.array(z.boolean());

export interface LibraryPageOptions {
  offset?: number;
  limit?: number;
}

function clampPage(options: LibraryPageOptions): { offset: number; limit: number } {
  const limit =
    options.limit !== undefined && Number.isFinite(options.limit)
      ? Math.min(Math.max(Math.trunc(options.limit), 1), 50)
      : 20;
  const offset =
    options.offset !== undefined && Number.isFinite(options.offset)
      ? Math.max(Math.trunc(options.offset), 0)
      : 0;
  return { offset, limit };
}

export async function getSavedTracks(
  userId: string,
  options: LibraryPageOptions = {}
): Promise<PaginatedResponse<TrackDto>> {
  const { offset, limit } = clampPage(options);
  const raw = await spotifyFetch(userId, '/me/tracks', {
    query: { offset, limit },
    schema: savedTracksPageSchema,
  });
  const items = raw.items
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .map((entry) => mapTrack(entry.track));
  const total = raw.total ?? items.length;
  return {
    items,
    total,
    limit: raw.limit ?? limit,
    offset: raw.offset ?? offset,
    hasMore: Boolean(raw.next) || offset + items.length < total,
  };
}

export async function getSavedAlbums(
  userId: string,
  options: LibraryPageOptions = {}
): Promise<PaginatedResponse<AlbumDto>> {
  const { offset, limit } = clampPage(options);
  const raw = await spotifyFetch(userId, '/me/albums', {
    query: { offset, limit },
    schema: savedAlbumsPageSchema,
  });
  const items = raw.items
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .map((entry) => mapAlbumDetail(entry.album));
  const total = raw.total ?? items.length;
  return {
    items,
    total,
    limit: raw.limit ?? limit,
    offset: raw.offset ?? offset,
    hasMore: Boolean(raw.next) || offset + items.length < total,
  };
}

export async function getSavedShows(
  userId: string,
  options: LibraryPageOptions = {}
): Promise<PaginatedResponse<ShowDto>> {
  const { offset, limit } = clampPage(options);
  const raw = await spotifyFetch(userId, '/me/shows', {
    query: { offset, limit },
    schema: savedShowsPageSchema,
  });
  const items = raw.items
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .map((entry) => mapShowDetail(entry.show));
  const total = raw.total ?? items.length;
  return {
    items,
    total,
    limit: raw.limit ?? limit,
    offset: raw.offset ?? offset,
    hasMore: Boolean(raw.next) || offset + items.length < total,
  };
}

export async function getSavedEpisodes(
  userId: string,
  options: LibraryPageOptions = {}
): Promise<PaginatedResponse<EpisodeDto>> {
  const { offset, limit } = clampPage(options);
  const raw = await spotifyFetch(userId, '/me/episodes', {
    query: { offset, limit },
    schema: savedEpisodesPageSchema,
    capability: 'episodes',
  });
  const items = raw.items
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .map((entry) => mapEpisode(entry.episode));
  const total = raw.total ?? items.length;
  return {
    items,
    total,
    limit: raw.limit ?? limit,
    offset: raw.offset ?? offset,
    hasMore: Boolean(raw.next) || offset + items.length < total,
  };
}

export async function getSavedAudiobooks(
  userId: string,
  options: LibraryPageOptions = {}
): Promise<PaginatedResponse<AudiobookDto>> {
  const { offset, limit } = clampPage(options);
  const raw = await spotifyFetch(userId, '/me/audiobooks', {
    query: { offset, limit },
    schema: savedAudiobooksPageSchema,
    capability: 'audiobooks',
  });
  const items = raw.items
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .map((entry) => mapAudiobook('audiobook' in entry ? entry.audiobook : entry));
  const total = raw.total ?? items.length;
  return {
    items,
    total,
    limit: raw.limit ?? limit,
    offset: raw.offset ?? offset,
    hasMore: Boolean(raw.next) || offset + items.length < total,
  };
}

const LEGACY_LIBRARY_PATH: Partial<Record<SpotifyUriType, string>> = {
  track: '/me/tracks',
  album: '/me/albums',
  show: '/me/shows',
  episode: '/me/episodes',
  audiobook: '/me/audiobooks',
};

const urisListSchema = z.array(spotifyUriSchema).min(1).max(40);

function shouldFallbackFromUnified(err: unknown): boolean {
  if (!(err instanceof SpotifyApiError)) return false;
  return (
    err.code === 'forbidden_tier' ||
    err.code === 'not_found' ||
    err.code === 'validation'
  );
}

/**
 * Checks whether up to 40 Spotify URIs are saved in the user's library.
 * Uses unified `GET /me/library/contains` when available, falling back to legacy
 * per-type `/me/{type}/contains` endpoints based on capability status (TRD §6).
 */
export async function checkLibraryContains(
  userId: string,
  rawUris: string[]
): Promise<{ saved: Record<string, boolean> }> {
  const uris = Array.from(new Set(urisListSchema.parse(rawUris)));
  const unifiedStatus = await getCapabilityStatus('libraryUnified');

  if (unifiedStatus !== 'forbidden') {
    try {
      const results = await spotifyFetch(userId, '/me/library/contains', {
        query: { uris: uris.join(',') },
        schema: booleanArraySchema,
        capability: 'libraryUnified',
      });
      const saved: Record<string, boolean> = {};
      uris.forEach((uri, idx) => {
        saved[uri] = Boolean(results[idx]);
      });
      return { saved };
    } catch (err) {
      if (!shouldFallbackFromUnified(err)) {
        throw err;
      }
    }
  }

  // Legacy per-type fallback
  const grouped = new Map<SpotifyUriType, Array<{ uri: string; id: string }>>();
  for (const uri of uris) {
    const parsed = parseSpotifyUri(uri);
    if (!parsed || !LEGACY_LIBRARY_PATH[parsed.type]) {
      continue;
    }
    const bucket = grouped.get(parsed.type) ?? [];
    bucket.push({ uri, id: parsed.id });
    grouped.set(parsed.type, bucket);
  }

  const saved: Record<string, boolean> = {};
  for (const uri of uris) {
    saved[uri] = false;
  }

  await Promise.all(
    Array.from(grouped.entries()).map(async ([type, entries]) => {
      const basePath = LEGACY_LIBRARY_PATH[type];
      if (!basePath) return;
      const results = await spotifyFetch(userId, `${basePath}/contains`, {
        query: { ids: entries.map((e) => e.id).join(',') },
        schema: booleanArraySchema,
        capability: 'libraryLegacy',
      });
      entries.forEach((entry, idx) => {
        saved[entry.uri] = Boolean(results[idx]);
      });
    })
  );

  return { saved };
}

/**
 * Saves or removes up to 40 Spotify URIs from the user's library.
 * Uses unified `PUT/DELETE /me/library?uris=` with automatic legacy per-type fallback.
 */
export async function modifyLibrary(
  userId: string,
  op: 'save' | 'remove',
  rawUris: string[]
): Promise<{ op: 'save' | 'remove'; uris: string[] }> {
  const uris = Array.from(new Set(urisListSchema.parse(rawUris)));
  const method = op === 'save' ? 'PUT' : 'DELETE';
  const unifiedStatus = await getCapabilityStatus('libraryUnified');

  if (unifiedStatus !== 'forbidden') {
    try {
      await spotifyFetch<null>(userId, '/me/library', {
        method,
        query: { uris: uris.join(',') },
        capability: 'libraryUnified',
      });
      return { op, uris };
    } catch (err) {
      if (!shouldFallbackFromUnified(err)) {
        throw err;
      }
    }
  }

  // Legacy per-type fallback
  const grouped = new Map<SpotifyUriType, string[]>();
  for (const uri of uris) {
    const parsed = parseSpotifyUri(uri);
    if (!parsed || !LEGACY_LIBRARY_PATH[parsed.type]) {
      throw new SpotifyApiError('validation', 400, `Unsupported library item type for ${uri}`);
    }
    const ids = grouped.get(parsed.type) ?? [];
    ids.push(parsed.id);
    grouped.set(parsed.type, ids);
  }

  for (const [type, ids] of grouped.entries()) {
    const basePath = LEGACY_LIBRARY_PATH[type];
    if (!basePath) continue;
    await spotifyFetch<null>(userId, basePath, {
      method,
      query: { ids: ids.join(',') },
      body: { ids },
      capability: 'libraryLegacy',
    });
  }

  return { op, uris };
}
