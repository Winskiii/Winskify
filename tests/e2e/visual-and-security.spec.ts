import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const VIEWPORT = { width: 1280, height: 800 };

function getScreenshotPath(filename: string): string | null {
  const dir = process.env.AUDIT_SCREENSHOT_DIR;
  if (!dir) return null;
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, filename);
}

function attachErrorCollectors(page: import('@playwright/test').Page) {
  const pageErrors: string[] = [];
  const cspConsoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (/content security policy|csp|refused to/i.test(text)) {
        cspConsoleErrors.push(text);
      }
    }
  });

  return { pageErrors, cspConsoleErrors };
}

test.describe('wjs / spotify — visual, accessibility, and security E2E suite', () => {
  test.use({ viewport: VIEWPORT });

  test('landing page (/) enforces all security headers, has zero errors/CSP violations, and renders cleanly', async ({
    page,
  }) => {
    const { pageErrors, cspConsoleErrors } = attachErrorCollectors(page);

    const response = await page.goto('/', { waitUntil: 'networkidle' });
    expect(response).not.toBeNull();
    expect(response!.status()).toBe(200);

    const headers = response!.headers();
    const csp = headers['content-security-policy'] ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");

    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['permissions-policy']).toContain('camera=()');
    expect(headers['permissions-policy']).toContain('encrypted-media=(self "https://sdk.scdn.co")');
    expect(headers['cross-origin-opener-policy']).toBe('same-origin');
    expect(headers['x-powered-by']).toBeUndefined();

    await expect(page.getByRole('heading', { level: 1 })).toContainText('your listening');
    await expect(page.getByRole('link', { name: 'connect spotify' })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(cspConsoleErrors).toEqual([]);

    const screenshotPath = getScreenshotPath('landing-1280x800.png');
    if (screenshotPath) {
      await page.screenshot({ path: screenshotPath, fullPage: false });
    }
  });

  test('access denied page (/denied) renders cleanly with zero errors or CSP violations', async ({
    page,
  }) => {
    const { pageErrors, cspConsoleErrors } = attachErrorCollectors(page);

    const response = await page.goto('/denied', { waitUntil: 'networkidle' });
    expect(response).not.toBeNull();
    expect(response!.status()).toBe(200);

    await expect(page.getByRole('heading', { level: 1 })).toContainText('not on the guest list');
    await expect(page.getByText('this console is private. ask winston for access.')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(cspConsoleErrors).toEqual([]);
  });

  test('design system (/dev/kitchen-sink) enforces 0px radius, zero shadows, zero a11y serious/critical issues, and zero errors', async ({
    page,
  }) => {
    const { pageErrors, cspConsoleErrors } = attachErrorCollectors(page);

    const response = await page.goto('/dev/kitchen-sink', { waitUntil: 'networkidle' });
    expect(response).not.toBeNull();
    expect(response!.status()).toBe(200);

    await expect(page.getByRole('heading', { level: 1 })).toContainText('kitchen sink');

    // Assert EVERY visible element has computed border-radius === '0px' and box-shadow === 'none'
    const styleViolations = await page.evaluate(() => {
      const violations: Array<{ tag: string; borderRadius: string; boxShadow: string }> = [];
      const elements = document.querySelectorAll<HTMLElement>('*');

      for (const el of elements) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;

        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;

        const br = style.borderRadius;
        const bs = style.boxShadow;
        if (br !== '0px' || bs !== 'none') {
          violations.push({
            tag: `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).slice(0, 40)}` : ''}`,
            borderRadius: br,
            boxShadow: bs,
          });
        }
      }

      return violations;
    });
    expect(styleViolations).toEqual([]);

    // Run axe-core WCAG accessibility scan: zero serious or critical violations allowed
    const axeResults = await new AxeBuilder({ page }).analyze();
    const severeViolations = axeResults.violations.filter(
      (v) => v.impact === 'serious' || v.impact === 'critical'
    );
    expect(
      severeViolations,
      severeViolations
        .map((v) => `${v.impact}: ${v.id} — ${v.help} (${v.nodes.length} nodes)`)
        .join('\n')
    ).toEqual([]);

    expect(pageErrors).toEqual([]);
    expect(cspConsoleErrors).toEqual([]);

    const screenshotPath = getScreenshotPath('kitchen-sink-1280x800.png');
    if (screenshotPath) {
      await page.screenshot({ path: screenshotPath, fullPage: false });
    }
  });

  test('unknown public share token (/share/AAAA...) returns 404 with noindex and no-referrer headers', async ({
    request,
  }) => {
    const res = await request.get('/share/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', {
      maxRedirects: 0,
    });

    expect(res.status()).toBe(404);
    expect(res.headers()['x-robots-tag']).toBe('noindex, nofollow');
    expect(res.headers()['referrer-policy']).toBe('no-referrer');
  });

  test('protected route (/dashboard) without session cookie redirects to /?next=%2Fdashboard', async ({
    request,
  }) => {
    const res = await request.get('/dashboard', {
      maxRedirects: 0,
    });

    expect(res.status()).toBe(302);
    const location = res.headers()['location'] ?? '';
    expect(location).toMatch(/\/\?next=%2Fdashboard$/);
    expect(res.headers()['x-robots-tag']).toBe('noindex, nofollow');
  });

  test('POST /api/account/delete blocks cross-origin requests with 403 and unauthenticated same-origin requests with 401', async ({
    request,
    baseURL,
  }) => {
    const origin = baseURL ?? 'http://127.0.0.1:8888';

    // 1. Cross-origin CSRF attack -> 403 Forbidden (blocked before auth check)
    const crossOriginRes = await request.post('/api/account/delete', {
      headers: {
        Origin: 'https://evil.attacker.example',
        'Sec-Fetch-Site': 'cross-site',
        'Content-Type': 'application/json',
      },
      data: { confirmation: 'delete' },
    });
    expect(crossOriginRes.status()).toBe(403);
    expect(crossOriginRes.headers()['cache-control']).toBe('no-store');

    // 2. Unauthenticated same-origin request -> 401 Unauthenticated
    const unauthSameOriginRes = await request.post('/api/account/delete', {
      headers: {
        Origin: origin,
        'Sec-Fetch-Site': 'same-origin',
        'Content-Type': 'application/json',
      },
      data: { confirmation: 'delete' },
    });
    expect(unauthSameOriginRes.status()).toBe(401);
    expect(unauthSameOriginRes.headers()['cache-control']).toBe('no-store');
  });
});
