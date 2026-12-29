import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import {
  getListeningInsights,
  getTopArtists,
  getTopGenres,
  getTopTracks,
} from '@/lib/spotify/endpoints/top';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';
import { timeRangeSchema } from '@/lib/spotify/ids';

export const dynamic = 'force-dynamic';

const querySchema = z
  .object({
    type: z.enum(['tracks', 'artists', 'genres', 'insights']).default('tracks'),
    range: timeRangeSchema.default('medium_term'),
    offset: z.coerce.number().int().min(0).max(49).default(0),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/top',
    });

    const sp = request.nextUrl.searchParams;
    const rawParams: Record<string, string> = {};
    sp.forEach((value, key) => {
      rawParams[key] = value;
    });

    const parsed = querySchema.parse(rawParams);
    const result =
      parsed.type === 'tracks'
        ? await getTopTracks(ctx.userId, {
            range: parsed.range,
            offset: parsed.offset,
            limit: parsed.limit,
          })
        : parsed.type === 'artists'
          ? await getTopArtists(ctx.userId, {
              range: parsed.range,
              offset: parsed.offset,
              limit: parsed.limit,
              includeStats: true,
            })
          : parsed.type === 'genres'
            ? await getTopGenres(ctx.userId, {
                range: parsed.range,
              })
            : await getListeningInsights(ctx.userId, {
                range: parsed.range,
              });

    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
