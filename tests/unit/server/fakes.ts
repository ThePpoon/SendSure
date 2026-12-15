import type { Deps } from '../../../server/billing';
import type { AuditEntry, Customer, Db, OrgPatch, DemoRequest, DemoRow, Invite, InvoiceRecord, LicenseRow, Org, OrgRules, Role, StatsRow, Subscription } from '../../../server/db';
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
  rules = new Map<string, OrgRules>();
  licenses: LicenseRow[] = [];
  stats = new Map<string, number>();
  batches = new Set<string>();
  staffIds = new Set<string>();
  demoRows: DemoRow[] = [];
  private n = 0;
  private id = () => `00000000-0000-4000-8000-${String(++this.n).padStart(12, '0')}`;

  async insertDemoRequest(r: DemoRequest & { status?: 'spam' }) {
    this.demo.push({ ...r, created_at: new Date(this.clockNow()).toISOString() } as DemoRequest);
  }
  clockNow: () => number = () => Date.now();
  async recentDemoRequests(email: string, sinceIso: string) {
    return (this.demo as Array<DemoRequest & { created_at?: string }>).filter((x) => x.email === email && (x.created_at ?? '') >= sinceIso);
  }
  async createOrg(name: string, locale: 'th' | 'en', owner: { id: string; email: string }) {
    const org: Org = { id: this.id(), name, locale, billing_name: null, billing_address: null, tax_id: null, branch: null, billing_email: null, stripe_customer_id: null, trial_used_at: null };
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
  trialUsers = new Map<string, string>(); // user → org whose trial they used
  async claimTrial(orgId: string, userId: string) {
    const org = this.orgs.get(orgId)!;
    if (org.trial_used_at) return 'org_used' as const;
    if ([...this.trialUsers.keys()].includes(userId)) return 'user_used' as const;
    org.trial_used_at = new Date(this.clockNow()).toISOString();
    this.trialUsers.set(userId, orgId);
    return 'ok' as const;
  }
  async trialsDue(beforeIso: string) {
    return [...this.subs.values()].filter((s) => s.status === 'trialing' && !s.stripe_subscription_id && (s.trial_notice ?? 0) < 3 && !!s.current_period_end && s.current_period_end <= beforeIso);
  }
  async setTrialNotice(orgId: string, n: number) {
    this.subs.get(orgId)!.trial_notice = n;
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
  async getOrgRules(orgId: string) {
    return this.rules.get(orgId) ?? null;
  }
  async saveOrgRules(orgId: string, r: Omit<OrgRules, 'version'>) {
    const version = (this.rules.get(orgId)?.version ?? 0) + 1;
    this.rules.set(orgId, { ...r, version });
    return version;
  }
  async insertLicense(l: { org_id: string; kid: string; expires_at: string; issued_by: string | null }) {
    const row: LicenseRow = { id: this.id(), org_id: l.org_id, kid: l.kid, issued_at: new Date().toISOString(), expires_at: l.expires_at, revoked_at: null };
    this.licenses.push(row);
    return row;
  }
  async getLicense(id: string) {
    return this.licenses.find((l) => l.id === id) ?? null;
  }
  async latestLicense(orgId: string) {
    return this.licenses.filter((l) => l.org_id === orgId && !l.revoked_at).sort((a, b) => b.expires_at.localeCompare(a.expires_at))[0] ?? null;
  }
  async revokeLicenses(orgId: string) {
    for (const l of this.licenses) if (l.org_id === orgId && !l.revoked_at) l.revoked_at = new Date().toISOString();
  }
  async addStats(orgId: string, batch: string, rows: StatsRow[]) {
    const k = `${orgId}|${batch}`;
    if (this.batches.has(k)) return false;
    this.batches.add(k);
    for (const r of rows) this.stats.set(`${orgId}|${r.day}|${r.type}`, (this.stats.get(`${orgId}|${r.day}|${r.type}`) ?? 0) + r.count);
    return true;
  }
  async pruneStats(beforeDay: string) {
    for (const k of [...this.stats.keys()]) if (k.split('|')[1]! < beforeDay) this.stats.delete(k);
  }
  auditLog: Array<AuditEntry & { at: string }> = [];
  async audit(e: AuditEntry) {
    this.auditLog.push({ ...e, at: new Date(this.clockNow()).toISOString() });
  }
  rates = new Map<string, number>();
  async rateHit(key: string, windowSeconds: number, max: number) {
    const k = `${key}|${Math.floor(this.clockNow() / 1000 / windowSeconds)}`;
    const n = (this.rates.get(k) ?? 0) + 1;
    this.rates.set(k, n);
    return n <= max;
  }
  devices = new Map<string, { org: string; last: number; version: number }>();
  async recordDevice(orgId: string, hash: string, version: number) {
    this.devices.set(`${orgId}|${hash}`, { org: orgId, last: this.clockNow(), version });
  }
  async pruneOperational(_r?: string, _a?: string, deviceBefore?: string) {
    this.rates.clear();
    for (const [k, v] of this.devices) if (deviceBefore && v.last < Date.parse(deviceBefore)) this.devices.delete(k);
  }
  async updateOrg(orgId: string, patch: OrgPatch) {
    return Object.assign(this.orgs.get(orgId)!, patch);
  }
  async deleteOrg(orgId: string) {
    this.orgs.delete(orgId);
    this.members = this.members.filter((m) => m.org_id !== orgId);
    this.subs.delete(orgId);
    this.licenses = this.licenses.filter((l) => l.org_id !== orgId);
    this.rules.delete(orgId);
  }
  feedbackRows: Array<{ reason: string; comment: string | null; created_at: string }> = [];
  async insertFeedback(reason: string, comment: string | null) {
    this.feedbackRows.push({ reason, comment, created_at: new Date(this.clockNow()).toISOString() });
  }
  async feedback() {
    return this.feedbackRows;
  }
  async isStaff(userId: string) {
    return this.staffIds.has(userId);
  }
  async customers(): Promise<Customer[]> {
    return [...this.orgs.values()].map((o) => ({ id: o.id, name: o.name, created_at: '2026-12-01T00:00:00Z', members: this.members.filter((m) => m.org_id === o.id).length, subscription: this.subs.get(o.id) ?? null }));
  }
  async demoRequests() {
    return this.demoRows;
  }
  async setDemoStatus(id: string, status: string) {
    const r = this.demoRows.find((x) => x.id === id);
    if (r) r.status = status;
    return !!r;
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
  items: { data: Array<{ id: string; quantity: number; current_period_end: number; price: { unit_amount?: number; currency?: string; recurring: { interval: 'month' | 'year' } } }> };
}

/** A throwaway Ed25519 key for tests only (PKCS#8, base64). Generated once below at import time. */
const testPair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
export const TEST_SIGNING_KEY = Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', testPair.privateKey))).toString('base64');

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
      const name = tokenName(tok);
      if (name === 'tok-unconfirmed') return ok({ id: 'u-unconfirmed', email: 'unconfirmed@example.com', email_confirmed_at: null });
      return name && USERS[name] ? ok({ ...USERS[name], email_confirmed_at: '2026-01-01T00:00:00Z' }) : ok({ msg: 'invalid' }, 401);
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
      if (method === 'POST' && path === '/coupons') return ok({ id: `co_${++seq}` });
      if (method === 'POST' && path === '/promotion_codes') return ok({ id: `promo_${++seq}`, code: body.get('code'), active: true, coupon: { id: body.get('coupon') } });
      if (method === 'GET' && path === '/promotion_codes') return ok({ data: [] });
      if (method === 'POST' && path.startsWith('/promotion_codes/')) return ok({ id: path.split('/')[2] });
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
    CONTACT_FORM_SECRET: 'form-secret',
    STRIPE_SECRET_KEY: 'sk_test_fake',
    STRIPE_WEBHOOK_SECRET: 'whsec_test',
    STRIPE_PRICE_TEAM_MONTHLY: 'price_month',
    STRIPE_PRICE_TEAM_YEARLY: 'price_year',
    RESEND_API_KEY: 're_test',
    SALES_INBOX: 'sales@sendsure.example',
    CRON_SECRET: 'cron-secret',
    LICENSE_SIGNING_KEY: TEST_SIGNING_KEY,
    LICENSE_KEY_ID: 'test1',
    EXTENSION_ORIGINS: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop, chrome-extension://abc',
  };
  const clock = { now };
  const deps: Deps = { db, stripe: new Stripe(env.STRIPE_SECRET_KEY, fetchImpl), env, fetch: fetchImpl, now: () => clock.now };
  db.clockNow = () => clock.now;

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

export const FAKE_NOW = Date.parse('2026-12-14T03:00:00Z');
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

/**
 * Test sign-in tokens look like Supabase's: a JWT whose claims carry the authentication level.
 *   tok-owner         signed in with a second factor (TOTP) 30 s ago: aal2, fresh
 *   tok-owner@stale   aal2, but the second factor was an hour ago (sensitive actions ask again)
 *   tok-owner@aal1    email link or Google only, no second factor
 * `at` is the moment the token was minted (ms), for tests that move the clock.
 */
export function jwtFor(token: string, at = FAKE_NOW): string {
  const [name = '', mode = 'fresh'] = token.split('@');
  if (!name.startsWith('tok-') || name === 'tok-bogus') return token;
  return mintJwt(name, { aal: mode === 'aal1' ? 'aal1' : 'aal2', mfaAt: mode === 'aal1' ? null : mode === 'stale' ? at - 3_600_000 : at - 30_000, now: at });
}

/** A Supabase-shaped access token for a fixture user, with an explicit level and second-factor time (ms). */
export function mintJwt(name: string, o: { aal: 'aal1' | 'aal2'; mfaAt: number | null; now: number }): string {
  const t = Math.floor(o.now / 1000);
  const amr = [{ method: 'otp', timestamp: t - 600 }, ...(o.mfaAt === null ? [] : [{ method: 'totp', timestamp: Math.floor(o.mfaAt / 1000) }])];
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ t: name, sub: USERS[name]?.id, aal: o.aal, amr, exp: t + 3600 })}.sig`;
}
function tokenName(jwt: string): string | null {
  try {
    return (JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString()) as { t?: string }).t ?? null;
  } catch {
    return null;
  }
}

export function req(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string>; at?: number } = {}): Request {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.token) headers.authorization = `Bearer ${jwtFor(opts.token, opts.at)}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  return new Request(`https://sendsure.example${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
}
