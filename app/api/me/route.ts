import { requireUser } from '@/lib/auth/require-user';
import { getFullUserProfile } from '@/lib/spotify/endpoints/me';
import { enforceRateLimit, jsonNoStore, toErrorResponse } from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/me',
    });

    const profile = await getFullUserProfile(ctx.userId);
    return jsonNoStore(profile);
  } catch (err) {
    return toErrorResponse(err);
  }
}
