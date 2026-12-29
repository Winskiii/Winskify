import 'server-only';
import { z } from 'zod';
import { getUser } from '@/lib/db/users';
import { spotifyFetch } from '@/lib/spotify/client';
import { SpotifyApiError } from '@/lib/spotify/errors';
import { spotifyIdSchema, spotifyUserIdSchema } from '@/lib/spotify/ids';
import {
  mapArtist,
  rawFollowedArtistsResponseSchema,
} from '@/lib/spotify/schemas';
import type { ArtistDto, PaginatedResponse } from '@/lib/types/spotify-dto';

const booleanArraySchema = z.array(z.boolean());

export type FollowTargetType = 'artist' | 'user' | 'playlist';

export interface FollowedArtistsOptions {
  after?: string;
  limit?: number;
}

export async function getFollowedArtists(
  userId: string,
  options: FollowedArtistsOptions = {}
): Promise<PaginatedResponse<ArtistDto>> {
  const limit =
    options.limit !== undefined && Number.isFinite(options.limit)
      ? Math.min(Math.max(Math.trunc(options.limit), 1), 50)
      : 20;

  if (options.after !== undefined) {
    spotifyIdSchema.parse(options.after);
  }

  let raw;
  try {
    raw = await spotifyFetch(userId, '/me/following', {
      query: {
        type: 'artist',
        limit,
        after: options.after,
      },
      schema: rawFollowedArtistsResponseSchema,
      capability: 'followArtists',
    });
  } catch (err) {
    if (err instanceof SpotifyApiError && err.code === 'validation' && limit > 10) {
      raw = await spotifyFetch(userId, '/me/following', {
        query: {
          type: 'artist',
          limit: 10,
          after: options.after,
        },
        schema: rawFollowedArtistsResponseSchema,
        capability: 'followArtists',
      });
    } else {
      throw err;
    }
  }

  const items = raw.artists.items
    .filter((a): a is NonNullable<typeof a> => a !== null)
    .map(mapArtist);
  const nextCursor = raw.artists.cursors?.after ?? null;

  return {
    items,
    total: raw.artists.total,
    limit: raw.artists.limit ?? limit,
    nextCursor,
    hasMore: Boolean(nextCursor && raw.artists.next),
  };
}

function validateTargetIds(targetType: FollowTargetType, rawIds: string[]): string[] {
  const max = targetType === 'playlist' ? 10 : 50;
  const schema =
    targetType === 'user'
      ? z.array(spotifyUserIdSchema).min(1).max(max)
      : z.array(spotifyIdSchema).min(1).max(max);
  return Array.from(new Set(schema.parse(rawIds)));
}

export async function checkFollowing(
  userId: string,
  targetType: FollowTargetType,
  rawIds: string[]
): Promise<{ following: Record<string, boolean> }> {
  const ids = validateTargetIds(targetType, rawIds);
  const following: Record<string, boolean> = {};

  if (targetType === 'artist' || targetType === 'user') {
    const res = await spotifyFetch(userId, '/me/following/contains', {
      query: { type: targetType, ids: ids.join(',') },
      schema: booleanArraySchema,
      capability: 'followArtists',
    });
    ids.forEach((id, idx) => {
      following[id] = Boolean(res[idx]);
    });
    return { following };
  }

  const me = await getUser(userId);
  if (!me) {
    throw new SpotifyApiError('unauthenticated', 401);
  }

  await Promise.all(
    ids.map(async (playlistId) => {
      const res = await spotifyFetch(
        userId,
        `/playlists/${playlistId}/followers/contains`,
        {
          query: { ids: me.spotify_user_id },
          schema: booleanArraySchema,
          capability: 'followPlaylists',
        }
      );
      following[playlistId] = Boolean(res[0]);
    })
  );

  return { following };
}

export async function modifyFollow(
  userId: string,
  op: 'follow' | 'unfollow',
  targetType: FollowTargetType,
  rawIds: string[]
): Promise<{ op: 'follow' | 'unfollow'; targetType: FollowTargetType; ids: string[] }> {
  const ids = validateTargetIds(targetType, rawIds);
  const method = op === 'follow' ? 'PUT' : 'DELETE';

  if (targetType === 'artist' || targetType === 'user') {
    await spotifyFetch<null>(userId, '/me/following', {
      method,
      query: { type: targetType, ids: ids.join(',') },
      body: { ids },
      capability: 'followArtists',
    });
    return { op, targetType, ids };
  }

  for (const playlistId of ids) {
    await spotifyFetch<null>(userId, `/playlists/${playlistId}/followers`, {
      method,
      body: op === 'follow' ? { public: false } : undefined,
      capability: 'followPlaylists',
    });
  }

  return { op, targetType, ids };
}
