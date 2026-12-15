import { describe, expect, it } from 'vitest';
import { LICENSE_PUBLIC_KEYS } from '../../src/license/key';
import { b64url, parseLicense, signLicense, verifyLicense, type LicensePayload } from '../../src/license/license';
import { aggregateStats, localDay } from '../../src/team/stats';
import type { AuditEntry } from '../../src/storage/audit';

async function keys() {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const raw = b64url(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
  return { priv: pair.privateKey, pub: { t1: raw } };
}

const payload = (over: Partial<LicensePayload> = {}): LicensePayload => ({
  v: 1,
  kid: 't1',
  id: '00000000-0000-4000-8000-000000000001',
  org: '00000000-0000-4000-8000-000000000100',
  name: 'บริษัท ตัวอย่าง จำกัด',
  plan: 'team',
  seats: 5,
  iat: 1_800_000_000,
  exp: 1_802_000_000,
  ...over,
});

describe('licence keys (Ed25519, offline)', () => {
  it('a signed licence verifies offline and round-trips its payload, Thai included', async () => {
    const k = await keys();
    const key = await signLicense(payload(), k.priv);
    expect(key).toMatch(/^SS1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    const r = await verifyLicense(key, k.pub, 1_801_000_000);
    expect(r).toEqual({ ok: true, payload: payload(), expired: false });
  });

  it('reports expiry separately: genuine but no longer active', async () => {
    const k = await keys();
    const r = await verifyLicense(await signLicense(payload(), k.priv), k.pub, 1_802_000_000);
    expect(r.ok && r.expired).toBe(true);
  });

  it('rejects tampering, other keys, unknown key ids and junk', async () => {
    const k = await keys();
    const other = await keys();
    const key = await signLicense(payload(), k.priv);
    const [pre, body, sig] = key.split('.');
    const forged = `${pre}.${b64url(new TextEncoder().encode(JSON.stringify(payload({ seats: 9999, exp: 2_000_000_000 }))))}.${sig}`;
    expect(await verifyLicense(forged, k.pub)).toEqual({ ok: false, reason: 'bad_signature' });
    expect(await verifyLicense(key, other.pub)).toEqual({ ok: false, reason: 'bad_signature' });
    expect(await verifyLicense(await signLicense(payload({ kid: 'nope' }), k.priv), k.pub)).toEqual({ ok: false, reason: 'unknown_key' });
    for (const junk of ['', 'hello', 'SS1.a.b', `SS2.${body}.${sig}`, `${pre}.${body}`]) expect((await verifyLicense(junk, k.pub)).ok, junk).toBe(false);
    expect(parseLicense(`  ${key}  `)?.payload.org).toBe(payload().org);
  });

  it('the extension ships at least one public key, and only public keys (32 bytes)', () => {
    const entries = Object.entries(LICENSE_PUBLIC_KEYS);
    expect(entries.length).toBeGreaterThan(0);
    for (const [, v] of entries) expect(v).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe('organisation stats from the local audit log', () => {
  const e = (ts: number, counts: AuditEntry['counts'], extra: Partial<AuditEntry> = {}): AuditEntry => ({ ts, site: 'chatgpt.com', trigger: 'send', action: 'redacted', counts, usedMl: false, ...extra });
  const t0 = new Date(2026, 11, 14, 9, 0).getTime();

  it('sums counts per local day and type, only after the watermark', () => {
    const audit = [e(t0 - 1000, { PHONE: 9 }), e(t0 + 1, { PHONE: 2, THAI_ID: 1 }), e(t0 + 2, { PHONE: 1 }), e(t0 + 86_400_000, { EMAIL: 4 })];
    const { days, until } = aggregateStats(audit, t0);
    expect(days).toEqual([
      { day: localDay(t0), counts: { PHONE: 3, THAI_ID: 1 } },
      { day: localDay(t0 + 86_400_000), counts: { EMAIL: 4 } },
    ]);
    expect(until).toBe(t0 + 86_400_000);
  });

  it('carries no site, action or anything but type and number; ignores unknown or bad values', () => {
    const counts = { PHONE: 1, สมชาย: 3, EMAIL: -1, CARD: Number.NaN } as unknown as AuditEntry['counts'];
    const { days } = aggregateStats([e(t0 + 5, counts)], t0);
    expect(days).toEqual([{ day: localDay(t0), counts: { PHONE: 1 } }]);
    expect(JSON.stringify(days)).not.toContain('chatgpt');
  });

  it('nothing new → nothing to send', () => {
    expect(aggregateStats([e(t0, { PHONE: 1 })], t0)).toEqual({ days: [], until: t0 });
  });
});

describe('which public keys a build trusts', () => {
  it('store (production) builds never trust the development key; dev, test and e2e builds do', async () => {
    const { licencePublicKeys, DEVELOPMENT_KEYS, PRODUCTION_KEYS } = await import('../../src/license/key');
    expect(Object.keys(licencePublicKeys('production'))).not.toContain('dev1');
    expect(Object.keys(licencePublicKeys(undefined))).not.toContain('dev1'); // the server bundle has no mode
    for (const mode of ['development', 'test', 'e2e']) expect(Object.keys(licencePublicKeys(mode))).toContain('dev1');
    expect(Object.keys(PRODUCTION_KEYS).filter((k) => k in DEVELOPMENT_KEYS)).toEqual([]);
  });

  it('several keys are trusted at once, by key id', async () => {
    const a = await keys();
    const b = await keys();
    const both = { t1: a.pub.t1, t2: b.pub.t1 };
    const la = await signLicense(payload({ kid: 't1' }), a.priv);
    const lb = await signLicense(payload({ kid: 't2' }), b.priv);
    expect((await verifyLicense(la, both)).ok).toBe(true);
    expect((await verifyLicense(lb, both)).ok).toBe(true);
    expect(await verifyLicense(lb, a.pub)).toEqual({ ok: false, reason: 'unknown_key' }); // a key not shipped yet
  });
});
