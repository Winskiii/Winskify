import { requireUser } from '@/lib/auth/require-user';
import { getQueue } from '@/lib/spotify/endpoints/player';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('player:state', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/player/queue',
    });

    const queue = await getQueue(ctx.userId);
    return jsonNoStore(queue);
  } catch (err) {
    return toErrorResponse(err);
  }
}
