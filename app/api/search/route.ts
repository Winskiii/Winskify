import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import {
  SEARCH_TYPES,
  searchCatalog,
  type SearchType,
} from '@/lib/spotify/endpoints/search';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

const querySchema = z
  .object({
    q: z.string().trim().min(2, 'Query must be at least 2 characters').max(100),
    types: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(10).default(10),
  })
  .strict();

const typesArraySchema = z.array(z.enum(SEARCH_TYPES)).min(1).max(SEARCH_TYPES.length);

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('search', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/search',
    });

    const rawParams: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });
    const parsed = querySchema.parse(rawParams);

    let types: SearchType[] | undefined;
    if (parsed.types !== undefined) {
      const split = parsed.types
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      types = typesArraySchema.parse(split);
    }

    const results = await searchCatalog(ctx.userId, {
      query: parsed.q,
      types,
      limit: parsed.limit,
    });
    return jsonNoStore(results);
  } catch (err) {
    return toErrorResponse(err);
  }
}
