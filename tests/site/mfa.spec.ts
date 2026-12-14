import { expect, test } from '@playwright/test';
import { startHarness } from './harness';

/** Two-step sign-in, fresh-check dialogs, the activity log and deleting an organisation, in a real browser. */
let h: Awaited<ReturnType<typeof startHarness>>;
// A fresh world (database, users, clock) for every test.
test.beforeEach(async () => {
  h = await startHarness();
});
test.afterEach(async () => h.close());

async function acme() {
  const org = await h.w.db.createOrg('Acme', 'th', { id: 'u-owner', email: 'owner@example.com' });
  h.w.db.members.push({ org_id: org.id, user_id: 'u-admin', email: 'admin@example.com', role: 'admin' });
  h.w.db.members.push({ org_id: org.id, user_id: 'u-member', email: 'member@example.com', role: 'member' });
  await h.w.db.upsertSubscription({ org_id: org.id, stripe_subscription_id: 'sub_1', status: 'active', plan: 'team', billing_interval: 'month', seats: 5, collection_method: 'charge_automatically', current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(), cancel_at_period_end: false, past_due_since: null, unit_amount: 30000, currency: 'thb' });
  return org;
}

test('an owner with no second factor must set one up before seeing anything', async ({ page }) => {
  await acme();
  const csp: string[] = [];
  page.on('console', (m) => /Content Security Policy/i.test(m.text()) && csp.push(m.text()));
  await h.signIn(page, 'tok-owner', { aal: 'aal1', enrolled: false });
  await page.goto(`${h.url}/en/app/`);
  await expect(page.getByRole('heading', { name: 'Turn on two-step sign-in' })).toBeVisible();
  await expect(page.getByAltText('QR code for your authenticator app')).toBeVisible();
  await expect(page.getByText('JBSWY3DPEHPK3PXP')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Billing' })).toHaveCount(0); // nothing of the console behind the gate

  await page.getByLabel('6-digit code from the app').fill(h.codes.bad);
  await page.getByRole('button', { name: 'Confirm and turn on' }).click();
  await expect(page.getByText('That code is wrong or expired')).toBeVisible();

  await page.getByLabel('6-digit code from the app').fill('123456');
  await page.getByRole('button', { name: 'Confirm and turn on' }).click();
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Billing' })).toBeVisible();
  expect(csp).toEqual([]);
});

test('an enrolled owner signed in without the second step is asked for the code', async ({ page }) => {
  await acme();
  await h.signIn(page, 'tok-owner', { aal: 'aal1', enrolled: true });
  await page.goto(`${h.url}/app/`);
  await expect(page.getByRole('heading', { name: 'ยืนยันตัวตนอีกขั้น' })).toBeVisible();
  await page.getByLabel('รหัส 6 หลัก').fill('654321');
  await page.getByRole('button', { name: 'ยืนยัน' }).click();
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
});

test('showing the licence key asks for a fresh code when the last check is old; cancelling shows nothing', async ({ page }) => {
  const org = await acme();
  await h.signIn(page, 'tok-owner', { mfaAgeMs: 3_600_000 });
  await page.goto(`${h.url}/en/app/#/deploy`);
  await page.getByRole('button', { name: 'Show the licence key' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Confirm it’s you' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Licence key')).toHaveCount(0);
  expect(h.w.db.auditLog.filter((e) => e.action === 'licence.reveal')).toHaveLength(0);

  await page.getByRole('button', { name: 'Show the licence key' }).click();
  await dialog.getByLabel('6-digit code').fill(h.codes.bad);
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(dialog.getByText('That code is wrong or expired')).toBeVisible();
  await dialog.getByLabel('6-digit code').fill('111222');
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByLabel('Licence key')).toHaveValue(/^SS1\./);
  expect(h.w.db.auditLog.filter((e) => e.action === 'licence.reveal' && e.org_id === org.id)).toHaveLength(1);
});

test('with a recent check no dialog appears; buyer details are saved through the API and audited', async ({ page }) => {
  const org = await acme();
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/en/app/#/billing`);
  await page.getByLabel('Billing name (company or person)').fill('บริษัท ตัวอย่าง จำกัด');
  await page.getByLabel('Tax ID (13 digits)').fill('0105556000001');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved. Used on your next receipt.')).toBeVisible();
  expect(org).toMatchObject({ billing_name: 'บริษัท ตัวอย่าง จำกัด', tax_id: '0105556000001' });
  expect(h.w.db.auditLog.at(-1)).toMatchObject({ action: 'org.update' });
  expect(JSON.stringify(h.w.db.auditLog)).not.toContain('0105556000001');
});

test('the Activity tab lists what happened, for admins only', async ({ page }) => {
  await acme();
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/en/app/#/deploy`);
  await page.getByRole('button', { name: 'Show the licence key' }).click();
  await expect(page.getByLabel('Licence key')).toBeVisible();
  await page.getByRole('link', { name: 'Activity' }).click();
  await expect(page.getByRole('cell', { name: 'Showed the licence key' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'owner@example.com' }).first()).toBeVisible();
});

test('a member sees no admin tabs and may turn two-step sign-in on if they want to', async ({ page }) => {
  await acme();
  await h.signIn(page, 'tok-member', { aal: 'aal1', enrolled: false });
  await page.goto(`${h.url}/en/app/`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible(); // no gate for members
  await expect(page.getByRole('link', { name: 'Activity' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Billing' })).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Console sections' }).getByRole('link', { name: 'Security' }).click();
  await expect(page.getByText('Optional for members')).toBeVisible();
  await page.getByRole('button', { name: 'Turn on with an authenticator app' }).click();
  await page.getByLabel('6-digit code from the app').fill('123456');
  await page.getByRole('button', { name: 'Confirm and turn on' }).click();
  await expect(page.getByText('Turned on')).toBeVisible();
});

test('deleting the organisation: typed name, fresh code, refused while the plan is still charging', async ({ page }) => {
  const org = await acme();
  await h.signIn(page, 'tok-owner', { mfaAgeMs: 3_600_000 });
  await page.goto(`${h.url}/en/app/#/settings`);
  const del = page.getByRole('button', { name: 'Delete permanently' });
  await expect(del).toBeDisabled();
  await page.getByLabel('Type the organisation’s name to confirm').fill('Acme');
  await del.click();
  await page.getByRole('dialog').getByLabel('6-digit code').fill('222333');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByText('Cancel the plan before deleting the organisation')).toBeVisible();
  expect(h.w.db.orgs.has(org.id)).toBe(true);

  h.w.db.subs.get(org.id)!.status = 'canceled';
  await del.click();
  await expect(page.getByRole('heading', { name: 'Welcome' })).toBeVisible();
  expect(h.w.db.orgs.has(org.id)).toBe(false);
});
