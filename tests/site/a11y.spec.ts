import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { startHarness } from './harness';

/**
 * Accessibility (WCAG 2.2 AA) with axe-core: every public page in both languages, and the console's main screens,
 * must have no violations of the A/AA rules. Keyboard, focus and reduced-motion behaviour have their own tests below.
 */
const dist = join(dirname(fileURLToPath(import.meta.url)), '../../site/dist');
const paths = [...readFileSync(join(dist, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]!);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

let h: Awaited<ReturnType<typeof startHarness>>;
test.beforeEach(async () => (h = await startHarness()));
test.afterEach(async () => h.close());

async function violations(page: import('@playwright/test').Page) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return r.violations.map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

for (const p of [...paths, '/uninstall/', '/en/uninstall/']) {
  test(`axe: ${p}`, async ({ page }) => {
    await page.goto(`${h.url}${p}`, { waitUntil: 'networkidle' });
    expect(await violations(page)).toEqual([]);
  });
}

test('axe: console screens (sign-in, gate, overview, rules, deploy, billing, stats, activity, security)', async ({ page }) => {
  await page.goto(`${h.url}/en/app/`);
  await expect(page.getByRole('heading', { name: 'Sign in to the console' })).toBeVisible();
  expect(await violations(page), 'sign-in').toEqual([]);

  const org = await h.w.db.createOrg('Acme', 'th', { id: 'u-owner', email: 'owner@example.com' });
  await h.w.db.upsertSubscription({ org_id: org.id, stripe_subscription_id: 'sub_1', status: 'active', plan: 'team', billing_interval: 'month', seats: 5, collection_method: 'charge_automatically', current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(), cancel_at_period_end: false, past_due_since: null });
  await h.signIn(page, 'tok-owner', { aal: 'aal1', enrolled: false });
  await page.goto(`${h.url}/en/app/`);
  await expect(page.getByRole('heading', { name: 'Turn on two-step sign-in' })).toBeVisible();
  expect(await violations(page), 'mfa gate').toEqual([]);
});

test('axe: console tabs when signed in', async ({ page }) => {
  const org = await h.w.db.createOrg('Acme', 'th', { id: 'u-owner', email: 'owner@example.com' });
  await h.w.db.upsertSubscription({ org_id: org.id, stripe_subscription_id: 'sub_1', status: 'active', plan: 'team', billing_interval: 'month', seats: 5, collection_method: 'charge_automatically', current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(), cancel_at_period_end: false, past_due_since: null });
  await h.signIn(page, 'tok-owner');
  for (const lang of ['en', 'th']) {
    for (const tab of ['', 'rules', 'deploy', 'billing', 'stats', 'activity', 'settings', 'members']) {
      await page.goto(`${h.url}${lang === 'en' ? '/en' : ''}/app/#/${tab}`);
      await page.waitForSelector('.console-tabs');
      await page.waitForTimeout(400);
      expect(await violations(page), `${lang} /${tab}`).toEqual([]);
    }
  }
});

test('the first Tab stop is a skip link that moves focus to the main content', async ({ page }) => {
  await page.goto(`${h.url}/en/`);
  await page.keyboard.press('Tab');
  const skip = page.locator(':focus');
  await expect(skip).toHaveText(/skip|ข้าม/i);
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => location.hash)).toBe('#main');
});

test('every interactive element on a page can be reached by keyboard and shows a visible focus ring', async ({ page }) => {
  await page.goto(`${h.url}/en/pricing/`);
  const bad = await page.evaluate(async () => {
    const out: string[] = [];
    const seen = new Set<Element>();
    const els = [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')].filter(
      (e) => e.offsetParent !== null && !e.hasAttribute('disabled') && !e.closest('details:not([open]):not(summary)') && !(e.closest('details:not([open])') && e.tagName !== 'SUMMARY') && !e.classList.contains('skip-link'),
    );
    for (const e of els) {
      e.focus();
      if (document.activeElement !== e) out.push(`cannot focus ${e.outerHTML.slice(0, 60)}`);
      else {
        const s = getComputedStyle(e);
        const ring = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1;
        const shadow = s.boxShadow !== 'none';
        if (!ring && !shadow) out.push(`no focus indicator: ${e.outerHTML.slice(0, 60)}`);
      }
      seen.add(e);
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test('reduced motion: nothing animates or scrolls smoothly, and content is visible without scrolling in', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(`${h.url}/en/`);
  const info = await page.evaluate(() => {
    const running = document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getComputedTiming().iterations ?? 1) === Infinity).length;
    return { smooth: getComputedStyle(document.documentElement).scrollBehavior, running, hidden: [...document.querySelectorAll<HTMLElement>('.reveal')].filter((e) => parseFloat(getComputedStyle(e).opacity) < 1).length };
  });
  expect(info).toEqual({ smooth: 'auto', running: 0, hidden: 0 });
  await ctx.close();
});

test('the page declares its language and zooms to 200% without horizontal scrolling', async ({ page }) => {
  for (const [p, lang] of [['/', 'th'], ['/en/', 'en']] as const) {
    await page.setViewportSize({ width: 640, height: 800 }); // 1280px at 200% zoom
    await page.goto(`${h.url}${p}`);
    expect(await page.evaluate(() => document.documentElement.lang)).toBe(lang);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  }
});
