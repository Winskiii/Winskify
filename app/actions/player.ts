'use server';

import { ZodError } from 'zod';
import { ForbiddenUserError, UnauthenticatedError, requireUser } from '@/lib/auth/require-user';
import { ReauthRequiredError } from '@/lib/auth/tokens';
import {
  executePlayerAction,
  playerActionSchema,
  type PlayerActionInput,
} from '@/lib/spotify/endpoints/player';
import { SpotifyApiError, enforceRateLimit } from '@/lib/spotify/errors';
import type { ApiErrorCode } from '@/lib/types/spotify-dto';

export type PlayerActionResult =
  | { ok: true }
  | { ok: false; error: ApiErrorCode; message?: string; retryAfterSeconds?: number };

export async function playerAction(input: PlayerActionInput): Promise<PlayerActionResult> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('player:action', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: 'action:playerAction',
    });

    const parsed = playerActionSchema.parse(input);
    await executePlayerAction(ctx.userId, parsed);
    return { ok: true };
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
