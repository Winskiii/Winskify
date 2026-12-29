import type { NextRequest } from 'next/server';
import { audit } from '@/lib/db/audit';
import { rotatePublicShareToken } from '@/lib/db/shares';
import { getEnv } from '@/lib/env';
import { getClientIp, hashIp } from '@/lib/security';
import {
  enforceRateLimit,
  jsonNoStore,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';
import type { PublicShareConfigDto } from '@/lib/types/spotify-dto';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireMutatingUser(request, '/api/account/share/rotate');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/account/share/rotate',
    });

    const updated = await rotatePublicShareToken(ctx.userId);
    const ipHash = hashIp(getClientIp(request.headers));
    await audit('share_token_rotated', {
      userId: ctx.userId,
      ipHash,
    });

    const siteUrl = getEnv().NEXT_PUBLIC_SITE_URL.replace(/\/+$/, '');
    const dto: PublicShareConfigDto = {
      enabled: updated.enabled,
      shareToken: updated.share_token,
      shareUrl: `${siteUrl}/share/${updated.share_token}`,
      headline: updated.headline,
      showNowPlaying: updated.show_now_playing,
      showRecent: updated.show_recent,
      showTopTracks: updated.show_top_tracks,
      showTopArtists: updated.show_top_artists,
      showPlaylists: updated.show_playlists,
      defaultTimeRange: updated.default_time_range,
      updatedAt: updated.updated_at,
    };

    return jsonNoStore(dto);
  } catch (err) {
    return toErrorResponse(err);
  }
}
