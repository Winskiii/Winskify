'use server';

import { z, ZodError } from 'zod';
import { ForbiddenUserError, UnauthenticatedError, requireUser } from '@/lib/auth/require-user';
import { ReauthRequiredError } from '@/lib/auth/tokens';
import { audit } from '@/lib/db/audit';
import {
  rotatePublicShareToken,
  updatePublicShare,
  type PublicSharePatch,
} from '@/lib/db/shares';
import type { PublicShareRow } from '@/lib/db/types';
import { getEnv } from '@/lib/env';
import { SpotifyApiError, enforceRateLimit } from '@/lib/spotify/errors';
import { timeRangeSchema } from '@/lib/spotify/ids';
import type { ApiErrorCode, PublicShareConfigDto } from '@/lib/types/spotify-dto';

const updateShareActionSchema = z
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

export type UpdateShareActionInput = z.infer<typeof updateShareActionSchema>;

export type ShareActionResult =
  | { ok: true; data: PublicShareConfigDto }
  | { ok: false; error: ApiErrorCode; message?: string; retryAfterSeconds?: number };

function toShareDto(row: PublicShareRow): PublicShareConfigDto {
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

function mapError(err: unknown): ShareActionResult {
  if (err instanceof SpotifyApiError) {
    return {
      ok: false,
      error: err.code,
      message: err.message,
      retryAfterSeconds: err.retryAfterSeconds,
    };
  }
  if (err instanceof UnauthenticatedError) return { ok: false, error: 'unauthenticated' };
  if (err instanceof ReauthRequiredError) return { ok: false, error: 'reauth_required' };
  if (err instanceof ForbiddenUserError) return { ok: false, error: 'forbidden' };
  if (err instanceof ZodError) return { ok: false, error: 'validation' };
  return { ok: false, error: 'upstream' };
}

export async function updateShareConfigAction(
  rawInput: UpdateShareActionInput
): Promise<ShareActionResult> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: 'action:updateShareConfig',
    });

    const input = updateShareActionSchema.parse(rawInput);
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
    await audit('share_updated', {
      userId: ctx.userId,
      metadata: { enabled: updated.enabled },
    });

    return { ok: true, data: toShareDto(updated) };
  } catch (err) {
    return mapError(err);
  }
}

export async function rotateShareTokenAction(): Promise<ShareActionResult> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: 'action:rotateShareToken',
    });

    const updated = await rotatePublicShareToken(ctx.userId);
    await audit('share_token_rotated', {
      userId: ctx.userId,
    });

    return { ok: true, data: toShareDto(updated) };
  } catch (err) {
    return mapError(err);
  }
}
