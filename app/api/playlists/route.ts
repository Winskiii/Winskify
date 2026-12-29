import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import { audit } from '@/lib/db/audit';
import { getClientIp, hashIp } from '@/lib/security';
import {
  createPlaylist,
  createPlaylistSchema,
  getUserPlaylists,
} from '@/lib/spotify/endpoints/playlists';
import {
  enforceRateLimit,
  jsonNoStore,
  parseJsonBody,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

const querySchema = z
  .object({
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/playlists',
    });

    const rawParams: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });
    const page = querySchema.parse(rawParams);
    const result = await getUserPlaylists(ctx.userId, page);
    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireMutatingUser(request, '/api/playlists');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/playlists',
    });

    const raw = await parseJsonBody(request);
    const input = createPlaylistSchema.parse(raw);
    const created = await createPlaylist(ctx.userId, input);

    const ipHash = hashIp(getClientIp(request.headers));
    await audit('playlist_created', {
      userId: ctx.userId,
      ipHash,
      metadata: { playlist_id: created.id },
    });

    return jsonNoStore(created, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
