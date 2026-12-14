import { beforeEach, describe, expect, it } from 'vitest';
import { handle } from '../../../server/api';
import { checkFormToken, formToken } from '../../../server/spam';
import { signStripePayload } from '../../../server/stripe';
import { fakeWorld, req } from './fakes';

type World = ReturnType<typeof fakeWorld>;
const body = async (r: Response) => (await r.json()) as Record<string, unknown>;

/** Org "Acme" with owner, admin and member, buyer details filled in. */
async function acme(w: World) {
  const org = await w.db.createOrg('Acme', 'th', { id: 'u-owner', email: 'owner@example.com' });
  w.db.members.push({ org_id: org.id, user_id: 'u-admin', email: 'admin@example.com', role: 'admin' });
  w.db.members.push({ org_id: org.id, user_id: 'u-member', email: 'member@example.com', role: 'member' });
  Object.assign(org, { billing_name: 'บริษัท ตัวอย่าง จำกัด', billing_address: '1 ถนนตัวอย่าง กรุงเทพฯ 10110', tax_id: '0105556000001', branch: 'สำนักงานใหญ่' });
  return org;
}

async function webhook(w: World, event: Record<string, unknown>, sig?: string) {
  const raw = JSON.stringify(event);
  const header = sig ?? (await signStripePayload(raw, w.env.STRIPE_WEBHOOK_SECRET, Math.floor(w.clock.now / 1000)));
  return handle(new Request('https://sendsure.example/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': header }, body: raw }), w.deps);
}

describe('API', () => {
  let w: World;
  beforeEach(() => {
    w = fakeWorld();
  });

  it('health check, unknown routes, wrong methods', async () => {
    expect((await handle(req('GET', '/api/health'), w.deps)).status).toBe(200);
    expect((await handle(req('GET', '/api/nope'), w.deps)).status).toBe(404);
    expect((await handle(req('GET', '/api/contact'), w.deps)).status).toBe(405);
  });

  describe('contact', () => {
    const good: Record<string, string> = { topic: 'demo', name: 'สมชาย ตัวอย่าง', email: 'Somchai@Example.com', company: 'ตัวอย่าง จำกัด', size: '51-200', message: 'ขอเดโม' };
    // The form fetched its token 10 s before posting.
    beforeEach(async () => {
      good.token = await formToken(w.env.SUPABASE_SERVICE_ROLE_KEY, w.clock.now - 10_000);
    });
    const post = (body: Record<string, unknown>) => handle(req('POST', '/api/contact', { body }), w.deps);

    it('stores the request and tells sales', async () => {
      const r = await handle(req('POST', '/api/contact', { body: good }), w.deps);
      expect(r.status).toBe(200);
      expect(w.db.demo).toEqual([expect.objectContaining({ topic: 'demo', name: 'สมชาย ตัวอย่าง', email: 'somchai@example.com', company: 'ตัวอย่าง จำกัด', company_size: '51-200', message: 'ขอเดโม' })]);
      expect(w.db.demo[0]).not.toHaveProperty('status');
      expect(w.emails[0]!.to).toEqual(['sales@sendsure.example']);
    });

    it('drops bots (honeypot) silently and rejects invalid input', async () => {
      expect((await handle(req('POST', '/api/contact', { body: { ...good, website: 'http://spam' } }), w.deps)).status).toBe(200);
      expect(w.db.demo).toHaveLength(0);
      expect((await handle(req('POST', '/api/contact', { body: { ...good, email: 'nope' } }), w.deps)).status).toBe(400);
      expect((await handle(req('POST', '/api/contact', { body: { ...good, message: '' } }), w.deps)).status).toBe(400);
      expect((await handle(new Request('https://sendsure.example/api/contact', { method: 'POST', body: 'x' }), w.deps)).status).toBe(415);
      const big = await handle(req('POST', '/api/contact', { body: { ...good, message: 'x'.repeat(40_000) } }), w.deps);
      expect(big.status).toBe(413);
    });

    it('the form token: served without cookies; missing, forged or expired → form_expired; too fast → dropped', async () => {
      const t = await handle(req('GET', '/api/contact/token'), w.deps);
      expect(t.headers.get('set-cookie')).toBeNull();
      expect(t.headers.get('cache-control')).toBe('no-store');
      const { token } = (await t.json()) as { token: string };
      expect(await checkFormToken(w.env.SUPABASE_SERVICE_ROLE_KEY, token, w.clock.now + 5000)).toBe('ok');

      for (const bad of [undefined, 'nope', `${w.clock.now - 10_000}.${'0'.repeat(64)}`, await formToken('other-secret', w.clock.now - 10_000), await formToken(w.env.SUPABASE_SERVICE_ROLE_KEY, w.clock.now - 25 * 3_600_000)]) {
        const r = await post({ ...good, token: bad });
        expect(r.status).toBe(400);
        expect(await r.json()).toEqual({ error: 'form_expired' });
      }
      expect((await post({ ...good, token: await formToken(w.env.SUPABASE_SERVICE_ROLE_KEY, w.clock.now - 1000) })).status).toBe(200);
      expect(w.db.demo).toHaveLength(0);
      expect(w.emails).toHaveLength(0);
    });

    it('repeats and floods from one address are not stored twice; link-heavy messages are kept as spam without emailing sales', async () => {
      expect((await post(good)).status).toBe(200);
      expect((await post(good)).status).toBe(200); // same message again
      expect(w.db.demo).toHaveLength(1);
      await post({ ...good, message: 'สอง' });
      await post({ ...good, message: 'สาม' });
      await post({ ...good, message: 'สี่' }); // 4th in a day
      expect(w.db.demo.map((x) => x.message)).toEqual(['ขอเดโม', 'สอง', 'สาม']);
      w.clock.now += 25 * 3_600_000; // a day later it's fine again
      good.token = await formToken(w.env.SUPABASE_SERVICE_ROLE_KEY, w.clock.now - 10_000);
      await post({ ...good, message: 'สี่' });
      expect(w.db.demo).toHaveLength(4);

      const sent = w.emails.length;
      await post({ ...good, email: 'seo@example.com', message: 'https://a.example http://b.example www.c.example https://d.example' });
      expect(w.db.demo.at(-1)).toMatchObject({ email: 'seo@example.com', status: 'spam' });
      expect(w.emails).toHaveLength(sent);
    });

    it('refuses cross-site posts', async () => {
      const r = await handle(req('POST', '/api/contact', { body: good, headers: { origin: 'https://evil.example' } }), w.deps);
      expect(r.status).toBe(403);
      const ok = await handle(req('POST', '/api/contact', { body: good, headers: { origin: 'https://sendsure.example' } }), w.deps);
      expect(ok.status).toBe(200);
    });
  });

  describe('organisations and invites', () => {
    it('requires sign-in', async () => {
      expect((await handle(req('POST', '/api/orgs', { body: { name: 'X' } }), w.deps)).status).toBe(401);
      expect((await handle(req('POST', '/api/orgs', { token: 'tok-bogus', body: { name: 'X' } }), w.deps)).status).toBe(401);
    });

    it('creates an organisation with the caller as owner and sends a welcome email', async () => {
      const r = await handle(req('POST', '/api/orgs', { token: 'tok-owner', body: { name: '  Acme  ', locale: 'en' } }), w.deps);
      expect(r.status).toBe(201);
      const id = ((await body(r)).org as { id: string }).id;
      expect(await w.db.getRole(id, 'u-owner')).toBe('owner');
      expect(w.emails[0]!.subject).toContain('Welcome');
      expect(w.emails[0]!.to).toEqual(['owner@example.com']);
    });

    it('invites need a plan and a free seat', async () => {
      const org = await acme(w);
      const inviteNew = () => handle(req('POST', `/api/orgs/${org.id}/invites`, { token: 'tok-admin', body: { email: 'new@example.com' } }), w.deps);
      expect((await inviteNew()).status).toBe(402);

      await w.db.upsertSubscription({ org_id: org.id, stripe_subscription_id: 'sub_x', status: 'active', plan: 'team', billing_interval: 'month', seats: 3, collection_method: 'charge_automatically', current_period_end: null, cancel_at_period_end: false, past_due_since: null });
      expect((await inviteNew()).status).toBe(409); // 3 members already use 3 seats

      w.db.subs.get(org.id)!.seats = 4;
      expect((await inviteNew()).status).toBe(201);
      expect(w.emails.at(-1)!.to).toEqual(['new@example.com']);
      expect(w.emails.at(-1)!.text).toMatch(/\/app\/#\/invite\/[A-Za-z0-9_-]{40,}/);
      expect(w.db.invites[0]!.token_hash).toMatch(/^[0-9a-f]{64}$/); // only the hash is stored
    });

    it('members cannot invite; outsiders get 404', async () => {
      const org = await acme(w);
      expect((await handle(req('POST', `/api/orgs/${org.id}/invites`, { token: 'tok-member', body: { email: 'a@example.com' } }), w.deps)).status).toBe(403);
      expect((await handle(req('POST', `/api/orgs/${org.id}/invites`, { token: 'tok-stranger', body: { email: 'a@example.com' } }), w.deps)).status).toBe(404);
    });

    it('an invite works once, only for the invited address', async () => {
      const org = await acme(w);
      await w.db.upsertSubscription({ org_id: org.id, stripe_subscription_id: 'sub_x', status: 'active', plan: 'team', billing_interval: 'month', seats: 10, collection_method: null, current_period_end: null, cancel_at_period_end: false, past_due_since: null });
      await handle(req('POST', `/api/orgs/${org.id}/invites`, { token: 'tok-owner', body: { email: 'new@example.com' } }), w.deps);
      const token = /invite\/([A-Za-z0-9_-]+)/.exec(w.emails.at(-1)!.text)![1];

      expect((await handle(req('POST', '/api/invites/accept', { token: 'tok-stranger', body: { token } }), w.deps)).status).toBe(403);
      const r = await handle(req('POST', '/api/invites/accept', { token: 'tok-new', body: { token } }), w.deps);
      expect(r.status).toBe(200);
      expect(await w.db.getRole(org.id, 'u-new')).toBe('member');
      expect((await handle(req('POST', '/api/invites/accept', { token: 'tok-new', body: { token } }), w.deps)).status).toBe(410);
      expect((await handle(req('POST', '/api/invites/accept', { token: 'tok-new', body: { token: 'made-up' } }), w.deps)).status).toBe(410);
    });
  });

  describe('billing', () => {
    it('card checkout: needs buyer details, enough seats, an admin; sends Stripe the right subscription', async () => {
      const org = await acme(w);
      const go = (token: string, b: Record<string, unknown>) => handle(req('POST', `/api/orgs/${org.id}/billing/checkout`, { token, body: b }), w.deps);
      expect((await go('tok-member', { seats: 5 })).status).toBe(403);
      expect((await go('tok-owner', { seats: 2 })).status).toBe(400); // 3 members
      expect((await go('tok-owner', { seats: 0 })).status).toBe(400);

      const r = await go('tok-owner', { seats: 5, interval: 'year' });
      expect(r.status).toBe(200);
      expect((await body(r)).url).toBe('https://checkout.stripe.com/c/pay/cs_test1');
      const s = w.stripeCalls.find((c) => c.path === '/checkout/sessions')!.body;
      expect(s.get('mode')).toBe('subscription');
      expect(s.get('line_items[0][price]')).toBe('price_year');
      expect(s.get('line_items[0][quantity]')).toBe('5');
      expect(s.get('metadata[org_id]')).toBe(org.id);
      expect(w.db.orgs.get(org.id)!.stripe_customer_id).toBe('cus_test1');
      const cust = w.stripeCalls.find((c) => c.path === '/customers')!.body;
      expect(cust.get('metadata[tax_id]')).toBe('0105556000001');
    });

    it('checkout refuses without buyer details', async () => {
      const org = await w.db.createOrg('Bare', 'th', { id: 'u-owner', email: 'owner@example.com' });
      const r = await handle(req('POST', `/api/orgs/${org.id}/billing/checkout`, { token: 'tok-owner', body: { seats: 1 } }), w.deps);
      expect((await body(r)).error).toBe('billing_details_required');
    });

    it('PromptPay: an invoice-billed subscription whose first invoice opens for payment', async () => {
      const org = await acme(w);
      const r = await handle(req('POST', `/api/orgs/${org.id}/billing/checkout`, { token: 'tok-owner', body: { seats: 3, method: 'promptpay' } }), w.deps);
      expect((await body(r)).url).toBe('https://invoice.stripe.com/i/test');
      const s = w.stripeCalls.find((c) => c.method === 'POST' && c.path === '/subscriptions')!.body;
      expect(s.get('collection_method')).toBe('send_invoice');
      expect(s.get('payment_settings[payment_method_types][0]')).toBe('promptpay');

      // Stripe calls it "active" at once, but Team features wait for the first payment.
      const subId = [...w.stripeSubs.keys()][0]!;
      await webhook(w, { id: 'evt_pp1', type: 'customer.subscription.created', created: 1, data: { object: { id: subId } } });
      expect(w.db.subs.get(org.id)!.status).toBe('incomplete');
      expect((await handle(req('POST', `/api/orgs/${org.id}/invites`, { token: 'tok-owner', body: { email: 'new@example.com' } }), w.deps)).status).toBe(402);

      w.stripeSubs.get(subId)!.latest_invoice!.status = 'paid';
      await webhook(w, { id: 'evt_pp2', type: 'customer.subscription.updated', created: 2, data: { object: { id: subId } } });
      expect(w.db.subs.get(org.id)!.status).toBe('active');
    });

    it('never uses a live Stripe key', async () => {
      const org = await acme(w);
      w.env.STRIPE_SECRET_KEY = 'sk_live_real';
      const r = await handle(req('POST', `/api/orgs/${org.id}/billing/checkout`, { token: 'tok-owner', body: { seats: 5 } }), w.deps);
      expect(r.status).toBe(503);
      expect(w.stripeCalls).toHaveLength(0);
    });

    it('adds seats with immediate proration, removes them at renewal, never below members', async () => {
      const org = await acme(w);
      const sub = w.addStripeSub(org.id, {}, 5);
      await webhook(w, { id: 'evt_c', type: 'customer.subscription.created', created: 1, data: { object: { id: sub.id } } });
      const seats = (n: number) => handle(req('POST', `/api/orgs/${org.id}/billing/seats`, { token: 'tok-admin', body: { seats: n } }), w.deps);

      expect((await seats(8)).status).toBe(200);
      expect(w.stripeCalls.at(-2)!.body.get('proration_behavior')).toBe('always_invoice');
      expect(w.db.subs.get(org.id)!.seats).toBe(8);

      expect((await seats(4)).status).toBe(200);
      expect(w.stripeCalls.at(-2)!.body.get('proration_behavior')).toBe('none');
      expect(w.db.subs.get(org.id)!.seats).toBe(4);

      expect((await seats(2)).status).toBe(400);
    });

    it('cancel and resume: owners only', async () => {
      const org = await acme(w);
      const sub = w.addStripeSub(org.id);
      await webhook(w, { id: 'evt_c', type: 'customer.subscription.created', created: 1, data: { object: { id: sub.id } } });
      expect((await handle(req('POST', `/api/orgs/${org.id}/billing/cancel`, { token: 'tok-admin', body: {} }), w.deps)).status).toBe(403);
      await handle(req('POST', `/api/orgs/${org.id}/billing/cancel`, { token: 'tok-owner', body: {} }), w.deps);
      expect(w.db.subs.get(org.id)!.cancel_at_period_end).toBe(true);
      await handle(req('POST', `/api/orgs/${org.id}/billing/cancel`, { token: 'tok-owner', body: { cancel: false } }), w.deps);
      expect(w.db.subs.get(org.id)!.cancel_at_period_end).toBe(false);
    });
  });

  describe('Stripe webhook', () => {
    it('rejects unsigned, forged and live-mode events, and changes nothing', async () => {
      const org = await acme(w);
      const sub = w.addStripeSub(org.id);
      const ev = { id: 'evt_1', type: 'customer.subscription.created', created: 1, data: { object: { id: sub.id } } };
      expect((await webhook(w, ev, `t=${Math.floor(w.clock.now / 1000)},v1=${'ab'.repeat(32)}`)).status).toBe(400);
      expect((await handle(new Request('https://sendsure.example/api/stripe/webhook', { method: 'POST', body: JSON.stringify(ev) }), w.deps)).status).toBe(400);
      expect((await webhook(w, { ...ev, livemode: true })).status).toBe(400);
      expect(w.db.subs.size).toBe(0);
    });

    it('stores the subscription from Stripe and processes each event once', async () => {
      const org = await acme(w);
      const sub = w.addStripeSub(org.id, {}, 7);
      const ev = { id: 'evt_2', type: 'checkout.session.completed', created: 1, data: { object: { id: 'cs_1', subscription: sub.id, client_reference_id: org.id, metadata: { org_id: org.id } } } };
      expect(await body(await webhook(w, ev))).toEqual({ received: true, result: 'processed' });
      expect(w.db.subs.get(org.id)).toMatchObject({ status: 'active', seats: 7, billing_interval: 'month', stripe_subscription_id: sub.id });
      expect(await body(await webhook(w, ev))).toEqual({ received: true, result: 'duplicate' });
      expect(await body(await webhook(w, { id: 'evt_3', type: 'charge.refunded', created: 1, data: { object: { id: 'ch_1' } } }))).toEqual({ received: true, result: 'ignored' });
    });

    it('invoice.paid issues one numbered receipt with buyer and seller snapshots, and emails it', async () => {
      const org = await acme(w);
      w.db.orgs.get(org.id)!.stripe_customer_id = 'cus_test1';
      const sub = w.addStripeSub(org.id);
      const invoice = {
        id: 'in_1',
        customer: 'cus_test1',
        currency: 'thb',
        subtotal: 150000,
        total: 150000,
        amount_paid: 150000,
        hosted_invoice_url: 'https://invoice.stripe.com/i/in_1',
        parent: { subscription_details: { subscription: sub.id, metadata: { org_id: org.id } } },
        status_transitions: { paid_at: Math.floor(Date.parse('2026-12-31T18:00:00Z') / 1000) }, // 1 Jan 2027 in Bangkok
        lines: { data: [{ description: '5 × SendSure Team', quantity: 5, amount: 150000, period: { start: 1798732800, end: 1801411200 } }] },
      };
      await webhook(w, { id: 'evt_p1', type: 'invoice.paid', created: 1, data: { object: invoice } });
      await webhook(w, { id: 'evt_p2', type: 'invoice.paid', created: 1, data: { object: invoice } }); // Stripe resends with a new event id

      expect(w.db.invoices).toHaveLength(1);
      const inv = w.db.invoices[0]!;
      expect(inv.number).toBe('RC-2027-000001');
      expect(inv.kind).toBe('receipt'); // seller not VAT-registered (placeholder config)
      expect(inv.buyer).toMatchObject({ name: 'บริษัท ตัวอย่าง จำกัด', tax_id: '0105556000001', branch: 'สำนักงานใหญ่' });
      expect(inv.seller).toHaveProperty('taxId');
      expect(inv.lines).toEqual([{ description: '5 × SendSure Team', quantity: 5, amount: 150000 }]);
      const mail = w.emails.find((e) => e.subject.includes('RC-2027-000001'))!;
      expect(mail.to).toEqual(['owner@example.com']);
      expect(mail.text).toContain('฿1,500.00');
    });

    it('payment failure: past_due with a 14-day grace, one email to the billing contact', async () => {
      const org = await acme(w);
      w.db.orgs.get(org.id)!.billing_email = 'billing@example.com';
      const sub = w.addStripeSub(org.id, { status: 'past_due' });
      await webhook(w, { id: 'evt_f', type: 'invoice.payment_failed', created: 1, data: { object: { id: 'in_2', customer: 'cus_test1', currency: 'thb', total: 150000, subtotal: 150000, hosted_invoice_url: 'https://invoice.stripe.com/i/in_2', parent: { subscription_details: { subscription: sub.id } } } } });
      const s = w.db.subs.get(org.id)!;
      expect(s.status).toBe('past_due');
      expect(s.past_due_since).toBe(new Date(w.clock.now).toISOString());
      expect(w.emails).toHaveLength(1);
      expect(w.emails[0]!.to).toEqual(['billing@example.com']);
      expect(w.emails[0]!.text).toContain('28 ธันวาคม 2569'); // 14 days later, Thai calendar

      // A later retry fails again: the grace period does not restart.
      w.clock.now += 3 * 86_400_000;
      await webhook(w, { id: 'evt_u', type: 'customer.subscription.updated', created: 2, data: { object: { id: sub.id } } });
      expect(w.db.subs.get(org.id)!.past_due_since).toBe(s.past_due_since);

      // Paid: back to active, grace cleared.
      sub.status = 'active';
      await webhook(w, { id: 'evt_u2', type: 'customer.subscription.updated', created: 3, data: { object: { id: sub.id } } });
      expect(w.db.subs.get(org.id)!.past_due_since).toBeNull();
    });

    it('a deleted subscription turns the plan off', async () => {
      const org = await acme(w);
      const sub = w.addStripeSub(org.id);
      await webhook(w, { id: 'evt_a', type: 'customer.subscription.created', created: 1, data: { object: { id: sub.id } } });
      sub.status = 'canceled';
      await webhook(w, { id: 'evt_d', type: 'customer.subscription.deleted', created: 2, data: { object: { id: sub.id } } });
      expect(w.db.subs.get(org.id)!.status).toBe('canceled');
    });
  });

  describe('expiring-soon job', () => {
    it('needs the cron secret; emails cancelled and PromptPay plans once per period', async () => {
      const org = await acme(w);
      const sub = w.addStripeSub(org.id, { cancel_at_period_end: true });
      sub.items.data[0]!.current_period_end = w.clock.now / 1000 + 5 * 86400;
      await webhook(w, { id: 'evt_a', type: 'customer.subscription.updated', created: 1, data: { object: { id: sub.id } } });
      const run = (secret: string) => handle(req('POST', '/api/cron/expiring', { headers: { authorization: `Bearer ${secret}` } }), w.deps);

      expect((await run('wrong')).status).toBe(401);
      expect(await body(await run('cron-secret'))).toEqual({ sent: 1, trial: 0 });
      expect(w.emails.at(-1)!.subject).toContain('Acme');
      expect(await body(await run('cron-secret'))).toEqual({ sent: 0, trial: 0 });
    });

    it('card plans that renew normally get no warning', async () => {
      const org = await acme(w);
      const sub = w.addStripeSub(org.id);
      sub.items.data[0]!.current_period_end = w.clock.now / 1000 + 5 * 86400;
      await webhook(w, { id: 'evt_a', type: 'customer.subscription.updated', created: 1, data: { object: { id: sub.id } } });
      expect(await body(await handle(req('POST', '/api/cron/expiring', { headers: { authorization: 'Bearer cron-secret' } }), w.deps))).toEqual({ sent: 0, trial: 0 });
    });
  });
});
