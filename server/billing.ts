import { SITE } from '../site/config';
import type { Db, Org, Subscription } from './db';
import { graceEndsAt, isCardlessTrial, isEntitled } from './entitlement';
import { money, sendMail, templates } from './email';
import type { Env } from './env';
import { HttpError } from './http';
import type { Stripe, StripeEvent } from './stripe';

/**
 * Team subscriptions on Stripe.
 *   card       Stripe Checkout, renews automatically (charge_automatically), Stripe retries failures
 *   promptpay  a subscription billed by invoice (send_invoice, due in 7 days) paid by PromptPay QR on
 *              Stripe's hosted invoice page; PromptPay can't be charged automatically
 * Seats are the subscription quantity. Adding seats is charged pro rata at once; removing seats changes
 * the next renewal (no refund for the current period), matching the refund policy.
 */

export interface Deps {
  db: Db;
  stripe: Stripe;
  env: Env;
  fetch: typeof fetch;
  now: () => number;
}

export type Interval = 'month' | 'year';
export type Method = 'card' | 'promptpay';

const priceFor = (env: Env, interval: Interval) => (interval === 'year' ? env.STRIPE_PRICE_TEAM_YEARLY : env.STRIPE_PRICE_TEAM_MONTHLY);
const consoleUrl = (env: Env, hash = '') => `${env.SITE_URL}/app/${hash ? `#${hash}` : ''}`;

/** Create or refresh the Stripe customer from the organisation's buyer details. */
async function ensureCustomer(d: Deps, org: Org, fallbackEmail: string): Promise<string> {
  const params = {
    name: org.billing_name ?? org.name,
    email: org.billing_email ?? fallbackEmail,
    address: { line1: org.billing_address ?? undefined, country: 'TH' },
    preferred_locales: [org.locale],
    metadata: { org_id: org.id, tax_id: org.tax_id ?? '', branch: org.branch ?? '' },
  };
  if (org.stripe_customer_id) {
    await d.stripe.request('POST', `/customers/${org.stripe_customer_id}`, params);
    return org.stripe_customer_id;
  }
  const c = await d.stripe.request<{ id: string }>('POST', '/customers', params, `customer-${org.id}`);
  await d.db.setStripeCustomer(org.id, c.id);
  return c.id;
}

export async function startCheckout(d: Deps, org: Org, user: { email: string }, interval: Interval, seats: number, method: Method): Promise<{ url: string }> {
  const sub = await d.db.getSubscription(org.id);
  // A card-less trial can be upgraded to a paid plan; anything else that's live can't be bought twice.
  if (sub && isEntitled(sub, d.now()) && !isCardlessTrial(sub)) throw new HttpError(409, 'already_subscribed');
  if (!org.billing_name || !org.billing_address) throw new HttpError(400, 'billing_details_required');
  const members = await d.db.countMembers(org.id);
  if (seats < members) throw new HttpError(400, 'seats_below_members');

  const customer = await ensureCustomer(d, org, user.email);
  const taxRates = d.env.STRIPE_TAX_RATE_ID ? [d.env.STRIPE_TAX_RATE_ID] : undefined;
  const meta = { org_id: org.id };

  if (method === 'card') {
    const s = await d.stripe.request<{ url: string }>('POST', '/checkout/sessions', {
      mode: 'subscription',
      customer,
      client_reference_id: org.id,
      line_items: [{ price: priceFor(d.env, interval), quantity: seats }],
      payment_method_types: ['card'],
      allow_promotion_codes: true,
      locale: org.locale,
      metadata: meta,
      subscription_data: { metadata: meta, default_tax_rates: taxRates },
      success_url: consoleUrl(d.env, '/billing?checkout=success'),
      cancel_url: consoleUrl(d.env, '/billing?checkout=cancelled'),
    });
    return { url: s.url };
  }

  // PromptPay: invoice-billed subscription; finalize the first invoice so it can be paid right away.
  const created = await d.stripe.request<{ latest_invoice: string }>('POST', '/subscriptions', {
    customer,
    items: [{ price: priceFor(d.env, interval), quantity: seats }],
    collection_method: 'send_invoice',
    days_until_due: 7,
    payment_settings: { payment_method_types: ['promptpay'] },
    default_tax_rates: taxRates,
    metadata: meta,
  });
  const inv = await d.stripe.request<{ hosted_invoice_url: string }>('POST', `/invoices/${created.latest_invoice}/finalize`);
  return { url: inv.hosted_invoice_url };
}

async function requireSub(d: Deps, orgId: string): Promise<Subscription & { stripe_subscription_id: string }> {
  const sub = await d.db.getSubscription(orgId);
  if (!sub || sub.status === 'canceled') throw new HttpError(409, 'no_subscription');
  if (!sub.stripe_subscription_id) throw new HttpError(409, 'trial_no_billing'); // a card-less trial has nothing to change in Stripe
  return sub as Subscription & { stripe_subscription_id: string };
}

export async function changeSeats(d: Deps, orgId: string, seats: number): Promise<void> {
  const sub = await requireSub(d, orgId);
  const used = (await d.db.countMembers(orgId)) + (await d.db.countOpenInvites(orgId));
  if (seats < used) throw new HttpError(400, 'seats_below_members');
  if (seats === sub.seats) return;
  const s = await d.stripe.request<{ items: { data: Array<{ id: string }> } }>('GET', `/subscriptions/${sub.stripe_subscription_id}`);
  const item = s.items.data[0];
  if (!item) throw new HttpError(409, 'no_subscription');
  await d.stripe.request('POST', `/subscriptions/${sub.stripe_subscription_id}`, {
    items: [{ id: item.id, quantity: seats }],
    // More seats: charge the rest of this period now. Fewer: no credit; the next renewal is smaller.
    proration_behavior: seats > sub.seats ? 'always_invoice' : 'none',
  });
  await syncSubscription(d, sub.stripe_subscription_id, orgId);
}

export async function setCancelAtPeriodEnd(d: Deps, orgId: string, cancel: boolean): Promise<void> {
  const sub = await requireSub(d, orgId);
  await d.stripe.request('POST', `/subscriptions/${sub.stripe_subscription_id}`, { cancel_at_period_end: cancel });
  await syncSubscription(d, sub.stripe_subscription_id, orgId);
}

export async function portalSession(d: Deps, org: Org): Promise<{ url: string }> {
  if (!org.stripe_customer_id) throw new HttpError(409, 'no_customer');
  const s = await d.stripe.request<{ url: string }>('POST', '/billing_portal/sessions', { customer: org.stripe_customer_id, return_url: consoleUrl(d.env, '/billing') });
  return { url: s.url };
}

// ------------------------------------------------------------------ webhook

interface StripeSub {
  id: string;
  status: string;
  customer: string;
  metadata?: Record<string, string>;
  collection_method?: 'charge_automatically' | 'send_invoice';
  cancel_at_period_end?: boolean;
  current_period_end?: number; // API versions before 2025-03-31
  latest_invoice?: { status?: string; billing_reason?: string } | string | null;
  items: { data: Array<{ quantity?: number; current_period_end?: number; price?: { unit_amount?: number | null; currency?: string; recurring?: { interval?: 'month' | 'year' } } }> };
}

const iso = (sec?: number | null) => (sec ? new Date(sec * 1000).toISOString() : null);

async function orgIdFor(d: Deps, metaOrg: string | undefined, customer: string | undefined): Promise<string | null> {
  if (metaOrg) return metaOrg;
  if (customer) return (await d.db.getOrgByStripeCustomer(customer))?.id ?? null;
  return null;
}

/** Re-reads the subscription from Stripe (the source of truth, so event order doesn't matter) and stores it. */
export async function syncSubscription(d: Deps, subscriptionId: string, knownOrg?: string): Promise<Subscription | null> {
  const s = await d.stripe.request<StripeSub>('GET', `/subscriptions/${subscriptionId}`, { expand: ['latest_invoice'] });
  const orgId = knownOrg ?? (await orgIdFor(d, s.metadata?.org_id, s.customer));
  if (!orgId) return null;
  const prev = await d.db.getSubscription(orgId);
  // Another (older) subscription of the same org finishing must not overwrite the current one.
  if (prev && prev.stripe_subscription_id && prev.stripe_subscription_id !== s.id && isEntitled(prev, d.now()) && s.status === 'canceled') return prev;
  const item = s.items.data[0];
  // Invoice-billed (PromptPay) subscriptions are "active" in Stripe from the moment they're created. Until
  // the first invoice is paid we keep them "incomplete", so Team features start only once paid.
  const first = typeof s.latest_invoice === 'object' ? s.latest_invoice : null;
  const unpaidStart = s.collection_method === 'send_invoice' && s.status === 'active' && first?.billing_reason === 'subscription_create' && first.status !== 'paid';
  const row: Omit<Subscription, 'expiring_notice_for'> = {
    org_id: orgId,
    stripe_subscription_id: s.id,
    status: unpaidStart ? 'incomplete' : s.status,
    plan: 'team',
    billing_interval: item?.price?.recurring?.interval ?? null,
    seats: Math.max(1, item?.quantity ?? 1),
    collection_method: s.collection_method ?? null,
    current_period_end: iso(item?.current_period_end ?? s.current_period_end),
    cancel_at_period_end: !!s.cancel_at_period_end,
    past_due_since: s.status === 'past_due' ? (prev?.past_due_since ?? new Date(d.now()).toISOString()) : null,
    unit_amount: item?.price?.unit_amount ?? null,
    currency: item?.price?.currency ?? null,
  };
  await d.db.upsertSubscription(row);
  if (!prev || prev.status !== row.status || prev.seats !== row.seats || prev.cancel_at_period_end !== row.cancel_at_period_end) {
    await d.db.audit({ org_id: orgId, actor_id: null, action: 'plan.change', meta: { from: prev?.status ?? 'none', to: row.status, seats: row.seats, cancel_at_period_end: row.cancel_at_period_end } });
  }
  return { ...row, expiring_notice_for: prev?.expiring_notice_for ?? null };
}

interface StripeInvoice {
  id: string;
  customer: string;
  currency: string;
  subtotal: number;
  total: number;
  amount_paid?: number;
  tax?: number | null;
  total_taxes?: Array<{ amount: number }>;
  hosted_invoice_url?: string | null;
  subscription?: string | null; // before 2025-03-31
  parent?: { subscription_details?: { subscription?: string; metadata?: Record<string, string> } } | null;
  status_transitions?: { paid_at?: number | null };
  period_start?: number;
  period_end?: number;
  lines?: { data: Array<{ description?: string | null; quantity?: number | null; amount: number; period?: { start: number; end: number } }> };
}

const invoiceSubId = (inv: StripeInvoice) => inv.subscription ?? inv.parent?.subscription_details?.subscription ?? null;

/** Year of the payment in Thailand's time zone, for document numbering. */
const bangkokYear = (ms: number) => new Date(ms + 7 * 3_600_000).getUTCFullYear();

async function recordPaidInvoice(d: Deps, inv: StripeInvoice): Promise<void> {
  const subId = invoiceSubId(inv);
  const orgId = await orgIdFor(d, inv.parent?.subscription_details?.metadata?.org_id, inv.customer);
  if (subId) await syncSubscription(d, subId, orgId ?? undefined);
  if (!orgId || inv.total <= 0 || (await d.db.invoiceExists(inv.id))) return;
  const org = await d.db.getOrg(orgId);
  if (!org) return;

  const vat = SITE.seller.vatRegistered;
  const kind = vat ? 'tax_invoice' : 'receipt';
  const paidMs = (inv.status_transitions?.paid_at ?? Math.floor(d.now() / 1000)) * 1000;
  const number = await d.db.nextDocNumber(vat ? 'TX' : 'RC', bangkokYear(paidMs));
  const lines = (inv.lines?.data ?? []).map((l) => ({ description: l.description ?? 'SendSure Team', quantity: l.quantity ?? 1, amount: l.amount }));
  const period = inv.lines?.data[0]?.period;
  await d.db.insertInvoice({
    org_id: org.id,
    stripe_invoice_id: inv.id,
    number,
    kind,
    currency: inv.currency,
    subtotal: inv.subtotal,
    tax: inv.tax ?? (inv.total_taxes ?? []).reduce((a, t) => a + t.amount, 0),
    total: inv.amount_paid ?? inv.total,
    period_start: iso(period?.start ?? inv.period_start),
    period_end: iso(period?.end ?? inv.period_end),
    paid_at: new Date(paidMs).toISOString(),
    seller: { ...SITE.seller },
    buyer: { name: org.billing_name ?? org.name, address: org.billing_address, tax_id: org.tax_id, branch: org.branch, email: org.billing_email },
    lines,
    hosted_invoice_url: inv.hosted_invoice_url ?? null,
  });
  const t = templates.receipt(org.locale, org.name, number, money(inv.amount_paid ?? inv.total, inv.currency), kind, consoleUrl(d.env, `/invoice/${number}`));
  await sendMail(d.env, { to: await d.db.billingContacts(org.id), ...t }, d.fetch);
}

async function paymentFailed(d: Deps, inv: StripeInvoice): Promise<void> {
  const subId = invoiceSubId(inv);
  if (!subId) return;
  const sub = await syncSubscription(d, subId);
  if (!sub) return;
  const org = await d.db.getOrg(sub.org_id);
  if (!org) return;
  const grace = graceEndsAt(sub) ?? new Date(d.now() + 14 * 86_400_000);
  const t = templates.paymentFailed(org.locale, org.name, money(inv.total, inv.currency), inv.hosted_invoice_url ?? null, grace);
  await sendMail(d.env, { to: await d.db.billingContacts(org.id), ...t }, d.fetch);
}

/** Handles one verified event. Idempotent: an event already processed is skipped. */
export async function handleStripeEvent(d: Deps, event: StripeEvent): Promise<'processed' | 'duplicate' | 'ignored'> {
  if (await d.db.hasStripeEvent(event.id)) return 'duplicate';
  const o = event.data.object as Record<string, unknown>;
  let handled = true;
  switch (event.type) {
    case 'checkout.session.completed': {
      const sid = o.subscription as string | undefined;
      if (sid) await syncSubscription(d, sid, (o.metadata as Record<string, string> | undefined)?.org_id ?? (o.client_reference_id as string | undefined));
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed':
      await syncSubscription(d, o.id as string);
      break;
    case 'invoice.paid':
      await recordPaidInvoice(d, o as unknown as StripeInvoice);
      break;
    case 'invoice.payment_failed':
      await paymentFailed(d, o as unknown as StripeInvoice);
      break;
    default:
      handled = false;
  }
  await d.db.recordStripeEvent(event.id, event.type);
  return handled ? 'processed' : 'ignored';
}

// ------------------------------------------------------------------ scheduled: "expiring soon"

/**
 * Emails organisations whose plan ends within 7 days (cancelled at period end), or whose PromptPay renewal
 * is coming (invoice billing). Once per period. Run daily by an external scheduler (see README).
 */
export async function sendExpiringNotices(d: Deps): Promise<number> {
  const now = d.now();
  const subs = await d.db.subscriptionsEndingBetween(new Date(now).toISOString(), new Date(now + 7 * 86_400_000).toISOString());
  let sent = 0;
  for (const s of subs) {
    if (!s.current_period_end || s.expiring_notice_for === s.current_period_end || !isEntitled(s, now)) continue;
    const reason = s.cancel_at_period_end ? 'cancelled' : s.collection_method === 'send_invoice' ? 'invoice' : null;
    if (!reason) continue; // card renewals need no warning
    const org = await d.db.getOrg(s.org_id);
    if (!org) continue;
    const t = templates.expiringSoon(org.locale, org.name, s.current_period_end, reason, consoleUrl(d.env, '/billing'));
    await sendMail(d.env, { to: await d.db.billingContacts(org.id), ...t }, d.fetch);
    await d.db.markExpiringNotice(org.id, s.current_period_end);
    sent++;
  }
  return sent;
}
