/** Small HTTP helpers shared by the API routes. Request bodies are never logged. */

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    public headers: Record<string, string> = {},
  ) {
    super(code);
  }
}

/**
 * Security headers for every API response. Cloudflare Pages applies site/public/_headers to static files
 * only, not to Functions, so the API sets its own: JSON that no browser may sniff, frame or embed.
 */
export const API_SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-site',
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'x-robots-tag': 'noindex',
};

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...API_SECURITY_HEADERS, ...headers },
  });
}

/** Adds the security headers to any response (204 preflights, errors) without overriding what is set. */
export function secured(r: Response): Response {
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(API_SECURITY_HEADERS)) if (!h.has(k)) h.set(k, v);
  if (!h.has('cache-control')) h.set('cache-control', 'no-store');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}

const MAX_BODY = 32 * 1024;

/** Reads a JSON object body, at most `max` characters (32 KB unless a route allows more). */
export async function readJson(req: Request, max = MAX_BODY): Promise<Record<string, unknown>> {
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) throw new HttpError(415, 'json_required');
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, 'too_large');
  try {
    const v = JSON.parse(text) as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'bad_json');
  }
}

export const str = (v: unknown, max = 500): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function int(v: unknown, min: number, max: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, 'bad_number');
  return n;
}

/** SHA-256 hex, for invite tokens (only the hash is stored). */
export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** URL-safe random token. */
export function randomToken(bytes = 32): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Constant-time comparison of two strings. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
