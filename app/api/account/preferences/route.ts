import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/require-user';
import {
  getPreferences,
  updatePreferences,
  type PreferencesPatch,
} from '@/lib/db/preferences';
import { deleteSnapshots } from '@/lib/db/snapshots';
import type { UserPreferences } from '@/lib/db/types';
import {
  enforceRateLimit,
  jsonNoStore,
  parseJsonBody,
  requireMutatingUser,
  toErrorResponse,
} from '@/lib/spotify/errors';
import { timeRangeSchema } from '@/lib/spotify/ids';
import type { UserPreferencesDto } from '@/lib/types/spotify-dto';

export const dynamic = 'force-dynamic';

const patchBodySchema = z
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

function toPreferencesDto(row: UserPreferences): UserPreferencesDto {
  return {
    defaultTimeRange: row.default_time_range,
    legibilityMode: row.legibility_mode,
    reduceMotion: row.reduce_motion,
    keyboardShortcuts: row.keyboard_shortcuts,
    snapshotsEnabled: row.snapshots_enabled,
    analyticsConsent: row.analytics_consent,
  };
}

export async function GET() {
  try {
    const ctx = await requireUser();
    await enforceRateLimit('read', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/account/preferences',
    });

    const prefs = await getPreferences(ctx.userId);
    return jsonNoStore(toPreferencesDto(prefs));
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const ctx = await requireMutatingUser(request, '/api/account/preferences');
    await enforceRateLimit('write', `uid:${ctx.userId}`, {
      userId: ctx.userId,
      route: '/api/account/preferences',
    });

    const raw = await parseJsonBody(request);
    const input = patchBodySchema.parse(raw);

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

    return jsonNoStore(toPreferencesDto(updated));
  } catch (err) {
    return toErrorResponse(err);
  }
}
