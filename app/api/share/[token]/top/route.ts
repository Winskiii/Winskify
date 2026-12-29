import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { getClientIp, hashIp, hashIpHex } from '@/lib/security';
import {
  SpotifyApiError,
  enforceRateLimit,
  jsonNoStore,
  toErrorResponse,
} from '@/lib/spotify/errors';
import { timeRangeSchema } from '@/lib/spotify/ids';
import { getPublicShareTop } from '@/lib/spotify/share-service';

export const dynamic = 'force-dynamic';

const SHARE_SECURITY_HEADERS: Record<string, string> = {
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

const querySchema = z
  .object({
    type: z.enum(['tracks', 'artists']).default('tracks'),
    range: timeRangeSchema.default('medium_term'),
  })
  .strict();

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const ip = getClientIp(request.headers);
    const ipHash = hashIp(ip);
    await enforceRateLimit('share:view', `ip:${hashIpHex(ip)}`, {
      ipHash,
      route: '/api/share/[token]/top',
    });

    const { token } = await context.params;
    const rawParams: Record<string, string> = {};
    request.nextUrl.searchParams.forEach((value, key) => {
      rawParams[key] = value;
    });
    const parsed = querySchema.parse(rawParams);

    const result = await getPublicShareTop(token, parsed.type, parsed.range);
    if (!result) {
      throw new SpotifyApiError('not_found', 404, 'Shared display not found');
    }

    return jsonNoStore(result, { headers: SHARE_SECURITY_HEADERS });
  } catch (err) {
    const res = toErrorResponse(err);
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    res.headers.set('Referrer-Policy', 'no-referrer');
    return res;
  }
}
