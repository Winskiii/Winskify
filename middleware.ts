import { NextResponse, type NextRequest } from 'next/server';

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/stats',
  '/recent',
  '/player',
  '/library',
  '/playlists',
  '/search',
  '/album',
  '/artist',
  '/show',
  '/audiobook',
  '/settings',
];

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function buildCspHeader(nonce: string, isProd: boolean): string {
  const scriptSrc = isProd
    ? `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://sdk.scdn.co`
    : `script-src 'self' 'nonce-${nonce}' 'unsafe-eval' https://sdk.scdn.co`;

  const styleSrc = isProd
    ? `style-src 'self' 'nonce-${nonce}'`
    : `style-src 'self' 'unsafe-inline'`;

  const directives = [
    "default-src 'self'",
    scriptSrc,
    styleSrc,
    "img-src 'self' data: blob: https://i.scdn.co https://mosaic.scdn.co https://*.spotifycdn.com https://*.scdn.co",
    "font-src 'self'",
    "connect-src 'self' https://api.spotify.com https://*.spotify.com wss://*.spotify.com https://*.scdn.co https://*.spotifycdn.com",
    'frame-src https://sdk.scdn.co',
    "media-src 'self' blob: https://*.scdn.co https://*.spotifycdn.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.spotify.com",
    "frame-ancestors 'none'",
  ];

  if (isProd) {
    directives.push('upgrade-insecure-requests');
  }

  return directives.join('; ');
}

function isProtectedAppRoute(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function isSafeNextTarget(path: string): boolean {
  if (!path || path.length > 512) return false;
  if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return false;
  if (path.includes('\\') || /[\u0000-\u001F\u007F]/.test(path)) return false;
  return true;
}

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isProd = process.env.NODE_ENV === 'production';
  const sessionCookieName = isProd ? '__Host-sid' : 'sid';
  const nonce = generateNonce();
  const csp = buildCspHeader(nonce, isProd);

  // Presence check for authenticated (app) routes — full DB session verification
  // is ALWAYS enforced server-side via requireUser() in layouts/routes/actions (SB-10).
  const isProtected = isProtectedAppRoute(pathname);
  if (isProtected) {
    const hasSessionCookie = Boolean(request.cookies.get(sessionCookieName)?.value);
    if (!hasSessionCookie) {
      const target = `${pathname}${search}`;
      const redirectUrl = new URL('/', request.url);
      if (isSafeNextTarget(target)) {
        redirectUrl.searchParams.set('next', target);
      }
      const redirectRes = NextResponse.redirect(redirectUrl, 302);
      redirectRes.headers.set('Content-Security-Policy', csp);
      redirectRes.headers.set('X-Robots-Tag', 'noindex, nofollow');
      return redirectRes;
    }
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.headers.set('Content-Security-Policy', csp);

  // Never cache the root entry page so returning logged-in users immediately redirect to /dashboard
  if (pathname === '/') {
    response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  }

  // Public shareable display URLs: prevent indexing & prevent token leakage via Referer
  if (
    pathname === '/share' ||
    pathname.startsWith('/share/') ||
    pathname.startsWith('/api/share/')
  ) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    response.headers.set('Referrer-Policy', 'no-referrer');
  } else if (pathname.startsWith('/api/') || isProtected) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except Next.js static assets and image optimization files.
     */
    {
      source: '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
