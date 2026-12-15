import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { startHarness } from './harness';

const dist = join(dirname(fileURLToPath(import.meta.url)), '../../site/dist');
const paths = [...readFileSync(join(dist, 'sitemap.xml'), 'utf8').matchAll(/<loc>https:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]!);

let h: Awaited<ReturnType<typeof startHarness>>;
test.beforeEach(async () => (h = await startHarness()));
test.afterEach(async () => h.close());

test('every indexable page has a title, description, canonical, hreflang pair, one h1 and valid JSON-LD', async ({ page }) => {
  expect(paths.length).toBeGreaterThan(35);
  for (const p of paths) {
    await page.goto(`${h.url}${p}`);
    const title = await page.title();
    expect(title.length, p).toBeGreaterThan(10);
    expect(title.length, p).toBeLessThan(90);
    const desc = await page.locator('meta[name="description"]').getAttribute('content');
    expect(desc!.length, p).toBeGreaterThan(40);
    expect(desc!.length, p).toBeLessThan(260);
    expect(await page.locator('link[rel="canonical"]').count(), p).toBe(1);
    expect(await page.locator('link[rel="alternate"][hreflang]').count(), p).toBeGreaterThanOrEqual(3); // th, en, x-default
    expect(await page.locator('h1').count(), p).toBe(1);
    for (const s of await page.locator('script[type="application/ld+json"]').allTextContents()) expect(() => JSON.parse(s), p).not.toThrow();
  }
});

test('titles and descriptions are unique across pages', async ({ page }) => {
  const seen = new Map<string, string>();
  for (const p of paths) {
    await page.goto(`${h.url}${p}`);
    const key = `${await page.title()}|${await page.locator('meta[name="description"]').getAttribute('content')}`;
    expect(seen.get(key), `${p} duplicates ${seen.get(key)}`).toBeUndefined();
    seen.set(key, p);
  }
});

test('home: product data and an FAQPage that matches the visible questions, in both languages', async ({ page }) => {
  for (const [p, lang] of [['/', 'th'], ['/en/', 'en']] as const) {
    await page.goto(`${h.url}${p}`);
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((s) => JSON.parse(s));
    const app = ld.find((x) => x['@type'] === 'SoftwareApplication');
    expect(app).toMatchObject({ name: 'SendSure', applicationCategory: 'SecurityApplication', offers: { price: '0', priceCurrency: 'THB' }, inLanguage: lang });
    const faq = ld.find((x) => x['@type'] === 'FAQPage');
    const visible = await page.locator('section.faq summary').allTextContents();
    expect(faq.mainEntity.map((q: { name: string }) => q.name)).toEqual(visible);
    expect(faq.mainEntity).toHaveLength(6); // 0.2.0 added "Word and Excel?"
    for (const q of faq.mainEntity) expect(q.acceptedAnswer.text.length).toBeGreaterThan(20);
  }
});

test('pricing: the Team product is a pre-order while paid plans are not on sale, and the FAQ matches the page', async ({ page }) => {
  await page.goto(`${h.url}/en/pricing/`);
  const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((s) => JSON.parse(s));
  const product = ld.find((x) => x['@type'] === 'Product');
  expect(product.offers).toMatchObject({ priceCurrency: 'THB', availability: 'https://schema.org/PreOrder' });
  expect(product.offers.price).toMatch(/^\d+$/);
  const faq = ld.find((x) => x['@type'] === 'FAQPage');
  expect(faq.mainEntity.map((q: { name: string }) => q.name)).toEqual(await page.locator('.qs summary').allTextContents());
});

test('robots.txt keeps the console out and points to the sitemap; the console and uninstall pages are noindex', async ({ page, request }) => {
  const robots = await (await request.get(`${h.url}/robots.txt`)).text();
  expect(robots).toContain('Disallow: /app/');
  expect(robots).toContain('Sitemap: https://');
  for (const p of ['/app/', '/en/app/', '/uninstall/']) {
    await page.goto(`${h.url}${p}`);
    expect(await page.locator('meta[name="robots"]').getAttribute('content'), p).toContain('noindex');
  }
  expect(paths).not.toContain('/app/');
  expect(paths).not.toContain('/uninstall/');
});

test('images have text alternatives or are decorative, and the home page declares image sizes (no layout shift)', async ({ page }) => {
  await page.goto(`${h.url}/en/`);
  const bad = await page.evaluate(() => [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.src));
  expect(bad).toEqual([]);
  const unsized = await page.evaluate(() => [...document.images].filter((i) => !(i.getAttribute('width') && i.getAttribute('height')) && !i.closest('svg')).map((i) => i.src));
  expect(unsized).toEqual([]);
});
