import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import {
  getSavedAlbums,
  getSavedAudiobooks,
  getSavedEpisodes,
  getSavedShows,
  getSavedTracks,
} from '@/lib/spotify/endpoints/library';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

const kindSchema = z.enum(['tracks', 'albums', 'shows', 'episodes', 'audiobooks']);
const querySchema = z
  .object({
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ kind: string }> }
) {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/library/[kind]',
    });

    const { kind: rawKind } = await context.params;
    const kind = kindSchema.parse(rawKind);

    const rawParams: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });
    const page = querySchema.parse(rawParams);

    switch (kind) {
      case 'tracks':
        return jsonNoStore(await getSavedTracks(ctx.userId, page));
      case 'albums':
        return jsonNoStore(await getSavedAlbums(ctx.userId, page));
      case 'shows':
        return jsonNoStore(await getSavedShows(ctx.userId, page));
      case 'episodes':
        return jsonNoStore(await getSavedEpisodes(ctx.userId, page));
      case 'audiobooks':
        return jsonNoStore(await getSavedAudiobooks(ctx.userId, page));
    }
  } catch (err) {
    return toErrorResponse(err);
  }
}
