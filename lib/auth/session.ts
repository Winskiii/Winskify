import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { getSessionCookieName } from '@/lib/auth/cookies';
import { hashSessionToken, resolveSession } from '@/lib/db/sessions';

export interface ActiveSession {
  sessionId: string;
  userId: string;
  spotifyUserId: string;
}

/**
 * Resolves the current authenticated session from the HttpOnly session cookie
 * against Postgres via `resolve_session` (which verifies non-revoked, idle & absolute expiry).
 * Memoized per-request via React `cache()` so nested Server Components avoid duplicate lookups.
 */
export const getSession = cache(async (): Promise<ActiveSession | null> => {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(getSessionCookieName())?.value;
  if (!rawToken || rawToken.length < 20 || rawToken.length > 256) {
    return null;
  }

  const tokenHash = hashSessionToken(rawToken);
  const resolved = await resolveSession(tokenHash);
  if (!resolved) {
    return null;
  }

  return {
    sessionId: resolved.session_id,
    userId: resolved.user_id,
    spotifyUserId: resolved.spotify_user_id,
  };
});
