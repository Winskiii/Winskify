import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import {
  getAlbum,
  getArtist,
  getAudiobook,
  getEpisode,
  getShow,
  getTrack,
} from '@/lib/spotify/endpoints/catalog';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';
import { spotifyIdSchema } from '@/lib/spotify/ids';

export const dynamic = 'force-dynamic';

const catalogTypeSchema = z.enum([
  'album',
  'artist',
  'show',
  'audiobook',
  'track',
  'episode',
]);

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ type: string; id: string }> }
) {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/catalog/[type]/[id]',
    });

    const { type: rawType, id: rawId } = await context.params;
    const type = catalogTypeSchema.parse(rawType);
    const id = spotifyIdSchema.parse(rawId);

    switch (type) {
      case 'album':
        return jsonNoStore(await getAlbum(ctx.userId, id));
      case 'artist':
        return jsonNoStore(await getArtist(ctx.userId, id));
      case 'show':
        return jsonNoStore(await getShow(ctx.userId, id));
      case 'audiobook':
        return jsonNoStore(await getAudiobook(ctx.userId, id));
      case 'track':
        return jsonNoStore(await getTrack(ctx.userId, id));
      case 'episode':
        return jsonNoStore(await getEpisode(ctx.userId, id));
    }
  } catch (err) {
    return toErrorResponse(err);
  }
}
