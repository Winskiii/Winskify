import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isSpotifyUserAllowed, resetEnvCacheForTest } from '@/lib/env';
import {
  hashIp,
  isSafeInternalPath,
  isSafeSpotifyUrl,
  parseDeviceLabel,
  sanitizeSingleLine,
  timingSafeEqualStr,
  verifySameOrigin,
} from '@/lib/security';

describe('lib/security', () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://spotify-wjs.vercel.app';
    resetEnvCacheForTest();
  });

  afterEach(() => {
    resetEnvCacheForTest();
  });

  describe('isSafeInternalPath (SB-19)', () => {
    it('allows safe internal paths with query params', () => {
      expect(isSafeInternalPath('/')).toBe(true);
      expect(isSafeInternalPath('/dashboard')).toBe(true);
      expect(isSafeInternalPath('/stats?range=short_term&type=tracks')).toBe(true);
      expect(isSafeInternalPath('/playlists/37i9dQZF1DXcBWIGoYBM5M')).toBe(true);
      expect(isSafeInternalPath('/ok?x=1')).toBe(true);
    });

    it('rejects open-redirect payloads and schemes', () => {
      const malicious = [
        '',
        null,
        undefined,
        '//evil.com',
        '//evil.com/path',
        '/\\evil.com',
        '/%5Cevil.com',
        '/%2F%2Fevil.com',
        '%2F%2Fevil.com',
        '/foo\\bar',
        'https://evil.com',
        'http://127.0.0.1:8888/dashboard',
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        '/dashboard\r\nSet-Cookie: a=1',
        '/dashboard\0',
        `/${'a'.repeat(520)}`,
        '/%E0%A4%A', // malformed URI encoding
      ];

      for (const payload of malicious) {
        expect(isSafeInternalPath(payload), `Expected reject for ${String(payload)}`).toBe(false);
      }
    });
  });

  describe('verifySameOrigin (SB-3)', () => {
    it('accepts matching Origin header', () => {
      const req = new Request('https://spotify-wjs.vercel.app/api/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'https://spotify-wjs.vercel.app',
          'sec-fetch-site': 'same-origin',
        },
      });
      expect(verifySameOrigin(req)).toBe(true);
    });

    it('accepts matching Referer when Origin is omitted', () => {
      const req = new Request('https://spotify-wjs.vercel.app/api/auth/logout', {
        method: 'POST',
        headers: {
          referer: 'https://spotify-wjs.vercel.app/settings',
          'sec-fetch-site': 'same-origin',
        },
      });
      expect(verifySameOrigin(req)).toBe(true);
    });

    it('rejects cross-origin Origin header', () => {
      const req = new Request('https://spotify-wjs.vercel.app/api/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
        },
      });
      expect(verifySameOrigin(req)).toBe(false);
    });

    it('rejects Origin: null', () => {
      const req = new Request('https://spotify-wjs.vercel.app/api/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'null',
        },
      });
      expect(verifySameOrigin(req)).toBe(false);
    });

    it('rejects cross-site Sec-Fetch-Site even if Origin matches', () => {
      const req = new Request('https://spotify-wjs.vercel.app/api/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'https://spotify-wjs.vercel.app',
          'sec-fetch-site': 'cross-site',
        },
      });
      expect(verifySameOrigin(req)).toBe(false);
    });

    it('fails closed when both Origin and Referer are missing', () => {
      const req = new Request('https://spotify-wjs.vercel.app/api/auth/logout', {
        method: 'POST',
      });
      expect(verifySameOrigin(req)).toBe(false);
    });
  });

  describe('sanitizeSingleLine (SB-20)', () => {
    it('strips CR, LF, NUL, and control characters and truncates', () => {
      expect(sanitizeSingleLine('  hello\r\nX-Injected: 1\0\t!  ')).toBe('helloX-Injected: 1!');
      expect(sanitizeSingleLine('abcdefghij', 5)).toBe('abcde');
    });
  });

  describe('timingSafeEqualStr', () => {
    it('compares strings in constant time across equal and unequal lengths', () => {
      expect(timingSafeEqualStr('secret-state-123', 'secret-state-123')).toBe(true);
      expect(timingSafeEqualStr('secret-state-123', 'secret-state-124')).toBe(false);
      expect(timingSafeEqualStr('short', 'much-longer-string')).toBe(false);
      expect(timingSafeEqualStr('', '')).toBe(true);
    });
  });

  describe('helpers', () => {
    it('hashes IPs to deterministic 32-byte buffers', () => {
      const a = hashIp('203.0.113.42');
      const b = hashIp('203.0.113.42');
      const c = hashIp('203.0.113.43');
      expect(a.length).toBe(32);
      expect(a.equals(b)).toBe(true);
      expect(a.equals(c)).toBe(false);
    });

    it('parses concise device labels from User-Agent', () => {
      expect(
        parseDeviceLabel(
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36'
        )
      ).toBe('Chrome on Windows');
      expect(parseDeviceLabel(null)).toBe('Unknown device');
    });

    it('validates Spotify open URLs strictly', () => {
      expect(isSafeSpotifyUrl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT')).toBe(true);
      expect(isSafeSpotifyUrl('http://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT')).toBe(false);
      expect(isSafeSpotifyUrl('https://evil.com/track/123')).toBe(false);
      expect(isSafeSpotifyUrl('javascript:alert(1)')).toBe(false);
    });
  });

  describe('isSpotifyUserAllowed (allowlist & open multi-user mode)', () => {
    const prevAllowed = process.env.ALLOWED_SPOTIFY_USER_IDS;

    afterEach(() => {
      if (prevAllowed === undefined) {
        delete process.env.ALLOWED_SPOTIFY_USER_IDS;
      } else {
        process.env.ALLOWED_SPOTIFY_USER_IDS = prevAllowed;
      }
      resetEnvCacheForTest();
    });

    it('enforces explicit comma-separated allowlist when specific IDs are set', () => {
      process.env.ALLOWED_SPOTIFY_USER_IDS = 'winston_01, friend.02';
      resetEnvCacheForTest();

      expect(isSpotifyUserAllowed('winston_01')).toBe(true);
      expect(isSpotifyUserAllowed('friend.02')).toBe(true);
      expect(isSpotifyUserAllowed('stranger_99')).toBe(false);
      expect(isSpotifyUserAllowed('')).toBe(false);
    });

    it('allows any valid Spotify user ID when ALLOWED_SPOTIFY_USER_IDS is "*" while rejecting malformed IDs', () => {
      process.env.ALLOWED_SPOTIFY_USER_IDS = '*';
      resetEnvCacheForTest();

      expect(isSpotifyUserAllowed('any-valid_user.123')).toBe(true);
      expect(isSpotifyUserAllowed('31abcde1234567890')).toBe(true);
      expect(isSpotifyUserAllowed('')).toBe(false);
      expect(isSpotifyUserAllowed('bad user with spaces')).toBe(false);
      expect(isSpotifyUserAllowed('../injection')).toBe(false);
    });
  });
});
