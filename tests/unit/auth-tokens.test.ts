import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { encryptSecret } from '@/lib/crypto/vault';
import { resetEnvCacheForTest } from '@/lib/env';
import { clearMemoryRateLimitsForTest } from '@/lib/rate-limit';

const hoisted = vi.hoisted(() => {
  class MockInvalidGrantError extends Error {
    constructor() {
      super('invalid_grant');
      this.name = 'InvalidGrantError';
    }
  }
  return {
    MockInvalidGrantError,
    mockGetCredentials: vi.fn(),
    mockClaimRefreshLock: vi.fn(),
    mockUpdateAccessToken: vi.fn(),
    mockClearRefreshLock: vi.fn(),
    mockDeleteCredentials: vi.fn(),
    mockSaveCredentials: vi.fn(),
    mockRevokeAll: vi.fn(),
    mockCreateSession: vi.fn(),
    mockResolveSession: vi.fn(),
    mockAudit: vi.fn(),
    mockConsumeOAuthState: vi.fn(),
    mockUpsertUserFromSpotify: vi.fn(),
    mockGetUser: vi.fn(),
    mockRefreshSpotifyAccessToken: vi.fn(),
    mockExchangeAuthorizationCode: vi.fn(),
    mockFetchSpotifyMe: vi.fn(),
    mockCookiesGet: vi.fn(),
  };
});

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (...args: unknown[]) => hoisted.mockCookiesGet(...args),
  }),
}));

vi.mock('@/lib/db/credentials', () => ({
  getCredentials: (...args: unknown[]) => hoisted.mockGetCredentials(...args),
  claimRefreshLock: (...args: unknown[]) => hoisted.mockClaimRefreshLock(...args),
  updateAccessToken: (...args: unknown[]) => hoisted.mockUpdateAccessToken(...args),
  clearRefreshLock: (...args: unknown[]) => hoisted.mockClearRefreshLock(...args),
  clearCredentialsCache: vi.fn(),
  deleteCredentials: (...args: unknown[]) => hoisted.mockDeleteCredentials(...args),
  saveCredentials: (...args: unknown[]) => hoisted.mockSaveCredentials(...args),
}));

vi.mock('@/lib/db/sessions', () => ({
  revokeAll: (...args: unknown[]) => hoisted.mockRevokeAll(...args),
  createSession: (...args: unknown[]) => hoisted.mockCreateSession(...args),
  resolveSession: (...args: unknown[]) => hoisted.mockResolveSession(...args),
  clearSessionCacheForUser: vi.fn(),
  clearSessionCacheById: vi.fn(),
  hashSessionToken: () => Buffer.alloc(32, 1),
}));

vi.mock('@/lib/db/audit', () => ({
  audit: (...args: unknown[]) => hoisted.mockAudit(...args),
}));

vi.mock('@/lib/db/oauth', () => ({
  consumeOAuthState: (...args: unknown[]) => hoisted.mockConsumeOAuthState(...args),
}));

vi.mock('@/lib/db/users', () => ({
  upsertUserFromSpotify: (...args: unknown[]) => hoisted.mockUpsertUserFromSpotify(...args),
  getUser: (...args: unknown[]) => hoisted.mockGetUser(...args),
}));

vi.mock('@/lib/auth/oauth', () => ({
  InvalidGrantError: hoisted.MockInvalidGrantError,
  refreshSpotifyAccessToken: (...args: unknown[]) => hoisted.mockRefreshSpotifyAccessToken(...args),
  exchangeAuthorizationCode: (...args: unknown[]) => hoisted.mockExchangeAuthorizationCode(...args),
  fetchSpotifyMe: (...args: unknown[]) => hoisted.mockFetchSpotifyMe(...args),
}));

import { ReauthRequiredError, getAccessToken } from '@/lib/auth/tokens';
import { ForbiddenUserError, UnauthenticatedError, requireUser } from '@/lib/auth/require-user';
import { GET as callbackGet } from '@/app/callback/route';

describe('auth tokens, requireUser & OAuth callback security', () => {
  const userId = '11111111-1111-1111-1111-111111111111';

  beforeEach(() => {
    vi.clearAllMocks();
    clearMemoryRateLimitsForTest();
    process.env.ALLOWED_SPOTIFY_USER_IDS = 'winston-owner';
    process.env.NEXT_PUBLIC_SITE_URL = 'http://127.0.0.1:8888';
    resetEnvCacheForTest();
  });

  afterEach(() => {
    resetEnvCacheForTest();
  });

  it('performs single-flight token refresh when two callers race on an expired token', async () => {
    const expiredIso = new Date(Date.now() - 10_000).toISOString();
    const freshIso = new Date(Date.now() + 3600_000).toISOString();

    let currentCreds = {
      user_id: userId,
      access_token_enc: encryptSecret('expired-access', userId),
      access_token_expires_at: expiredIso,
      refresh_token_enc: encryptSecret('valid-refresh', userId),
      refresh_token_issued_at: new Date().toISOString(),
      granted_scopes: ['user-read-private'],
      key_version: 1,
      refresh_lock_until: null,
      updated_at: new Date().toISOString(),
    };

    hoisted.mockGetCredentials.mockImplementation(async () => currentCreds);

    let lockTaken = false;
    hoisted.mockClaimRefreshLock.mockImplementation(async () => {
      if (!lockTaken) {
        lockTaken = true;
        return true;
      }
      return false;
    });

    hoisted.mockRefreshSpotifyAccessToken.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 25));
      return {
        access_token: 'brand-new-access-token',
        token_type: 'Bearer',
        scope: 'user-read-private user-top-read',
        expires_in: 3600,
        refresh_token: 'rotated-refresh-token',
      };
    });

    hoisted.mockUpdateAccessToken.mockImplementation(
      async (_uid: string, input: { accessToken: string }) => {
        currentCreds = {
          ...currentCreds,
          access_token_enc: encryptSecret(input.accessToken, userId),
          access_token_expires_at: freshIso,
        };
        return currentCreds;
      }
    );

    const [res1, res2] = await Promise.all([
      getAccessToken(userId, { waitMs: 15 }),
      getAccessToken(userId, { waitMs: 15 }),
    ]);

    expect(hoisted.mockRefreshSpotifyAccessToken).toHaveBeenCalledTimes(1);
    expect(hoisted.mockUpdateAccessToken).toHaveBeenCalledWith(
      userId,
      expect.objectContaining({
        accessToken: 'brand-new-access-token',
        newRefreshToken: 'rotated-refresh-token',
      })
    );
    expect(res1.accessToken).toBe('brand-new-access-token');
    expect(res2.accessToken).toBe('brand-new-access-token');
  });

  it('revokes sessions and deletes credentials on invalid_grant', async () => {
    const expiredIso = new Date(Date.now() - 10_000).toISOString();
    hoisted.mockGetCredentials.mockResolvedValue({
      user_id: userId,
      access_token_enc: encryptSecret('expired', userId),
      access_token_expires_at: expiredIso,
      refresh_token_enc: encryptSecret('revoked-refresh', userId),
      refresh_token_issued_at: new Date().toISOString(),
      granted_scopes: [],
      key_version: 1,
      refresh_lock_until: null,
      updated_at: new Date().toISOString(),
    });
    hoisted.mockClaimRefreshLock.mockResolvedValue(true);
    hoisted.mockRefreshSpotifyAccessToken.mockRejectedValue(new hoisted.MockInvalidGrantError());

    await expect(getAccessToken(userId)).rejects.toBeInstanceOf(ReauthRequiredError);
    expect(hoisted.mockDeleteCredentials).toHaveBeenCalledWith(userId);
    expect(hoisted.mockRevokeAll).toHaveBeenCalledWith(userId);
    expect(hoisted.mockAudit).toHaveBeenCalledWith(
      'token_refresh_failed',
      expect.objectContaining({ userId })
    );
  });

  it('denies non-allowlisted Spotify user on /callback without creating any DB user row', async () => {
    const state = 'valid-oauth-state-token-1234567890';
    hoisted.mockConsumeOAuthState.mockResolvedValue({
      codeVerifier: 'verifier-123',
      nextPath: '/dashboard',
    });
    hoisted.mockExchangeAuthorizationCode.mockResolvedValue({
      access_token: 'access-123',
      refresh_token: 'refresh-123',
      token_type: 'Bearer',
      scope: 'user-read-private',
      expires_in: 3600,
    });
    hoisted.mockFetchSpotifyMe.mockResolvedValue({
      id: 'intruder-user-id',
      display_name: 'Intruder',
    });

    const req = new NextRequest(
      `http://127.0.0.1:8888/callback?code=authcode&state=${encodeURIComponent(state)}`,
      {
        headers: {
          cookie: `oauth_state=${state}`,
        },
      }
    );

    const res = await callbackGet(req);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('http://127.0.0.1:8888/denied');
    expect(hoisted.mockUpsertUserFromSpotify).not.toHaveBeenCalled();
    expect(hoisted.mockSaveCredentials).not.toHaveBeenCalled();
    expect(hoisted.mockCreateSession).not.toHaveBeenCalled();
    expect(hoisted.mockAudit).toHaveBeenCalledWith(
      'login_denied',
      expect.objectContaining({ metadata: { spotify_user_id: 'intruder-user-id' } })
    );
  });

  it('rejects /callback with mismatched or reused OAuth state (400)', async () => {
    const mismatchReq = new NextRequest(
      'http://127.0.0.1:8888/callback?code=authcode&state=state-from-query',
      {
        headers: { cookie: 'oauth_state=different-cookie-state' },
      }
    );
    const mismatchRes = await callbackGet(mismatchReq);
    expect(mismatchRes.status).toBe(400);
    expect(hoisted.mockConsumeOAuthState).not.toHaveBeenCalled();
    expect(hoisted.mockAudit).toHaveBeenCalledWith(
      'oauth_state_invalid',
      expect.objectContaining({ metadata: { reason: 'state_mismatch' } })
    );

    hoisted.mockConsumeOAuthState.mockResolvedValue(null);
    const reusedReq = new NextRequest(
      'http://127.0.0.1:8888/callback?code=authcode&state=replayed-state',
      {
        headers: { cookie: 'oauth_state=replayed-state' },
      }
    );
    const reusedRes = await callbackGet(reusedReq);
    expect(reusedRes.status).toBe(400);
    expect(hoisted.mockAudit).toHaveBeenCalledWith(
      'oauth_state_invalid',
      expect.objectContaining({ metadata: { reason: 'expired_or_reused' } })
    );
  });

  it('enforces session validity and allowlist on requireUser()', async () => {
    hoisted.mockCookiesGet.mockReturnValue(undefined);
    await expect(requireUser()).rejects.toBeInstanceOf(UnauthenticatedError);

    hoisted.mockCookiesGet.mockReturnValue({ value: 'a'.repeat(43) });
    hoisted.mockResolveSession.mockResolvedValue({
      session_id: 'sess-1',
      user_id: userId,
      spotify_user_id: 'removed-user',
    });
    await expect(requireUser()).rejects.toBeInstanceOf(ForbiddenUserError);

    hoisted.mockResolveSession.mockResolvedValue({
      session_id: 'sess-2',
      user_id: userId,
      spotify_user_id: 'winston-owner',
    });
    hoisted.mockGetUser.mockResolvedValue({
      id: userId,
      spotify_user_id: 'winston-owner',
      display_name: 'Winston',
      email: 'winston@example.com',
      country: 'ID',
      product: 'premium',
      avatar_url: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      last_login_at: new Date().toISOString(),
    });
    const ctx = await requireUser();
    expect(ctx.userId).toBe(userId);
    expect(ctx.spotifyUserId).toBe('winston-owner');
  });
});
