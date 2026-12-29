import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import {
  ForbiddenUserError,
  UnauthenticatedError,
  requireUser,
  type AuthenticatedContext,
} from '@/lib/auth/require-user';
import { ReauthRequiredError } from '@/lib/auth/tokens';
import { audit } from '@/lib/db/audit';
import { log } from '@/lib/log';
import { checkRateLimit, type RateLimitBucket } from '@/lib/rate-limit';
import { getClientIp, hashIp, verifySameOrigin } from '@/lib/security';
import type { ApiErrorCode, ApiErrorResponse } from '@/lib/types/spotify-dto';

const DEFAULT_STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  unauthenticated: 401,
  reauth_required: 401,
  forbidden_tier: 403,
  premium_required: 403,
  forbidden: 403,
  no_active_device: 404,
  not_found: 404,
  conflict: 409,
  payload_too_large: 413,
  rate_limited: 429,
  validation: 400,
  upstream: 502,
};

export interface SpotifyApiErrorOptions {
  retryAfterSeconds?: number;
  details?: Record<string, string[]>;
  cause?: unknown;
}

export class SpotifyApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly retryAfterSeconds?: number;
  readonly details?: Record<string, string[]>;

  constructor(
    code: ApiErrorCode,
    status?: number,
    message?: string,
    options: SpotifyApiErrorOptions = {}
  ) {
    super(message ?? code, options.cause ? { cause: options.cause } : undefined);
    this.name = 'SpotifyApiError';
    this.code = code;
    this.status = status ?? DEFAULT_STATUS_BY_CODE[code];
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.details = options.details;
  }
}

export function jsonNoStore<T>(data: T, init: ResponseInit = {}): NextResponse<T> {
  const headers = new Headers(init.headers);
  headers.set('Cache-Control', 'no-store');
  return NextResponse.json(data, { ...init, headers });
}

function formatZodError(err: ZodError): Record<string, string[]> {
  const flat = err.flatten();
  const details: Record<string, string[]> = {};
  if (flat.formErrors.length > 0) {
    details._form = flat.formErrors;
  }
  for (const [key, messages] of Object.entries(flat.fieldErrors)) {
    if (Array.isArray(messages) && messages.length > 0) {
      details[key] = messages;
    }
  }
  return details;
}

/**
 * Converts any thrown error into a sanitized client-facing ApiErrorResponse
 * with exact HTTP status and `Cache-Control: no-store`.
 * Never leaks raw Spotify response bodies, tokens, or stack traces.
 */
export function toErrorResponse(err: unknown): NextResponse<ApiErrorResponse> {
  if (err instanceof SpotifyApiError) {
    const body: ApiErrorResponse = {
      error: err.code,
      ...(err.message && err.message !== err.code ? { message: err.message } : {}),
      ...(err.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: err.retryAfterSeconds }
        : {}),
      ...(err.details ? { details: err.details } : {}),
    };
    const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
    if (err.retryAfterSeconds !== undefined) {
      headers['Retry-After'] = String(err.retryAfterSeconds);
    }
    return NextResponse.json(body, { status: err.status, headers });
  }

  if (err instanceof UnauthenticatedError) {
    return NextResponse.json(
      { error: 'unauthenticated' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (err instanceof ReauthRequiredError) {
    return NextResponse.json(
      { error: 'reauth_required', message: 'Reconnect Spotify to continue' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (err instanceof ForbiddenUserError) {
    return NextResponse.json(
      { error: 'forbidden' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: 'validation',
        message: 'Invalid request parameters',
        details: formatZodError(err),
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  log.error('unhandled_api_error', {
    error: err instanceof Error ? err.message : 'unknown',
  });

  return NextResponse.json(
    { error: 'upstream', message: 'Unexpected server error' },
    { status: 502, headers: { 'Cache-Control': 'no-store' } }
  );
}

/**
 * Verifies same-origin for mutating Route Handlers (Security Bible SB-3).
 * Throws SpotifyApiError(403) and audits `csrf_blocked` on failure.
 */
export async function assertSameOrigin(request: Request, route: string): Promise<void> {
  if (verifySameOrigin(request)) {
    return;
  }
  const ipHash = hashIp(getClientIp(request.headers));
  await audit('csrf_blocked', { ipHash, metadata: { route } });
  throw new SpotifyApiError('forbidden', 403, 'Cross-origin request blocked');
}

/**
 * Combined CSRF + Auth guard for private mutating Route Handlers (POST/PUT/PATCH/DELETE).
 * 1. Immediately rejects explicit cross-origin requests (Origin/Referer/Sec-Fetch-Site present and invalid) with 403.
 * 2. Requires an authenticated, allowlisted user session (401/403).
 * 3. Enforces strict same-origin presence & match (403) so missing Origin/Referer also fails closed.
 */
export async function requireMutatingUser(
  request: Request,
  route: string
): Promise<AuthenticatedContext> {
  const headers = request.headers;
  const hasOriginMeta =
    headers.has('origin') ||
    headers.has('referer') ||
    headers.has('sec-fetch-site');

  if (hasOriginMeta && !verifySameOrigin(request)) {
    const ipHash = hashIp(getClientIp(headers));
    await audit('csrf_blocked', { ipHash, metadata: { route } });
    throw new SpotifyApiError('forbidden', 403, 'Cross-origin request blocked');
  }

  const ctx = await requireUser();
  await assertSameOrigin(request, route);
  return ctx;
}

/**
 * Enforces sliding-window rate limit for a route or server action.
 * Throws SpotifyApiError(429) and audits `rate_limited` when exceeded.
 */
export async function enforceRateLimit(
  bucket: RateLimitBucket,
  subject: string,
  meta?: { userId?: string; ipHash?: Buffer; route?: string }
): Promise<void> {
  const result = await checkRateLimit(bucket, subject);
  if (result.allowed) {
    return;
  }
  await audit('rate_limited', {
    userId: meta?.userId ?? null,
    ipHash: meta?.ipHash ?? null,
    metadata: { bucket, route: meta?.route },
  });
  throw new SpotifyApiError('rate_limited', 429, 'Too many requests', {
    retryAfterSeconds: result.retryAfterSeconds,
  });
}

/**
 * Safely parses JSON body from a Request; throws validation error on malformed JSON.
 */
export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new SpotifyApiError('validation', 400, 'Invalid JSON body');
  }
}
