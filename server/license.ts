import { LICENSE_PUBLIC_KEYS } from '../src/license/key';
import { signLicense, verifyLicense, type LicenseCheck, type LicensePayload } from '../src/license/license';
import type { LicenseRow, Org, Subscription } from './db';
import { GRACE_DAYS, graceEndsAt, isCardlessTrial } from './entitlement';
import type { Env } from './env';

/**
 * Licence signing (server side of src/license). The private key is LICENSE_SIGNING_KEY (PKCS#8, base64)
 * and never leaves the server; the extension carries only public keys.
 */

const DAY = 86_400_000;

interface Signer {
  kid: string;
  key: CryptoKey;
  /** Public keys accepted when verifying: those built into the extension plus our own. */
  publicKeys: Record<string, string>;
}

const cache = new Map<string, Promise<Signer>>();

export function signer(env: Pick<Env, 'LICENSE_SIGNING_KEY' | 'LICENSE_KEY_ID'>): Promise<Signer> {
  const pk = env.LICENSE_SIGNING_KEY ?? '';
  if (!pk) return Promise.reject(new Error('LICENSE_SIGNING_KEY is not set'));
  let s = cache.get(pk);
  if (!s) {
    s = (async () => {
      const der = Uint8Array.from(atob(pk), (c) => c.charCodeAt(0));
      const extractable = await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, true, ['sign']);
      const jwk = (await crypto.subtle.exportKey('jwk', extractable)) as JsonWebKey;
      const key = await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, false, ['sign']);
      const kid = env.LICENSE_KEY_ID || 'dev1';
      return { kid, key, publicKeys: { ...LICENSE_PUBLIC_KEYS, [kid]: jwk.x! } };
    })();
    cache.set(pk, s);
  }
  return s;
}

/**
 * When a licence for this subscription should expire: the end of the paid period plus the failed-payment
 * grace (a renewal that fails still works for GRACE_DAYS). A plan cancelled at period end gets no grace.
 */
export function licenceExpiry(sub: Subscription, now: number): Date {
  // A card-less trial ends on its date exactly: no grace period, nothing left to fail.
  if (isCardlessTrial(sub) && sub.current_period_end) return new Date(sub.current_period_end);
  const grace = graceEndsAt(sub);
  if (grace) return grace;
  const end = sub.current_period_end ? Date.parse(sub.current_period_end) : now + 30 * DAY;
  return new Date(sub.cancel_at_period_end ? end : end + GRACE_DAYS * DAY);
}

export async function signRow(env: Env, row: LicenseRow, org: Org, sub: Subscription | null): Promise<string> {
  const s = await signer(env);
  const payload: LicensePayload = {
    v: 1,
    kid: row.kid,
    id: row.id,
    org: org.id,
    name: org.name,
    plan: 'team',
    seats: sub?.seats ?? 0,
    iat: Math.floor(Date.parse(row.issued_at) / 1000),
    exp: Math.floor(Date.parse(row.expires_at) / 1000),
  };
  if (row.kid !== s.kid) throw new Error(`licence ${row.id} was signed with ${row.kid}; current key is ${s.kid}`);
  return signLicense(payload, s.key);
}

export async function checkLicence(env: Env, key: string, nowSec: number): Promise<LicenseCheck> {
  return verifyLicense(key, (await signer(env)).publicKeys, nowSec);
}
