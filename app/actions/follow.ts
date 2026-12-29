'use server';

import { z, ZodError } from 'zod';
import { ForbiddenUserError, UnauthenticatedError, requireUser } from '@/lib/auth/require-user';
import { ReauthRequiredError } from '@/lib/auth/tokens';
import { modifyFollow, type FollowTargetType } from '@/lib/spotify/endpoints/follow';
import { SpotifyApiError, enforceRateLimit } from '@/lib/spotify/errors';
import { spotifyIdSchema, spotifyUserIdSchema } from '@/lib/spotify/ids';
import type { ApiErrorCode } from '@/lib/types/spotify-dto';

const followInputSchema = z.discriminatedUnion('targetType', [
  z
    .object({
      targetType: z.literal('artist'),
      ids: z.array(spotifyIdSchema).min(1).max(50),
    })
    .strict(),
  z
    .object({
      targetType: z.literal('user'),
      ids: z.array(spotifyUserIdSchema).min(1).max(50),
    })
    .strict(),
  z
    .object({
      targetType: z.literal('playlist'),
      ids: z.array(spotifyIdSchema).min(1).max(10),
    })
    .strict(),
]);

export type FollowActionResult =
  | { ok: true; op: 'follow' | 'unfollow'; targetType: FollowTargetType; ids: string[] }
  | { ok: false; error: ApiErrorCode; message?: string; retryAfterSeconds?: number };

async function runFollowOp(
  op: 'follow' | 'unfollow',
  targetType: FollowTargetType,
  ids: string[]
): Promise<FollowActionResult> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: `action:follow:${op}`,
    });

    const parsed = followInputSchema.parse({ targetType, ids });
    const res = await modifyFollow(ctx.userId, op, parsed.targetType, parsed.ids);
    return { ok: true, op: res.op, targetType: res.targetType, ids: res.ids };
  } catch (err) {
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
}

export async function followTarget(
  targetType: FollowTargetType,
  ids: string[]
): Promise<FollowActionResult> {
  return runFollowOp('follow', targetType, ids);
}

export async function unfollowTarget(
  targetType: FollowTargetType,
  ids: string[]
): Promise<FollowActionResult> {
  return runFollowOp('unfollow', targetType, ids);
}
