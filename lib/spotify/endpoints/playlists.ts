import 'server-only';
import { z } from 'zod';
import { UnauthenticatedError } from '@/lib/auth/require-user';
import { getUser } from '@/lib/db/users';
import { spotifyFetch } from '@/lib/spotify/client';
import { SpotifyApiError } from '@/lib/spotify/errors';
import {
  spotifyIdSchema,
  spotifyPlayableUriSchema,
  spotifySnapshotIdSchema,
} from '@/lib/spotify/ids';
import {
  mapPlaylistDetail,
  mapPlaylistItem,
  mapPlaylistSummary,
  rawPageSchema,
  rawPlaylistItemsPageSchema,
  rawPlaylistSummarySchema,
} from '@/lib/spotify/schemas';
import type {
  PaginatedResponse,
  PlaylistDetailDto,
  PlaylistItemDto,
  PlaylistSummaryDto,
} from '@/lib/types/spotify-dto';

const playlistsPageSchema = rawPageSchema(rawPlaylistSummarySchema);
const snapshotResponseSchema = z.object({
  snapshot_id: z.string(),
});

export const createPlaylistSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    description: z.string().max(300).optional(),
    isPublic: z.boolean().optional(),
    collaborative: z.boolean().optional(),
  })
  .strict();

export const updatePlaylistDetailsSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    description: z.string().max(300).optional(),
    isPublic: z.boolean().optional(),
    collaborative: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.description !== undefined ||
      data.isPublic !== undefined ||
      data.collaborative !== undefined,
    'At least one playlist field must be provided'
  );

export const addPlaylistItemsSchema = z
  .object({
    uris: z.array(spotifyPlayableUriSchema).min(1).max(100),
    position: z.number().int().min(0).optional(),
  })
  .strict();

export const removePlaylistItemsSchema = z
  .object({
    uris: z.array(spotifyPlayableUriSchema).min(1).max(100).optional(),
    tracks: z
      .array(
        z
          .object({
            uri: spotifyPlayableUriSchema,
            positions: z.array(z.number().int().min(0)).min(1).max(100),
          })
          .strict()
      )
      .min(1)
      .max(100)
      .optional(),
    snapshotId: spotifySnapshotIdSchema.optional(),
  })
  .strict()
  .refine((val) => Boolean(val.uris?.length || val.tracks?.length), {
    message: 'Provide at least one URI or positioned track to remove',
  });

export const reorderPlaylistItemsSchema = z
  .object({
    rangeStart: z.number().int().min(0),
    insertBefore: z.number().int().min(0),
    rangeLength: z.number().int().min(1).max(100).optional(),
    snapshotId: spotifySnapshotIdSchema.optional(),
  })
  .strict();

export type CreatePlaylistInput = z.infer<typeof createPlaylistSchema>;
export type UpdatePlaylistDetailsInput = z.infer<typeof updatePlaylistDetailsSchema>;
export type AddPlaylistItemsInput = z.infer<typeof addPlaylistItemsSchema>;
export type RemovePlaylistItemsInput = z.infer<typeof removePlaylistItemsSchema>;
export type ReorderPlaylistItemsInput = z.infer<typeof reorderPlaylistItemsSchema>;

function isItemsEndpointFallbackError(err: unknown): boolean {
  return (
    err instanceof SpotifyApiError &&
    (err.code === 'not_found' || err.code === 'validation')
  );
}

/**
 * Verifies server-side playlist ownership (`owner.id === me.spotifyUserId || collaborative`)
 * BEFORE any mutating call to Spotify (Security Bible SB-17, TRD §9).
 */
export async function assertPlaylistOwnership(
  userId: string,
  playlistId: string
): Promise<void> {
  const validId = spotifyIdSchema.parse(playlistId);
  const [me, playlist] = await Promise.all([
    getUser(userId),
    spotifyFetch(userId, `/playlists/${validId}`, {
      query: { fields: 'id,name,uri,owner,collaborative,public,snapshot_id' },
      schema: rawPlaylistSummarySchema,
    }),
  ]);

  if (!me) {
    throw new UnauthenticatedError('User record not found');
  }

  const canEdit =
    playlist.owner.id === me.spotify_user_id || Boolean(playlist.collaborative);

  if (!canEdit) {
    throw new SpotifyApiError(
      'forbidden',
      403,
      'You do not have permission to modify this playlist'
    );
  }
}

export async function getUserPlaylists(
  userId: string,
  options: { offset?: number; limit?: number } = {}
): Promise<PaginatedResponse<PlaylistSummaryDto>> {
  const limit =
    options.limit !== undefined && Number.isFinite(options.limit)
      ? Math.min(Math.max(Math.trunc(options.limit), 1), 50)
      : 20;
  const offset =
    options.offset !== undefined && Number.isFinite(options.offset)
      ? Math.max(Math.trunc(options.offset), 0)
      : 0;

  const raw = await spotifyFetch(userId, '/me/playlists', {
    query: { offset, limit },
    schema: playlistsPageSchema,
  });

  const items = raw.items
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .map(mapPlaylistSummary);
  const total = raw.total ?? items.length;

  return {
    items,
    total,
    limit: raw.limit ?? limit,
    offset: raw.offset ?? offset,
    hasMore: Boolean(raw.next) || offset + items.length < total,
  };
}

export async function getPlaylistDetail(
  userId: string,
  playlistId: string,
  options: { offset?: number; limit?: number } = {}
): Promise<PlaylistDetailDto> {
  const validId = spotifyIdSchema.parse(playlistId);
  const limit =
    options.limit !== undefined && Number.isFinite(options.limit)
      ? Math.min(Math.max(Math.trunc(options.limit), 1), 50)
      : 50;
  const offset =
    options.offset !== undefined && Number.isFinite(options.offset)
      ? Math.max(Math.trunc(options.offset), 0)
      : 0;

  const [me, rawPlaylist, rawItemsPage] = await Promise.all([
    getUser(userId),
    spotifyFetch(userId, `/playlists/${validId}`, {
      schema: rawPlaylistSummarySchema,
    }),
    (async () => {
      try {
        return await spotifyFetch(userId, `/playlists/${validId}/items`, {
          query: { offset, limit, additional_types: 'track,episode' },
          schema: rawPlaylistItemsPageSchema,
        });
      } catch (err) {
        if (!isItemsEndpointFallbackError(err)) {
          throw err;
        }
        return spotifyFetch(userId, `/playlists/${validId}/tracks`, {
          query: { offset, limit, additional_types: 'track,episode' },
          schema: rawPlaylistItemsPageSchema,
        });
      }
    })(),
  ]);

  const mappedItems: PlaylistItemDto[] = rawItemsPage.items
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .map(mapPlaylistItem);

  const total = rawItemsPage.total ?? mappedItems.length;
  const itemsPage: PaginatedResponse<PlaylistItemDto> = {
    items: mappedItems,
    total,
    limit: rawItemsPage.limit ?? limit,
    offset: rawItemsPage.offset ?? offset,
    hasMore: Boolean(rawItemsPage.next) || offset + mappedItems.length < total,
  };

  const canEdit = Boolean(
    me && (rawPlaylist.owner.id === me.spotify_user_id || rawPlaylist.collaborative)
  );

  return mapPlaylistDetail(rawPlaylist, itemsPage, canEdit);
}

export async function createPlaylist(
  userId: string,
  rawInput: CreatePlaylistInput
): Promise<PlaylistSummaryDto> {
  const input = createPlaylistSchema.parse(rawInput);
  const collaborative = Boolean(input.collaborative);
  // Spotify requires collaborative playlists to be private (public=false)
  const isPublic = collaborative ? false : (input.isPublic ?? false);

  const raw = await spotifyFetch(userId, '/me/playlists', {
    method: 'POST',
    body: {
      name: input.name,
      description: input.description ?? '',
      public: isPublic,
      collaborative,
    },
    schema: rawPlaylistSummarySchema,
  });

  return mapPlaylistSummary(raw);
}

export async function updatePlaylistDetails(
  userId: string,
  playlistId: string,
  rawInput: UpdatePlaylistDetailsInput
): Promise<void> {
  const validId = spotifyIdSchema.parse(playlistId);
  const input = updatePlaylistDetailsSchema.parse(rawInput);

  await assertPlaylistOwnership(userId, validId);

  const body: Record<string, unknown> = {};
  if (input.name !== undefined) body.name = input.name;
  if (input.description !== undefined) body.description = input.description;
  if (input.collaborative !== undefined) {
    body.collaborative = input.collaborative;
    if (input.collaborative) {
      body.public = false;
    } else if (input.isPublic !== undefined) {
      body.public = input.isPublic;
    }
  } else if (input.isPublic !== undefined) {
    body.public = input.isPublic;
  }

  await spotifyFetch<null>(userId, `/playlists/${validId}`, {
    method: 'PUT',
    body,
  });
}

export async function addPlaylistItems(
  userId: string,
  playlistId: string,
  rawInput: AddPlaylistItemsInput
): Promise<{ snapshotId: string }> {
  const validId = spotifyIdSchema.parse(playlistId);
  const input = addPlaylistItemsSchema.parse(rawInput);

  await assertPlaylistOwnership(userId, validId);

  const body: Record<string, unknown> = {
    uris: input.uris,
    ...(input.position !== undefined ? { position: input.position } : {}),
  };

  let res: { snapshot_id: string };
  try {
    res = await spotifyFetch(userId, `/playlists/${validId}/items`, {
      method: 'POST',
      body,
      schema: snapshotResponseSchema,
    });
  } catch (err) {
    if (!isItemsEndpointFallbackError(err)) {
      throw err;
    }
    res = await spotifyFetch(userId, `/playlists/${validId}/tracks`, {
      method: 'POST',
      body,
      schema: snapshotResponseSchema,
    });
  }

  return { snapshotId: res.snapshot_id };
}

export async function removePlaylistItems(
  userId: string,
  playlistId: string,
  rawInput: RemovePlaylistItemsInput
): Promise<{ snapshotId: string }> {
  const validId = spotifyIdSchema.parse(playlistId);
  const input = removePlaylistItemsSchema.parse(rawInput);

  await assertPlaylistOwnership(userId, validId);

  const itemsPayload = input.tracks
    ? input.tracks.map((t) => ({ uri: t.uri, positions: t.positions }))
    : (input.uris ?? []).map((uri) => ({ uri }));
  let res: { snapshot_id: string };
  if (input.tracks) {
    // Positioned removal requires /tracks endpoint so only exact duplicate indices are deleted
    res = await spotifyFetch(userId, `/playlists/${validId}/tracks`, {
      method: 'DELETE',
      body: {
        tracks: itemsPayload,
        ...(input.snapshotId ? { snapshot_id: input.snapshotId } : {}),
      },
      schema: snapshotResponseSchema,
    });
  } else {
    try {
      res = await spotifyFetch(userId, `/playlists/${validId}/items`, {
        method: 'DELETE',
        body: {
          items: itemsPayload,
          ...(input.snapshotId ? { snapshot_id: input.snapshotId } : {}),
        },
        schema: snapshotResponseSchema,
      });
    } catch (err) {
      if (!isItemsEndpointFallbackError(err)) {
        throw err;
      }
      res = await spotifyFetch(userId, `/playlists/${validId}/tracks`, {
        method: 'DELETE',
        body: {
          tracks: itemsPayload,
          ...(input.snapshotId ? { snapshot_id: input.snapshotId } : {}),
        },
        schema: snapshotResponseSchema,
      });
    }
  }

  return { snapshotId: res.snapshot_id };
}

export async function reorderPlaylistItems(
  userId: string,
  playlistId: string,
  rawInput: ReorderPlaylistItemsInput
): Promise<{ snapshotId: string }> {
  const validId = spotifyIdSchema.parse(playlistId);
  const input = reorderPlaylistItemsSchema.parse(rawInput);

  await assertPlaylistOwnership(userId, validId);

  const body: Record<string, unknown> = {
    range_start: input.rangeStart,
    insert_before: input.insertBefore,
    range_length: input.rangeLength ?? 1,
    ...(input.snapshotId ? { snapshot_id: input.snapshotId } : {}),
  };

  let res: { snapshot_id: string };
  try {
    res = await spotifyFetch(userId, `/playlists/${validId}/items`, {
      method: 'PUT',
      body,
      schema: snapshotResponseSchema,
    });
  } catch (err) {
    if (!isItemsEndpointFallbackError(err)) {
      throw err;
    }
    res = await spotifyFetch(userId, `/playlists/${validId}/tracks`, {
      method: 'PUT',
      body,
      schema: snapshotResponseSchema,
    });
  }

  return { snapshotId: res.snapshot_id };
}

export async function uploadPlaylistCover(
  userId: string,
  playlistId: string,
  base64Jpeg: string
): Promise<void> {
  const validId = spotifyIdSchema.parse(playlistId);
  await assertPlaylistOwnership(userId, validId);

  await spotifyFetch<null>(userId, `/playlists/${validId}/images`, {
    method: 'PUT',
    rawBody: base64Jpeg,
    contentType: 'image/jpeg',
    capability: 'playlistCover',
  });
}
