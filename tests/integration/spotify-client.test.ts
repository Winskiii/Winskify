import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetEnvCacheForTest } from '@/lib/env';
import { clearMemoryRateLimitsForTest } from '@/lib/rate-limit';
import {
  OWNER_SPOTIFY_ID,
  VALID_ARTIST_ID,
  VALID_PLAYLIST_COLLAB_ID,
  VALID_PLAYLIST_OTHER_ID,
  VALID_PLAYLIST_OWNED_ID,
  VALID_TRACK_ID,
  VALID_USER_UUID,
} from '@/tests/mocks/spotify/fixtures';
import { spotifyMockServer } from '@/tests/mocks/spotify/server';

const hoisted = vi.hoisted(() => ({
  mockGetAccessToken: vi.fn(),
  mockGetCapabilities: vi.fn(),
  mockMarkCapability: vi.fn(),
  mockGetUser: vi.fn(),
  mockGetEnabledPublicShareByToken: vi.fn(),
  mockGetPreferences: vi.fn(),
  mockGetNearestSnapshot: vi.fn(),
}));

vi.mock('@/lib/auth/tokens', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/tokens')>('@/lib/auth/tokens');
  return {
    ...actual,
    getAccessToken: (...args: unknown[]) => hoisted.mockGetAccessToken(...args),
  };
});

vi.mock('@/lib/db/capabilities', () => ({
  getCapabilities: (...args: unknown[]) => hoisted.mockGetCapabilities(...args),
  markCapability: (...args: unknown[]) => hoisted.mockMarkCapability(...args),
  clearCapabilitiesCacheForTest: vi.fn(),
}));

vi.mock('@/lib/db/users', () => ({
  getUser: (...args: unknown[]) => hoisted.mockGetUser(...args),
}));

vi.mock('@/lib/db/shares', async () => {
  const actual = await vi.importActual<typeof import('@/lib/db/shares')>('@/lib/db/shares');
  return {
    ...actual,
    getEnabledPublicShareByToken: (...args: unknown[]) =>
      hoisted.mockGetEnabledPublicShareByToken(...args),
  };
});

vi.mock('@/lib/db/preferences', () => ({
  getPreferences: (...args: unknown[]) => hoisted.mockGetPreferences(...args),
}));

vi.mock('@/lib/db/snapshots', () => ({
  getNearestSnapshot: (...args: unknown[]) => hoisted.mockGetNearestSnapshot(...args),
}));

import { spotifyFetch } from '@/lib/spotify/client';
import { SpotifyApiError } from '@/lib/spotify/errors';
import {
  isSpotifyDeviceId,
  isSpotifyId,
  isSpotifySnapshotId,
  isSpotifyUri,
  isSpotifyUserId,
} from '@/lib/spotify/ids';
import { getArtist } from '@/lib/spotify/endpoints/catalog';
import { playerActionSchema } from '@/lib/spotify/endpoints/player';
import {
  addPlaylistItems,
  updatePlaylistDetails,
} from '@/lib/spotify/endpoints/playlists';
import {
  clearShareCacheForTest,
  getPublicShareDisplay,
} from '@/lib/spotify/share-service';

describe('Spotify client, playlist ownership & public share PII stripping', () => {
  beforeAll(() => {
    spotifyMockServer.listen({ onUnhandledRequest: 'error' });
  });

  afterAll(() => {
    spotifyMockServer.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    clearMemoryRateLimitsForTest();
    clearShareCacheForTest();
    resetEnvCacheForTest();

    hoisted.mockGetAccessToken.mockResolvedValue({
      accessToken: 'valid-access-token',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });

    hoisted.mockGetCapabilities.mockResolvedValue({
      artistTopTracks: 'unknown',
      libraryUnified: 'unknown',
      libraryLegacy: 'unknown',
      followArtists: 'unknown',
      followPlaylists: 'unknown',
      playlistCover: 'unknown',
      audiobooks: 'unknown',
      episodes: 'unknown',
      queue: 'unknown',
      recentlyPlayed: 'unknown',
      topItems: 'unknown',
      search: 'unknown',
      webPlayback: 'unknown',
    });

    hoisted.mockGetUser.mockResolvedValue({
      id: VALID_USER_UUID,
      spotify_user_id: OWNER_SPOTIFY_ID,
      display_name: 'Winston',
      email: 'winston.private@example.com',
      country: 'ID',
      product: 'premium',
      avatar_url: 'https://i.scdn.co/image/winston-avatar',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      last_login_at: new Date().toISOString(),
    });

    hoisted.mockGetPreferences.mockResolvedValue({
      user_id: VALID_USER_UUID,
      default_time_range: 'medium_term',
      legibility_mode: false,
      reduce_motion: false,
      keyboard_shortcuts: true,
      snapshots_enabled: false,
      analytics_consent: false,
      updated_at: new Date().toISOString(),
    });
  });

  afterEach(() => {
    spotifyMockServer.resetHandlers();
  });

  it('forces a single token refresh and retries ONCE on 401', async () => {
    let attempts = 0;
    spotifyMockServer.use(
      http.get('https://api.spotify.com/v1/me', ({ request }) => {
        attempts += 1;
        const auth = request.headers.get('authorization');
        if (auth === 'Bearer stale-token') {
          return HttpResponse.json(
            { error: { status: 401, message: 'The access token expired' } },
            { status: 401 }
          );
        }
        return HttpResponse.json({ id: OWNER_SPOTIFY_ID, display_name: 'Winston' });
      })
    );

    hoisted.mockGetAccessToken
      .mockResolvedValueOnce({
        accessToken: 'stale-token',
        expiresAt: new Date(Date.now() + 1000).toISOString(),
      })
      .mockResolvedValueOnce({
        accessToken: 'refreshed-token',
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      });

    const data = await spotifyFetch<{ id: string }>(VALID_USER_UUID, '/me');
    expect(data.id).toBe(OWNER_SPOTIFY_ID);
    expect(attempts).toBe(2);
    expect(hoisted.mockGetAccessToken).toHaveBeenNthCalledWith(2, VALID_USER_UUID, {
      forceRefresh: true,
    });
  });

  it('throws reauth_required if Spotify still returns 401 after the single retry', async () => {
    let attempts = 0;
    spotifyMockServer.use(
      http.get('https://api.spotify.com/v1/me', () => {
        attempts += 1;
        return new HttpResponse('Unauthorized', { status: 401 });
      })
    );

    await expect(spotifyFetch(VALID_USER_UUID, '/me')).rejects.toMatchObject({
      code: 'reauth_required',
      status: 401,
    });
    expect(attempts).toBe(2);
  });

  it('handles 429 inline retry when Retry-After <= 5s and gates in Redis when > 5s', async () => {
    // Part A: Retry-After <= 5s sleeps and succeeds on retry
    let inlineAttempts = 0;
    const sleepSpy = vi.fn().mockResolvedValue(undefined);
    spotifyMockServer.use(
      http.get('https://api.spotify.com/v1/me', () => {
        inlineAttempts += 1;
        if (inlineAttempts === 1) {
          return new HttpResponse('Too Many Requests', {
            status: 429,
            headers: { 'Retry-After': '2' },
          });
        }
        return HttpResponse.json({ id: OWNER_SPOTIFY_ID });
      })
    );

    const ok = await spotifyFetch<{ id: string }>(VALID_USER_UUID, '/me', {
      sleepMs: sleepSpy,
    });
    expect(ok.id).toBe(OWNER_SPOTIFY_ID);
    expect(sleepSpy).toHaveBeenCalledWith(2000);
    expect(inlineAttempts).toBe(2);

    // Part B: Retry-After > 5s records ra:{uid} gate and blocks subsequent calls without hitting Spotify
    let longAttempts = 0;
    spotifyMockServer.use(
      http.get('https://api.spotify.com/v1/me', () => {
        longAttempts += 1;
        return new HttpResponse('Too Many Requests', {
          status: 429,
          headers: { 'Retry-After': '25' },
        });
      })
    );

    await expect(spotifyFetch(VALID_USER_UUID, '/me')).rejects.toMatchObject({
      code: 'rate_limited',
      status: 429,
      retryAfterSeconds: 25,
    });
    expect(longAttempts).toBe(1);

    // Second call must be short-circuited by ra:{uid} without hitting Spotify again
    await expect(spotifyFetch(VALID_USER_UUID, '/me')).rejects.toMatchObject({
      code: 'rate_limited',
      status: 429,
    });
    expect(longAttempts).toBe(1);
  });

  it('marks capability forbidden on 403 tier error and distinguishes PREMIUM_REQUIRED', async () => {
    spotifyMockServer.use(
      http.get(`https://api.spotify.com/v1/artists/${VALID_ARTIST_ID}`, () =>
        HttpResponse.json({
          id: VALID_ARTIST_ID,
          name: 'Rick Astley',
          uri: `spotify:artist:${VALID_ARTIST_ID}`,
        })
      ),
      http.get(`https://api.spotify.com/v1/artists/${VALID_ARTIST_ID}/albums`, () =>
        HttpResponse.json({ items: [], total: 0, limit: 20, offset: 0 })
      ),
      http.get(`https://api.spotify.com/v1/artists/${VALID_ARTIST_ID}/top-tracks`, () =>
        HttpResponse.json(
          { error: { status: 403, message: 'Endpoint not available in development mode' } },
          { status: 403 }
        )
      )
    );

    const artistDetail = await getArtist(VALID_USER_UUID, VALID_ARTIST_ID);
    expect(artistDetail.topTracksAvailable).toBe(false);
    expect(artistDetail.topTracks).toEqual([]);
    expect(hoisted.mockMarkCapability).toHaveBeenCalledWith(
      'artistTopTracks',
      'forbidden',
      403
    );

    // PREMIUM_REQUIRED must throw premium_required and NOT mark capability forbidden
    hoisted.mockMarkCapability.mockClear();
    spotifyMockServer.use(
      http.put('https://api.spotify.com/v1/me/player/pause', () =>
        HttpResponse.json(
          { error: { status: 403, reason: 'PREMIUM_REQUIRED', message: 'Premium required' } },
          { status: 403 }
        )
      )
    );

    await expect(
      spotifyFetch(VALID_USER_UUID, '/me/player/pause', {
        method: 'PUT',
        capability: 'webPlayback',
      })
    ).rejects.toMatchObject({
      code: 'premium_required',
      status: 403,
    });
    expect(hoisted.mockMarkCapability).not.toHaveBeenCalled();
  });

  it('enforces strict Spotify ID, URI, and API path validation', async () => {
    expect(isSpotifyId(VALID_TRACK_ID)).toBe(true);
    expect(isSpotifyId('short')).toBe(false);
    expect(isSpotifyId('../../../etc/passwd!!1')).toBe(false);
    expect(isSpotifyUri(`spotify:track:${VALID_TRACK_ID}`)).toBe(true);
    expect(isSpotifyUri('spotify:evil:4cOdK2wGLETKBW3PvgPWqT')).toBe(false);
    expect(isSpotifyUserId('winston.user_01-ok')).toBe(true);
    expect(isSpotifyUserId('bad/user?id=1')).toBe(false);
    expect(isSpotifyDeviceId('dev_123-abc')).toBe(true);
    expect(isSpotifySnapshotId('MTYsYWJjZGVm+/=')).toBe(true);

    // Path traversal or full URL injection in spotifyFetch must fail closed
    await expect(
      spotifyFetch(VALID_USER_UUID, 'https://evil.example/steal')
    ).rejects.toMatchObject({
      code: 'validation',
      status: 400,
    });

    await expect(
      spotifyFetch(VALID_USER_UUID, '/playlists/../me')
    ).rejects.toMatchObject({
      code: 'validation',
      status: 400,
    });
  });

  it('blocks playlist mutations with 403 when user is neither owner nor collaborator', async () => {
    let mutationSentToSpotify = false;
    spotifyMockServer.use(
      http.put(`https://api.spotify.com/v1/playlists/${VALID_PLAYLIST_OTHER_ID}`, () => {
        mutationSentToSpotify = true;
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(
        `https://api.spotify.com/v1/playlists/${VALID_PLAYLIST_OTHER_ID}/items`,
        () => {
          mutationSentToSpotify = true;
          return HttpResponse.json({ snapshot_id: 'should-not-happen' });
        }
      )
    );

    await expect(
      updatePlaylistDetails(VALID_USER_UUID, VALID_PLAYLIST_OTHER_ID, {
        name: 'Hijacked',
      })
    ).rejects.toMatchObject({
      code: 'forbidden',
      status: 403,
    });

    await expect(
      addPlaylistItems(VALID_USER_UUID, VALID_PLAYLIST_OTHER_ID, {
        uris: [`spotify:track:${VALID_TRACK_ID}`],
      })
    ).rejects.toBeInstanceOf(SpotifyApiError);

    expect(mutationSentToSpotify).toBe(false);

    // Owned playlist succeeds
    await expect(
      updatePlaylistDetails(VALID_USER_UUID, VALID_PLAYLIST_OWNED_ID, {
        name: 'Renamed Studio Mix',
      })
    ).resolves.toBeUndefined();

    // Collaborative playlist owned by another user succeeds
    const collabRes = await addPlaylistItems(VALID_USER_UUID, VALID_PLAYLIST_COLLAB_ID, {
      uris: [`spotify:track:${VALID_TRACK_ID}`],
    });
    expect(collabRes.snapshotId).toBe('snap-updated-1');
  });

  it('strips all PII, device names, and private/collaborative playlists from public share DTO', async () => {
    const shareToken = 'A'.repeat(43);
    hoisted.mockGetEnabledPublicShareByToken.mockResolvedValue({
      user_id: VALID_USER_UUID,
      enabled: true,
      share_token: shareToken,
      headline: 'listening from jakarta studio',
      show_now_playing: true,
      show_recent: true,
      show_top_tracks: true,
      show_top_artists: true,
      show_playlists: true,
      default_time_range: 'medium_term',
      updated_at: new Date().toISOString(),
    });

    const display = await getPublicShareDisplay(shareToken);
    expect(display).not.toBeNull();
    if (!display) return;

    // Only the explicitly public non-collaborative playlist is included
    expect(display.playlists).toHaveLength(1);
    expect(display.playlists[0]?.name).toBe('Public Studio Mix');
    // Playlist description HTML entities decoded to plain text, anchor tags stripped
    expect(display.playlists[0]?.description).toBe('Rock & Roll — Live "Session"');

    // Now-playing is present but contains zero device or private context fields
    expect(display.nowPlaying?.isPlaying).toBe(true);
    expect(display.nowPlaying?.item?.name).toBe('Never Gonna Give You Up');
    expect('device' in (display.nowPlaying ?? {})).toBe(false);

    // Exhaustive serialized PII leakage check
    const serialized = JSON.stringify(display);
    expect(serialized).not.toContain('winston.private@example.com');
    expect(serialized).not.toContain('"country"');
    expect(serialized).not.toContain('MacBook Pro');
    expect(serialized).not.toContain('device-macbook-123');
    expect(serialized).not.toContain('SECRET PRIVATE DIARY PLAYLIST');
    expect(serialized).not.toContain('SECRET COLLAB PLAYLIST');
    expect(serialized).not.toContain(shareToken);
    expect(serialized).not.toContain(VALID_USER_UUID);

    // Updating share config (updated_at changes) invalidates cached summary immediately
    hoisted.mockGetEnabledPublicShareByToken.mockResolvedValue({
      user_id: VALID_USER_UUID,
      enabled: true,
      share_token: shareToken,
      headline: 'updated headline',
      show_now_playing: true,
      show_recent: false,
      show_top_tracks: true,
      show_top_artists: true,
      show_playlists: false,
      default_time_range: 'medium_term',
      updated_at: new Date(Date.now() + 60_000).toISOString(),
    });

    const refreshed = await getPublicShareDisplay(shareToken);
    expect(refreshed?.headline).toBe('updated headline');
    expect(refreshed?.recent).toEqual([]);
    expect(refreshed?.playlists).toEqual([]);
  });

  it('validates playerActionSchema offset object and rejects flat offsetUri mass-assignment', () => {
    const valid = playerActionSchema.safeParse({
      action: 'play',
      contextUri: `spotify:playlist:${VALID_PLAYLIST_OWNED_ID}`,
      offset: { uri: `spotify:track:${VALID_TRACK_ID}` },
    });
    expect(valid.success).toBe(true);

    const invalid = playerActionSchema.safeParse({
      action: 'play',
      contextUri: `spotify:playlist:${VALID_PLAYLIST_OWNED_ID}`,
      offsetUri: `spotify:track:${VALID_TRACK_ID}`,
    });
    expect(invalid.success).toBe(false);
  });
});
