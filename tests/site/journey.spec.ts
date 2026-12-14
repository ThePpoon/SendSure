import { expect, test } from '@playwright/test';
import { signStripePayload } from '../../server/stripe';
import { startHarness } from './harness';

/**
 * The whole customer journey in one test, with nothing mocked inside our own code:
 *   sign up → create the organisation → two-step sign-in → 14-day trial → rules → upgrade at checkout (Stripe's side
 *   is simulated: the checkout page and its webhooks) → receipt → licence key → the extension's own sync and stats code
 *   → stats in the console → cancel → the plan ends and the extension keeps protecting.
 * The browser runs the real console against the real API handler; the extension's code (src/team) runs against the
 * same server over real HTTP with a fake chrome.storage. All data is fabricated.
 */
type Area = Record<string, unknown>;
function fakeChrome(apiBase: string) {
  const local: Area = {};
  const area = (store: Area) => ({
    async get(keys?: string | string[]) {
      if (keys === undefined) return { ...store };
      return Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
    },
    async set(v: Area) {
      Object.assign(store, structuredClone(v));
    },
    async remove(k: string | string[]) {
      for (const x of Array.isArray(k) ? k : [k]) delete store[x];
    },
  });
  const managed = { apiBase };
  return { local, chrome: { storage: { local: area(local), managed: { get: async (k: string) => ({ [k]: (managed as Area)[k] }) }, onChanged: { addListener() {} } } } };
}

test('sign up → trial → checkout → licence → extension sync → stats → cancel', async ({ page }) => {
  test.setTimeout(120_000);
  const h = await startHarness();
  const w = h.w;
  try {
    // ---- 1. sign up: the sign-in page; the e-mailed link is what creates the session we inject next
    await page.goto(`${h.url}/en/app/`);
    await expect(page.getByRole('heading', { name: 'Sign in to the console' })).toBeVisible();
    await expect(page.getByLabel('Work email')).toBeVisible();
    await h.signIn(page, 'tok-owner', { aal: 'aal1', enrolled: false });
    await page.goto(`${h.url}/en/app/`);

    // ---- 2. create the organisation (not yet an owner, so no second factor needed to do it)
    await page.getByLabel(/Organisation name|Name of your organisation/i).fill('Acme Clinic Co., Ltd.');
    await page.getByRole('button', { name: 'Create organisation' }).click();
    // …and now that they own one, the console asks for the authenticator
    await expect(page.getByRole('heading', { name: 'Turn on two-step sign-in' })).toBeVisible();
    await page.getByLabel('6-digit code from the app').fill('123456');
    await page.getByRole('button', { name: 'Confirm and turn on' }).click();
    await expect(page.getByRole('heading', { name: 'Acme Clinic Co., Ltd.' })).toBeVisible();
    const org = [...w.db.orgs.values()][0]!;
    await h.signIn(page, 'tok-owner'); // a reload now keeps the second-factor session (the harness re-seeds browser storage on every load)
    expect(w.emails.at(-1)!.subject).toMatch(/Acme Clinic/); // welcome email

    // ---- 3. the 14-day trial, no card
    await page.getByRole('link', { name: 'Billing' }).click();
    await page.getByRole('button', { name: 'Start the 14-day trial' }).click();
    await expect(page.getByRole('heading', { name: 'Trial running · 14 days left' })).toBeVisible();
    expect(w.stripeCalls).toEqual([]);

    // ---- 4. rules (from a template), and stats switched on
    await page.getByRole('link', { name: 'Rules' }).click();
    await page.getByRole('button', { name: 'Import a template' }).click();
    await page.getByText('Hospital / clinic', { exact: false }).first().click();
    await page.getByRole('button', { name: /Add “Hospital \/ clinic”/ }).click();
    await page.getByRole('button', { name: 'Save and send to everyone' }).click();
    await expect(page.getByText(/Saved \(version 1\)/)).toBeVisible();
    await page.getByRole('link', { name: 'Stats' }).click();
    await page.getByRole('button', { name: 'Turn stats on' }).click();
    await expect(page.getByText('Stats on. Counting starts from today.')).toBeVisible();

    // ---- 5. upgrade: details, then checkout (the card page is Stripe's; we only check we are sent there)
    await page.getByRole('link', { name: 'Billing' }).click();
    await page.getByLabel('Billing name (company or person)').fill('Acme Clinic Co., Ltd.');
    await page.getByLabel('Address').fill('1 Example Road, Bangkok 10110');
    await page.getByLabel('Tax ID (13 digits)').fill('0105556000001');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Saved. Used on your next receipt.')).toBeVisible();
    await page.route('https://checkout.stripe.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<h1>Stripe Checkout (test)</h1>' }));
    await page.getByRole('button', { name: 'Pay with Stripe (test)' }).click();
    await expect(page.getByRole('heading', { name: 'Stripe Checkout (test)' })).toBeVisible();
    expect(w.stripeCalls.some((c) => c.path === '/checkout/sessions')).toBe(true);

    // Stripe confirms the payment: the subscription is created and its invoice is paid.
    const sub = w.addStripeSub(org.id, {}, 5);
    const send = async (event: Record<string, unknown>) => {
      const raw = JSON.stringify(event);
      const r = await fetch(`${h.url}/api/stripe/webhook`, { method: 'POST', body: raw, headers: { 'stripe-signature': await signStripePayload(raw, w.env.STRIPE_WEBHOOK_SECRET) } });
      expect(r.status).toBe(200);
    };
    await send({ id: 'evt_s1', type: 'checkout.session.completed', created: 1, data: { object: { id: 'cs_1', subscription: sub.id, client_reference_id: org.id, metadata: { org_id: org.id } } } });
    await send({
      id: 'evt_i1',
      type: 'invoice.paid',
      created: 1,
      data: { object: { id: 'in_1', customer: 'cus_test1', currency: 'thb', subtotal: 150000, total: 150000, amount_paid: 150000, parent: { subscription_details: { subscription: sub.id, metadata: { org_id: org.id } } }, lines: { data: [{ description: '5 × SendSure Team', quantity: 5, amount: 150000 }] } } },
    });
    expect(w.db.subs.get(org.id)).toMatchObject({ status: 'active', stripe_subscription_id: sub.id });

    // ---- 6. back in the console: paid plan, receipt
    await page.goto(`${h.url}/en/app/#/billing?checkout=success`);
    await expect(page.getByText('Payment complete.')).toBeVisible();
    await expect(page.getByRole('link', { name: /RC-\d{4}-000001/ })).toBeVisible();

    // ---- 7. the licence key (a fresh authenticator check was made at sign-in)
    await page.getByRole('link', { name: 'Deploy' }).click();
    await page.getByRole('button', { name: 'Show the licence key' }).click();
    const licence = await page.getByLabel('Licence key').inputValue();
    expect(licence).toMatch(/^SS1\./);

    // ---- 8. the extension: its own team code, paste the key, sync, send opt-in stats
    const ext = fakeChrome(h.url);
    (globalThis as unknown as { chrome: unknown }).chrome = ext.chrome;
    const realFetch = globalThis.fetch;
    globalThis.fetch = ((u: RequestInfo | URL, init?: RequestInit) => realFetch(u, { ...init, headers: { ...(init?.headers as Record<string, string>), origin: 'chrome-extension://abc' } })) as typeof fetch;
    try {
      const { LICENSE_PUBLIC_KEYS } = await import('../../src/license/key');
      const jwk = await crypto.subtle.exportKey('jwk', await crypto.subtle.importKey('pkcs8', Buffer.from(w.env.LICENSE_SIGNING_KEY!, 'base64'), { name: 'Ed25519' }, true, ['sign']));
      (LICENSE_PUBLIC_KEYS as Record<string, string>).test1 = jwk.x!;
      const team = await import('../../src/team/store');
      const org2 = await import('../../src/org/store');

      expect((await team.setUserLicense(licence)).ok).toBe(true);
      const cache = await team.syncTeam();
      expect(cache).toMatchObject({ name: 'Acme Clinic Co., Ltd.', stats: true, version: 2 }); // saved twice: the rules, then the stats switch
      expect(cache!.error).toBeUndefined();
      expect((await org2.loadOrg()).rules.map((r) => r.id)).toContain('team:tpl-hospital-1'); // the template's rules arrived
      expect(w.db.devices.size).toBe(1);

      ext.local.audit = [
        { ts: Date.now() + 1000, site: 'chatgpt.com', trigger: 'send', action: 'redacted', counts: { PHONE: 3, PERSON: 2 }, usedMl: false },
        { ts: Date.now() + 2000, site: 'claude.ai', trigger: 'paste', action: 'redacted', counts: { PHONE: 1 }, usedMl: false },
      ];
      expect(await team.uploadStats(Date.now() + 5000)).toBe(1);
      expect([...w.db.stats.entries()].map(([k, v]) => `${k.split('|')[2]}=${v}`).sort()).toEqual(['PERSON=2', 'PHONE=4']);
      expect(JSON.stringify([...w.db.stats.keys()])).not.toMatch(/chatgpt|claude/); // no site, no content

      // ---- 9. the console shows it, downloads
      await page.getByRole('link', { name: 'Stats' }).click();
      await expect(page.getByRole('cell', { name: 'Phone numbers' })).toBeVisible();
      await expect(page.getByRole('row', { name: /Phone numbers\s+4/ })).toBeVisible();
      await page.getByRole('link', { name: 'Deploy' }).click();
      await page.getByRole('button', { name: 'Refresh' }).click();
      await expect(page.getByTestId('devices-7d')).toHaveText('1');

      // ---- 10. cancel at period end: the plan keeps working until then…
      await page.getByRole('link', { name: 'Billing' }).click();
      await page.getByRole('button', { name: 'Cancel plan' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel plan' }).click();
      await expect(page.getByText(/Your plan ends/)).toBeVisible();
      expect(w.db.subs.get(org.id)!.cancel_at_period_end).toBe(true);
      expect((await team.syncTeam())!.error).toBeUndefined();

      // …then it ends (Stripe reports the subscription as cancelled): Team features stop, protection does not.
      sub.status = 'canceled';
      await send({ id: 'evt_c1', type: 'customer.subscription.deleted', created: 2, data: { object: { id: sub.id, customer: 'cus_test1', metadata: { org_id: org.id } } } });
      expect(w.db.subs.get(org.id)!.status).toBe('canceled');
      expect((await team.syncTeam())!.error).toBe('plan_inactive');
      expect((await org2.loadOrg()).rules.length).toBeGreaterThan(0); // rules already downloaded keep protecting
      await page.goto(`${h.url}/en/app/#/billing`);
      await expect(page.getByText('Pay with Stripe (test)')).toBeVisible(); // the choice to come back is there
      expect(w.db.auditLog.map((e) => e.action)).toEqual(expect.arrayContaining(['org.create', 'trial.start', 'rules.save', 'org.update', 'billing.checkout', 'plan.change', 'licence.reveal', 'billing.cancel']));
    } finally {
      globalThis.fetch = realFetch;
      delete (globalThis as { chrome?: unknown }).chrome;
    }
  } finally {
    await h.close();
  }
});
