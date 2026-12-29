import 'server-only';
import { redirect } from 'next/navigation';
import { getSession, type ActiveSession } from '@/lib/auth/session';
import { getUser } from '@/lib/db/users';
import type { AppUser } from '@/lib/db/types';
import { isSpotifyUserAllowed } from '@/lib/env';
import { isSafeInternalPath } from '@/lib/security';

export class UnauthenticatedError extends Error {
  readonly code = 'unauthenticated' as const;
  constructor(message = 'Authentication required') {
    super(message);
    this.name = 'UnauthenticatedError';
  }
}

export class ForbiddenUserError extends Error {
  readonly code = 'forbidden' as const;
  constructor(message = 'User is not on the allowlist') {
    super(message);
    this.name = 'ForbiddenUserError';
  }
}

export interface AuthenticatedContext extends ActiveSession {
  user: AppUser;
}

/**
 * Enforces an active server-verified session AND re-checks ALLOWED_SPOTIFY_USER_IDS
 * on every call (Security Bible SB-10, TRD §4.5).
 * Throws UnauthenticatedError (401) or ForbiddenUserError (403).
 */
export async function requireUser(): Promise<AuthenticatedContext> {
  const session = await getSession();
  if (!session) {
    throw new UnauthenticatedError();
  }

  if (!isSpotifyUserAllowed(session.spotifyUserId)) {
    throw new ForbiddenUserError();
  }

  const user = await getUser(session.userId);
  if (!user) {
    throw new UnauthenticatedError('User record not found');
  }

  return {
    ...session,
    user,
  };
}

/**
 * Server Component convenience wrapper: redirects unauthenticated visitors to `/?next=...`
 * and non-allowlisted users to `/denied`.
 */
export async function requirePageUser(nextPath?: string): Promise<AuthenticatedContext> {
  try {
    return await requireUser();
  } catch (err) {
    if (err instanceof ForbiddenUserError) {
      redirect('/denied');
    }
    if (nextPath && isSafeInternalPath(nextPath)) {
      redirect(`/?next=${encodeURIComponent(nextPath)}`);
    }
    redirect('/');
  }
}
