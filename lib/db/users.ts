import 'server-only';
import { getDbClient } from '@/lib/db/client';
import type { AppUser } from '@/lib/db/types';

export interface SpotifyProfileInput {
  id: string;
  display_name?: string | null;
  email?: string | null;
  country?: string | null;
  product?: string | null;
  images?: Array<{ url: string }> | null;
}

const USER_COLUMNS =
  'id, spotify_user_id, display_name, email, country, product, avatar_url, created_at, updated_at, last_login_at';

const USER_CACHE_TTL_MS = 30_000;
const userCache = new Map<string, { value: AppUser; expiresAtMs: number }>();

function isUserCacheEnabled(): boolean {
  return process.env.NODE_ENV !== 'test';
}

export function clearUserCache(userId: string): void {
  userCache.delete(userId);
}

export async function upsertUserFromSpotify(me: SpotifyProfileInput): Promise<AppUser> {
  const db = getDbClient();
  const rawAvatar = me.images?.[0]?.url ?? null;
  const avatarUrl =
    rawAvatar && rawAvatar.startsWith('https://') && rawAvatar.length <= 1024 ? rawAvatar : null;
  const country = me.country && /^[A-Z]{2}$/.test(me.country) ? me.country : null;

  const { data, error } = await db
    .from('app_users')
    .upsert(
      {
        spotify_user_id: me.id,
        display_name: me.display_name ? me.display_name.slice(0, 200) : null,
        email: me.email ? me.email.slice(0, 320) : null,
        country,
        product: me.product ? me.product.slice(0, 20) : null,
        avatar_url: avatarUrl,
        last_login_at: new Date().toISOString(),
      },
      { onConflict: 'spotify_user_id' }
    )
    .select(USER_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(`Failed to upsert app user: ${error?.message ?? 'unknown error'}`);
  }

  const saved = data as AppUser;
  if (isUserCacheEnabled()) {
    userCache.set(saved.id, { value: saved, expiresAtMs: Date.now() + USER_CACHE_TTL_MS });
  }
  return saved;
}

export async function getUser(userId: string): Promise<AppUser | null> {
  const now = Date.now();
  if (isUserCacheEnabled()) {
    const cached = userCache.get(userId);
    if (cached && cached.expiresAtMs > now) {
      return cached.value;
    }
    if (cached) userCache.delete(userId);
  }

  const db = getDbClient();
  const { data, error } = await db
    .from('app_users')
    .select(USER_COLUMNS)
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load app user: ${error.message}`);
  }
  const user = (data as AppUser | null) ?? null;
  if (user && isUserCacheEnabled()) {
    userCache.set(userId, { value: user, expiresAtMs: now + USER_CACHE_TTL_MS });
  }
  return user;
}

export async function getUserBySpotifyId(spotifyUserId: string): Promise<AppUser | null> {
  const db = getDbClient();
  const { data, error } = await db
    .from('app_users')
    .select(USER_COLUMNS)
    .eq('spotify_user_id', spotifyUserId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load app user by spotify id: ${error.message}`);
  }
  return (data as AppUser | null) ?? null;
}
