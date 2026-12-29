import { NextResponse, type NextRequest } from 'next/server';
import { getClearCookieOptions, getSessionCookieName } from '@/lib/auth/cookies';
import { getSession } from '@/lib/auth/session';
import { audit } from '@/lib/db/audit';
import { revokeSession } from '@/lib/db/sessions';
import { getClientIp, hashIp, verifySameOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const ip = getClientIp(request.headers);
  const ipHash = hashIp(ip);

  if (!verifySameOrigin(request)) {
    await audit('csrf_blocked', { ipHash, metadata: { route: '/api/auth/logout' } });
    return NextResponse.json(
      { error: 'forbidden' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const session = await getSession();
  if (session) {
    await revokeSession(session.userId, session.sessionId);
    await audit('logout', {
      userId: session.userId,
      ipHash,
      metadata: { session_id: session.sessionId },
    });
  }

  const response = new NextResponse(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store' },
  });
  response.cookies.set(getSessionCookieName(), '', getClearCookieOptions());
  return response;
}
