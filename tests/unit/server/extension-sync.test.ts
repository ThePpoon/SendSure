import { beforeEach, describe, expect, it } from 'vitest';
import { handle } from '../../../server/api';
import { compileOrg } from '../../../src/org/rules';
import { detect } from '../../../src/pipeline/detect';
import type { AuditEntry } from '../../../src/storage/audit';
import { fakeWorld, req } from './fakes';

/**
 * The extension's Team code (src/team/store.ts, src/org/store.ts) end to end against the real API handler:
 * a fake chrome.storage, and fetch routed into server/api.ts. Shows what the extension sends and that the
 * free features never depend on any of it.
 */

type Area = Record<string, unknown>;
function fakeChrome() {
  const local: Area = {};
  const managed: Area = {};
  const listeners: Array<(c: Record<string, unknown>, area: string) => void> = [];
  const area = (store: Area, name: string) => ({
    async get(keys?: string | string[]) {
      if (keys === undefined) return { ...store };
      const ks = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(ks.filter((k) => k in store).map((k) => [k, structuredClone(store[k])]));
    },
    async set(v: Area) {
      Object.assign(store, structuredClone(v));
      for (const l of listeners) l(Object.fromEntries(Object.keys(v).map((k) => [k, {}])), name);
    },
    async remove(k: string | string[]) {
      for (const x of Array.isArray(k) ? k : [k]) delete store[x];
      for (const l of listeners) l(Object.fromEntries((Array.isArray(k) ? k : [k]).map((x) => [x, {}])), name);
    },
  });
  return {
    local,
    managed,
    chrome: { storage: { local: area(local, 'local'), managed: area(managed, 'managed'), onChanged: { addListener: (l: (typeof listeners)[number]) => listeners.push(l) } } },
  };
}

const RULES = {
  rules: [{ id: 'p', name: 'ชื่อโครงการลับ', tag: 'PROJECT', kind: 'words', terms: ['Project Falcon'], block: true, enabled: true }],
  allow: ['02-123-4567'],
};

describe('extension Team sync, end to end', () => {
  let w: ReturnType<typeof fakeWorld>;
  let c: ReturnType<typeof fakeChrome>;
  let sent: Array<{ path: string; body: Record<string, unknown> }>;
  let offline: boolean;
  let team: typeof import('../../../src/team/store');
  let orgStore: typeof import('../../../src/org/store');
  let orgId: string;

  const audit = (ts: number, counts: AuditEntry['counts']): AuditEntry => ({ ts, site: 'chatgpt.com', trigger: 'send', action: 'redacted', counts, usedMl: false });

  beforeEach(async () => {
    w = fakeWorld();
    c = fakeChrome();
    sent = [];
    offline = false;
    (globalThis as unknown as { chrome: unknown }).chrome = c.chrome;
    // The extension talks to DEFAULT_API_BASE; route it into the API handler.
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (offline) throw new TypeError('Failed to fetch');
      const url = new URL(String(input));
      sent.push({ path: url.pathname, body: JSON.parse(String(init?.body ?? '{}')) });
      return handle(new Request(`https://sendsure.example${url.pathname}`, { ...init, headers: { ...(init?.headers as Record<string, string>), origin: 'chrome-extension://abc' } }), w.deps);
    }) as typeof fetch;
    team = await import('../../../src/team/store');
    orgStore = await import('../../../src/org/store');

    const org = await w.db.createOrg('บริษัท ตัวอย่าง จำกัด', 'th', { id: 'u-owner', email: 'owner@example.com' });
    orgId = org.id;
    await w.db.upsertSubscription({ org_id: org.id, stripe_subscription_id: 'sub_1', status: 'active', plan: 'team', billing_interval: 'month', seats: 5, collection_method: 'charge_automatically', current_period_end: new Date(w.clock.now + 20 * 86_400_000).toISOString(), cancel_at_period_end: false, past_due_since: null });
    await handle(req('PUT', `/api/orgs/${org.id}/rules`, { token: 'tok-owner', body: { ...RULES, stats_enabled: true } }), w.deps);
  });

  const issue = async () => ((await (await handle(req('POST', `/api/orgs/${orgId}/license`, { token: 'tok-owner', body: {} }), w.deps)).json()) as { license: string }).license;

  // The extension only knows the public keys built into it; the server's test key must be among them.
  async function trustTestKey() {
    const { LICENSE_PUBLIC_KEYS } = await import('../../../src/license/key');
    const jwk = await crypto.subtle.exportKey('jwk', await crypto.subtle.importKey('pkcs8', Buffer.from(w.env.LICENSE_SIGNING_KEY!, 'base64'), { name: 'Ed25519' }, true, ['sign']));
    LICENSE_PUBLIC_KEYS.test1 = jwk.x!;
  }

  it('without a licence nothing runs and nothing is sent', async () => {
    expect(await team.syncTeam()).toBeNull();
    expect(await team.uploadStats()).toBe(0);
    expect(sent).toEqual([]);
    expect(await orgStore.loadOrg()).toEqual({ rules: [], allow: [] });
  });

  it('a pasted licence syncs the organisation’s rules, which then apply like local rules, offline too', async () => {
    await trustTestKey();
    expect((await team.setUserLicense('SS1.nope.nope')).ok).toBe(false);
    const key = await issue();
    expect((await team.setUserLicense(key)).ok).toBe(true);

    const cache = await team.syncTeam(w.clock.now);
    expect(cache).toMatchObject({ name: 'บริษัท ตัวอย่าง จำกัด', stats: true, version: 1 });
    expect(sent).toEqual([{ path: '/api/ext/sync', body: { license: key, device: expect.stringMatching(/^[0-9a-f]{32}$/) } }]); // the key and a random install id

    const cfg = await orgStore.loadOrg();
    expect(cfg.rules.map((r) => r.id)).toEqual(['team:p']);
    const spans = detect('สรุป Project Falcon ให้หน่อย โทร 02-123-4567', { org: compileOrg(cfg) });
    expect(spans.map((s) => s.label)).toEqual(['ชื่อโครงการลับ']); // allow-listed number not flagged

    offline = true;
    expect((await team.syncTeam(w.clock.now))?.error).toBe('offline');
    expect((await orgStore.loadOrg()).rules).toHaveLength(1);
  });

  it('stats: only type + count + day, only for activity after the organisation turned them on, once', async () => {
    await trustTestKey();
    await team.setUserLicense(await issue());
    c.local.audit = [audit(w.clock.now - 60_000, { PHONE: 9 })]; // before opt-in: never sent
    await team.syncTeam(w.clock.now);
    (c.local.audit as AuditEntry[]).push(audit(w.clock.now + 1000, { PHONE: 2, THAI_ID: 1 }), audit(w.clock.now + 2000, { PHONE: 1 }));

    expect(await team.uploadStats(w.clock.now + 3000)).toBe(1);
    const s = sent.find((x) => x.path === '/api/ext/stats')!.body;
    expect(Object.keys(s).sort()).toEqual(['batch', 'days', 'license']);
    expect(JSON.stringify(s.days)).not.toMatch(/chatgpt|redacted|send/);
    expect([...w.db.stats.entries()].map(([k, v]) => `${k.split('|')[2]}=${v}`).sort()).toEqual(['PHONE=3', 'THAI_ID=1']);
    expect(await team.uploadStats(w.clock.now + 4000)).toBe(0); // nothing new
  });

  it('stats off at the organisation → the extension sends none', async () => {
    await trustTestKey();
    await handle(req('PUT', `/api/orgs/${orgId}/rules`, { token: 'tok-owner', body: { ...RULES, stats_enabled: false } }), w.deps);
    await team.setUserLicense(await issue());
    await team.syncTeam(w.clock.now);
    c.local.audit = [audit(w.clock.now + 1000, { PHONE: 2 })];
    expect(await team.uploadStats(w.clock.now + 2000)).toBe(0);
    expect(sent.map((x) => x.path)).toEqual(['/api/ext/sync']);
  });

  it('plan ends: sync stops with a reason, downloaded rules keep protecting', async () => {
    await trustTestKey();
    await team.setUserLicense(await issue());
    await team.syncTeam(w.clock.now);
    w.db.subs.get(orgId)!.status = 'canceled';
    expect((await team.syncTeam(w.clock.now))?.error).toBe('plan_inactive');
    expect((await orgStore.loadOrg()).rules).toHaveLength(1);
  });

  it('a licence from Chrome policy wins; removing a pasted licence removes the org’s rules', async () => {
    await trustTestKey();
    const key = await issue();
    c.managed.license = key;
    expect((await team.currentLicense())?.source).toBe('policy');
    await team.syncTeam(w.clock.now);
    delete c.managed.license;
    await team.setUserLicense(key);
    await team.removeUserLicense();
    expect(await orgStore.loadOrg()).toEqual({ rules: [], allow: [] });
  });

  describe('deployment status (device counts)', () => {
    it('the install id is made only when a licence syncs, is stable, and the server keeps only an org-specific hash', async () => {
      await trustTestKey();
      expect(await team.syncTeam(w.clock.now)).toBeNull(); // no licence: nothing sent, nothing created
      expect(c.local.installId).toBeUndefined();
      await team.setUserLicense(await issue());
      await team.syncTeam(w.clock.now);
      const id = c.local.installId as string;
      expect(id).toMatch(/^[0-9a-f]{32}$/);
      await team.syncTeam(w.clock.now);
      expect(c.local.installId).toBe(id);
      expect(w.db.devices.size).toBe(1); // the same install counts once
      const [key] = [...w.db.devices.keys()];
      expect(key).not.toContain(id);
      expect(key!.split('|')[1]).toMatch(/^[0-9a-f]{64}$/);
    });

    it('a second install counts separately; a malformed id is refused; the same id in another organisation is a different hash', async () => {
      await trustTestKey();
      const lic = await issue();
      const call = (device: unknown) => handle(req('POST', '/api/ext/sync', { body: { license: lic, device }, headers: { origin: 'chrome-extension://abc' } }), w.deps);
      expect((await call('a'.repeat(32))).status).toBe(200);
      expect((await call('b'.repeat(32))).status).toBe(200);
      expect(w.db.devices.size).toBe(2);
      for (const bad of ['short', 5, 'Z'.repeat(32), 'a'.repeat(33)]) expect((await call(bad)).status, String(bad)).toBe(400);
      const other = await w.db.createOrg('Other', 'th', { id: 'u-admin', email: 'admin@example.com' });
      const { sha256Hex } = await import('../../../server/http');
      expect(await sha256Hex(`${orgId}:${'a'.repeat(32)}`)).not.toBe(await sha256Hex(`${other.id}:${'a'.repeat(32)}`));
    });

    it('the daily job forgets devices not seen for 90 days', async () => {
      await trustTestKey();
      const lic = await issue();
      await handle(req('POST', '/api/ext/sync', { body: { license: lic, device: 'a'.repeat(32) }, headers: { origin: 'chrome-extension://abc' } }), w.deps);
      w.clock.now += 91 * 86_400_000;
      await handle(req('POST', '/api/cron/daily', { headers: { authorization: 'Bearer cron-secret' } }), w.deps);
      expect(w.db.devices.size).toBe(0);
    });
  });

  describe('revoking and rotating', () => {
    /** A second signing key, as after a rotation of the server's key. */
    async function newKey(kid: string) {
      const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
      const pkcs8 = Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey))).toString('base64');
      const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
      return { kid, pkcs8, pub: jwk.x! };
    }

    it('"rotate key" in the console: the old key can no longer sync but still verifies offline; the new one works', async () => {
      await trustTestKey();
      const oldKey = await issue();
      await team.setUserLicense(oldKey);
      await team.syncTeam(w.clock.now);
      const fresh = (await (await handle(req('POST', `/api/orgs/${orgId}/license`, { token: 'tok-owner', body: { rotate: true } }), w.deps)).json()) as { license: string };
      expect(fresh.license).not.toBe(oldKey);

      expect((await team.syncTeam(w.clock.now))?.error).toBe('revoked'); // the server refuses the old key…
      expect((await team.currentLicense())?.check).toMatchObject({ ok: true, expired: false }); // …but it still verifies offline
      expect((await orgStore.loadOrg()).rules).toHaveLength(1); // and the rules already downloaded keep protecting

      await team.setUserLicense(fresh.license);
      expect((await team.syncTeam(w.clock.now))?.error).toBeUndefined();
    });

    it('"revoke all keys" without a new one: every device stops syncing, nothing new is shown', async () => {
      await trustTestKey();
      await team.setUserLicense(await issue());
      await team.syncTeam(w.clock.now);
      const r = await handle(req('POST', `/api/orgs/${orgId}/license`, { token: 'tok-owner', body: { revoke: true } }), w.deps);
      expect(await r.json()).toEqual({ revoked: true });
      expect((await team.syncTeam(w.clock.now))?.error).toBe('revoked');
      expect(w.db.auditLog.map((e) => e.action)).toContain('licence.revoke');
    });

    it('rotating the signing key: licences from the old key keep working, and sync re-signs them under the new key', async () => {
      await trustTestKey();
      const oldKey = await issue();
      await team.setUserLicense(oldKey);
      const next = await newKey('test2');
      const { LICENSE_PUBLIC_KEYS } = await import('../../../src/license/key');
      LICENSE_PUBLIC_KEYS.test2 = next.pub; // step 1: the new public key ships in the extension
      w.env.LICENSE_SIGNING_KEY = next.pkcs8; // step 2: the server switches to the new private key
      w.env.LICENSE_KEY_ID = 'test2';

      expect((await team.currentLicense())?.check).toMatchObject({ ok: true }); // old licence still verifies
      const cache = await team.syncTeam(w.clock.now);
      expect(cache?.error).toBeUndefined();
      expect((await import('../../../src/license/license')).parseLicense(cache!.license)?.payload.kid).toBe('test2');
      expect((await team.currentLicense())?.check).toMatchObject({ ok: true }); // …and the renewal is the one in force or equal
      delete (LICENSE_PUBLIC_KEYS as Record<string, string>).test2;
    });

    it('a renewal signed by a key this extension does not know yet never replaces a working licence', async () => {
      await trustTestKey();
      const oldKey = await issue();
      await team.setUserLicense(oldKey);
      const next = await newKey('test3'); // the server rotated before this extension was updated
      w.env.LICENSE_SIGNING_KEY = next.pkcs8;
      w.env.LICENSE_KEY_ID = 'test3';
      await team.syncTeam(w.clock.now);
      const lic = await team.currentLicense();
      expect(lic?.key).toBe(oldKey);
      expect(lic?.check).toMatchObject({ ok: true, expired: false });
      expect((await orgStore.loadOrg()).rules).toHaveLength(1);
    });
  });
});
