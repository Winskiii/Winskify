import 'server-only';
import { z } from 'zod';
import { getDbClient } from '@/lib/db/client';
import type { UserPreferences } from '@/lib/db/types';

export const preferencesPatchSchema = z
  .object({
    default_time_range: z.enum(['short_term', 'medium_term', 'long_term']).optional(),
    legibility_mode: z.boolean().optional(),
    reduce_motion: z.boolean().optional(),
    keyboard_shortcuts: z.boolean().optional(),
    snapshots_enabled: z.boolean().optional(),
    analytics_consent: z.boolean().optional(),
  })
  .strict();

export type PreferencesPatch = z.infer<typeof preferencesPatchSchema>;

const PREF_COLUMNS =
  'user_id, default_time_range, legibility_mode, reduce_motion, keyboard_shortcuts, snapshots_enabled, analytics_consent, updated_at';

const PREF_CACHE_TTL_MS = 30_000;
const preferencesCache = new Map<string, { value: UserPreferences; expiresAtMs: number }>();

function isPrefCacheEnabled(): boolean {
  return process.env.NODE_ENV !== 'test';
}

export function clearPreferencesCache(userId: string): void {
  preferencesCache.delete(userId);
}

export const DEFAULT_PREFERENCES: Omit<UserPreferences, 'user_id' | 'updated_at'> = {
  default_time_range: 'medium_term',
  legibility_mode: false,
  reduce_motion: false,
  keyboard_shortcuts: true,
  snapshots_enabled: false,
  analytics_consent: false,
};

export async function getPreferences(userId: string): Promise<UserPreferences> {
  const now = Date.now();
  if (isPrefCacheEnabled()) {
    const cached = preferencesCache.get(userId);
    if (cached && cached.expiresAtMs > now) {
      return cached.value;
    }
    if (cached) preferencesCache.delete(userId);
  }

  const db = getDbClient();
  const { data, error } = await db
    .from('user_preferences')
    .select(PREF_COLUMNS)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to read user preferences: ${error.message}`);
  }

  const result: UserPreferences = data
    ? (data as UserPreferences)
    : {
        user_id: userId,
        ...DEFAULT_PREFERENCES,
        updated_at: new Date().toISOString(),
      };

  if (isPrefCacheEnabled()) {
    preferencesCache.set(userId, { value: result, expiresAtMs: now + PREF_CACHE_TTL_MS });
  }
  return result;
}

export async function updatePreferences(
  userId: string,
  input: PreferencesPatch
): Promise<UserPreferences> {
  const parsed = preferencesPatchSchema.parse(input);
  const db = getDbClient();

  const { data, error } = await db
    .from('user_preferences')
    .upsert(
      {
        user_id: userId,
        ...parsed,
      },
      { onConflict: 'user_id' }
    )
    .select(PREF_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(`Failed to update user preferences: ${error?.message ?? 'unknown error'}`);
  }

  const updated = data as UserPreferences;
  if (isPrefCacheEnabled()) {
    preferencesCache.set(userId, {
      value: updated,
      expiresAtMs: Date.now() + PREF_CACHE_TTL_MS,
    });
  }
  return updated;
}
