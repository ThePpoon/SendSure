/**
 * SendSure licence keys, shared by the extension (verify) and the server (sign).
 *
 *   SS1.<payload>.<signature>        base64url; payload is JSON, signature is Ed25519 over "SS1.<payload>"
 *
 * Verified entirely offline with the public key built into the extension (src/license/key.ts): no network,
 * no server. A licence only switches on Team features (rule sync, organisation stats). Everything the
 * extension does without one stays free and keeps working, licence or not.
 */

export interface LicensePayload {
  v: 1;
  /** Key id: which signing key made this (rotation). */
  kid: string;
  /** Licence id (server row), so a leaked key can be revoked for syncing. */
  id: string;
  org: string;
  /** Organisation name, shown in the extension. */
  name: string;
  plan: 'team' | 'enterprise';
  seats: number;
  /** Issued / expires, seconds since epoch. Expiry already includes the failed-payment grace period. */
  iat: number;
  exp: number;
}

export const LICENSE_PREFIX = 'SS1';

export type LicenseCheck =
  | { ok: true; payload: LicensePayload; expired: boolean }
  | { ok: false; reason: 'malformed' | 'unknown_key' | 'bad_signature' | 'unsupported' };

const enc = new TextEncoder();

export function b64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

/** Splits and decodes a key without checking the signature. Null if it isn't a SendSure licence. */
export function parseLicense(key: string): { payload: LicensePayload; signed: string; sig: Uint8Array } | null {
  const parts = key.trim().split('.');
  if (parts.length !== 3 || parts[0] !== LICENSE_PREFIX) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(parts[1]!))) as LicensePayload;
    if (payload?.v !== 1 || typeof payload.org !== 'string' || typeof payload.exp !== 'number' || typeof payload.kid !== 'string') return null;
    return { payload, signed: `${parts[0]}.${parts[1]}`, sig: fromB64url(parts[2]!) };
  } catch {
    return null;
  }
}

/**
 * Checks a licence against the given public keys (kid → raw 32-byte key, base64url). Offline.
 * `expired` is reported separately: an expired licence is genuine but no longer turns Team features on.
 */
export async function verifyLicense(key: string, publicKeys: Record<string, string>, nowSec = Math.floor(Date.now() / 1000)): Promise<LicenseCheck> {
  const parsed = parseLicense(key);
  if (!parsed) return { ok: false, reason: 'malformed' };
  const raw = publicKeys[parsed.payload.kid];
  if (!raw) return { ok: false, reason: 'unknown_key' };
  let valid: boolean;
  try {
    const pub = await crypto.subtle.importKey('raw', fromB64url(raw) as BufferSource, { name: 'Ed25519' }, false, ['verify']);
    valid = await crypto.subtle.verify({ name: 'Ed25519' }, pub, parsed.sig as BufferSource, enc.encode(parsed.signed));
  } catch {
    return { ok: false, reason: 'unsupported' };
  }
  if (!valid) return { ok: false, reason: 'bad_signature' };
  return { ok: true, payload: parsed.payload, expired: parsed.payload.exp <= nowSec };
}

/** Server side: signs a payload with an Ed25519 private key. */
export async function signLicense(payload: LicensePayload, privateKey: CryptoKey): Promise<string> {
  const signed = `${LICENSE_PREFIX}.${b64url(enc.encode(JSON.stringify(payload)))}`;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, enc.encode(signed)));
  return `${signed}.${b64url(sig)}`;
}
