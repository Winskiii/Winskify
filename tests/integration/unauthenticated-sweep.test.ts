import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { resetEnvCacheForTest } from '@/lib/env';
import { clearMemoryRateLimitsForTest } from '@/lib/rate-limit';

const hoisted = vi.hoisted(() => ({
  mockCookiesGet: vi.fn(),
  mockAudit: vi.fn(),
  mockGetEnabledPublicShareByToken: vi.fn(),
}));

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (...args: unknown[]) => hoisted.mockCookiesGet(...args),
  }),
}));

vi.mock('@/lib/db/audit', () => ({
  audit: (...args: unknown[]) => hoisted.mockAudit(...args),
}));

vi.mock('@/lib/db/oauth', () => ({
  createOAuthState: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/db/shares', async () => {
  const actual = await vi.importActual<typeof import('@/lib/db/shares')>('@/lib/db/shares');
  return {
    ...actual,
    getEnabledPublicShareByToken: (...args: unknown[]) =>
      hoisted.mockGetEnabledPublicShareByToken(...args),
  };
});

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

function walkRouteFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkRouteFiles(full));
    } else if (entry.isFile() && entry.name === 'route.ts') {
      results.push(full);
    }
  }
  return results;
}

function toRouteRelativePath(absPath: string): string {
  const apiRoot = path.resolve(process.cwd(), 'app/api');
  return path
    .relative(apiRoot, absPath)
    .replace(/\\/g, '/')
    .replace(/\/route\.ts$/, '');
}

function buildRouteParams(relRoute: string): Record<string, string> {
  const params: Record<string, string> = {};
  const matches = relRoute.matchAll(/\[([^\]]+)\]/g);
  for (const m of matches) {
    const key = m[1];
    if (!key) continue;
    if (key === 'kind') params[key] = 'tracks';
    else if (key === 'type') params[key] = 'track';
    else if (key === 'token') params[key] = 'a'.repeat(43);
    else params[key] = '4cOdK2wGLETKBW3PvgPWqT';
  }
  return params;
}

describe('unauthenticated API sweep (Security Bible SB-10)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearMemoryRateLimitsForTest();
    resetEnvCacheForTest();
    hoisted.mockCookiesGet.mockReturnValue(undefined);
    hoisted.mockGetEnabledPublicShareByToken.mockResolvedValue(null);
  });

  it('rejects every API route handler when called without authentication (strict allowlist only)', async () => {
    const apiRoot = path.resolve(process.cwd(), 'app/api');
    const routeFiles = walkRouteFiles(apiRoot);
    expect(routeFiles.length).toBeGreaterThanOrEqual(20);

    for (const file of routeFiles) {
      const rel = toRouteRelativePath(file);
      const mod = (await import(pathToFileURL(file).href)) as Record<
        string,
        (
          req: NextRequest,
          ctx: { params: Promise<Record<string, string>> }
        ) => Promise<Response>
      >;

      const exportedMethods = HTTP_METHODS.filter((m) => typeof mod[m] === 'function');
      expect(exportedMethods.length).toBeGreaterThan(0);

      for (const method of exportedMethods) {
        const handler = mod[method]!;
        const params = buildRouteParams(rel);
        const urlPath = rel.replace(/\[([^\]]+)\]/g, (_, k: string) => params[k] ?? 'x');
        const req = new NextRequest(`http://127.0.0.1:8888/api/${urlPath}`, {
          method,
        });

        // Explicit allowlist ONLY:
        if (rel === 'auth/login') {
          // OAuth initiation route redirects to Spotify authorize (or fallback)
          const res = await handler(req, { params: Promise.resolve(params) });
          expect(res.status).toBe(302);
          continue;
        }

        if (rel === 'auth/logout') {
          // Logout without origin is blocked (403); does not expose any private data
          const res = await handler(req, { params: Promise.resolve(params) });
          expect(res.status).toBe(403);
          continue;
        }

        if (rel === 'cron/cleanup') {
          // Cron endpoint MUST return 401 without valid Bearer CRON_SECRET
          const res = await handler(req, { params: Promise.resolve(params) });
          expect(res.status, `Expected 401 on ${method} /api/${rel}`).toBe(401);
          continue;
        }

        if (rel.startsWith('share/[token]/')) {
          // Public share routes MUST return 404 for unknown/disabled tokens
          const res = await handler(req, { params: Promise.resolve(params) });
          expect(res.status, `Expected 404 on ${method} /api/${rel}`).toBe(404);
          expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
          expect(res.headers.get('referrer-policy')).toBe('no-referrer');
          continue;
        }

        // Every other route MUST return 401 unauthenticated
        const res = await handler(req, { params: Promise.resolve(params) });
        expect(res.status, `Expected 401 on ${method} /api/${rel}`).toBe(401);
        expect(res.headers.get('cache-control')).toBe('no-store');
      }
    }
  });
});
