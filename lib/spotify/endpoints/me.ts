import 'server-only';
import { UnauthenticatedError } from '@/lib/auth/require-user';
import { getRefreshTokenExpiryInfo } from '@/lib/auth/tokens';
import { getCredentials } from '@/lib/db/credentials';
import { getUser } from '@/lib/db/users';
import { spotifyFetch } from '@/lib/spotify/client';
import { rawSpotifyMeSchema } from '@/lib/spotify/schemas';
import type { UserProfileDto } from '@/lib/types/spotify-dto';
import type { z } from 'zod';

export type SpotifyMeRaw = z.infer<typeof rawSpotifyMeSchema>;

export async function getSpotifyMe(userId: string): Promise<SpotifyMeRaw> {
  return spotifyFetch(userId, '/me', {
    schema: rawSpotifyMeSchema,
  });
}

/**
 * Merges DB `app_users` and `spotify_credentials` (granted scopes + 180-day refresh expiry
 * warning when < 7 days remain) into the client-safe UserProfileDto.
 */
export async function getFullUserProfile(userId: string): Promise<UserProfileDto> {
  const [user, creds] = await Promise.all([getUser(userId), getCredentials(userId)]);

  if (!user) {
    throw new UnauthenticatedError('User profile not found');
  }

  const refreshExpiry = getRefreshTokenExpiryInfo(creds?.refresh_token_issued_at ?? null);

  // Spotify's Feb 2026 Personal-tier API omits `product` from GET /v1/me.
  // Treat omitted product optimistically as Premium; runtime 403 PREMIUM_REQUIRED still downgrades cleanly.
  const normalizedProduct = user.product?.toLowerCase() ?? null;
  const isPremium =
    normalizedProduct === null || (normalizedProduct !== 'free' && normalizedProduct !== 'open');

  return {
    id: user.id,
    spotifyUserId: user.spotify_user_id,
    displayName: user.display_name,
    email: user.email,
    country: user.country,
    product: user.product,
    avatarUrl: user.avatar_url,
    isPremium,
    createdAt: user.created_at,
    lastLoginAt: user.last_login_at,
    grantedScopes: creds?.granted_scopes ?? [],
    refreshTokenExpiresAt: refreshExpiry.expiresAt,
    refreshTokenExpiringSoon: refreshExpiry.expiringSoon,
  };
}
