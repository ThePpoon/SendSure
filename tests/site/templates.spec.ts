import { expect, test } from '@playwright/test';
import { startHarness } from './harness';

let h: Awaited<ReturnType<typeof startHarness>>;
test.beforeEach(async () => (h = await startHarness()));
test.afterEach(async () => h.close());

test('the public page previews every template with the real engine, in both languages', async ({ page }) => {
  await page.goto(`${h.url}/templates/`);
  await expect(page.getByRole('heading', { level: 2, name: 'โรงพยาบาล / คลินิก' })).toBeVisible();
  const hospital = page.locator('#hospital');
  await expect(hospital.locator('mark', { hasText: 'HN-1234567' })).toBeVisible();
  await expect(hospital.locator('mark', { hasText: 'ผู้ป่วยจิตเวช' })).toBeVisible();
  await expect(hospital.locator('mark', { hasText: '1669' })).toHaveCount(0); // allow-listed hotline stays visible
  await expect(page.locator('section.tpl-card')).toHaveCount(6);
  await page.goto(`${h.url}/en/templates/`);
  await expect(page.locator('#law').locator('mark', { hasText: 'MAT-2026-045' })).toBeVisible();
});

test('in the console: preview, add a template to the rules, save, and the API stores them', async ({ page }) => {
  const org = await h.w.db.createOrg('Acme', 'th', { id: 'u-owner', email: 'owner@example.com' });
  await h.w.db.upsertSubscription({ org_id: org.id, stripe_subscription_id: 'sub_1', status: 'active', plan: 'team', billing_interval: 'month', seats: 5, collection_method: 'charge_automatically', current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(), cancel_at_period_end: false, past_due_since: null });
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/en/app/#/rules`);
  await page.getByRole('button', { name: 'Import a template' }).click();
  await page.getByText('Hospital / clinic', { exact: false }).first().click();
  await expect(page.locator('.tpl-import mark', { hasText: 'HN-1234567' })).toBeVisible();
  await page.getByRole('button', { name: /Add “Hospital \/ clinic”/ }).click();
  await expect(page.getByText(/Added 4 rules/)).toBeVisible();
  await page.getByRole('button', { name: 'Save and send to everyone' }).click();
  await expect(page.getByText(/Saved \(version 1\)/)).toBeVisible();
  const saved = h.w.db.rules.get(org.id)!;
  expect((saved.rules as Array<{ id: string }>).map((r) => r.id)).toEqual(['tpl-hospital-1', 'tpl-hospital-2', 'tpl-hospital-3', 'tpl-hospital-4']);
  expect(saved.allow).toEqual(['1669', '1330']);
});

test('the monthly report downloads as a PDF in the chosen language, from stats only', async ({ page }) => {
  const org = await h.w.db.createOrg('Acme', 'th', { id: 'u-owner', email: 'owner@example.com' });
  await h.w.db.upsertSubscription({ org_id: org.id, stripe_subscription_id: 'sub_1', status: 'active', plan: 'team', billing_interval: 'month', seats: 5, collection_method: 'charge_automatically', current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(), cancel_at_period_end: false, past_due_since: null });
  const last = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 5)).toISOString().slice(0, 10);
  h.w.db.stats.set(`${org.id}|${last}|PHONE`, 7);
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/en/app/#/stats`);
  await page.getByLabel('Report language').selectOption('en');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download the report' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^sendsure-report-\d{4}-\d{2}-en\.pdf$/);
  const path = await dl.path();
  const bytes = (await import('node:fs')).readFileSync(path!);
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(20_000); // fonts embedded
});

test('the supported-sites page lists every site with an honest status, in both languages', async ({ page }) => {
  await page.goto(`${h.url}/sites/`);
  await expect(page.locator('tbody tr')).toHaveCount(9); // six originally, plus Copilot, Perplexity and DeepSeek in 0.2.0
  await expect(page.locator('#perplexity').getByText('ผ่านการทดสอบบนหน้าจำลอง')).toBeVisible(); // a site with a fix pending a live re-test is not listed as live-checked
  await expect(page.locator('#claude').getByText('ใช้งานได้')).toBeVisible(); // checked live on 2026-12-15
  await expect(page.locator('#chatgpt').getByText('ผ่านการทดสอบบนหน้าจำลอง')).toBeVisible();
  await expect(page.locator('#chatgpt').getByText('ยังไม่ได้ตรวจ')).toBeVisible();
  await page.goto(`${h.url}/en/sites/`);
  await expect(page.locator('#instagram').getByText('Tested on a mock page')).toBeVisible();
  await expect(page.locator('#facebook').getByText('Working (checked on the live site)')).toBeVisible();
});

test('the uninstall page works with no consent banner, no cookies and no identifiers, and sends only what is typed', async ({ page, context }) => {
  await page.goto(`${h.url}/en/uninstall/`);
  await expect(page.getByRole('heading', { name: 'Sorry to see you go' })).toBeVisible();
  expect(await context.cookies()).toEqual([]);
  await page.waitForTimeout(3500); // the form must not be "too fast"
  await page.getByLabel('It was slow or heavy').check();
  await page.getByLabel('Anything else? (optional)').fill('A bit heavy on an old laptop');
  await page.getByRole('button', { name: 'Send feedback' }).click();
  await expect(page.getByText('Thank you, we got it.')).toBeVisible();
  expect(h.w.db.feedbackRows).toEqual([{ reason: 'slow', comment: 'A bit heavy on an old laptop', created_at: expect.any(String) }]);
  expect(await context.cookies()).toEqual([]);
});

test('the blog: index, an article with structured data, and a valid RSS feed, in both languages', async ({ page, request }) => {
  await page.goto(`${h.url}/blog/`);
  await expect(page.locator('article.blog-item')).toHaveCount(3);
  await page.getByRole('link', { name: /PDPA กับการใช้ ChatGPT/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /PDPA กับการใช้ ChatGPT/ })).toBeVisible();
  await expect(page.locator('link[rel="alternate"][type="application/rss+xml"]')).toHaveCount(1);
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent())!);
  expect(ld).toMatchObject({ '@type': 'BlogPosting', inLanguage: 'th', datePublished: '2026-12-15' });

  for (const [path, lang] of [['/blog/rss.xml', 'th'], ['/en/blog/rss.xml', 'en']] as const) {
    const r = await request.get(`${h.url}${path}`);
    expect(r.status()).toBe(200);
    const xml = await r.text();
    expect(xml).toContain(`<language>${lang}</language>`);
    expect(xml.match(/<item>/g)).toHaveLength(3);
    const doc = await page.evaluate((x) => new DOMParser().parseFromString(x, 'application/xml').querySelector('parsererror')?.textContent ?? null, xml);
    expect(doc).toBeNull(); // well-formed
  }
  await page.goto(`${h.url}/en/blog/what-not-to-paste-into-ai/`);
  await expect(page.getByRole('heading', { level: 1, name: 'What not to paste into AI: a checklist for teams' })).toBeVisible();
  await page.goto(`${h.url}/blog/nope/`);
  await expect(page.getByText('ไม่พบหน้านี้')).toBeVisible();
});
