import { expect, test } from '@playwright/test';
import { startHarness } from './harness';

let h: Awaited<ReturnType<typeof startHarness>>;
test.beforeEach(async () => {
  h = await startHarness();
});
test.afterEach(async () => h.close());

async function newOrg() {
  return h.w.db.createOrg('บริษัท ตัวอย่าง จำกัด', 'th', { id: 'u-owner', email: 'owner@example.com' });
}

test('start the 14-day trial without a card and see the countdown', async ({ page }) => {
  const org = await newOrg();
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/en/app/#/billing`);
  await expect(page.getByRole('heading', { name: 'Try the Team plan free for 14 days' })).toBeVisible();
  await page.getByRole('button', { name: 'Start the 14-day trial' }).click();
  await expect(page.getByRole('heading', { name: 'Trial running · 14 days left' })).toBeVisible();
  expect(h.w.db.subs.get(org.id)).toMatchObject({ status: 'trialing', stripe_subscription_id: null });
  expect(h.w.stripeCalls).toEqual([]);
  expect(h.w.emails.at(-1)!.subject).toContain('14 วัน'); // the organisation is Thai, so is its email
});

test('Team features work during the trial; after it ends the console says so', async ({ page }) => {
  const org = await newOrg();
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/en/app/#/billing`);
  await page.getByRole('button', { name: 'Start the 14-day trial' }).click();
  await page.getByRole('link', { name: 'Deploy' }).click();
  await page.getByRole('button', { name: 'Show the licence key' }).click();
  await expect(page.getByLabel('Licence key')).toHaveValue(/^SS1\./);

  h.w.db.subs.get(org.id)!.current_period_end = new Date(Date.now() - 86_400_000).toISOString();
  await page.reload();
  await page.getByRole('link', { name: 'Billing' }).click();
  await expect(page.getByRole('heading', { name: 'Your trial has ended' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start the 14-day trial' })).toHaveCount(0);
});

test('Thai first', async ({ page }) => {
  await newOrg();
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/app/#/billing`);
  await expect(page.getByRole('heading', { name: 'ทดลองใช้แผน Team ฟรี 14 วัน' })).toBeVisible();
  await page.getByRole('button', { name: 'เริ่มทดลองใช้ 14 วัน' }).click();
  await expect(page.getByRole('heading', { name: /กำลังทดลองใช้ · เหลือ 14 วัน/ })).toBeVisible();
});

test('deployment status counts devices, and the wizard verifies the first sync', async ({ page }) => {
  const org = await newOrg();
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/en/app/#/billing`);
  await page.getByRole('button', { name: 'Start the 14-day trial' }).click();
  await page.getByRole('link', { name: 'Deploy' }).click();
  await expect(page.getByText('No device has synced yet')).toBeVisible();

  await page.getByRole('button', { name: 'Show the licence key' }).click();
  const licence = await page.getByLabel('Licence key').inputValue();
  await page.getByRole('radio', { name: /Windows/ }).check();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download the .reg file' }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.reg$/);
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Go to verify' }).click();
  await expect(page.getByText('No device has synced since you started this wizard yet')).toBeVisible();

  // A device syncs (an extension calling the API with the key).
  const r = await fetch(`${h.url}/api/ext/sync`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'chrome-extension://abc' }, body: JSON.stringify({ license: licence, device: 'a'.repeat(32) }) });
  expect(r.status).toBe(200);
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByText(/It works\. 1 device\(s\) have synced/)).toBeVisible();
  expect(org.id).toBeTruthy();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('devices-7d')).toHaveText('1');
});
