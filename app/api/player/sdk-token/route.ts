import type { NextRequest } from 'next/server';
import { requireUser } from '@/lib/auth/require-user';
import { getAccessToken } from '@/lib/auth/tokens';
import { getEnv } from '@/lib/env';
import {
  SpotifyApiError,
  enforceRateLimit,
  jsonNoStore,
  toErrorResponse,
} from '@/lib/spotify/errors';

export const dynamic = 'force-dynamic';

/**
 * Narrow Web Playback SDK token endpoint (TRD §4.6).
 * Requires authenticated session, Sec-Fetch-Site: same-origin, rate limit 30/min,
 * and Cache-Control: no-store. Token must live strictly in browser memory.
 */
export async function GET(request: NextRequest) {
  try {
    const ctx = await requireUser();

    const secFetchSite = request.headers.get('sec-fetch-site');
    const isProd = getEnv().isProduction;
    if (secFetchSite !== null) {
      if (secFetchSite !== 'same-origin') {
        throw new SpotifyApiError('forbidden', 403, 'Cross-origin SDK token request blocked');
      }
    } else if (isProd) {
      throw new SpotifyApiError('forbidden', 403, 'Missing same-origin fetch metadata');
    }

    await enforceRateLimit('player:sdk-token', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/player/sdk-token',
    });

    const token = await getAccessToken(ctx.userId);
    return jsonNoStore({
      accessToken: token.accessToken,
      expiresAt: token.expiresAt,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
