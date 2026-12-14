import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Env } from './env';

/**
 * Everything the API reads or writes, behind one interface: Supabase (service role) in production, an
 * in-memory fake in tests. The service role bypasses row-level security, so every route checks the
 * caller's membership itself before using it.
 */

export type Role = 'owner' | 'admin' | 'member';

export interface Org {
  id: string;
  name: string;
  locale: 'th' | 'en';
  billing_name: string | null;
  billing_address: string | null;
  tax_id: string | null;
  branch: string | null;
  billing_email: string | null;
  stripe_customer_id: string | null;
  trial_used_at?: string | null;
}

export interface AuditEntry {
  org_id: string | null;
  actor_id: string | null;
  action: string;
  target?: string | null;
  meta?: Record<string, string | number | boolean | null>;
}

/** What the console may change about an organisation (never the Stripe link). */
export type OrgPatch = Partial<Pick<Org, 'name' | 'locale' | 'billing_name' | 'billing_address' | 'tax_id' | 'branch' | 'billing_email'>>;

export interface Subscription {
  org_id: string;
  /** null for a card-less trial. */
  stripe_subscription_id: string | null;
  status: string;
  plan: string;
  billing_interval: 'month' | 'year' | null;
  seats: number;
  collection_method: 'charge_automatically' | 'send_invoice' | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  past_due_since: string | null;
  expiring_notice_for: string | null;
  /** Trial reminders sent: 0 none, 1 three days left, 2 last day, 3 ended. */
  trial_notice?: number;
  /** Seat price in the smallest unit, and its currency (for MRR). */
  unit_amount?: number | null;
  currency?: string | null;
}

export interface OrgRules {
  rules: unknown[];
  allow: string[];
  stats_enabled: boolean;
  version: number;
}

export interface LicenseRow {
  id: string;
  org_id: string;
  kid: string;
  issued_at: string;
  expires_at: string;
  revoked_at: string | null;
}

export interface StatsRow {
  day: string;
  type: string;
  count: number;
}

export interface Customer {
  id: string;
  name: string;
  created_at: string;
  members: number;
  subscription: Subscription | null;
}

export interface DemoRow extends DemoRequest {
  id: string;
  status: string;
  created_at: string;
}

export interface Invite {
  id: string;
  org_id: string;
  email: string;
  role: Role;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
}

export interface InvoiceRecord {
  org_id: string;
  stripe_invoice_id: string;
  number: string;
  kind: 'tax_invoice' | 'receipt';
  currency: string;
  subtotal: number;
  tax: number;
  total: number;
  period_start: string | null;
  period_end: string | null;
  paid_at: string;
  seller: Record<string, unknown>;
  buyer: Record<string, unknown>;
  lines: Array<{ description: string; quantity: number; amount: number }>;
  hosted_invoice_url: string | null;
}

export interface DemoRequest {
  topic: string;
  name: string;
  email: string;
  company: string | null;
  company_size: string | null;
  message: string;
}

export interface Db {
  insertDemoRequest(r: DemoRequest & { status?: 'spam' }): Promise<void>;
  /** Requests from this email address since the given time (spam limits). */
  recentDemoRequests(email: string, sinceIso: string): Promise<Array<{ message: string }>>;

  createOrg(name: string, locale: 'th' | 'en', owner: { id: string; email: string }): Promise<Org>;
  getOrg(id: string): Promise<Org | null>;
  getOrgByStripeCustomer(customerId: string): Promise<Org | null>;
  setStripeCustomer(orgId: string, customerId: string): Promise<void>;
  getRole(orgId: string, userId: string): Promise<Role | null>;
  countMembers(orgId: string): Promise<number>;
  /** Emails for billing notices: the billing email if set, else every owner. */
  billingContacts(orgId: string): Promise<string[]>;

  countOpenInvites(orgId: string): Promise<number>;
  createInvite(i: { org_id: string; email: string; role: Role; token_hash: string; invited_by: string }): Promise<Invite>;
  findInviteByTokenHash(hash: string): Promise<Invite | null>;
  /** Adds the member and marks the invite accepted. */
  acceptInvite(invite: Invite, user: { id: string; email: string }): Promise<void>;

  getSubscription(orgId: string): Promise<Subscription | null>;
  upsertSubscription(s: Omit<Subscription, 'expiring_notice_for'> & { expiring_notice_for?: string | null }): Promise<void>;
  subscriptionsEndingBetween(fromIso: string, toIso: string): Promise<Subscription[]>;
  markExpiringNotice(orgId: string, periodEnd: string): Promise<void>;
  /** Marks the organisation's one free trial as used. 'user_used' when the same person already used one for another organisation. */
  claimTrial(orgId: string, userId: string): Promise<'ok' | 'org_used' | 'user_used'>;
  /** Card-less trials ending on or before `beforeIso` that haven't had all their reminders. */
  trialsDue(beforeIso: string): Promise<Subscription[]>;
  setTrialNotice(orgId: string, n: number): Promise<void>;

  hasStripeEvent(id: string): Promise<boolean>;
  recordStripeEvent(id: string, type: string): Promise<void>;

  invoiceExists(stripeInvoiceId: string): Promise<boolean>;
  nextDocNumber(prefix: string, year: number): Promise<string>;
  insertInvoice(inv: InvoiceRecord): Promise<void>;

  getOrgRules(orgId: string): Promise<OrgRules | null>;
  /** Saves and bumps the version. Returns the new version. */
  saveOrgRules(orgId: string, r: Omit<OrgRules, 'version'>, userId: string): Promise<number>;

  insertLicense(l: { org_id: string; kid: string; expires_at: string; issued_by: string | null }): Promise<LicenseRow>;
  getLicense(id: string): Promise<LicenseRow | null>;
  /** Newest licence of the org that is not revoked. */
  latestLicense(orgId: string): Promise<LicenseRow | null>;
  revokeLicenses(orgId: string): Promise<void>;

  /** Adds counts once per (org, batch); false if the batch was already counted. */
  addStats(orgId: string, batch: string, rows: StatsRow[]): Promise<boolean>;
  /** Deletes stats (and upload batch ids) older than the given day: retention, see the privacy policy. */
  pruneStats(beforeDay: string): Promise<void>;

  /** Appends to the audit log: who, what, when. `meta` must hold only ids, counts and versions, never content. */
  audit(e: AuditEntry): Promise<void>;
  /** Counts a hit; false once `key` is over `max` hits in the current `windowSeconds` window. */
  rateHit(key: string, windowSeconds: number, max: number): Promise<boolean>;
  /** Retention: drop rate-limit counters and audit rows older than the given instant. */
  pruneOperational(rateBefore: string, auditBefore: string, deviceBefore: string): Promise<void>;
  /** Notes that one install synced (by an org-specific hash of its random id) and which rules version it now has. */
  recordDevice(orgId: string, deviceHash: string, version: number): Promise<void>;
  updateOrg(orgId: string, patch: OrgPatch): Promise<Org>;
  deleteOrg(orgId: string): Promise<void>;

  insertFeedback(reason: string, comment: string | null): Promise<void>;
  feedback(limit: number): Promise<Array<{ reason: string; comment: string | null; created_at: string }>>;
  isStaff(userId: string): Promise<boolean>;
  customers(): Promise<Customer[]>;
  demoRequests(limit: number): Promise<DemoRow[]>;
  setDemoStatus(id: string, status: string): Promise<boolean>;
}

// ------------------------------------------------------------------ Supabase implementation

export class SupabaseDb implements Db {
  private sb: SupabaseClient;
  constructor(env: Env) {
    this.sb = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  private async one<T>(p: PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>): Promise<T | null> {
    const { data, error } = await p;
    if (error) throw new Error(`db: ${error.code ?? ''} ${error.message}`);
    return data;
  }

  async insertDemoRequest(r: DemoRequest & { status?: 'spam' }) {
    await this.one(this.sb.from('demo_requests').insert(r));
  }

  async recentDemoRequests(email: string, sinceIso: string) {
    return ((await this.one(this.sb.from('demo_requests').select('message').eq('email', email).gte('created_at', sinceIso))) ?? []) as Array<{ message: string }>;
  }

  async createOrg(name: string, locale: 'th' | 'en', owner: { id: string; email: string }) {
    const org = (await this.one(this.sb.from('orgs').insert({ name, locale, created_by: owner.id }).select().single())) as Org;
    await this.one(this.sb.from('org_members').insert({ org_id: org.id, user_id: owner.id, email: owner.email, role: 'owner' }));
    return org;
  }
  async getOrg(id: string) {
    return (await this.one(this.sb.from('orgs').select().eq('id', id).maybeSingle())) as Org | null;
  }
  async getOrgByStripeCustomer(customerId: string) {
    return (await this.one(this.sb.from('orgs').select().eq('stripe_customer_id', customerId).maybeSingle())) as Org | null;
  }
  async setStripeCustomer(orgId: string, customerId: string) {
    await this.one(this.sb.from('orgs').update({ stripe_customer_id: customerId }).eq('id', orgId));
  }
  async getRole(orgId: string, userId: string) {
    const r = (await this.one(this.sb.from('org_members').select('role').eq('org_id', orgId).eq('user_id', userId).maybeSingle())) as { role: Role } | null;
    return r?.role ?? null;
  }
  async countMembers(orgId: string) {
    const { count, error } = await this.sb.from('org_members').select('*', { count: 'exact', head: true }).eq('org_id', orgId);
    if (error) throw new Error(`db: ${error.message}`);
    return count ?? 0;
  }
  async billingContacts(orgId: string) {
    const org = await this.getOrg(orgId);
    if (org?.billing_email) return [org.billing_email];
    const rows = ((await this.one(this.sb.from('org_members').select('email').eq('org_id', orgId).eq('role', 'owner'))) ?? []) as Array<{ email: string }>;
    return rows.map((r) => r.email);
  }

  async countOpenInvites(orgId: string) {
    const { count, error } = await this.sb
      .from('invites')
      .select('*', { count: 'exact', head: true })
      .eq('org_id', orgId)
      .is('accepted_at', null)
      .is('revoked_at', null)
      .gt('expires_at', new Date().toISOString());
    if (error) throw new Error(`db: ${error.message}`);
    return count ?? 0;
  }
  async createInvite(i: { org_id: string; email: string; role: Role; token_hash: string; invited_by: string }) {
    return (await this.one(this.sb.from('invites').insert(i).select().single())) as Invite;
  }
  async findInviteByTokenHash(hash: string) {
    return (await this.one(this.sb.from('invites').select().eq('token_hash', hash).maybeSingle())) as Invite | null;
  }
  async acceptInvite(invite: Invite, user: { id: string; email: string }) {
    await this.one(
      this.sb.from('org_members').upsert({ org_id: invite.org_id, user_id: user.id, email: user.email, role: invite.role }, { onConflict: 'org_id,user_id', ignoreDuplicates: true }),
    );
    await this.one(this.sb.from('invites').update({ accepted_at: new Date().toISOString() }).eq('id', invite.id));
  }

  async getSubscription(orgId: string) {
    return (await this.one(this.sb.from('subscriptions').select().eq('org_id', orgId).maybeSingle())) as Subscription | null;
  }
  async upsertSubscription(s: Omit<Subscription, 'expiring_notice_for'> & { expiring_notice_for?: string | null }) {
    await this.one(this.sb.from('subscriptions').upsert({ ...s, updated_at: new Date().toISOString() }, { onConflict: 'org_id' }));
  }
  async subscriptionsEndingBetween(fromIso: string, toIso: string) {
    return ((await this.one(this.sb.from('subscriptions').select().gte('current_period_end', fromIso).lte('current_period_end', toIso))) ?? []) as Subscription[];
  }
  async markExpiringNotice(orgId: string, periodEnd: string) {
    await this.one(this.sb.from('subscriptions').update({ expiring_notice_for: periodEnd }).eq('org_id', orgId));
  }

  async claimTrial(orgId: string, userId: string) {
    const used = await this.sb.from('orgs').select('id', { count: 'exact', head: true }).eq('created_by', userId).not('trial_used_at', 'is', null);
    if (used.error) throw new Error(`db: ${used.error.message}`);
    if ((used.count ?? 0) > 0) return 'user_used' as const;
    const r = (await this.one(this.sb.from('orgs').update({ trial_used_at: new Date().toISOString() }).eq('id', orgId).is('trial_used_at', null).select('id'))) as unknown[] | null;
    return r?.length ? ('ok' as const) : ('org_used' as const);
  }
  async trialsDue(beforeIso: string) {
    return ((await this.one(
      this.sb.from('subscriptions').select().eq('status', 'trialing').is('stripe_subscription_id', null).lt('trial_notice', 3).lte('current_period_end', beforeIso),
    )) ?? []) as Subscription[];
  }
  async setTrialNotice(orgId: string, n: number) {
    await this.one(this.sb.from('subscriptions').update({ trial_notice: n }).eq('org_id', orgId));
  }

  async hasStripeEvent(id: string) {
    return !!(await this.one(this.sb.from('stripe_events').select('id').eq('id', id).maybeSingle()));
  }
  async recordStripeEvent(id: string, type: string) {
    const { error } = await this.sb.from('stripe_events').insert({ id, type });
    if (error && error.code !== '23505') throw new Error(`db: ${error.message}`);
  }

  async invoiceExists(stripeInvoiceId: string) {
    return !!(await this.one(this.sb.from('invoices').select('id').eq('stripe_invoice_id', stripeInvoiceId).maybeSingle()));
  }
  async nextDocNumber(prefix: string, year: number) {
    return (await this.one(this.sb.rpc('next_doc_number', { p_prefix: prefix, p_year: year }))) as string;
  }
  async insertInvoice(inv: InvoiceRecord) {
    const { error } = await this.sb.from('invoices').insert(inv);
    if (error && error.code !== '23505') throw new Error(`db: ${error.message}`);
  }

  async getOrgRules(orgId: string) {
    return (await this.one(this.sb.from('org_rules').select('rules, allow, stats_enabled, version').eq('org_id', orgId).maybeSingle())) as OrgRules | null;
  }
  async saveOrgRules(orgId: string, r: Omit<OrgRules, 'version'>, userId: string) {
    const prev = await this.getOrgRules(orgId);
    const version = (prev?.version ?? 0) + 1;
    await this.one(this.sb.from('org_rules').upsert({ org_id: orgId, ...r, version, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: 'org_id' }));
    return version;
  }

  async insertLicense(l: { org_id: string; kid: string; expires_at: string; issued_by: string | null }) {
    return (await this.one(this.sb.from('licenses').insert(l).select().single())) as LicenseRow;
  }
  async getLicense(id: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) return null;
    return (await this.one(this.sb.from('licenses').select().eq('id', id).maybeSingle())) as LicenseRow | null;
  }
  async latestLicense(orgId: string) {
    return (await this.one(
      this.sb.from('licenses').select().eq('org_id', orgId).is('revoked_at', null).order('expires_at', { ascending: false }).limit(1).maybeSingle(),
    )) as LicenseRow | null;
  }
  async revokeLicenses(orgId: string) {
    await this.one(this.sb.from('licenses').update({ revoked_at: new Date().toISOString() }).eq('org_id', orgId).is('revoked_at', null));
  }

  async addStats(orgId: string, batch: string, rows: StatsRow[]) {
    return (await this.one(this.sb.rpc('add_stats', { p_org: orgId, p_batch: batch, p_rows: rows }))) as boolean;
  }

  async pruneStats(beforeDay: string) {
    await this.one(this.sb.from('org_stats').delete().lt('day', beforeDay));
    await this.one(this.sb.from('stats_batches').delete().lt('received_at', `${beforeDay}T00:00:00Z`));
  }

  async audit(e: AuditEntry) {
    await this.one(this.sb.rpc('write_audit', { p_org: e.org_id, p_actor: e.actor_id, p_action: e.action, p_target: e.target ?? null, p_meta: e.meta ?? {} }));
  }
  async rateHit(key: string, windowSeconds: number, max: number) {
    return (await this.one(this.sb.rpc('rate_hit', { p_key: key, p_window_seconds: windowSeconds, p_max: max }))) as boolean;
  }
  async recordDevice(orgId: string, deviceHash: string, version: number) {
    await this.one(this.sb.rpc('record_device', { p_org: orgId, p_device: deviceHash, p_version: version }));
  }
  async pruneOperational(rateBefore: string, auditBefore: string, deviceBefore: string) {
    await this.one(this.sb.from('org_devices').delete().lt('last_sync', deviceBefore));
    await this.one(this.sb.from('rate_limits').delete().lt('window_start', rateBefore));
    await this.one(this.sb.from('audit_log').delete().lt('created_at', auditBefore));
  }
  async updateOrg(orgId: string, patch: OrgPatch) {
    return (await this.one(this.sb.from('orgs').update(patch).eq('id', orgId).select().single())) as Org;
  }
  async deleteOrg(orgId: string) {
    await this.one(this.sb.from('orgs').delete().eq('id', orgId));
  }

  async insertFeedback(reason: string, comment: string | null) {
    await this.one(this.sb.from('uninstall_feedback').insert({ reason, comment }));
  }
  async feedback(limit: number) {
    return ((await this.one(this.sb.from('uninstall_feedback').select('reason, comment, created_at').order('created_at', { ascending: false }).limit(limit))) ?? []) as Array<{ reason: string; comment: string | null; created_at: string }>;
  }
  async isStaff(userId: string) {
    return !!(await this.one(this.sb.from('staff').select('user_id').eq('user_id', userId).maybeSingle()));
  }
  async customers() {
    const rows = ((await this.one(this.sb.from('orgs').select('id, name, created_at, subscriptions(*), org_members(count)').order('created_at', { ascending: false }))) ??
      []) as Array<{ id: string; name: string; created_at: string; subscriptions: Subscription | Subscription[] | null; org_members: Array<{ count: number }> }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      created_at: r.created_at,
      members: r.org_members[0]?.count ?? 0,
      subscription: Array.isArray(r.subscriptions) ? (r.subscriptions[0] ?? null) : r.subscriptions,
    }));
  }
  async demoRequests(limit: number) {
    return ((await this.one(this.sb.from('demo_requests').select().order('created_at', { ascending: false }).limit(limit))) ?? []) as DemoRow[];
  }
  async setDemoStatus(id: string, status: string) {
    const r = (await this.one(this.sb.from('demo_requests').update({ status }).eq('id', id).select('id'))) as unknown[] | null;
    return !!r?.length;
  }
}
