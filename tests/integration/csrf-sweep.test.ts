import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { resetEnvCacheForTest } from '@/lib/env';
import { clearMemoryRateLimitsForTest } from '@/lib/rate-limit';

const hoisted = vi.hoisted(() => ({
  mockRequireUser: vi.fn(),
  mockAudit: vi.fn(),
}));

vi.mock('@/lib/auth/require-user', async () => {
  const actual = await vi.importActual<typeof import('@/lib/auth/require-user')>(
    '@/lib/auth/require-user'
  );
  return {
    ...actual,
    requireUser: (...args: unknown[]) => hoisted.mockRequireUser(...args),
  };
});

vi.mock('@/lib/db/audit', () => ({
  audit: (...args: unknown[]) => hoisted.mockAudit(...args),
}));

const MUTATING_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'] as const;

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
    params[key] = '4cOdK2wGLETKBW3PvgPWqT';
  }
  return params;
}

describe('CSRF cross-origin sweep on all mutating API routes (Security Bible SB-3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearMemoryRateLimitsForTest();
    process.env.NEXT_PUBLIC_SITE_URL = 'http://127.0.0.1:8888';
    resetEnvCacheForTest();

    // Simulate an authenticated victim session so CSRF enforcement itself is tested
    hoisted.mockRequireUser.mockResolvedValue({
      sessionId: '22222222-2222-2222-2222-222222222222',
      userId: '11111111-1111-1111-1111-111111111111',
      spotifyUserId: 'winston-owner',
      user: {
        id: '11111111-1111-1111-1111-111111111111',
        spotify_user_id: 'winston-owner',
        display_name: 'Winston',
        email: 'winston@example.com',
        country: 'ID',
        product: 'premium',
        avatar_url: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_login_at: new Date().toISOString(),
      },
    });
  });

  it('blocks cross-origin POST/PUT/PATCH/DELETE requests with 403 on every mutating route', async () => {
    const apiRoot = path.resolve(process.cwd(), 'app/api');
    const routeFiles = walkRouteFiles(apiRoot);
    let checkedMutatingHandlers = 0;

    for (const file of routeFiles) {
      const rel = toRouteRelativePath(file);
      const mod = (await import(pathToFileURL(file).href)) as Record<
        string,
        (
          req: NextRequest,
          ctx: { params: Promise<Record<string, string>> }
        ) => Promise<Response>
      >;

      for (const method of MUTATING_METHODS) {
        const handler = mod[method];
        if (typeof handler !== 'function') continue;
        checkedMutatingHandlers += 1;

        const params = buildRouteParams(rel);
        const urlPath = rel.replace(/\[([^\]]+)\]/g, (_, k: string) => params[k] ?? 'x');

        // 1. Explicit cross-origin attack
        const crossOriginReq = new NextRequest(`http://127.0.0.1:8888/api/${urlPath}`, {
          method,
          headers: {
            host: '127.0.0.1:8888',
            origin: 'https://evil.attacker.example',
            'sec-fetch-site': 'cross-site',
            'content-type': 'application/json',
          },
          body: JSON.stringify({}),
        });

        const crossRes = await handler(crossOriginReq, {
          params: Promise.resolve(params),
        });
        expect(
          crossRes.status,
          `Expected 403 for cross-origin ${method} /api/${rel}`
        ).toBe(403);

        // 2. Missing Origin & Referer while authenticated (fail closed)
        const noOriginReq = new NextRequest(`http://127.0.0.1:8888/api/${urlPath}`, {
          method,
          headers: {
            host: '127.0.0.1:8888',
            'content-type': 'application/json',
          },
          body: JSON.stringify({}),
        });

        const noOriginRes = await handler(noOriginReq, {
          params: Promise.resolve(params),
        });
        expect(
          noOriginRes.status,
          `Expected 403 for missing-origin ${method} /api/${rel}`
        ).toBe(403);
      }
    }

    expect(checkedMutatingHandlers).toBeGreaterThanOrEqual(14);
  });
});
