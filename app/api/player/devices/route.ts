import { requireUser } from '@/lib/auth/require-user';
import { getDevices } from '@/lib/spotify/endpoints/player';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('player:state', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/player/devices',
    });

    const result = await getDevices(ctx.userId);
    return jsonNoStore(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
