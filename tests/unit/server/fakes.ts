import type { Deps } from '../../../server/billing';
import type { Db, DemoRequest, Invite, InvoiceRecord, Org, Role, Subscription } from '../../../server/db';
import type { Env } from '../../../server/env';
import { Stripe } from '../../../server/stripe';

/** In-memory stand-ins for Supabase, Stripe, Supabase Auth and Resend, for testing the API end to end. */

export class FakeDb implements Db {
  orgs = new Map<string, Org>();
  members: Array<{ org_id: string; user_id: string; email: string; role: Role }> = [];
  invites: Array<Invite & { token_hash: string }> = [];
  subs = new Map<string, Subscription>();
  events = new Set<string>();
  invoices: InvoiceRecord[] = [];
  demo: DemoRequest[] = [];
  counters = new Map<string, number>();
  private n = 0;
  private id = () => `00000000-0000-4000-8000-${String(++this.n).padStart(12, '0')}`;

  async insertDemoRequest(r: DemoRequest) {
    this.demo.push(r);
  }
  async createOrg(name: string, locale: 'th' | 'en', owner: { id: string; email: string }) {
    const org: Org = { id: this.id(), name, locale, billing_name: null, billing_address: null, tax_id: null, branch: null, billing_email: null, stripe_customer_id: null };
    this.orgs.set(org.id, org);
    this.members.push({ org_id: org.id, user_id: owner.id, email: owner.email, role: 'owner' });
    return org;
  }
  async getOrg(id: string) {
    return this.orgs.get(id) ?? null;
  }
  async getOrgByStripeCustomer(c: string) {
    return [...this.orgs.values()].find((o) => o.stripe_customer_id === c) ?? null;
  }
  async setStripeCustomer(orgId: string, c: string) {
    this.orgs.get(orgId)!.stripe_customer_id = c;
  }
  async getRole(orgId: string, userId: string) {
    return this.members.find((m) => m.org_id === orgId && m.user_id === userId)?.role ?? null;
  }
  async countMembers(orgId: string) {
    return this.members.filter((m) => m.org_id === orgId).length;
  }
  async billingContacts(orgId: string) {
    const o = this.orgs.get(orgId);
    return o?.billing_email ? [o.billing_email] : this.members.filter((m) => m.org_id === orgId && m.role === 'owner').map((m) => m.email);
  }
  async countOpenInvites(orgId: string) {
    return this.invites.filter((i) => i.org_id === orgId && !i.accepted_at && !i.revoked_at).length;
  }
  async createInvite(i: { org_id: string; email: string; role: Role; token_hash: string; invited_by: string }) {
    if (this.invites.some((x) => x.org_id === i.org_id && x.email === i.email && !x.accepted_at && !x.revoked_at)) throw new Error('db: 23505 duplicate');
    const inv = { ...i, id: this.id(), expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(), accepted_at: null, revoked_at: null };
    this.invites.push(inv);
    return inv;
  }
  async findInviteByTokenHash(h: string) {
    return this.invites.find((i) => i.token_hash === h) ?? null;
  }
  async acceptInvite(invite: Invite, user: { id: string; email: string }) {
    if (!this.members.some((m) => m.org_id === invite.org_id && m.user_id === user.id)) this.members.push({ org_id: invite.org_id, user_id: user.id, email: user.email, role: invite.role });
    this.invites.find((i) => i.id === invite.id)!.accepted_at = new Date().toISOString();
  }
  async getSubscription(orgId: string) {
    return this.subs.get(orgId) ?? null;
  }
  async upsertSubscription(s: Omit<Subscription, 'expiring_notice_for'> & { expiring_notice_for?: string | null }) {
    const prev = this.subs.get(s.org_id);
    this.subs.set(s.org_id, { expiring_notice_for: prev?.expiring_notice_for ?? null, ...s } as Subscription);
  }
  async subscriptionsEndingBetween(from: string, to: string) {
    return [...this.subs.values()].filter((s) => s.current_period_end && s.current_period_end >= from && s.current_period_end <= to);
  }
  async markExpiringNotice(orgId: string, end: string) {
    this.subs.get(orgId)!.expiring_notice_for = end;
  }
  async hasStripeEvent(id: string) {
    return this.events.has(id);
  }
  async recordStripeEvent(id: string) {
    this.events.add(id);
  }
  async invoiceExists(id: string) {
    return this.invoices.some((i) => i.stripe_invoice_id === id);
  }
  async nextDocNumber(prefix: string, year: number) {
    const k = `${prefix}-${year}`;
    const n = (this.counters.get(k) ?? 0) + 1;
    this.counters.set(k, n);
    return `${k}-${String(n).padStart(6, '0')}`;
  }
  async insertInvoice(inv: InvoiceRecord) {
    this.invoices.push(inv);
  }
}

export interface StripeSubState {
  id: string;
  status: string;
  customer: string;
  metadata: Record<string, string>;
  collection_method: 'charge_automatically' | 'send_invoice';
  cancel_at_period_end: boolean;
  latest_invoice?: { status: string; billing_reason: string };
  items: { data: Array<{ id: string; quantity: number; current_period_end: number; price: { recurring: { interval: 'month' | 'year' } } }> };
}

export const USERS: Record<string, { id: string; email: string }> = {
  'tok-owner': { id: 'u-owner', email: 'owner@example.com' },
  'tok-admin': { id: 'u-admin', email: 'admin@example.com' },
  'tok-member': { id: 'u-member', email: 'member@example.com' },
  'tok-new': { id: 'u-new', email: 'new@example.com' },
  'tok-stranger': { id: 'u-stranger', email: 'stranger@example.com' },
};

/** A fake of everything outside: Supabase Auth, Stripe, Resend. Records the calls. */
export function fakeWorld(now = Date.parse('2026-12-14T03:00:00Z')) {
  const db = new FakeDb();
  const stripeCalls: Array<{ method: string; path: string; body: URLSearchParams }> = [];
  const emails: Array<{ to: string[]; subject: string; text: string }> = [];
  const stripeSubs = new Map<string, StripeSubState>();
  let seq = 0;

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const method = init?.method ?? 'GET';
    const ok = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

    if (url.pathname === '/auth/v1/user') {
      const tok = /Bearer (\S+)/.exec(String((init?.headers as Record<string, string>)?.authorization ?? ''))?.[1] ?? '';
      return USERS[tok] ? ok(USERS[tok]) : ok({ msg: 'invalid' }, 401);
    }
    if (url.hostname === 'api.resend.com') {
      const b = JSON.parse(String(init?.body)) as { to: string[]; subject: string; text: string };
      emails.push(b);
      return ok({ id: `email_${++seq}` });
    }
    if (url.hostname === 'api.stripe.com') {
      const path = url.pathname.replace('/v1', '');
      const body = new URLSearchParams(method === 'GET' ? url.search : String(init?.body ?? ''));
      stripeCalls.push({ method, path, body });
      if (method === 'POST' && path === '/customers') return ok({ id: 'cus_test1' });
      if (method === 'POST' && path.startsWith('/customers/')) return ok({ id: path.split('/')[2] });
      if (path === '/checkout/sessions') return ok({ id: 'cs_test1', url: 'https://checkout.stripe.com/c/pay/cs_test1' });
      if (path === '/billing_portal/sessions') return ok({ url: 'https://billing.stripe.com/p/session/test' });
      if (method === 'POST' && path === '/subscriptions') {
        const id = `sub_test${++seq}`;
        stripeSubs.set(id, {
          id,
          status: 'active',
          customer: body.get('customer')!,
          metadata: { org_id: body.get('metadata[org_id]')! },
          collection_method: 'send_invoice',
          cancel_at_period_end: false,
          latest_invoice: { status: 'open', billing_reason: 'subscription_create' },
          items: { data: [{ id: 'si_1', quantity: Number(body.get('items[0][quantity]')), current_period_end: now / 1000 + 30 * 86400, price: { recurring: { interval: 'month' } } }] },
        });
        return ok({ id, latest_invoice: 'in_first' });
      }
      if (/^\/invoices\/[^/]+\/finalize$/.test(path)) return ok({ hosted_invoice_url: 'https://invoice.stripe.com/i/test' });
      const m = /^\/subscriptions\/([^/]+)$/.exec(path);
      if (m) {
        const s = stripeSubs.get(m[1]!);
        if (!s) return ok({ error: { type: 'invalid_request_error', message: 'No such subscription' } }, 404);
        if (method === 'POST') {
          if (body.has('items[0][quantity]')) s.items.data[0]!.quantity = Number(body.get('items[0][quantity]'));
          if (body.has('cancel_at_period_end')) s.cancel_at_period_end = body.get('cancel_at_period_end') === 'true';
        }
        return ok(s);
      }
      return ok({ error: { type: 'invalid_request_error', message: `unhandled ${method} ${path}` } }, 400);
    }
    throw new Error(`unexpected fetch ${url.href}`);
  };

  const env: Env = {
    SITE_URL: 'https://sendsure.example',
    SUPABASE_URL: 'https://db.example',
    SUPABASE_ANON_KEY: 'anon',
    SUPABASE_SERVICE_ROLE_KEY: 'service',
    STRIPE_SECRET_KEY: 'sk_test_fake',
    STRIPE_WEBHOOK_SECRET: 'whsec_test',
    STRIPE_PRICE_TEAM_MONTHLY: 'price_month',
    STRIPE_PRICE_TEAM_YEARLY: 'price_year',
    RESEND_API_KEY: 're_test',
    SALES_INBOX: 'sales@sendsure.example',
    CRON_SECRET: 'cron-secret',
  };
  const clock = { now };
  const deps: Deps = { db, stripe: new Stripe(env.STRIPE_SECRET_KEY, fetchImpl), env, fetch: fetchImpl, now: () => clock.now };

  /** Adds a Stripe subscription in a given state (as if created through Checkout). */
  function addStripeSub(orgId: string, over: Partial<StripeSubState> = {}, quantity = 5): StripeSubState {
    const id = `sub_test${++seq}`;
    const s: StripeSubState = {
      id,
      status: 'active',
      customer: 'cus_test1',
      metadata: { org_id: orgId },
      collection_method: 'charge_automatically',
      cancel_at_period_end: false,
      items: { data: [{ id: 'si_1', quantity, current_period_end: now / 1000 + 30 * 86400, price: { recurring: { interval: 'month' } } }] },
      ...over,
    };
    stripeSubs.set(id, s);
    return s;
  }

  return { db, deps, env, emails, stripeCalls, stripeSubs, addStripeSub, clock };
}

export function req(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}): Request {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  return new Request(`https://sendsure.example${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
}
