import 'server-only';
import crypto from 'node:crypto';
import { getEnv } from '@/lib/env';

/**
 * Validates that a redirect target is a safe internal path (Security Bible SB-19).
 * Rejects protocol-relative URLs (`//evil.com`), backslashes (`/\evil.com`),
 * encoded slash/backslash tricks (`%2F%2F`, `%5C`), schemes (`http:`, `javascript:`),
 * whitespace/control chars, and overly long paths.
 */
export function isSafeInternalPath(path: string | null | undefined): path is string {
  if (typeof path !== 'string' || path.length === 0 || path.length > 512) {
    return false;
  }

  // Must start with a single forward slash
  if (!path.startsWith('/')) {
    return false;
  }

  // Reject protocol-relative or backslash immediately after leading slash
  if (path.startsWith('//') || path.startsWith('/\\')) {
    return false;
  }

  // Reject any backslash or ASCII control characters (including CR, LF, TAB, NUL)
  if (path.includes('\\') || /[\u0000-\u001F\u007F]/.test(path)) {
    return false;
  }

  // Check raw path and up to two decode rounds for encoded traversal/redirect tricks
  let candidate = path;
  for (let i = 0; i < 2; i += 1) {
    try {
      const decoded = decodeURIComponent(candidate);
      if (
        decoded.startsWith('//') ||
        decoded.startsWith('/\\') ||
        decoded.includes('\\') ||
        /[\u0000-\u001F\u007F]/.test(decoded)
      ) {
        return false;
      }
      candidate = decoded;
    } catch {
      // Malformed percent-encoding
      return false;
    }
  }

  // Ensure URL parser resolves it strictly on the same dummy origin
  try {
    const base = 'https://wjs.local';
    const resolved = new URL(path, base);
    if (resolved.origin !== base) {
      return false;
    }
    if (!resolved.pathname.startsWith('/') || resolved.pathname.startsWith('//')) {
      return false;
    }
  } catch {
    return false;
  }

  return true;
}

/**
 * Strips CR, LF, NUL, and other ASCII control characters to prevent HTTP/Email header injection (SB-20).
 */
export function sanitizeSingleLine(input: string, maxLength = 200): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Constant-time string comparison using SHA-256 digests so lengths are normalized (SB-12).
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Computes a salted SHA-256 hash of a client IP address (32 bytes, hex or Buffer) (SB-25).
 */
export function hashIp(ip: string): Buffer {
  const { IP_HASH_SALT } = getEnv();
  return crypto.createHmac('sha256', IP_HASH_SALT).update(ip.trim(), 'utf8').digest();
}

export function hashIpHex(ip: string): string {
  return hashIp(ip).toString('hex');
}

/**
 * Extracts client IP from request headers (first hop of x-forwarded-for as set by Vercel, fallback x-real-ip).
 */
export function getClientIp(headers: Headers): string {
  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return '127.0.0.1';
}

/**
 * Verifies same-origin for mutating requests (CSRF defense, Security Bible SB-3).
 * Checks Origin (or Referer fallback) and Sec-Fetch-Site against the allowed site origin / request host.
 */
export function verifySameOrigin(request: Request): boolean {
  const headers = request.headers;

  // Reject explicitly cross-site requests indicated by modern Fetch Metadata
  const secFetchSite = headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const allowedOrigins = new Set<string>();
  try {
    const siteUrl = getEnv().NEXT_PUBLIC_SITE_URL;
    allowedOrigins.add(new URL(siteUrl).origin);
  } catch {
    // ignore
  }

  const host = headers.get('x-forwarded-host') ?? headers.get('host');
  if (host) {
    const proto =
      headers.get('x-forwarded-proto') ??
      (host.startsWith('127.0.0.1') || host.startsWith('localhost') ? 'http' : 'https');
    try {
      allowedOrigins.add(new URL(`${proto}://${host}`).origin);
    } catch {
      // ignore invalid host
    }
  }

  const origin = headers.get('origin');
  if (origin) {
    if (origin === 'null') return false;
    try {
      const normalized = new URL(origin).origin;
      return allowedOrigins.has(normalized);
    } catch {
      return false;
    }
  }

  const referer = headers.get('referer');
  if (referer) {
    try {
      const normalized = new URL(referer).origin;
      return allowedOrigins.has(normalized);
    } catch {
      return false;
    }
  }

  // Missing both Origin and Referer on a state-changing request: fail closed
  return false;
}

/**
 * Parses a concise, non-fingerprinting device label from User-Agent (max 80 chars).
 */
export function parseDeviceLabel(userAgent: string | null | undefined): string {
  if (!userAgent) return 'Unknown device';

  let browser = 'Browser';
  if (/Edg\//i.test(userAgent)) browser = 'Edge';
  else if (/Firefox\//i.test(userAgent)) browser = 'Firefox';
  else if (/Chrome\//i.test(userAgent) && !/Chromium\//i.test(userAgent)) browser = 'Chrome';
  else if (/Safari\//i.test(userAgent) && !/Chrome\//i.test(userAgent)) browser = 'Safari';

  let os = 'Unknown OS';
  if (/Windows/i.test(userAgent)) os = 'Windows';
  else if (/iPhone|iPad|iOS/i.test(userAgent)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(userAgent)) os = 'macOS';
  else if (/Android/i.test(userAgent)) os = 'Android';
  else if (/Linux/i.test(userAgent)) os = 'Linux';

  return sanitizeSingleLine(`${browser} on ${os}`, 80);
}

/**
 * Validates that an external URL is strictly a Spotify open URL (`https://open.spotify.com/...`).
 */
export function isSafeSpotifyUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'open.spotify.com';
  } catch {
    return false;
  }
}
