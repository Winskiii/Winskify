import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import {
  getPlaylistDetail,
  updatePlaylistDetails,
  updatePlaylistDetailsSchema,
} from '@/lib/spotify/endpoints/playlists';
import {
  enforceRateLimit,
  jsonNoStore,
  parseJsonBody,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';
import { spotifyIdSchema } from '@/lib/spotify/ids';

export const dynamic = 'force-dynamic';

const querySchema = z
  .object({
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(50).default(50),
  })
  .strict();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/playlists/[id]',
    });

    const { id: rawId } = await context.params;
    const playlistId = spotifyIdSchema.parse(rawId);

    const rawParams: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });
    const page = querySchema.parse(rawParams);

    const detail = await getPlaylistDetail(ctx.userId, playlistId, page);
    return jsonNoStore(detail);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireMutatingUser(request, '/api/playlists/[id]');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/playlists/[id]',
    });

    const { id: rawId } = await context.params;
    const playlistId = spotifyIdSchema.parse(rawId);

    const raw = await parseJsonBody(request);
    const input = updatePlaylistDetailsSchema.parse(raw);

    await updatePlaylistDetails(ctx.userId, playlistId, input);
    return jsonNoStore({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
