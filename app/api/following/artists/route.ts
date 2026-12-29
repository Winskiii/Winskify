import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import { getFollowedArtists } from '@/lib/spotify/endpoints/follow';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';
import { spotifyIdSchema } from '@/lib/spotify/ids';

export const dynamic = 'force-dynamic';

const querySchema = z
  .object({
    after: spotifyIdSchema.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/following/artists',
    });

    const rawParams: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });
    const parsed = querySchema.parse(rawParams);
    const result = await getFollowedArtists(ctx.userId, parsed);
    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
