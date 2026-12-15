import { expect, test } from '@playwright/test';
import { startHarness } from './harness';

let h: Awaited<ReturnType<typeof startHarness>>;
test.beforeEach(async () => (h = await startHarness()));
test.afterEach(async () => h.close());

async function acme(plan = true) {
  const org = await h.w.db.createOrg('Acme', 'th', { id: 'u-owner', email: 'owner@example.com' });
  h.w.db.members.push({ org_id: org.id, user_id: 'u-member', email: 'member@example.com', role: 'member' });
  if (plan) await h.w.db.upsertSubscription({ org_id: org.id, stripe_subscription_id: 'sub_1', status: 'active', plan: 'team', billing_interval: 'month', seats: 5, collection_method: 'charge_automatically', current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(), cancel_at_period_end: false, past_due_since: null });
  return org;
}

test('removing a member asks first, in a dialog that Cancel and Escape both dismiss without doing anything', async ({ page }) => {
  const org = await acme();
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/en/app/#/members`);
  const remove = page.getByRole('row', { name: /member@example.com/ }).getByRole('button', { name: 'Remove' });
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Remove this member?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('member@example.com will lose access')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused(); // the safe choice has focus
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(h.w.db.members.some((m) => m.user_id === 'u-member')).toBe(true);
  await remove.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(h.w.db.members.some((m) => m.user_id === 'u-member')).toBe(true);
  await remove.click();
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('row', { name: /member@example.com/ })).toHaveCount(0);
  expect(h.w.db.auditLog.at(-1)).toMatchObject({ action: 'member.remove', org_id: org.id });
});

test('cancelling the plan and rotating the key also confirm, naming the action and its effect', async ({ page }) => {
  await acme();
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/en/app/#/billing`);
  await page.getByRole('button', { name: 'Cancel plan' }).click();
  const d = page.getByRole('dialog', { name: 'Cancel the Team plan?' });
  await expect(d.getByText(/keeps protecting everyone/)).toBeVisible();
  await d.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.goto(`${h.url}/en/app/#/deploy`);
  await page.getByRole('button', { name: 'Show the licence key' }).click();
  await page.getByRole('button', { name: /Rotate/ }).click();
  await expect(page.getByRole('dialog', { name: 'Rotate the licence key?' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(h.w.db.licenses.every((l) => !l.revoked_at)).toBe(true);
});

test('empty states explain what to do: rules (with a template shortcut) and invitations', async ({ page }) => {
  await acme();
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/en/app/#/rules`);
  await expect(page.getByRole('heading', { name: 'No organisation rules yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Start from a template' }).click();
  await expect(page.getByText('Pick a template, preview its rules')).toBeVisible();
  await page.goto(`${h.url}/en/app/#/members`);
  await expect(page.getByText('No invitations waiting.')).toBeVisible();
});

test('a member without a plan sees why rules are read-only, not a dead end', async ({ page }) => {
  await acme(false);
  await h.signIn(page, 'tok-member', { aal: 'aal1', enrolled: false });
  await page.goto(`${h.url}/en/app/#/rules`);
  await expect(page.getByText('Admins can add rules once a Team plan or trial is active.')).toBeVisible();
});

test('when the database is unreachable the console says so and recovers on retry', async ({ page }) => {
  await acme();
  await h.signIn(page, 'tok-owner');
  h.flags.failRest = true;
  await page.goto(`${h.url}/en/app/`);
  const alert = page.getByRole('alert').filter({ hasText: 'Couldn’t load your data' });
  await expect(alert).toBeVisible();
  await expect(alert.getByText('Your data is safe.')).toBeVisible();
  h.flags.failRest = false;
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
});

test('errors from the API are explained in the user’s language, not as codes', async ({ page }) => {
  await acme();
  await h.signIn(page, 'tok-owner');
  await page.goto(`${h.url}/app/#/members`);
  await page.getByLabel('เชิญด้วยอีเมล').fill('someone@example.com');
  h.w.db.subs.get([...h.w.db.orgs.keys()][0]!)!.seats = 2; // owner + member: no seat left
  await page.getByRole('button', { name: 'ส่งคำเชิญ' }).click();
  await expect(page.getByRole('alert')).toContainText('ที่นั่งเต็มแล้ว');
  await expect(page.getByRole('alert')).not.toContainText('no_seats_left');
});

test('Thai first: console screens in Thai carry no untranslated English sentences', async ({ page }) => {
  await acme();
  await h.signIn(page, 'tok-owner');
  const allowed = /^(SendSure|Google Admin|Stripe|Chrome|JSON|Regex|Team|Enterprise|HN|AN|EN|PDF|MRR|CIF|RX|STU|API|PF|EMP|MAT|DOC|LN|FRD|\.reg)\b/i;
  for (const tab of ['', 'rules', 'deploy', 'billing', 'stats', 'activity', 'settings', 'members']) {
    await page.goto(`${h.url}/app/#/${tab}`);
    await page.waitForSelector('.console-tabs');
    await page.waitForTimeout(300);
    const english = await page.evaluate(() =>
      [...document.querySelectorAll('.console-app button, .console-app a, .console-app label, .console-app h1, .console-app h2, .console-app h3, .console-app p, .console-app legend, .console-app th')]
        .map((e) => (e as HTMLElement).innerText?.trim() ?? '')
        .filter((s) => s.length > 3 && !/[ก-๙]/.test(s) && /[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(s)),
    );
    expect(english.filter((s) => !allowed.test(s) && !/@/.test(s) && !/^SS1\./.test(s)), `tab ${tab || 'overview'}`).toEqual([]);
  }
});
