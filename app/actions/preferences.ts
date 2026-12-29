'use server';

import { z, ZodError } from 'zod';
import { ForbiddenUserError, UnauthenticatedError, requireUser } from '@/lib/auth/require-user';
import { ReauthRequiredError } from '@/lib/auth/tokens';
import { updatePreferences, type PreferencesPatch } from '@/lib/db/preferences';
import { deleteSnapshots } from '@/lib/db/snapshots';
import { SpotifyApiError, enforceRateLimit } from '@/lib/spotify/errors';
import { timeRangeSchema } from '@/lib/spotify/ids';
import type { ApiErrorCode, UserPreferencesDto } from '@/lib/types/spotify-dto';

const updatePreferencesActionSchema = z
  .object({
    defaultTimeRange: timeRangeSchema.optional(),
    legibilityMode: z.boolean().optional(),
    reduceMotion: z.boolean().optional(),
    keyboardShortcuts: z.boolean().optional(),
    snapshotsEnabled: z.boolean().optional(),
    analyticsConsent: z.boolean().optional(),
    deleteExistingSnapshots: z.boolean().optional(),
  })
  .strict();

export type UpdatePreferencesActionInput = z.infer<typeof updatePreferencesActionSchema>;

export type PreferencesActionResult =
  | { ok: true; data: UserPreferencesDto }
  | { ok: false; error: ApiErrorCode; message?: string; retryAfterSeconds?: number };

export async function updatePreferencesAction(
  rawInput: UpdatePreferencesActionInput
): Promise<PreferencesActionResult> {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: 'action:updatePreferences',
    });

    const input = updatePreferencesActionSchema.parse(rawInput);
    const patch: PreferencesPatch = {};
    if (input.defaultTimeRange !== undefined) {
      patch.default_time_range = input.defaultTimeRange;
    }
    if (input.legibilityMode !== undefined) {
      patch.legibility_mode = input.legibilityMode;
    }
    if (input.reduceMotion !== undefined) {
      patch.reduce_motion = input.reduceMotion;
    }
    if (input.keyboardShortcuts !== undefined) {
      patch.keyboard_shortcuts = input.keyboardShortcuts;
    }
    if (input.snapshotsEnabled !== undefined) {
      patch.snapshots_enabled = input.snapshotsEnabled;
    }
    if (input.analyticsConsent !== undefined) {
      patch.analytics_consent = input.analyticsConsent;
    }

    const updated = await updatePreferences(ctx.userId, patch);
    if (input.snapshotsEnabled === false && input.deleteExistingSnapshots === true) {
      await deleteSnapshots(ctx.userId);
    }

    return {
      ok: true,
      data: {
        defaultTimeRange: updated.default_time_range,
        legibilityMode: updated.legibility_mode,
        reduceMotion: updated.reduce_motion,
        keyboardShortcuts: updated.keyboard_shortcuts,
        snapshotsEnabled: updated.snapshots_enabled,
        analyticsConsent: updated.analytics_consent,
      },
    };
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
