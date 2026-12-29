import { requireUser } from '@/lib/auth/require-user';
import { getPlaybackState } from '@/lib/spotify/endpoints/player';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('player:state', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/player/state',
    });

    const state = await getPlaybackState(ctx.userId);
    return jsonNoStore(state);
  } catch (err) {
    return toErrorResponse(err);
  }
}
