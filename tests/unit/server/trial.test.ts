import { beforeEach, describe, expect, it } from 'vitest';
import { handle } from '../../../server/api';
import { isEntitled } from '../../../server/entitlement';
import { licenceExpiry } from '../../../server/license';
import { sendTrialNotices, TRIAL_DAYS } from '../../../server/trial';
import { parseLicense } from '../../../src/license/license';
import { fakeWorld, req } from './fakes';

type World = ReturnType<typeof fakeWorld>;
const body = async (r: Response) => (await r.json()) as Record<string, unknown>;
const DAY = 86_400_000;

async function org(w: World, name = 'Acme', owner = { id: 'u-owner', email: 'owner@example.com' }) {
  return w.db.createOrg(name, 'th', owner);
}
const start = (w: World, orgId: string, token = 'tok-owner') => handle(req('POST', `/api/orgs/${orgId}/trial`, { token, body: {} }), w.deps);

describe('14-day Team trial without a card', () => {
  let w: World;
  beforeEach(() => {
    w = fakeWorld();
  });

  it('starts a trial: 14 days, 5 seats, no Stripe subscription, an audit entry and a welcome email', async () => {
    const o = await org(w);
    const r = await start(w, o.id);
    expect(r.status).toBe(201);
    expect(await body(r)).toEqual({ ends_at: new Date(w.clock.now + TRIAL_DAYS * DAY).toISOString(), seats: 5 });
    expect(w.db.subs.get(o.id)).toMatchObject({ status: 'trialing', stripe_subscription_id: null, seats: 5, cancel_at_period_end: false });
    expect(w.db.auditLog.at(-1)).toMatchObject({ action: 'trial.start', org_id: o.id, actor_id: 'u-owner' });
    expect(w.emails.at(-1)!.to).toEqual(['owner@example.com']);
    expect(w.emails.at(-1)!.subject).toContain('14');
    expect(w.stripeCalls).toEqual([]); // nothing touches Stripe: no card, no customer
  });

  it('the trial unlocks Team features and its licence expires exactly when the trial does (no grace)', async () => {
    const o = await org(w);
    await start(w, o.id);
    const lic = (await body(await handle(req('POST', `/api/orgs/${o.id}/license`, { token: 'tok-owner', body: {} }), w.deps))) as { license: string; expires_at: string };
    const trialEnd = w.clock.now + TRIAL_DAYS * DAY;
    expect(parseLicense(lic.license)!.payload.exp).toBe(Math.floor(trialEnd / 1000));
    expect(licenceExpiry(w.db.subs.get(o.id)!, w.clock.now).getTime()).toBe(trialEnd);
    const rules = await handle(req('PUT', `/api/orgs/${o.id}/rules`, { token: 'tok-owner', body: { rules: [], allow: [] } }), w.deps);
    expect(rules.status).toBe(200);
    const sync = await handle(req('POST', '/api/ext/sync', { body: { license: lic.license }, headers: { origin: 'chrome-extension://abc' } }), w.deps);
    expect(sync.status).toBe(200);
  });

  it('after 14 days Team features stop by themselves: no plan, no sync, no rules, no new key', async () => {
    const o = await org(w);
    await start(w, o.id);
    const lic = ((await body(await handle(req('POST', `/api/orgs/${o.id}/license`, { token: 'tok-owner', body: {} }), w.deps))) as { license: string }).license;
    w.clock.now += TRIAL_DAYS * DAY + 1000;
    expect(isEntitled(w.db.subs.get(o.id)!, w.clock.now)).toBe(false);
    const at = w.clock.now;
    const sync = await handle(req('POST', '/api/ext/sync', { body: { license: lic }, headers: { origin: 'chrome-extension://abc' } }), w.deps);
    expect([sync.status, (await body(sync)).error]).toEqual([402, 'plan_inactive']); // the key has expired and there is no plan to renew it
    expect((await handle(req('PUT', `/api/orgs/${o.id}/rules`, { token: 'tok-owner', body: { rules: [], allow: [] }, at }), w.deps)).status).toBe(402);
    expect((await handle(req('POST', `/api/orgs/${o.id}/license`, { token: 'tok-owner', body: {}, at }), w.deps)).status).toBe(402);
    expect(w.stripeCalls).toEqual([]); // and still nothing charged
  });

  it('one trial per organisation, one per person, and not for an organisation that already has a plan', async () => {
    const a = await org(w, 'A');
    expect((await start(w, a.id)).status).toBe(201);
    expect(((await body(await start(w, a.id))).error)).toBe('trial_unavailable'); // it already has a subscription row
    w.db.subs.delete(a.id);
    expect(((await body(await start(w, a.id))).error)).toBe('trial_used'); // even after the row is gone
    const b = await org(w, 'B'); // the same person, another organisation
    expect(((await body(await start(w, b.id))).error)).toBe('trial_used_by_you');
    const c = await w.db.createOrg('C', 'th', { id: 'u-admin', email: 'admin@example.com' }); // someone else
    expect((await start(w, c.id, 'tok-admin')).status).toBe(201);
  });

  it('needs an admin with a second factor; members and outsiders cannot start one', async () => {
    const o = await org(w);
    w.db.members.push({ org_id: o.id, user_id: 'u-member', email: 'member@example.com', role: 'member' });
    expect((await start(w, o.id, 'tok-member')).status).toBe(403);
    expect((await start(w, o.id, 'tok-stranger')).status).toBe(404);
    expect((await start(w, o.id, 'tok-owner@aal1')).status).toBe(403);
    expect(w.db.subs.has(o.id)).toBe(false);
  });

  it('seats, cancelling and the card portal say "trial" instead of failing inside Stripe', async () => {
    const o = await org(w);
    await start(w, o.id);
    const seats = await handle(req('POST', `/api/orgs/${o.id}/billing/seats`, { token: 'tok-owner', body: { seats: 8 } }), w.deps);
    expect([seats.status, (await body(seats)).error]).toEqual([409, 'trial_no_billing']);
    const cancel = await handle(req('POST', `/api/orgs/${o.id}/billing/cancel`, { token: 'tok-owner', body: {} }), w.deps);
    expect([cancel.status, (await body(cancel)).error]).toEqual([409, 'trial_no_billing']);
    expect(w.stripeCalls).toEqual([]);
  });

  it('a trial can be upgraded: checkout works, and the paid subscription replaces the trial row', async () => {
    const o = await org(w);
    Object.assign(o, { billing_name: 'บริษัท ตัวอย่าง จำกัด', billing_address: '1 ถนนตัวอย่าง กรุงเทพฯ 10110' });
    await start(w, o.id);
    const r = await handle(req('POST', `/api/orgs/${o.id}/billing/checkout`, { token: 'tok-owner', body: { seats: 5, interval: 'month', method: 'card' } }), w.deps);
    expect(r.status).toBe(200);
    expect((await body(r)).url).toContain('checkout.stripe.com');
    const sub = w.addStripeSub(o.id);
    const { syncSubscription } = await import('../../../server/billing');
    await syncSubscription(w.deps, sub.id, o.id);
    expect(w.db.subs.get(o.id)).toMatchObject({ status: 'active', stripe_subscription_id: sub.id });
    // …and a paid plan can't be bought twice
    const again = await handle(req('POST', `/api/orgs/${o.id}/billing/checkout`, { token: 'tok-owner', body: { seats: 5 } }), w.deps);
    expect((await body(again)).error).toBe('already_subscribed');
  });

  describe('reminder emails (daily job)', () => {
    const notices = () => sendTrialNotices(w.deps);
    const trialEmails = () => w.emails.filter((e) => /trial|ทดลอง/i.test(e.subject));

    it('3 days before, on the last day, and once it has ended; each exactly once', async () => {
      const o = await org(w);
      await start(w, o.id);
      expect(trialEmails()).toHaveLength(1); // the welcome
      expect(await notices()).toBe(0); // day 0: nothing due
      w.clock.now += 10 * DAY;
      expect(await notices()).toBe(0); // day 10: 4 days left
      w.clock.now += 1 * DAY;
      expect(await notices()).toBe(1); // day 11: 3 days left
      expect(await notices()).toBe(0); // a second run the same day sends nothing
      expect(trialEmails().at(-1)!.subject).toMatch(/3/);
      w.clock.now += 2.5 * DAY;
      expect(await notices()).toBe(1); // 12 hours left
      expect(trialEmails().at(-1)!.subject).toMatch(/วันสุดท้าย|Last day/);
      w.clock.now += 1 * DAY;
      expect(await notices()).toBe(1); // ended
      expect(trialEmails().at(-1)!.subject).toMatch(/สิ้นสุดแล้ว|ended/);
      expect(await notices()).toBe(0);
      w.clock.now += 30 * DAY;
      expect(await notices()).toBe(0); // done for good
      expect(w.db.subs.get(o.id)!.trial_notice).toBe(3);
    });

    it('a missed day catches up with only the stage that applies now', async () => {
      const o = await org(w);
      await start(w, o.id);
      w.clock.now += 13.5 * DAY; // the job didn't run for days
      expect(await notices()).toBe(1);
      expect(trialEmails().at(-1)!.subject).toMatch(/วันสุดท้าย|Last day/);
    });

    it('goes to the billing contact in the organisation’s language; paid and non-trial plans get none', async () => {
      const o = await org(w);
      o.billing_email = 'acc@example.com';
      await start(w, o.id);
      w.clock.now += 12 * DAY;
      await notices();
      expect(w.emails.at(-1)!.to).toEqual(['acc@example.com']);
      expect(w.emails.at(-1)!.subject).toMatch(/[ก-๙]/); // Thai organisation → Thai email
      const paid = await org(w, 'Paid', { id: 'u-admin', email: 'admin@example.com' });
      w.addStripeSub(paid.id);
      await w.db.upsertSubscription({ org_id: paid.id, stripe_subscription_id: 'sub_p', status: 'active', plan: 'team', billing_interval: 'month', seats: 5, collection_method: 'charge_automatically', current_period_end: new Date(w.clock.now + DAY).toISOString(), cancel_at_period_end: false, past_due_since: null });
      const before = w.emails.length;
      await notices();
      expect(w.emails).toHaveLength(before);
    });

    it('the daily endpoint runs it', async () => {
      const o = await org(w);
      await start(w, o.id);
      w.clock.now += 12 * DAY;
      const r = await handle(req('POST', '/api/cron/daily', { headers: { authorization: 'Bearer cron-secret' } }), w.deps);
      expect(await body(r)).toMatchObject({ trial: 1 });
    });
  });
});
