import type { NextRequest } from 'next/server';
import {
  executePlayerAction,
  playerActionSchema,
} from '@/lib/spotify/endpoints/player';
import {
  enforceRateLimit,
  jsonNoStore,
  parseJsonBody,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireMutatingUser(request, '/api/player/action');
    await enforceRateLimit('player:action', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/player/action',
    });

    const rawBody = await parseJsonBody(request);
    const parsed = playerActionSchema.parse(rawBody);
    await executePlayerAction(ctx.userId, parsed);
    return jsonNoStore({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
