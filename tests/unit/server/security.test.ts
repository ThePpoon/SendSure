import { beforeEach, describe, expect, it } from 'vitest';
import { handle } from '../../../server/api';
import { requireFresh, getUser } from '../../../server/auth';
import { fakeWorld, jwtFor, req } from './fakes';

type World = ReturnType<typeof fakeWorld>;
const body = async (r: Response) => (await r.json()) as Record<string, unknown>;
const DAY = 86_400_000;

async function acme(w: World) {
  const org = await w.db.createOrg('Acme', 'th', { id: 'u-owner', email: 'owner@example.com' });
  w.db.members.push({ org_id: org.id, user_id: 'u-admin', email: 'admin@example.com', role: 'admin' });
  w.db.members.push({ org_id: org.id, user_id: 'u-member', email: 'member@example.com', role: 'member' });
  await w.db.upsertSubscription({ org_id: org.id, stripe_subscription_id: 'sub_1', status: 'active', plan: 'team', billing_interval: 'month', seats: 5, collection_method: 'charge_automatically', current_period_end: new Date(w.clock.now + 20 * DAY).toISOString(), cancel_at_period_end: false, past_due_since: null, unit_amount: 30000, currency: 'thb' });
  return org;
}

describe('security: MFA, fresh sign-in, audit, limits, headers', () => {
  let w: World;
  beforeEach(() => {
    w = fakeWorld();
  });

  describe('sign-in', () => {
    it('reads the authentication level and the last second-factor time from the token', async () => {
      const u = await getUser(req('GET', '/x', { token: 'tok-owner' }), w.env, w.deps.fetch);
      expect(u).toMatchObject({ id: 'u-owner', aal: 'aal2', mfaAt: w.clock.now - 30_000 });
      expect(await getUser(req('GET', '/x', { token: 'tok-owner@aal1' }), w.env, w.deps.fetch)).toMatchObject({ aal: 'aal1', mfaAt: null });
    });

    it('refuses an address that was never confirmed (nobody can claim someone else’s invitation)', async () => {
      const org = await acme(w);
      const r = await handle(req('POST', '/api/invites/accept', { token: 'tok-unconfirmed', body: { token: 'x' } }), w.deps);
      expect(r.status).toBe(403);
      expect((await body(r)).error).toBe('email_unconfirmed');
      expect(org).toBeTruthy();
    });

    it('requireFresh: aal2 plus a second factor from the last 5 minutes', () => {
      const u = (mfaAt: number | null, aal: 'aal1' | 'aal2' = 'aal2') => ({ id: 'u', email: 'e', aal, mfaAt });
      const now = 1_000_000_000;
      expect(() => requireFresh(u(now - 60_000), now)).not.toThrow();
      expect(() => requireFresh(u(now - 6 * 60_000), now)).toThrow('reauth_required');
      expect(() => requireFresh(u(null), now)).toThrow('reauth_required');
      expect(() => requireFresh(u(now - 1000, 'aal1'), now)).toThrow('mfa_required');
      expect(() => requireFresh(u(now + 3_600_000), now)).toThrow('reauth_required'); // a timestamp from the future
    });
  });

  describe('MFA for owners, admins and staff; optional for members', () => {
    it('owners and admins without a second factor are refused on every admin route', async () => {
      const org = await acme(w);
      const calls: Array<[string, string, unknown]> = [
        ['POST', `/api/orgs/${org.id}/invites`, { email: 'a@example.com' }],
        ['PUT', `/api/orgs/${org.id}/rules`, { rules: [], allow: [] }],
        ['POST', `/api/orgs/${org.id}/license`, {}],
        ['POST', `/api/orgs/${org.id}/billing/portal`, {}],
        ['PATCH', `/api/orgs/${org.id}`, { name: 'X' }],
      ];
      for (const t of ['tok-owner@aal1', 'tok-admin@aal1']) {
        for (const [m, p, b] of calls) {
          const r = await handle(req(m, p, { token: t, body: b }), w.deps);
          expect([r.status, (await body(r)).error], `${t} ${m} ${p}`).toEqual([403, 'mfa_required']);
        }
      }
    });

    it('members need no second factor for what members may do', async () => {
      await acme(w);
      const r = await handle(req('POST', '/api/orgs', { token: 'tok-member@aal1', body: { name: 'Mine' } }), w.deps);
      expect(r.status).toBe(201);
    });

    it('staff routes need a second factor too', async () => {
      w.db.staffIds.add('u-owner');
      expect((await handle(req('GET', '/api/admin/overview', { token: 'tok-owner@aal1' }), w.deps)).status).toBe(403);
      expect((await handle(req('GET', '/api/admin/overview', { token: 'tok-owner' }), w.deps)).status).toBe(200);
    });
  });

  describe('fresh sign-in before sensitive actions', () => {
    it('showing a licence key needs a recent second factor; revoking does not reveal anything', async () => {
      const org = await acme(w);
      const stale = await handle(req('POST', `/api/orgs/${org.id}/license`, { token: 'tok-owner@stale', body: {} }), w.deps);
      expect([stale.status, (await body(stale)).error]).toEqual([403, 'reauth_required']);
      const ok = await handle(req('POST', `/api/orgs/${org.id}/license`, { token: 'tok-owner', body: {} }), w.deps);
      expect(ok.status).toBe(200);
      expect((await body(ok)).license).toMatch(/^SS1\./);
      const revoke = await handle(req('POST', `/api/orgs/${org.id}/license`, { token: 'tok-owner@stale', body: { revoke: true } }), w.deps);
      expect((await body(revoke)).revoked).toBe(true);
    });

    it('changing buyer details needs a fresh check; the name and language do not', async () => {
      const org = await acme(w);
      const stale = await handle(req('PATCH', `/api/orgs/${org.id}`, { token: 'tok-owner@stale', body: { tax_id: '0105556000001' } }), w.deps);
      expect([stale.status, (await body(stale)).error]).toEqual([403, 'reauth_required']);
      expect(org.tax_id).toBeNull();
      expect((await handle(req('PATCH', `/api/orgs/${org.id}`, { token: 'tok-owner@stale', body: { name: 'Acme 2', locale: 'en' } }), w.deps)).status).toBe(200);
      expect(org).toMatchObject({ name: 'Acme 2', locale: 'en' });
      const ok = await handle(req('PATCH', `/api/orgs/${org.id}`, { token: 'tok-owner', body: { billing_name: 'บริษัท ตัวอย่าง จำกัด', tax_id: '0105556000001', billing_email: 'acc@example.com' } }), w.deps);
      expect(ok.status).toBe(200);
      expect(org).toMatchObject({ tax_id: '0105556000001', billing_email: 'acc@example.com' });
    });

    it('the billing portal needs a fresh check', async () => {
      const org = await acme(w);
      org.stripe_customer_id = 'cus_test1';
      expect((await handle(req('POST', `/api/orgs/${org.id}/billing/portal`, { token: 'tok-owner@stale', body: {} }), w.deps)).status).toBe(403);
      expect((await handle(req('POST', `/api/orgs/${org.id}/billing/portal`, { token: 'tok-owner', body: {} }), w.deps)).status).toBe(200);
    });
  });

  describe('PATCH /api/orgs/:id validates every field', () => {
    it.each([
      [{ tax_id: '123' }, 'invalid_tax_id'],
      [{ tax_id: 12345 }, 'invalid_tax_id'],
      [{ billing_email: 'nope' }, 'invalid_billing_email'],
      [{ billing_name: 'x'.repeat(201) }, 'invalid_billing_name'],
      [{ billing_address: 'x'.repeat(501) }, 'invalid_billing_address'],
      [{ locale: 'fr' }, 'invalid_locale'],
      [{ name: '   ' }, 'name_required'],
      [{}, 'nothing_to_update'],
      [{ stripe_customer_id: 'cus_evil', role: 'owner' }, 'nothing_to_update'], // unknown fields are ignored, never written
    ])('%j → %s', async (b, code) => {
      const org = await acme(w);
      const r = await handle(req('PATCH', `/api/orgs/${org.id}`, { token: 'tok-owner', body: b }), w.deps);
      expect([r.status, (await body(r)).error]).toEqual([400, code]);
      expect(org.stripe_customer_id).toBeNull();
    });

    it('only owners and admins; outsiders get 404', async () => {
      const org = await acme(w);
      expect((await handle(req('PATCH', `/api/orgs/${org.id}`, { token: 'tok-member', body: { name: 'x' } }), w.deps)).status).toBe(403);
      expect((await handle(req('PATCH', `/api/orgs/${org.id}`, { token: 'tok-stranger', body: { name: 'x' } }), w.deps)).status).toBe(404);
    });
  });

  describe('DELETE /api/orgs/:id', () => {
    it('owner only, fresh check, typed name, and not while still being charged', async () => {
      const org = await acme(w);
      const del = (token: string, confirm: string) => handle(req('DELETE', `/api/orgs/${org.id}`, { token, body: { confirm } }), w.deps);
      expect((await del('tok-admin', 'Acme')).status).toBe(403);
      expect(((await body(await del('tok-owner@stale', 'Acme'))).error)).toBe('reauth_required');
      expect(((await body(await del('tok-owner', 'acme'))).error)).toBe('confirmation_mismatch');
      expect(((await body(await del('tok-owner', 'Acme'))).error)).toBe('cancel_subscription_first');
      expect(w.db.orgs.has(org.id)).toBe(true);
      w.db.subs.get(org.id)!.status = 'canceled';
      expect((await del('tok-owner', 'Acme')).status).toBe(200);
      expect(w.db.orgs.has(org.id)).toBe(false);
      expect(w.db.auditLog.at(-1)).toMatchObject({ action: 'org.delete', org_id: null, target: org.id });
    });
  });

  describe('audit log', () => {
    it('records who did what, with counts and ids but never content', async () => {
      const org = await acme(w);
      const rules = { rules: [{ id: 'p', name: 'ชื่อโครงการลับ', tag: 'PROJECT', kind: 'words', terms: ['Project Falcon'], block: true, enabled: true }], allow: ['02-123-4567'] };
      await handle(req('PUT', `/api/orgs/${org.id}/rules`, { token: 'tok-admin', body: rules }), w.deps);
      await handle(req('POST', `/api/orgs/${org.id}/license`, { token: 'tok-admin', body: { rotate: true } }), w.deps);
      await handle(req('POST', `/api/orgs/${org.id}/invites`, { token: 'tok-owner', body: { email: 'new@example.com', role: 'admin' } }), w.deps);
      await handle(req('PATCH', `/api/orgs/${org.id}`, { token: 'tok-owner', body: { billing_name: 'Secret Co', tax_id: '0105556000001' } }), w.deps);
      const actions = w.db.auditLog.map((e) => e.action);
      expect(actions).toEqual(['rules.save', 'licence.rotate', 'licence.reveal', 'member.invite', 'org.update']);
      expect(w.db.auditLog[0]).toMatchObject({ org_id: org.id, actor_id: 'u-admin', meta: { rules: 1, allow: 1 } });
      const dump = JSON.stringify(w.db.auditLog);
      for (const secret of ['Project Falcon', 'ชื่อโครงการลับ', '02-123-4567', 'Secret Co', '0105556000001', 'SS1.']) expect(dump, secret).not.toContain(secret);
    });

    it('plan changes from Stripe are audited without an actor', async () => {
      const org = await acme(w);
      w.addStripeSub(org.id, { status: 'past_due' });
      const { syncSubscription } = await import('../../../server/billing');
      await syncSubscription(w.deps, [...w.stripeSubs.keys()][0]!, org.id);
      expect(w.db.auditLog.at(-1)).toMatchObject({ action: 'plan.change', actor_id: null, meta: { from: 'active', to: 'past_due' } });
    });
  });

  describe('rate limits (keyed by user or licence, never by address)', () => {
    it('checkout: 10 per hour per user, then 429 with Retry-After; the next hour is open again', async () => {
      const org = await acme(w);
      w.db.subs.delete(org.id);
      const go = () => handle(req('POST', `/api/orgs/${org.id}/billing/checkout`, { token: 'tok-owner', body: { seats: 3 } }), w.deps);
      for (let i = 0; i < 10; i++) expect((await go()).status).not.toBe(429);
      const r = await go();
      expect([r.status, (await body(r)).error, r.headers.get('retry-after')]).toEqual([429, 'rate_limited', '3600']);
      w.clock.now += 3_600_000;
      expect((await go()).status).not.toBe(429);
    });

    it('the limit is per user: someone else is unaffected', async () => {
      const org = await acme(w);
      w.db.subs.delete(org.id);
      for (let i = 0; i < 11; i++) await handle(req('POST', `/api/orgs/${org.id}/billing/checkout`, { token: 'tok-owner', body: { seats: 3 } }), w.deps);
      expect((await handle(req('POST', `/api/orgs/${org.id}/billing/checkout`, { token: 'tok-admin', body: { seats: 3 } }), w.deps)).status).not.toBe(429);
    });

    it('licence sync and stats: 30 per hour per licence', async () => {
      const org = await acme(w);
      const { license } = await body(await handle(req('POST', `/api/orgs/${org.id}/license`, { token: 'tok-owner', body: {} }), w.deps)) as { license: string };
      const sync = () => handle(req('POST', '/api/ext/sync', { body: { license }, headers: { origin: 'chrome-extension://abc' } }), w.deps);
      for (let i = 0; i < 30; i++) expect((await sync()).status).toBe(200);
      expect((await sync()).status).toBe(429);
      const stats = await handle(req('POST', '/api/ext/stats', { body: { license, batch: 'b', days: [] }, headers: { origin: 'chrome-extension://abc' } }), w.deps);
      expect(stats.status).not.toBe(429); // stats has its own counter
    });

    it('a forged key is rejected before it can touch the database counters', async () => {
      await handle(req('POST', '/api/ext/sync', { body: { license: 'SS1.eyJ2IjoxfQ.bad' } }), w.deps);
      expect(w.db.rates.size).toBe(0);
    });

    it('the daily job clears old counters', async () => {
      w.db.rates.set('x', 1);
      const r = await handle(req('POST', '/api/cron/daily', { headers: { authorization: 'Bearer cron-secret' } }), w.deps);
      expect(r.status).toBe(200);
      expect(w.db.rates.size).toBe(0);
    });
  });

  describe('response headers and request hygiene', () => {
    it('every API response is non-cacheable, unsniffable and unframeable, errors and preflights too', async () => {
      const responses = [
        await handle(req('GET', '/api/health'), w.deps),
        await handle(req('GET', '/api/nope'), w.deps),
        await handle(req('POST', '/api/orgs', { token: 'tok-bogus', body: {} }), w.deps),
        await handle(new Request('https://sendsure.example/api/ext/sync', { method: 'OPTIONS', headers: { origin: 'https://evil.example' } }), w.deps),
      ];
      for (const r of responses) {
        expect(r.headers.get('x-content-type-options')).toBe('nosniff');
        expect(r.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
        expect(r.headers.get('strict-transport-security')).toMatch(/max-age=\d+/);
        expect(r.headers.get('referrer-policy')).toBe('no-referrer');
        expect(r.headers.get('cache-control')).toBe('no-store');
      }
    });

    it('state-changing calls from another site are refused', async () => {
      const org = await acme(w);
      for (const method of ['PATCH', 'DELETE', 'POST']) {
        const r = await handle(req(method, `/api/orgs/${org.id}`.replace(/$/, method === 'POST' ? '/billing/portal' : ''), { token: 'tok-owner', body: { name: 'x', confirm: 'Acme' }, headers: { origin: 'https://evil.example' } }), w.deps);
        expect([method, r.status]).toEqual([method, 403]);
      }
    });

    it('rejects non-JSON, oversized and malformed bodies', async () => {
      const org = await acme(w);
      const p = `/api/orgs/${org.id}`;
      const raw = (b: string, type = 'application/json') => handle(new Request(`https://sendsure.example${p}`, { method: 'PATCH', headers: { authorization: `Bearer ${jwtFor('tok-owner')}`, 'content-type': type }, body: b }), w.deps);
      expect((await raw('{"name":"x"}', 'text/plain')).status).toBe(415);
      expect((await raw('x'.repeat(40_000))).status).toBe(413);
      expect((await raw('[1,2]')).status).toBe(400);
      expect((await raw('{bad')).status).toBe(400);
    });
  });
});
