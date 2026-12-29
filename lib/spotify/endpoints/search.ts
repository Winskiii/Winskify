import 'server-only';
import { z } from 'zod';
import { spotifyFetch } from '@/lib/spotify/client';
import { mapSearchResults, rawSearchResponseSchema } from '@/lib/spotify/schemas';
import type { SearchResultsDto } from '@/lib/types/spotify-dto';

export const SEARCH_TYPES = [
  'track',
  'artist',
  'album',
  'playlist',
  'show',
  'episode',
  'audiobook',
] as const;

export type SearchType = (typeof SEARCH_TYPES)[number];

const searchParamsSchema = z
  .object({
    query: z.string().trim().min(2, 'Search query must be at least 2 characters').max(100),
    types: z.array(z.enum(SEARCH_TYPES)).min(1).max(SEARCH_TYPES.length).optional(),
    limit: z.number().int().min(1).max(10).optional(),
  })
  .strict();

export type SearchCatalogInput = z.infer<typeof searchParamsSchema>;

/**
 * Searches the Spotify catalog. Limit is strictly clamped to 1..10 per 2026 Spotify Web API.
 */
export async function searchCatalog(
  userId: string,
  rawInput: SearchCatalogInput
): Promise<SearchResultsDto> {
  const input = searchParamsSchema.parse(rawInput);
  const types = input.types ?? ['track', 'artist', 'album', 'playlist'];
  const limit = Math.min(Math.max(input.limit ?? 10, 1), 10);

  const raw = await spotifyFetch(userId, '/search', {
    query: {
      q: input.query,
      type: types.join(','),
      limit,
    },
    schema: rawSearchResponseSchema,
    capability: 'search',
  });

  return mapSearchResults(input.query, raw);
}
