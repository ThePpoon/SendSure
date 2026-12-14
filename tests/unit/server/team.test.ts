import { beforeEach, describe, expect, it } from 'vitest';
import { mrrOf } from '../../../server/admin';
import { handle } from '../../../server/api';
import { validateRules } from '../../../server/team';
import { parseLicense } from '../../../src/license/license';
import { fakeWorld, req } from './fakes';

type World = ReturnType<typeof fakeWorld>;
const body = async (r: Response) => (await r.json()) as Record<string, unknown>;
const DAY = 86_400_000;

async function teamOrg(w: World, status = 'active') {
  const org = await w.db.createOrg('Acme', 'th', { id: 'u-owner', email: 'owner@example.com' });
  w.db.members.push({ org_id: org.id, user_id: 'u-admin', email: 'admin@example.com', role: 'admin' });
  w.db.members.push({ org_id: org.id, user_id: 'u-member', email: 'member@example.com', role: 'member' });
  await w.db.upsertSubscription({
    org_id: org.id,
    stripe_subscription_id: 'sub_1',
    status,
    plan: 'team',
    billing_interval: 'month',
    seats: 5,
    collection_method: 'charge_automatically',
    current_period_end: new Date(w.clock.now + 20 * DAY).toISOString(),
    cancel_at_period_end: false,
    past_due_since: null,
    unit_amount: 30000,
    currency: 'thb',
  });
  return org;
}

const RULES = {
  rules: [
    { id: 'p', name: 'ชื่อโครงการลับ', tag: 'PROJECT', kind: 'words', terms: ['Project Falcon'], block: true, enabled: true },
    { id: 'e', name: 'รหัสพนักงาน', tag: 'EMPLOYEE_ID', kind: 'pattern', terms: ['EMP-#####'], block: false, enabled: true },
  ],
  allow: ['02-123-4567'],
};

async function licence(w: World, orgId: string, token = 'tok-admin', b: Record<string, unknown> = {}) {
  const r = await handle(req('POST', `/api/orgs/${orgId}/license`, { token, body: b }), w.deps);
  return { status: r.status, ...(await body(r)) } as { status: number; license: string; expires_at: string; error?: string };
}

const ext = (path: string, b: unknown, origin = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop') =>
  req('POST', path, { body: b, headers: { origin } });

describe('Team: rules, licences, extension sync and stats', () => {
  let w: World;
  beforeEach(() => {
    w = fakeWorld();
  });

  describe('rules from the console', () => {
    it('validates with the extension’s own rule code', () => {
      const bad = validateRules({ rules: [{ kind: 'pattern', terms: ['EMP-'], name: 'x' }, { kind: 'regex', terms: ['(a'] }, { kind: 'regex', terms: ['a*'] }, { kind: 'words', terms: [] }] });
      expect(bad.problems.map((p) => p.rule)).toEqual([0, 1, 2, 3]);
      expect(validateRules(RULES).problems).toEqual([]);
    });

    it('admins save rules on an active plan; members cannot; bad rules come back with reasons', async () => {
      const org = await teamOrg(w);
      const put = (token: string, b: unknown) => handle(req('PUT', `/api/orgs/${org.id}/rules`, { token, body: b }), w.deps);
      expect((await put('tok-member', RULES)).status).toBe(403);
      const bad = await put('tok-admin', { rules: [{ kind: 'regex', terms: ['(unclosed'] }] });
      expect(bad.status).toBe(400);
      expect(((await body(bad)).problems as Array<{ term: string }>)[0]!.term).toBe('(unclosed');
      const ok = await put('tok-admin', { ...RULES, stats_enabled: true });
      expect(await body(ok)).toMatchObject({ ok: true, version: 1, stats_enabled: true });
      expect(w.db.rules.get(org.id)!.rules).toHaveLength(2);
    });

    it('managing rules centrally needs the plan', async () => {
      const org = await teamOrg(w, 'canceled');
      expect((await handle(req('PUT', `/api/orgs/${org.id}/rules`, { token: 'tok-admin', body: RULES }), w.deps)).status).toBe(402);
    });
  });

  describe('licences', () => {
    it('issues a signed key that expires at period end + 14 days grace, and reuses it', async () => {
      const org = await teamOrg(w);
      const a = await licence(w, org.id);
      expect(a.status).toBe(200);
      const p = parseLicense(a.license)!.payload;
      expect(p).toMatchObject({ org: org.id, name: 'Acme', plan: 'team', seats: 5, kid: 'test1' });
      expect(p.exp * 1000).toBe(w.clock.now + 34 * DAY);
      const b = await licence(w, org.id);
      expect(b.license).toBe(a.license);
      expect(w.db.licenses).toHaveLength(1);
    });

    it('rotate revokes earlier keys; members and lapsed plans get none', async () => {
      const org = await teamOrg(w);
      const a = await licence(w, org.id);
      const b = await licence(w, org.id, 'tok-admin', { rotate: true });
      expect(b.license).not.toBe(a.license);
      expect(w.db.licenses.filter((l) => l.revoked_at)).toHaveLength(1);
      expect((await licence(w, org.id, 'tok-member')).status).toBe(403);
      w.db.subs.get(org.id)!.status = 'canceled';
      expect((await licence(w, org.id)).status).toBe(402);
    });
  });

  describe('extension sync', () => {
    it('CORS: preflight and errors are readable by the extension’s origin only, never by any other site', async () => {
      const EXT = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
      const pre = await handle(new Request('https://sendsure.example/api/ext/sync', { method: 'OPTIONS', headers: { origin: EXT } }), w.deps);
      expect(pre.status).toBe(204);
      expect(pre.headers.get('access-control-allow-origin')).toBe(EXT);
      expect(pre.headers.get('vary')).toBe('Origin');
      const bad = await handle(ext('/api/ext/sync', { license: 'nope' }), w.deps);
      expect(bad.status).toBe(401);
      expect(bad.headers.get('access-control-allow-origin')).toBe(EXT);
      for (const evil of ['https://evil.example', 'chrome-extension://zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz', 'null']) {
        const p = await handle(new Request('https://sendsure.example/api/ext/sync', { method: 'OPTIONS', headers: { origin: evil } }), w.deps);
        expect(p.status, evil).toBe(403);
        expect(p.headers.get('access-control-allow-origin'), evil).toBeNull();
        const r = await handle(ext('/api/ext/sync', { license: 'nope' }, evil), w.deps);
        expect(r.headers.get('access-control-allow-origin'), evil).toBeNull();
      }
    });

    it('fails closed when no extension origin is configured', async () => {
      delete w.env.EXTENSION_ORIGINS;
      const r = await handle(ext('/api/ext/sync', { license: 'nope' }), w.deps);
      expect(r.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('returns the organisation’s rules for a valid key, from a chrome-extension origin', async () => {
      const org = await teamOrg(w);
      await handle(req('PUT', `/api/orgs/${org.id}/rules`, { token: 'tok-admin', body: { ...RULES, stats_enabled: true } }), w.deps);
      const { license } = await licence(w, org.id);
      const r = await handle(ext('/api/ext/sync', { license }), w.deps);
      expect(r.status).toBe(200);
      expect(await body(r)).toMatchObject({ license, org: org.id, name: 'Acme', stats: true, version: 1, allow: ['02-123-4567'] });
    });

    it('refuses revoked keys, lapsed plans and forged keys', async () => {
      const org = await teamOrg(w);
      const { license } = await licence(w, org.id);
      const [pre, , sig] = license.split('.');
      const forged = `${pre}.${Buffer.from(JSON.stringify({ ...parseLicense(license)!.payload, seats: 999 })).toString('base64url')}.${sig}`;
      expect(await body(await handle(ext('/api/ext/sync', { license: forged }), w.deps))).toEqual({ error: 'invalid_license' });

      w.db.subs.get(org.id)!.status = 'canceled';
      expect(await body(await handle(ext('/api/ext/sync', { license }), w.deps))).toEqual({ error: 'plan_inactive' });
      w.db.subs.get(org.id)!.status = 'active';
      await w.db.revokeLicenses(org.id);
      expect(await body(await handle(ext('/api/ext/sync', { license }), w.deps))).toEqual({ error: 'revoked' });
    });

    it('after a renewal, an old (even expired) key gets the new one, shared by every device', async () => {
      const org = await teamOrg(w);
      const { license: old } = await licence(w, org.id);
      // Paid for another month; the device was offline past the old expiry.
      w.db.subs.get(org.id)!.current_period_end = new Date(w.clock.now + 50 * DAY).toISOString();
      w.clock.now += 40 * DAY;
      const a = await body(await handle(ext('/api/ext/sync', { license: old }), w.deps));
      const b = await body(await handle(ext('/api/ext/sync', { license: old }), w.deps));
      expect(a.license).not.toBe(old);
      expect(b.license).toBe(a.license);
      expect(parseLicense(a.license as string)!.payload.exp * 1000).toBe(Date.parse(w.db.subs.get(org.id)!.current_period_end!) + 14 * DAY);
      expect(w.db.licenses).toHaveLength(2);
    });
  });

  describe('extension stats (opt-in)', () => {
    const day = '2026-12-14';
    async function setup(stats: boolean) {
      const org = await teamOrg(w);
      await handle(req('PUT', `/api/orgs/${org.id}/rules`, { token: 'tok-admin', body: { ...RULES, stats_enabled: stats } }), w.deps);
      const { license } = await licence(w, org.id);
      return { org, license };
    }

    it('the daily job deletes stats older than 13 months', async () => {
      w.db.stats.set('o|2025-10-01|PHONE', 1);
      w.db.stats.set('o|2026-12-01|PHONE', 1);
      await handle(req('POST', '/api/cron/daily', { headers: { authorization: 'Bearer cron-secret' } }), w.deps);
      expect([...w.db.stats.keys()]).toEqual(['o|2026-12-01|PHONE']);
    });

    it('refused unless the organisation turned stats on', async () => {
      const { license } = await setup(false);
      const r = await handle(ext('/api/ext/stats', { license, batch: 'b1', days: [{ day, counts: { PHONE: 1 } }] }), w.deps);
      expect(await body(r)).toEqual({ error: 'stats_off' });
    });

    it('adds counts once per batch', async () => {
      const { org, license } = await setup(true);
      const send = () => handle(ext('/api/ext/stats', { license, batch: 'b1', days: [{ day, counts: { PHONE: 2, THAI_ID: 1 } }] }), w.deps);
      expect(await body(await send())).toEqual({ ok: true, duplicate: false });
      expect(await body(await send())).toEqual({ ok: true, duplicate: true });
      expect(w.db.stats.get(`${org.id}|${day}|PHONE`)).toBe(2);
    });

    it('accepts only a date, a known type and a whole number: no field for content', async () => {
      const { license } = await setup(true);
      const bad = [
        [{ day, counts: { 'นายสมชาย ใจดี': 1 } }],
        [{ day, counts: { PHONE: '0812345678' } }],
        [{ day, counts: { PHONE: 1.5 } }],
        [{ day: 'today', counts: { PHONE: 1 } }],
        [{ day: '2030-01-01', counts: { PHONE: 1 } }],
        [{ day, counts: ['0812345678'] }],
        Array.from({ length: 63 }, () => ({ day, counts: { PHONE: 1 } })),
      ];
      for (const days of bad) {
        const r = await handle(ext('/api/ext/stats', { license, batch: 'x', days }), w.deps);
        expect(r.status, JSON.stringify(days).slice(0, 60)).toBe(400);
      }
      expect(w.db.stats.size).toBe(0);
    });
  });

  describe('back office', () => {
    it('staff only', async () => {
      await teamOrg(w);
      expect((await handle(req('GET', '/api/admin/overview', { token: 'tok-owner' }), w.deps)).status).toBe(403);
      expect((await handle(req('GET', '/api/admin/overview'), w.deps)).status).toBe(401);
    });

    it('MRR: seats × price, yearly ÷ 12, nothing for cancelling or lapsed plans', async () => {
      const sub = (o: Record<string, unknown>) => ({ subscription: { status: 'active', seats: 5, unit_amount: 30000, billing_interval: 'month', cancel_at_period_end: false, ...o } as never });
      expect(mrrOf(sub({}))).toBe(150000);
      expect(mrrOf(sub({ billing_interval: 'year', unit_amount: 360000 }))).toBe(150000);
      expect(mrrOf(sub({ status: 'past_due' }))).toBe(150000);
      expect(mrrOf(sub({ cancel_at_period_end: true }))).toBe(0);
      expect(mrrOf(sub({ status: 'canceled' }))).toBe(0);
      expect(mrrOf({ subscription: null })).toBe(0);
    });

    it('overview totals, demo requests and coupons for staff', async () => {
      w.db.staffIds.add('u-stranger');
      await teamOrg(w);
      const o = await body(await handle(req('GET', '/api/admin/overview', { token: 'tok-stranger' }), w.deps));
      expect(o).toMatchObject({ mrr: 150000, counts: { organisations: 1, paying: 1, seats: 5 } });

      w.db.demoRows.push({ id: '00000000-0000-4000-8000-00000000d001', topic: 'demo', name: 'สมชาย', email: 's@example.com', company: null, company_size: null, message: 'hi', status: 'new', created_at: '2026-12-14T00:00:00Z' });
      const st = await handle(req('POST', '/api/admin/demo/00000000-0000-4000-8000-00000000d001', { token: 'tok-stranger', body: { status: 'contacted' } }), w.deps);
      expect(st.status).toBe(200);
      expect(w.db.demoRows[0]!.status).toBe('contacted');

      const c = await handle(req('POST', '/api/admin/coupons', { token: 'tok-stranger', body: { code: 'launch20', percent_off: 20, duration: 'repeating', duration_in_months: 3, max_redemptions: 50 } }), w.deps);
      expect(c.status).toBe(201);
      const coupon = w.stripeCalls.find((x) => x.path === '/coupons')!.body;
      expect([coupon.get('percent_off'), coupon.get('duration'), coupon.get('duration_in_months')]).toEqual(['20', 'repeating', '3']);
      expect(w.stripeCalls.find((x) => x.path === '/promotion_codes')!.body.get('code')).toBe('LAUNCH20');
      expect((await handle(req('POST', '/api/admin/coupons', { token: 'tok-stranger', body: { code: 'x', percent_off: 20 } }), w.deps)).status).toBe(400);
    });
  });
});
