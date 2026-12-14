import { safeEqual } from './http';

/**
 * Spam protection for the public contact form, without cookies, third-party scripts or stored IP addresses:
 *
 * - a hidden honeypot field (in api.ts);
 * - a signed "form loaded at" token: GET /api/contact/token when the form loads, sent back with the post.
 *   Posts without a valid token are refused, posts faster than MIN_FILL_MS are dropped quietly;
 * - per-email limits and a link limit (in api.ts).
 *
 * Per-IP rate limiting belongs at the edge (a Cloudflare rate-limiting rule, see docs/LAUNCH.md), so we never
 * keep IP addresses ourselves.
 */
export const MIN_FILL_MS = 3_000;
export const MAX_TOKEN_AGE_MS = 24 * 3_600_000;

async function hmac(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(`contact-form:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg)));
  return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function formToken(secret: string, now: number): Promise<string> {
  return `${now}.${await hmac(secret, String(now))}`;
}

/** 'ok', 'too_fast' (drop quietly: people can't fill the form this fast), or 'invalid' (missing, forged or expired). */
export async function checkFormToken(secret: string, token: unknown, now: number): Promise<'ok' | 'too_fast' | 'invalid'> {
  if (typeof token !== 'string' || !/^\d{13}\.[0-9a-f]{64}$/.test(token)) return 'invalid';
  const [ts, sig] = token.split('.') as [string, string];
  if (!safeEqual(sig, await hmac(secret, ts))) return 'invalid';
  const age = now - Number(ts);
  if (age < 0 || age > MAX_TOKEN_AGE_MS) return 'invalid';
  return age < MIN_FILL_MS ? 'too_fast' : 'ok';
}

/** Links in a message: http(s)://… or www.… */
export const linkCount = (s: string) => (s.match(/https?:\/\/|www\./gi) ?? []).length;
export const MAX_LINKS = 3;
/** Requests one email address may make in 24 hours. */
export const MAX_PER_EMAIL_PER_DAY = 3;
