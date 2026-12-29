import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import { audit } from '@/lib/db/audit';
import {
  getOrCreatePublicShare,
  updatePublicShare,
  type PublicSharePatch,
} from '@/lib/db/shares';
import type { PublicShareRow } from '@/lib/db/types';
import { getEnv } from '@/lib/env';
import { getClientIp, hashIp } from '@/lib/security';
import {
  enforceRateLimit,
  jsonNoStore,
  parseJsonBody,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';
import { timeRangeSchema } from '@/lib/spotify/ids';
import type { PublicShareConfigDto } from '@/lib/types/spotify-dto';

export const dynamic = 'force-dynamic';

const sharePatchSchema = z
  .object({
    enabled: z.boolean().optional(),
    headline: z.string().max(120).nullable().optional(),
    showNowPlaying: z.boolean().optional(),
    showRecent: z.boolean().optional(),
    showTopTracks: z.boolean().optional(),
    showTopArtists: z.boolean().optional(),
    showPlaylists: z.boolean().optional(),
    defaultTimeRange: timeRangeSchema.optional(),
  })
  .strict();

function toShareConfigDto(row: PublicShareRow): PublicShareConfigDto {
  const siteUrl = getEnv().NEXT_PUBLIC_SITE_URL.replace(/\/+$/, '');
  return {
    enabled: row.enabled,
    shareToken: row.share_token,
    shareUrl: `${siteUrl}/share/${row.share_token}`,
    headline: row.headline,
    showNowPlaying: row.show_now_playing,
    showRecent: row.show_recent,
    showTopTracks: row.show_top_tracks,
    showTopArtists: row.show_top_artists,
    showPlaylists: row.show_playlists,
    defaultTimeRange: row.default_time_range,
    updatedAt: row.updated_at,
  };
}

export async function GET() {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/account/share',
    });

    const row = await getOrCreatePublicShare(ctx.userId);
    return jsonNoStore(toShareConfigDto(row));
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await requireMutatingUser(request, '/api/account/share');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/account/share',
    });

    const raw = await parseJsonBody(request);
    const input = sharePatchSchema.parse(raw);

    const patch: PublicSharePatch = {};
    if (input.enabled !== undefined) patch.enabled = input.enabled;
    if (input.headline !== undefined) patch.headline = input.headline;
    if (input.showNowPlaying !== undefined) patch.show_now_playing = input.showNowPlaying;
    if (input.showRecent !== undefined) patch.show_recent = input.showRecent;
    if (input.showTopTracks !== undefined) patch.show_top_tracks = input.showTopTracks;
    if (input.showTopArtists !== undefined) patch.show_top_artists = input.showTopArtists;
    if (input.showPlaylists !== undefined) patch.show_playlists = input.showPlaylists;
    if (input.defaultTimeRange !== undefined) {
      patch.default_time_range = input.defaultTimeRange;
    }

    const updated = await updatePublicShare(ctx.userId, patch);
    const ipHash = hashIp(getClientIp(request.headers));
    await audit('share_updated', {
      userId: ctx.userId,
      ipHash,
      metadata: { enabled: updated.enabled },
    });

    return jsonNoStore(toShareConfigDto(updated));
  } catch (err) {
    return toErrorResponse(err);
  }
}
