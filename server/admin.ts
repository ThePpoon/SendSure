import { staff } from './access';
import { getUser } from './auth';
import type { Deps } from './billing';
import type { Customer } from './db';
import { assertStripeTestMode } from './env';
import { HttpError, int, json, readJson, str } from './http';

/**
 * Back office for SendSure staff (rows in public.staff, added by hand in the database): customers, MRR,
 * coupons (Stripe promotion codes) and demo requests from the contact form.
 */

const LIVE = new Set(['active', 'trialing', 'past_due']);

/** Monthly recurring revenue of one customer, smallest currency unit. Yearly plans count 1/12 per month. */
export function mrrOf(c: Pick<Customer, 'subscription'>): number {
  const s = c.subscription;
  if (!s || !LIVE.has(s.status) || s.cancel_at_period_end || !s.unit_amount) return 0;
  const perPeriod = s.unit_amount * s.seats;
  return s.billing_interval === 'year' ? Math.round(perPeriod / 12) : perPeriod;
}

export async function overview(d: Deps, req: Request): Promise<Response> {
  await staff(d, await getUser(req, d.env, d.fetch));
  const customers = await d.db.customers();
  const rows = customers.map((c) => ({ ...c, mrr: mrrOf(c) }));
  const paying = rows.filter((r) => r.subscription && LIVE.has(r.subscription.status));
  return json({
    mrr: rows.reduce((a, r) => a + r.mrr, 0),
    currency: 'thb',
    counts: {
      organisations: rows.length,
      paying: paying.length,
      seats: paying.reduce((a, r) => a + (r.subscription?.seats ?? 0), 0),
      past_due: rows.filter((r) => r.subscription?.status === 'past_due').length,
      cancelling: rows.filter((r) => r.subscription?.cancel_at_period_end && LIVE.has(r.subscription.status)).length,
    },
    customers: rows,
  });
}

export async function demoList(d: Deps, req: Request): Promise<Response> {
  await staff(d, await getUser(req, d.env, d.fetch));
  return json({ requests: await d.db.demoRequests(200) });
}

export async function feedbackList(d: Deps, req: Request): Promise<Response> {
  await staff(d, await getUser(req, d.env, d.fetch));
  return json({ feedback: await d.db.feedback(200) });
}

const DEMO_STATUS = ['new', 'contacted', 'won', 'lost', 'spam'];

export async function demoStatus(d: Deps, req: Request, [id]: string[]): Promise<Response> {
  await staff(d, await getUser(req, d.env, d.fetch));
  const status = str((await readJson(req)).status, 20);
  if (!DEMO_STATUS.includes(status)) throw new HttpError(400, 'invalid_status');
  if (!(await d.db.setDemoStatus(id!, status))) throw new HttpError(404, 'not_found');
  return json({ ok: true });
}

// ------------------------------------------------------------------ coupons (Stripe test mode)

interface PromoCode {
  id: string;
  code: string;
  active: boolean;
  times_redeemed: number;
  max_redemptions: number | null;
  expires_at: number | null;
  coupon: { id: string; percent_off: number | null; amount_off: number | null; currency: string | null; duration: string; duration_in_months: number | null };
}

function testMode(d: Deps) {
  try {
    assertStripeTestMode(d.env);
  } catch {
    throw new HttpError(503, 'payments_unavailable');
  }
}

export async function couponList(d: Deps, req: Request): Promise<Response> {
  await staff(d, await getUser(req, d.env, d.fetch));
  testMode(d);
  const r = await d.stripe.request<{ data: PromoCode[] }>('GET', '/promotion_codes', { limit: 100 });
  return json({ coupons: r.data });
}

/** Creates a coupon and its customer-facing code, e.g. LAUNCH20 = 20% off for 3 months. */
export async function couponCreate(d: Deps, req: Request): Promise<Response> {
  await staff(d, await getUser(req, d.env, d.fetch));
  testMode(d);
  const b = await readJson(req);
  const code = str(b.code, 40).toUpperCase();
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw new HttpError(400, 'invalid_code');
  const duration = b.duration === 'once' || b.duration === 'forever' ? b.duration : 'repeating';
  const percent = b.percent_off !== undefined && b.percent_off !== null && b.percent_off !== '' ? int(b.percent_off, 1, 100) : null;
  const amount = percent === null ? int(b.amount_off, 1, 10_000_000) : null; // satang
  const coupon = await d.stripe.request<{ id: string }>('POST', '/coupons', {
    name: code,
    duration,
    duration_in_months: duration === 'repeating' ? int(b.duration_in_months ?? 3, 1, 36) : undefined,
    percent_off: percent ?? undefined,
    amount_off: amount ?? undefined,
    currency: amount !== null ? 'thb' : undefined,
  });
  const expires = str(b.expires_at, 30);
  const promo = await d.stripe.request<PromoCode>('POST', '/promotion_codes', {
    coupon: coupon.id,
    code,
    max_redemptions: b.max_redemptions ? int(b.max_redemptions, 1, 100_000) : undefined,
    expires_at: expires ? Math.floor(Date.parse(expires) / 1000) || undefined : undefined,
  });
  return json({ coupon: promo }, 201);
}

export async function couponToggle(d: Deps, req: Request, [id]: string[]): Promise<Response> {
  await staff(d, await getUser(req, d.env, d.fetch));
  testMode(d);
  const b = await readJson(req);
  await d.stripe.request('POST', `/promotion_codes/${id}`, { active: b.active === true });
  return json({ ok: true });
}
