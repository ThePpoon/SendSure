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
