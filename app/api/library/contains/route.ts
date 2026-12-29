import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import { checkLibraryContains } from '@/lib/spotify/endpoints/library';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';
import { spotifyUriSchema } from '@/lib/spotify/ids';

export const dynamic = 'force-dynamic';

const querySchema = z
  .object({
    uris: z.string().min(1),
  })
  .strict();

const urisArraySchema = z.array(spotifyUriSchema).min(1).max(40);

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/library/contains',
    });

    const rawParams: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });
    const { uris: rawUris } = querySchema.parse(rawParams);
    const split = rawUris
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    const uris = urisArraySchema.parse(split);

    const result = await checkLibraryContains(ctx.userId, uris);
    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
