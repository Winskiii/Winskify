import { NextResponse, type NextRequest } from 'next/server';
import {
  getClearCookieOptions,
  getOAuthStateCookieName,
  getSessionCookieName,
  getSessionCookieOptions,
} from '@/lib/auth/cookies';
import { exchangeAuthorizationCode, fetchSpotifyMe } from '@/lib/auth/oauth';
import { audit } from '@/lib/db/audit';
import { saveCredentials } from '@/lib/db/credentials';
import { consumeOAuthState } from '@/lib/db/oauth';
import { createSession } from '@/lib/db/sessions';
import { upsertUserFromSpotify } from '@/lib/db/users';
import { getEnv, isSpotifyUserAllowed } from '@/lib/env';
import { log } from '@/lib/log';
import { checkRateLimit } from '@/lib/rate-limit';
import {
  getClientIp,
  hashIp,
  hashIpHex,
  isSafeInternalPath,
  parseDeviceLabel,
  timingSafeEqualStr,
} from '@/lib/security';

export const dynamic = 'force-dynamic';

function buildStateInvalidResponse() {
  const response = NextResponse.json(
    { error: 'validation', message: 'this sign-in link expired, start again' },
    { status: 400, headers: { 'Cache-Control': 'no-store' } }
  );
  response.cookies.set(getOAuthStateCookieName(), '', getClearCookieOptions());
  return response;
}

export async function GET(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const ipHash = hashIp(ip);
  const ipKey = `ip:${hashIpHex(ip)}`;
  const env = getEnv();

  const rl = await checkRateLimit('auth:callback', ipKey);
  if (!rl.allowed) {
    await audit('rate_limited', { ipHash, metadata: { bucket: 'auth:callback' } });
    return NextResponse.json(
      { error: 'rate_limited', retryAfterSeconds: rl.retryAfterSeconds },
      {
        status: 429,
        headers: {
          'Retry-After': String(rl.retryAfterSeconds),
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const oauthError = request.nextUrl.searchParams.get('error');
  if (oauthError) {
    const redirectUrl = new URL('/?error=denied', env.NEXT_PUBLIC_SITE_URL);
    const response = NextResponse.redirect(redirectUrl, 302);
    response.headers.set('Cache-Control', 'no-store');
    response.cookies.set(getOAuthStateCookieName(), '', getClearCookieOptions());
    return response;
  }

  const code = request.nextUrl.searchParams.get('code');
  const queryState = request.nextUrl.searchParams.get('state');
  const cookieState = request.cookies.get(getOAuthStateCookieName())?.value;

  if (!code || !queryState || !cookieState || !timingSafeEqualStr(cookieState, queryState)) {
    await audit('oauth_state_invalid', { ipHash, metadata: { reason: 'state_mismatch' } });
    return buildStateInvalidResponse();
  }

  const consumed = await consumeOAuthState(queryState);
  if (!consumed) {
    await audit('oauth_state_invalid', { ipHash, metadata: { reason: 'expired_or_reused' } });
    return buildStateInvalidResponse();
  }

  try {
    const tokenRes = await exchangeAuthorizationCode({
      code,
      codeVerifier: consumed.codeVerifier,
    });

    const me = await fetchSpotifyMe(tokenRes.access_token);

    // Server-side allowlist check: NEVER store any row for non-allowlisted users.
    if (!isSpotifyUserAllowed(me.id)) {
      await audit('login_denied', {
        ipHash,
        metadata: { spotify_user_id: me.id },
      });
      const deniedUrl = new URL('/denied', env.NEXT_PUBLIC_SITE_URL);
      const response = NextResponse.redirect(deniedUrl, 302);
      response.headers.set('Cache-Control', 'no-store');
      response.cookies.set(getOAuthStateCookieName(), '', getClearCookieOptions());
      return response;
    }

    const user = await upsertUserFromSpotify(me);
    const grantedScopes = tokenRes.scope ? tokenRes.scope.split(/\s+/).filter(Boolean) : [];

    await saveCredentials(user.id, {
      accessToken: tokenRes.access_token,
      expiresInSeconds: tokenRes.expires_in,
      refreshToken: tokenRes.refresh_token,
      grantedScopes,
      isInitialAuthorization: true,
    });

    const deviceLabel = parseDeviceLabel(request.headers.get('user-agent'));
    const { rawToken, session } = await createSession(user.id, deviceLabel, ipHash);

    await audit('login', {
      userId: user.id,
      ipHash,
      metadata: { session_id: session.id, device_label: deviceLabel },
    });

    const safeNext = isSafeInternalPath(consumed.nextPath) ? consumed.nextPath : '/dashboard';
    const destUrl = new URL(safeNext, env.NEXT_PUBLIC_SITE_URL);

    const response = NextResponse.redirect(destUrl, 302);
    response.headers.set('Cache-Control', 'no-store');
    response.cookies.set(getOAuthStateCookieName(), '', getClearCookieOptions());
    response.cookies.set(getSessionCookieName(), rawToken, getSessionCookieOptions());
    return response;
  } catch (err) {
    log.error('oauth_callback_failed', {
      error: err instanceof Error ? err.message : 'unknown',
    });
    const errorUrl = new URL('/?error=upstream', env.NEXT_PUBLIC_SITE_URL);
    const response = NextResponse.redirect(errorUrl, 302);
    response.headers.set('Cache-Control', 'no-store');
    response.cookies.set(getOAuthStateCookieName(), '', getClearCookieOptions());
    return response;
  }
}
