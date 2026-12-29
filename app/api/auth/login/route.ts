import { NextResponse, type NextRequest } from 'next/server';
import {
  getOAuthStateCookieName,
  getOAuthStateCookieOptions,
} from '@/lib/auth/cookies';
import {
  buildSpotifyAuthorizeUrl,
  generateOAuthState,
  generatePkcePair,
} from '@/lib/auth/oauth';
import { audit } from '@/lib/db/audit';
import { createOAuthState } from '@/lib/db/oauth';
import { log } from '@/lib/log';
import { checkRateLimit } from '@/lib/rate-limit';
import { getClientIp, hashIp, hashIpHex, isSafeInternalPath } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const ip = getClientIp(request.headers);
    const ipHash = hashIp(ip);
    const ipKey = `ip:${hashIpHex(ip)}`;

    const rl = await checkRateLimit('auth:login', ipKey);
    if (!rl.allowed) {
      await audit('rate_limited', { ipHash, metadata: { bucket: 'auth:login' } });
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

    const rawNext = request.nextUrl.searchParams.get('next');
    const nextPath = isSafeInternalPath(rawNext) ? rawNext : '/dashboard';

    const state = generateOAuthState();
    const { codeVerifier, codeChallenge } = generatePkcePair();

    await createOAuthState(state, codeVerifier, nextPath);

    const authorizeUrl = buildSpotifyAuthorizeUrl({ state, codeChallenge });
    const response = NextResponse.redirect(authorizeUrl, 302);
    response.headers.set('Cache-Control', 'no-store');
    response.cookies.set(getOAuthStateCookieName(), state, getOAuthStateCookieOptions());
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown';
    log.error('auth_login_init_failed', { error: message });
    const isSetupError =
      /Invalid server environment|oauth_states|fetch failed|ENOTFOUND|relation .* does not exist|Supabase/i.test(
        message
      );
    const fallbackUrl = new URL(
      isSetupError ? '/?error=setup_incomplete' : '/?error=upstream',
      request.url
    );
    const response = NextResponse.redirect(fallbackUrl, 302);
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
}
