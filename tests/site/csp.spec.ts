import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { SITE_PORT } from './harness';
import { startSite } from './static';

/**
 * The strict Content-Security-Policy (no 'unsafe-inline'), exactly as site/public/_headers serves it:
 * every page, in both languages, must load, hydrate and be used without a single violation.
 */
const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = SITE_PORT;
let server: Server;

const dist = join(__dirname, '../../site/dist');
const paths = [...readFileSync(join(dist, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]!);

test.beforeAll(async () => {
  server = await startSite(PORT);
});
test.afterAll(() => void server.close());

test('the policy is the strict one', async ({ request }) => {
  const r = await request.get(`http://127.0.0.1:${PORT}/`);
  const csp = r.headers()['content-security-policy']!;
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("style-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).not.toContain('unsafe-eval');
  const h = r.headers();
  expect(h['strict-transport-security']).toMatch(/max-age=31536000/);
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(h['permissions-policy']).toContain('camera=()');
  expect(h['x-content-type-options']).toBe('nosniff');
});

test('no page has an inline script (other than JSON-LD data), inline style or style attribute', async ({ request }) => {
  for (const p of [...paths, '/app/', '/en/app/']) {
    const html = await (await request.get(`http://127.0.0.1:${PORT}${p}`)).text();
    expect(html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, ''), p).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>|<style|\sstyle=|\son[a-z]+=/);
  }
});

for (const p of [...paths, '/app/', '/en/app/']) {
  test(`no CSP violation: ${p}`, async ({ page }) => {
    const violations: string[] = [];
    await page.addInitScript(() => {
      (window as unknown as { __csp: string[] }).__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    page.on('console', (m) => /Content Security Policy|violates/i.test(m.text()) && violations.push(m.text()));
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${PORT}${p}`, { waitUntil: 'networkidle' });
    // Scroll through, so reveal-on-scroll and lazy parts run.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 700) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 30));
      }
    });
    const seen = await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
    expect([...seen, ...violations], p).toEqual([]);
    expect(errors, p).toEqual([]);
  });
}
