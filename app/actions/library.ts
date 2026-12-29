'use server';

import { z, ZodError } from 'zod';
import { ForbiddenUserError, UnauthenticatedError, requireUser } from '@/lib/auth/require-user';
import { ReauthRequiredError } from '@/lib/auth/tokens';
import { modifyLibrary } from '@/lib/spotify/endpoints/library';
import { SpotifyApiError, enforceRateLimit } from '@/lib/spotify/errors';
import { spotifyUriSchema } from '@/lib/spotify/ids';
import type { ApiErrorCode } from '@/lib/types/spotify-dto';

const libraryInputSchema = z
  .object({
    uris: z.array(spotifyUriSchema).min(1).max(40),
  })
  .strict();

export type LibraryActionResult =
  | { ok: true; op: 'save' | 'remove'; uris: string[] }
  | { ok: false; error: ApiErrorCode; message?: string; retryAfterSeconds?: number };

async function runLibraryOp(
  op: 'save' | 'remove',
  uris: string[]
): Promise<LibraryActionResult> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: `action:library:${op}`,
    });

    const parsed = libraryInputSchema.parse({ uris });
    const res = await modifyLibrary(ctx.userId, op, parsed.uris);
    return { ok: true, op: res.op, uris: res.uris };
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

export async function librarySave(uris: string[]): Promise<LibraryActionResult> {
  return runLibraryOp('save', uris);
}

export async function libraryRemove(uris: string[]): Promise<LibraryActionResult> {
  return runLibraryOp('remove', uris);
}
