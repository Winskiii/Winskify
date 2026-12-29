import 'server-only';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getEnv } from '@/lib/env';
import { getRequestedScopesString } from '@/lib/spotify/scopes';

const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_ME_URL = 'https://api.spotify.com/v1/me';
const REQUEST_TIMEOUT_MS = 8_000;

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().min(1),
  scope: z.string().optional().default(''),
  expires_in: z.number().int().positive(),
  refresh_token: z.string().min(1).optional(),
});

const spotifyMeSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/),
  display_name: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  product: z.string().nullable().optional(),
  images: z
    .array(
      z.object({
        url: z.string().url(),
        width: z.number().nullable().optional(),
        height: z.number().nullable().optional(),
      })
    )
    .optional(),
});

export type SpotifyTokenPayload = z.infer<typeof tokenResponseSchema>;
export type SpotifyMePayload = z.infer<typeof spotifyMeSchema>;

export class InvalidGrantError extends Error {
  constructor(message = 'Spotify refresh token revoked or expired (invalid_grant)') {
    super(message);
    this.name = 'InvalidGrantError';
  }
}

export class OAuthUpstreamError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'OAuthUpstreamError';
    this.status = status;
  }
}

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
}

export function generatePkcePair(): PkcePair {
  const codeVerifier = crypto.randomBytes(64).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function generateOAuthState(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function buildSpotifyAuthorizeUrl(params: {
  state: string;
  codeChallenge: string;
}): string {
  const env = getEnv();
  const url = new URL(SPOTIFY_AUTHORIZE_URL);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', env.SPOTIFY_CLIENT_ID);
  url.searchParams.set('scope', getRequestedScopesString(env.extraSpotifyScopes));
  url.searchParams.set('redirect_uri', env.SPOTIFY_REDIRECT_URI);
  url.searchParams.set('state', params.state);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('code_challenge', params.codeChallenge);
  return url.toString();
}

function buildBasicAuthHeader(): string {
  const env = getEnv();
  const encoded = Buffer.from(
    `${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`,
    'utf8'
  ).toString('base64');
  return `Basic ${encoded}`;
}

export async function exchangeAuthorizationCode(params: {
  code: string;
  codeVerifier: string;
}): Promise<SpotifyTokenPayload & { refresh_token: string }> {
  const env = getEnv();
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: env.SPOTIFY_REDIRECT_URI,
    code_verifier: params.codeVerifier,
  });

  const res = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: buildBasicAuthHeader(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new OAuthUpstreamError('Spotify token exchange failed', res.status);
  }

  const json: unknown = await res.json();
  const parsed = tokenResponseSchema.safeParse(json);
  if (!parsed.success || !parsed.data.refresh_token) {
    throw new OAuthUpstreamError('Spotify token response missing required fields', 502);
  }

  return {
    ...parsed.data,
    refresh_token: parsed.data.refresh_token,
  };
}

export async function refreshSpotifyAccessToken(
  refreshToken: string
): Promise<SpotifyTokenPayload> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });

  const res = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: buildBasicAuthHeader(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    let errorCode: string | undefined;
    try {
      const errJson = (await res.json()) as { error?: unknown };
      if (typeof errJson.error === 'string') {
        errorCode = errJson.error;
      }
    } catch {
      // non-JSON upstream error
    }

    if (res.status === 400 && errorCode === 'invalid_grant') {
      throw new InvalidGrantError();
    }

    throw new OAuthUpstreamError('Spotify token refresh failed', res.status);
  }

  const json: unknown = await res.json();
  const parsed = tokenResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new OAuthUpstreamError('Invalid Spotify refresh token response', 502);
  }

  return parsed.data;
}

export async function fetchSpotifyMe(accessToken: string): Promise<SpotifyMePayload> {
  const res = await fetch(SPOTIFY_ME_URL, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new OAuthUpstreamError('Failed to fetch Spotify profile', res.status);
  }

  const json: unknown = await res.json();
  const parsed = spotifyMeSchema.safeParse(json);
  if (!parsed.success) {
    throw new OAuthUpstreamError('Invalid Spotify profile response', 502);
  }

  return parsed.data;
}
