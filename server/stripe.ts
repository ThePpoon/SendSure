import { safeEqual } from './http';

/**
 * Minimal Stripe REST client (no SDK: runs anywhere fetch does, including Cloudflare's runtime) and
 * webhook signature verification. Only the calls the billing code needs.
 */

type Param = string | number | boolean | null | undefined | Param[] | { [k: string]: Param };

/** Stripe's form encoding: a[b][0][c]=v. Undefined and null are skipped. */
export function formEncode(params: Record<string, Param>, prefix = ''): string {
  const out: string[] = [];
  const walk = (v: Param, key: string) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${key}[${i}]`));
    else if (typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, key ? `${key}[${k}]` : k);
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  };
  for (const [k, v] of Object.entries(params)) walk(v, prefix ? `${prefix}[${k}]` : k);
  return out.join('&');
}

export class StripeError extends Error {
  constructor(
    public status: number,
    public type: string,
    message: string,
  ) {
    super(message);
  }
}

export class Stripe {
  constructor(
    private key: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  async request<T = Record<string, unknown>>(method: 'GET' | 'POST' | 'DELETE', path: string, params: Record<string, Param> = {}, idempotencyKey?: string): Promise<T> {
    const body = formEncode(params);
    const url = `https://api.stripe.com/v1${path}${method === 'GET' && body ? `?${body}` : ''}`;
    const r = await this.fetchImpl(url, {
      method,
      headers: {
        authorization: `Bearer ${this.key}`,
        'content-type': 'application/x-www-form-urlencoded',
        'stripe-version': '2025-08-27.basil',
        ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      },
      body: method === 'GET' ? undefined : body,
    });
    const data = (await r.json()) as T & { error?: { type: string; message: string } };
    if (!r.ok) throw new StripeError(r.status, data.error?.type ?? 'api_error', data.error?.message ?? 'Stripe request failed');
    return data;
  }
}

/** Seconds of clock skew allowed between Stripe's signature and our clock. */
export const SIGNATURE_TOLERANCE = 300;

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Verifies the Stripe-Signature header (t=…,v1=…) over the raw body, as Stripe documents: HMAC-SHA256 of
 * "<t>.<body>" with the endpoint secret, compared in constant time, timestamp within the tolerance.
 * Throws on any failure; returns the parsed event.
 */
export async function verifyStripeEvent<T = StripeEvent>(rawBody: string, header: string | null, secret: string, nowSec = Math.floor(Date.now() / 1000)): Promise<T> {
  if (!header || !secret) throw new Error('missing_signature');
  const parts = header.split(',').map((p) => p.trim().split('='));
  const t = Number(parts.find(([k]) => k === 't')?.[1]);
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v ?? '');
  if (!Number.isFinite(t) || !sigs.length) throw new Error('bad_signature_header');
  if (Math.abs(nowSec - t) > SIGNATURE_TOLERANCE) throw new Error('signature_too_old');
  const expected = await hmacHex(secret, `${t}.${rawBody}`);
  if (!sigs.some((s) => safeEqual(s, expected))) throw new Error('bad_signature');
  return JSON.parse(rawBody) as T;
}

/** Builds a valid Stripe-Signature header: used by tests and the local webhook simulator. */
export async function signStripePayload(rawBody: string, secret: string, t = Math.floor(Date.now() / 1000)): Promise<string> {
  return `t=${t},v1=${await hmacHex(secret, `${t}.${rawBody}`)}`;
}

export interface StripeEvent {
  id: string;
  type: string;
  created: number;
  data: { object: Record<string, unknown> & { id: string } };
}
