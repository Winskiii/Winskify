import type { NextRequest } from 'next/server';
import { getClientIp, hashIp, hashIpHex } from '@/lib/security';
import {
  SpotifyApiError,
  enforceRateLimit,
  jsonNoStore,
  toErrorResponse,
} from '@/lib/spotify/errors';
import { getPublicShareNowPlaying } from '@/lib/spotify/share-service';

export const dynamic = 'force-dynamic';

const SHARE_SECURITY_HEADERS: Record<string, string> = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const ip = getClientIp(request.headers);
    const ipHash = hashIp(ip);
    await enforceRateLimit('share:view', `ip:${hashIpHex(ip)}`, {
      ipHash,
      route: '/api/share/[token]/now-playing',
    });

    const { token } = await context.params;
    const result = await getPublicShareNowPlaying(token);
    if (!result) {
      throw new SpotifyApiError('not_found', 404, 'Shared display not found');
    }

    return jsonNoStore(result.nowPlaying, { headers: SHARE_SECURITY_HEADERS });
  } catch (err) {
    const res = toErrorResponse(err);
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    res.headers.set('Referrer-Policy', 'no-referrer');
    return res;
  }
}
