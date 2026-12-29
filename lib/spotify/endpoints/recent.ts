import 'server-only';
import { spotifyFetch } from '@/lib/spotify/client';
import { SpotifyApiError } from '@/lib/spotify/errors';
import { mapRecentPlay, rawRecentResponseSchema } from '@/lib/spotify/schemas';
import type { PaginatedResponse, RecentPlayDto } from '@/lib/types/spotify-dto';

const UNIX_MS_REGEX = /^\d{1,16}$/;

export interface RecentQueryOptions {
  before?: string;
  limit?: number;
}

export async function getRecentlyPlayed(
  userId: string,
  options: RecentQueryOptions = {}
): Promise<PaginatedResponse<RecentPlayDto>> {
  const limit =
    options.limit !== undefined && Number.isFinite(options.limit)
      ? Math.min(Math.max(Math.trunc(options.limit), 1), 50)
      : 50;

  if (options.before !== undefined && !UNIX_MS_REGEX.test(options.before)) {
    throw new SpotifyApiError('validation', 400, 'Invalid before cursor');
  }

  const raw = await spotifyFetch(userId, '/me/player/recently-played', {
    query: {
      limit,
      before: options.before,
    },
    schema: rawRecentResponseSchema,
    capability: 'recentlyPlayed',
  });

  const items = raw.items.map(mapRecentPlay);
  const nextCursor = raw.cursors?.before ?? null;

  return {
    items,
    limit: raw.limit ?? limit,
    nextCursor,
    hasMore: Boolean(nextCursor && items.length > 0),
  };
}
