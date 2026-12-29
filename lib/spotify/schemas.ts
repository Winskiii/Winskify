import 'server-only';
import { z } from 'zod';
import { decodeHtmlEntities } from '@/lib/html-entities';
import { isSafeSpotifyUrl } from '@/lib/security';
import { isSpotifyId } from '@/lib/spotify/ids';
import type {
  AlbumDto,
  AlbumSummaryDto,
  ArtistDto,
  ArtistSummaryDto,
  AudiobookDto,
  ChapterSummaryDto,
  DeviceDto,
  EpisodeDto,
  PaginatedResponse,
  PlaybackContextDto,
  PlaybackDisallowsDto,
  PlaybackStateDto,
  PlaylistDetailDto,
  PlaylistItemDto,
  PlaylistSummaryDto,
  QueueDto,
  QueueItemDto,
  RecentPlayDto,
  ResumePointDto,
  SearchResultsDto,
  ShowDto,
  ShowSummaryDto,
  SpotifyImage,
  TrackAlbumSummaryDto,
  TrackDto,
} from '@/lib/types/spotify-dto';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function safeSpotifyUrl(
  rawUrl: string | null | undefined,
  fallbackType?: string,
  fallbackId?: string
): string {
  if (isSafeSpotifyUrl(rawUrl)) {
    return rawUrl;
  }
  if (fallbackType && fallbackId && isSpotifyId(fallbackId)) {
    return `https://open.spotify.com/${fallbackType}/${fallbackId}`;
  }
  return 'https://open.spotify.com';
}

function safeNullableSpotifyUrl(rawUrl: string | null | undefined): string | null {
  return isSafeSpotifyUrl(rawUrl) ? rawUrl : null;
}

function filterImages(
  images: Array<{ url: string; width?: number | null; height?: number | null }> | null | undefined
): SpotifyImage[] {
  if (!Array.isArray(images)) return [];
  const out: SpotifyImage[] = [];
  for (const img of images) {
    if (typeof img.url === 'string' && img.url.startsWith('https://')) {
      out.push({
        url: img.url,
        width: typeof img.width === 'number' ? img.width : null,
        height: typeof img.height === 'number' ? img.height : null,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Primitive raw Spotify schemas (strip unused fields via Zod object parsing)
// ---------------------------------------------------------------------------

export const rawImageSchema = z.object({
  url: z.string(),
  width: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
});

export const rawExternalUrlsSchema = z
  .object({
    spotify: z.string().optional(),
  })
  .nullable()
  .optional();

export const rawArtistSummarySchema = z.object({
  id: z.string().nullable().optional(),
  name: z.string(),
  uri: z.string().nullable().optional(),
  external_urls: rawExternalUrlsSchema,
});

export const rawArtistSchema = rawArtistSummarySchema.extend({
  images: z.array(rawImageSchema).nullable().optional(),
  genres: z.array(z.string()).nullable().optional(),
  followers: z.object({ total: z.number().optional() }).nullable().optional(),
  popularity: z.number().optional(),
});

export const rawTrackAlbumSchema = z.object({
  id: z.string().nullable().optional(),
  name: z.string(),
  uri: z.string().nullable().optional(),
  external_urls: rawExternalUrlsSchema,
  images: z.array(rawImageSchema).nullable().optional(),
  release_date: z.string().optional(),
});

export const rawAlbumSummarySchema = rawTrackAlbumSchema.extend({
  album_type: z.string().optional(),
  total_tracks: z.number().optional(),
  artists: z.array(rawArtistSummarySchema).optional(),
});

export const rawSimplifiedTrackSchema = z.object({
  id: z.string().nullable().optional(),
  name: z.string(),
  uri: z.string(),
  external_urls: rawExternalUrlsSchema,
  duration_ms: z.number().optional(),
  explicit: z.boolean().optional(),
  track_number: z.number().optional(),
  disc_number: z.number().optional(),
  is_playable: z.boolean().optional(),
  is_local: z.boolean().optional(),
  artists: z.array(rawArtistSummarySchema).optional(),
  popularity: z.number().optional(),
  type: z.literal('track').optional(),
});

export const rawTrackSchema = rawSimplifiedTrackSchema.extend({
  album: rawTrackAlbumSchema.optional(),
});

export const rawResumePointSchema = z
  .object({
    fully_played: z.boolean().optional(),
    resume_position_ms: z.number().optional(),
  })
  .nullable()
  .optional();

export const rawShowSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  publisher: z.string().optional(),
  uri: z.string(),
  external_urls: rawExternalUrlsSchema,
  images: z.array(rawImageSchema).nullable().optional(),
});

export const rawEpisodeSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  uri: z.string(),
  external_urls: rawExternalUrlsSchema,
  duration_ms: z.number().optional(),
  explicit: z.boolean().optional(),
  release_date: z.string().optional(),
  images: z.array(rawImageSchema).nullable().optional(),
  resume_point: rawResumePointSchema,
  show: rawShowSummarySchema.nullable().optional(),
  type: z.literal('episode').optional(),
});

export const rawShowDetailSchema = rawShowSummarySchema.extend({
  description: z.string().nullable().optional(),
  total_episodes: z.number().optional(),
  explicit: z.boolean().optional(),
  episodes: z
    .object({
      items: z.array(rawEpisodeSchema.nullable()),
      total: z.number().optional(),
      limit: z.number().optional(),
      offset: z.number().optional(),
      next: z.string().nullable().optional(),
    })
    .optional(),
});

export const rawChapterSchema = z.object({
  id: z.string(),
  name: z.string(),
  uri: z.string(),
  external_urls: rawExternalUrlsSchema,
  duration_ms: z.number().optional(),
  chapter_number: z.number().optional(),
  release_date: z.string().optional(),
  resume_point: rawResumePointSchema,
});

export const rawAudiobookSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  authors: z.array(z.object({ name: z.string() })).optional(),
  narrators: z.array(z.object({ name: z.string() })).optional(),
  publisher: z.string().optional(),
  uri: z.string(),
  external_urls: rawExternalUrlsSchema,
  images: z.array(rawImageSchema).nullable().optional(),
  total_chapters: z.number().optional(),
  explicit: z.boolean().optional(),
  chapters: z
    .object({
      items: z.array(rawChapterSchema.nullable()),
      total: z.number().optional(),
      limit: z.number().optional(),
      offset: z.number().optional(),
      next: z.string().nullable().optional(),
    })
    .optional(),
});

export const rawAlbumDetailSchema = rawAlbumSummarySchema.extend({
  label: z.string().optional(),
  copyrights: z.array(z.object({ text: z.string() })).optional(),
  tracks: z
    .object({
      items: z.array(rawSimplifiedTrackSchema.nullable()),
      total: z.number().optional(),
      limit: z.number().optional(),
      offset: z.number().optional(),
      next: z.string().nullable().optional(),
    })
    .optional(),
});

export const rawPlaylistOwnerSchema = z.object({
  id: z.string(),
  display_name: z.string().nullable().optional(),
  external_urls: rawExternalUrlsSchema,
});

export const rawPlaylistSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable().optional(),
  uri: z.string(),
  external_urls: rawExternalUrlsSchema,
  images: z.array(rawImageSchema).nullable().optional(),
  owner: rawPlaylistOwnerSchema,
  public: z.boolean().nullable().optional(),
  collaborative: z.boolean().optional(),
  snapshot_id: z.string().optional(),
  tracks: z.object({ total: z.number().optional() }).nullable().optional(),
  items: z.object({ total: z.number().optional() }).nullable().optional(),
  followers: z.object({ total: z.number().optional() }).nullable().optional(),
});

const rawTrackOrEpisodeUnion = z.union([
  rawTrackSchema.extend({ type: z.literal('track') }),
  rawEpisodeSchema.extend({ type: z.literal('episode') }),
  rawTrackSchema,
  rawEpisodeSchema,
]);

export const rawPlaylistItemEntrySchema = z.object({
  added_at: z.string().nullable().optional(),
  added_by: z.object({ id: z.string().optional() }).nullable().optional(),
  is_local: z.boolean().optional(),
  // 2026 `/playlists/{id}/items` uses `item`, legacy `/tracks` uses `track`
  item: rawTrackOrEpisodeUnion.nullable().optional(),
  track: rawTrackOrEpisodeUnion.nullable().optional(),
});

export const rawPlaylistItemsPageSchema = z.object({
  items: z.array(rawPlaylistItemEntrySchema.nullable()),
  total: z.number().optional(),
  limit: z.number().optional(),
  offset: z.number().optional(),
  next: z.string().nullable().optional(),
});

export const rawDeviceSchema = z.object({
  id: z.string().nullable().optional(),
  name: z.string(),
  type: z.string(),
  is_active: z.boolean().optional(),
  is_restricted: z.boolean().optional(),
  is_private_session: z.boolean().optional(),
  volume_percent: z.number().nullable().optional(),
  supports_volume: z.boolean().optional(),
});

export const rawDevicesResponseSchema = z.object({
  devices: z.array(rawDeviceSchema),
});

export const rawPlaybackContextSchema = z
  .object({
    type: z.string(),
    uri: z.string(),
    external_urls: rawExternalUrlsSchema,
  })
  .nullable()
  .optional();

export const rawPlaybackStateSchema = z.object({
  is_playing: z.boolean().optional(),
  timestamp: z.number().optional(),
  progress_ms: z.number().nullable().optional(),
  shuffle_state: z.boolean().optional(),
  repeat_state: z.enum(['off', 'track', 'context']).optional(),
  currently_playing_type: z.string().optional(),
  device: rawDeviceSchema.nullable().optional(),
  context: rawPlaybackContextSchema,
  item: rawTrackOrEpisodeUnion.nullable().optional(),
  actions: z
    .object({
      disallows: z
        .object({
          pausing: z.boolean().optional(),
          resuming: z.boolean().optional(),
          seeking: z.boolean().optional(),
          skipping_next: z.boolean().optional(),
          skipping_prev: z.boolean().optional(),
          toggling_shuffle: z.boolean().optional(),
          toggling_repeat_context: z.boolean().optional(),
          toggling_repeat_track: z.boolean().optional(),
          transferring_playback: z.boolean().optional(),
        })
        .optional(),
    })
    .nullable()
    .optional(),
});

export const rawQueueResponseSchema = z.object({
  currently_playing: rawTrackOrEpisodeUnion.nullable().optional(),
  queue: z.array(rawTrackOrEpisodeUnion.nullable()).optional(),
});

export const rawRecentPlaySchema = z.object({
  played_at: z.string(),
  track: rawTrackSchema,
  context: rawPlaybackContextSchema,
});

export const rawRecentResponseSchema = z.object({
  items: z.array(rawRecentPlaySchema),
  cursors: z
    .object({
      before: z.string().nullable().optional(),
      after: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  limit: z.number().optional(),
  next: z.string().nullable().optional(),
});

export const rawSpotifyMeSchema = z.object({
  id: z.string(),
  display_name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  product: z.string().nullable().optional(),
  images: z.array(rawImageSchema).nullable().optional(),
});

export function rawPageSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema.nullable()),
    total: z.number().optional(),
    limit: z.number().optional(),
    offset: z.number().optional(),
    next: z.string().nullable().optional(),
  });
}

export const rawFollowedArtistsResponseSchema = z.object({
  artists: z.object({
    items: z.array(rawArtistSchema.nullable()),
    total: z.number().optional(),
    limit: z.number().optional(),
    next: z.string().nullable().optional(),
    cursors: z
      .object({
        after: z.string().nullable().optional(),
      })
      .nullable()
      .optional(),
  }),
});

export const rawSearchResponseSchema = z.object({
  tracks: z.object({ items: z.array(rawTrackSchema.nullable()) }).optional(),
  artists: z.object({ items: z.array(rawArtistSchema.nullable()) }).optional(),
  albums: z.object({ items: z.array(rawAlbumSummarySchema.nullable()) }).optional(),
  playlists: z.object({ items: z.array(rawPlaylistSummarySchema.nullable()) }).optional(),
  shows: z.object({ items: z.array(rawShowDetailSchema.nullable()) }).optional(),
  episodes: z.object({ items: z.array(rawEpisodeSchema.nullable()) }).optional(),
  audiobooks: z.object({ items: z.array(rawAudiobookSchema.nullable()) }).optional(),
});

// ---------------------------------------------------------------------------
// Mappers: Raw Spotify -> Client-safe DTOs
// ---------------------------------------------------------------------------

export function mapArtistSummary(raw: z.infer<typeof rawArtistSummarySchema>): ArtistSummaryDto {
  const id = raw.id ?? '';
  return {
    id,
    name: raw.name,
    uri: raw.uri ?? '',
    spotifyUrl: safeSpotifyUrl(raw.external_urls?.spotify, 'artist', id),
  };
}

export function mapArtist(raw: z.infer<typeof rawArtistSchema>): ArtistDto {
  return {
    ...mapArtistSummary(raw),
    images: filterImages(raw.images),
    genres: Array.isArray(raw.genres) ? raw.genres : [],
    followersTotal: raw.followers?.total,
    popularity: raw.popularity,
  };
}

export function mapTrackAlbumSummary(
  raw: z.infer<typeof rawTrackAlbumSchema>
): TrackAlbumSummaryDto {
  const id = raw.id ?? '';
  return {
    id,
    name: raw.name,
    uri: raw.uri ?? '',
    spotifyUrl: safeSpotifyUrl(raw.external_urls?.spotify, 'album', id),
    images: filterImages(raw.images),
    releaseDate: raw.release_date,
  };
}

export function mapAlbumSummary(raw: z.infer<typeof rawAlbumSummarySchema>): AlbumSummaryDto {
  const id = raw.id ?? '';
  return {
    id,
    name: raw.name,
    uri: raw.uri ?? '',
    spotifyUrl: safeSpotifyUrl(raw.external_urls?.spotify, 'album', id),
    albumType: raw.album_type ?? 'album',
    releaseDate: raw.release_date ?? '',
    totalTracks: raw.total_tracks ?? 0,
    images: filterImages(raw.images),
    artists: (raw.artists ?? []).map(mapArtistSummary),
  };
}

export function mapTrack(
  raw: z.infer<typeof rawTrackSchema>,
  fallbackAlbum?: TrackAlbumSummaryDto
): TrackDto {
  const id = raw.id ?? '';
  const isLocal = Boolean(raw.is_local) || raw.uri.startsWith('spotify:local:');
  const album: TrackAlbumSummaryDto = raw.album
    ? mapTrackAlbumSummary(raw.album)
    : (fallbackAlbum ?? {
        id: '',
        name: '',
        uri: '',
        spotifyUrl: 'https://open.spotify.com',
        images: [],
      });

  return {
    id,
    name: raw.name,
    uri: raw.uri,
    spotifyUrl: isLocal ? '' : safeSpotifyUrl(raw.external_urls?.spotify, 'track', id),
    durationMs: raw.duration_ms ?? 0,
    explicit: Boolean(raw.explicit),
    trackNumber: raw.track_number,
    discNumber: raw.disc_number,
    isPlayable: raw.is_playable,
    isLocal,
    artists: (raw.artists ?? []).map(mapArtistSummary).filter((a) => a.name.length > 0),
    album,
    popularity: raw.popularity,
  };
}

export function mapAlbumDetail(raw: z.infer<typeof rawAlbumDetailSchema>): AlbumDto {
  const summary = mapAlbumSummary(raw);
  const albumForTracks: TrackAlbumSummaryDto = {
    id: summary.id,
    name: summary.name,
    uri: summary.uri,
    spotifyUrl: summary.spotifyUrl,
    images: summary.images,
    releaseDate: summary.releaseDate,
  };

  let tracks: PaginatedResponse<TrackDto> | undefined;
  if (raw.tracks) {
    const items = raw.tracks.items
      .filter((t): t is NonNullable<typeof t> => t !== null)
      .map((t) => mapTrack(t, albumForTracks));
    const limit = raw.tracks.limit ?? items.length;
    const offset = raw.tracks.offset ?? 0;
    const total = raw.tracks.total ?? items.length;
    tracks = {
      items,
      total,
      limit,
      offset,
      hasMore: Boolean(raw.tracks.next) || offset + items.length < total,
    };
  }

  return {
    ...summary,
    label: raw.label,
    copyrights: raw.copyrights?.map((c) => c.text),
    tracks,
  };
}

function mapResumePoint(
  raw: z.infer<typeof rawResumePointSchema>
): ResumePointDto | null {
  if (!raw) return null;
  return {
    fullyPlayed: Boolean(raw.fully_played),
    resumePositionMs: raw.resume_position_ms ?? 0,
  };
}

export function mapShowSummary(raw: z.infer<typeof rawShowSummarySchema>): ShowSummaryDto {
  return {
    id: raw.id,
    name: raw.name,
    publisher: raw.publisher ?? '',
    uri: raw.uri,
    spotifyUrl: safeSpotifyUrl(raw.external_urls?.spotify, 'show', raw.id),
    images: filterImages(raw.images),
  };
}

export function mapEpisode(raw: z.infer<typeof rawEpisodeSchema>): EpisodeDto {
  return {
    id: raw.id,
    name: raw.name,
    description: decodeHtmlEntities(raw.description),
    uri: raw.uri,
    spotifyUrl: safeSpotifyUrl(raw.external_urls?.spotify, 'episode', raw.id),
    durationMs: raw.duration_ms ?? 0,
    explicit: Boolean(raw.explicit),
    releaseDate: raw.release_date ?? '',
    images: filterImages(raw.images),
    resumePoint: mapResumePoint(raw.resume_point),
    show: raw.show ? mapShowSummary(raw.show) : undefined,
  };
}

export function mapShowDetail(raw: z.infer<typeof rawShowDetailSchema>): ShowDto {
  const summary = mapShowSummary(raw);
  let episodes: PaginatedResponse<EpisodeDto> | undefined;
  if (raw.episodes) {
    const items = raw.episodes.items
      .filter((e): e is NonNullable<typeof e> => e !== null)
      .map(mapEpisode);
    const limit = raw.episodes.limit ?? items.length;
    const offset = raw.episodes.offset ?? 0;
    const total = raw.episodes.total ?? items.length;
    episodes = {
      items,
      total,
      limit,
      offset,
      hasMore: Boolean(raw.episodes.next) || offset + items.length < total,
    };
  }

  return {
    ...summary,
    description: decodeHtmlEntities(raw.description),
    totalEpisodes: raw.total_episodes ?? 0,
    explicit: Boolean(raw.explicit),
    episodes,
  };
}

export function mapChapter(raw: z.infer<typeof rawChapterSchema>): ChapterSummaryDto {
  return {
    id: raw.id,
    name: raw.name,
    uri: raw.uri,
    spotifyUrl: safeSpotifyUrl(raw.external_urls?.spotify, 'episode', raw.id),
    durationMs: raw.duration_ms ?? 0,
    chapterNumber: raw.chapter_number ?? 0,
    releaseDate: raw.release_date ?? '',
    resumePoint: mapResumePoint(raw.resume_point),
  };
}

export function mapAudiobook(raw: z.infer<typeof rawAudiobookSchema>): AudiobookDto {
  let chapters: PaginatedResponse<ChapterSummaryDto> | undefined;
  if (raw.chapters) {
    const items = raw.chapters.items
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .map(mapChapter);
    const limit = raw.chapters.limit ?? items.length;
    const offset = raw.chapters.offset ?? 0;
    const total = raw.chapters.total ?? items.length;
    chapters = {
      items,
      total,
      limit,
      offset,
      hasMore: Boolean(raw.chapters.next) || offset + items.length < total,
    };
  }

  return {
    id: raw.id,
    name: raw.name,
    description: decodeHtmlEntities(raw.description),
    authors: (raw.authors ?? []).map((a) => a.name),
    narrators: (raw.narrators ?? []).map((n) => n.name),
    publisher: raw.publisher ?? '',
    uri: raw.uri,
    spotifyUrl: safeSpotifyUrl(raw.external_urls?.spotify, 'show', raw.id),
    images: filterImages(raw.images),
    totalChapters: raw.total_chapters ?? 0,
    explicit: Boolean(raw.explicit),
    chapters,
  };
}

export function mapPlaylistSummary(
  raw: z.infer<typeof rawPlaylistSummarySchema>
): PlaylistSummaryDto {
  return {
    id: raw.id,
    name: raw.name,
    description: decodeHtmlEntities(raw.description),
    uri: raw.uri,
    spotifyUrl: safeSpotifyUrl(raw.external_urls?.spotify, 'playlist', raw.id),
    images: filterImages(raw.images),
    owner: {
      id: raw.owner.id,
      displayName: raw.owner.display_name ?? null,
      spotifyUrl: safeNullableSpotifyUrl(raw.owner.external_urls?.spotify),
    },
    isPublic: raw.public ?? null,
    collaborative: Boolean(raw.collaborative),
    totalTracks: raw.items?.total ?? raw.tracks?.total ?? 0,
    snapshotId: raw.snapshot_id ?? '',
  };
}

function isRawEpisode(
  raw: z.infer<typeof rawTrackOrEpisodeUnion>
): raw is z.infer<typeof rawEpisodeSchema> {
  if (raw.type === 'episode') return true;
  if (raw.type === 'track') return false;
  return 'release_date' in raw && !('artists' in raw);
}

export function mapPlaylistItem(
  raw: z.infer<typeof rawPlaylistItemEntrySchema>
): PlaylistItemDto {
  const payload = raw.item ?? raw.track ?? null;
  if (!payload) {
    return {
      addedAt: raw.added_at ?? null,
      addedById: raw.added_by?.id ?? null,
      isLocal: Boolean(raw.is_local),
      itemType: 'track',
      track: null,
      episode: null,
    };
  }

  if (isRawEpisode(payload)) {
    return {
      addedAt: raw.added_at ?? null,
      addedById: raw.added_by?.id ?? null,
      isLocal: Boolean(raw.is_local),
      itemType: 'episode',
      track: null,
      episode: mapEpisode(payload),
    };
  }

  const mappedTrack = mapTrack(payload);
  const isLocal = Boolean(raw.is_local) || Boolean(mappedTrack.isLocal);
  return {
    addedAt: raw.added_at ?? null,
    addedById: raw.added_by?.id ?? null,
    isLocal,
    itemType: 'track',
    track: { ...mappedTrack, isLocal },
    episode: null,
  };
}

export function mapPlaylistDetail(
  raw: z.infer<typeof rawPlaylistSummarySchema>,
  itemsPage: PaginatedResponse<PlaylistItemDto>,
  canEdit: boolean
): PlaylistDetailDto {
  return {
    ...mapPlaylistSummary(raw),
    followersTotal: raw.followers?.total,
    canEdit,
    items: itemsPage,
  };
}

export function mapDevice(raw: z.infer<typeof rawDeviceSchema>): DeviceDto {
  return {
    id: raw.id ?? null,
    name: raw.name,
    type: raw.type,
    isActive: Boolean(raw.is_active),
    isRestricted: Boolean(raw.is_restricted),
    isPrivateSession: Boolean(raw.is_private_session),
    volumePercent: raw.volume_percent ?? null,
    supportsVolume: raw.supports_volume ?? true,
  };
}

export function mapPlaybackContext(
  raw: z.infer<typeof rawPlaybackContextSchema>
): PlaybackContextDto | null {
  if (!raw) return null;
  return {
    type: raw.type,
    uri: raw.uri,
    spotifyUrl: safeNullableSpotifyUrl(raw.external_urls?.spotify),
  };
}

export function mapPlaybackState(
  raw: z.infer<typeof rawPlaybackStateSchema>
): PlaybackStateDto {
  const dis = raw.actions?.disallows;
  const disallows: PlaybackDisallowsDto = dis
    ? {
        pausing: dis.pausing,
        resuming: dis.resuming,
        seeking: dis.seeking,
        skippingNext: dis.skipping_next,
        skippingPrev: dis.skipping_prev,
        togglingShuffle: dis.toggling_shuffle,
        togglingRepeatContext: dis.toggling_repeat_context,
        togglingRepeatTrack: dis.toggling_repeat_track,
        transferringPlayback: dis.transferring_playback,
      }
    : {};

  let item: TrackDto | EpisodeDto | null = null;
  let itemType: 'track' | 'episode' | null = null;
  if (raw.item) {
    if (isRawEpisode(raw.item)) {
      item = mapEpisode(raw.item);
      itemType = 'episode';
    } else {
      item = mapTrack(raw.item);
      itemType = 'track';
    }
  }

  const rawType = raw.currently_playing_type;
  const currentlyPlayingType: PlaybackStateDto['currentlyPlayingType'] =
    rawType === 'track' || rawType === 'episode' || rawType === 'ad'
      ? rawType
      : 'unknown';

  return {
    isPlaying: Boolean(raw.is_playing),
    timestamp: raw.timestamp ?? Date.now(),
    progressMs: raw.progress_ms ?? null,
    shuffleState: Boolean(raw.shuffle_state),
    repeatState: raw.repeat_state ?? 'off',
    currentlyPlayingType,
    device: raw.device ? mapDevice(raw.device) : null,
    context: mapPlaybackContext(raw.context),
    item,
    itemType,
    disallows,
  };
}

export function mapQueue(raw: z.infer<typeof rawQueueResponseSchema>): QueueDto {
  let currentlyPlaying: TrackDto | EpisodeDto | null = null;
  let currentlyPlayingType: 'track' | 'episode' | null = null;

  if (raw.currently_playing) {
    if (isRawEpisode(raw.currently_playing)) {
      currentlyPlaying = mapEpisode(raw.currently_playing);
      currentlyPlayingType = 'episode';
    } else {
      currentlyPlaying = mapTrack(raw.currently_playing);
      currentlyPlayingType = 'track';
    }
  }

  const queue: QueueItemDto[] = [];
  for (const entry of raw.queue ?? []) {
    if (!entry) continue;
    if (isRawEpisode(entry)) {
      queue.push({ itemType: 'episode', item: mapEpisode(entry) });
    } else {
      queue.push({ itemType: 'track', item: mapTrack(entry) });
    }
  }

  return {
    currentlyPlaying,
    currentlyPlayingType,
    queue,
  };
}

export function mapRecentPlay(raw: z.infer<typeof rawRecentPlaySchema>): RecentPlayDto {
  return {
    playedAt: raw.played_at,
    track: mapTrack(raw.track),
    context: mapPlaybackContext(raw.context),
  };
}

export function mapSearchResults(
  query: string,
  raw: z.infer<typeof rawSearchResponseSchema>
): SearchResultsDto {
  return {
    query,
    tracks: (raw.tracks?.items ?? [])
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .map((t) => mapTrack(t)),
    artists: (raw.artists?.items ?? [])
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .map(mapArtist),
    albums: (raw.albums?.items ?? [])
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .map(mapAlbumSummary),
    playlists: (raw.playlists?.items ?? [])
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .map(mapPlaylistSummary),
    shows: (raw.shows?.items ?? [])
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .map(mapShowDetail),
    episodes: (raw.episodes?.items ?? [])
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .map(mapEpisode),
    audiobooks: (raw.audiobooks?.items ?? [])
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .map(mapAudiobook),
  };
}
