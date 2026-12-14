import { ADMINS, limit, member } from './access';
import { feedbackList, couponCreate, couponList, couponToggle, demoList, demoStatus, overview } from './admin';
import { getUser, requireFresh } from './auth';
import { changeSeats, handleStripeEvent, portalSession, sendExpiringNotices, setCancelAtPeriodEnd, startCheckout, type Deps } from './billing';
import type { OrgPatch, Role } from './db';
import { sendMail, templates } from './email';
import { isEntitled } from './entitlement';
import { assertStripeTestMode } from './env';
import { EMAIL_RE, HttpError, int, json, randomToken, readJson, safeEqual, secured, sha256Hex, str } from './http';
import { MAX_LINKS, MAX_PER_EMAIL_PER_DAY, checkFormToken, formToken, linkCount } from './spam';
import { StripeError, verifyStripeEvent } from './stripe';
import { sendTrialNotices, startTrial } from './trial';
import { corsHeaders, extStats, extSync, issueLicence, saveRules } from './team';

/**
 * The SendSure API, one fetch handler for every route under /api/. Runs as a Cloudflare Pages Function
 * (functions/api/[[path]].ts) and in the local dev server (scripts/api-dev.ts).
 *
 * The console reads its own data straight from Supabase with the user's session, limited by row-level
 * security. Everything that touches money, seats or membership comes through here.
 *
 * Hard rule: no route accepts or stores what users type into AI sites, their files or what SendSure
 * detects. The only free text stored is the contact form a visitor sends to us.
 */

const MAX_SEATS = 1000;
const TOPICS = ['demo', 'team', 'enterprise', 'support', 'other'];

type Handler = (d: Deps, req: Request, params: string[]) => Promise<Response>;

const routes: Array<[string, RegExp, Handler]> = [
  ['GET', /^\/api\/health$/, async () => json({ ok: true })],
  ['POST', /^\/api\/contact$/, contact],
  ['POST', /^\/api\/feedback$/, feedback],
  ['GET', /^\/api\/admin\/feedback$/, feedbackList],
  ['GET', /^\/api\/contact\/token$/, async (d) => json({ token: await formToken(formSecret(d), d.now()) }, 200, { 'cache-control': 'no-store' })],
  ['POST', /^\/api\/orgs$/, createOrg],
  ['PATCH', /^\/api\/orgs\/([0-9a-f-]{36})$/, updateOrg],
  ['DELETE', /^\/api\/orgs\/([0-9a-f-]{36})$/, deleteOrg],
  ['POST', /^\/api\/orgs\/([0-9a-f-]{36})\/invites$/, invite],
  ['POST', /^\/api\/invites\/accept$/, acceptInvite],
  ['POST', /^\/api\/orgs\/([0-9a-f-]{36})\/trial$/, trial],
  ['POST', /^\/api\/orgs\/([0-9a-f-]{36})\/billing\/checkout$/, checkout],
  ['POST', /^\/api\/orgs\/([0-9a-f-]{36})\/billing\/seats$/, seats],
  ['POST', /^\/api\/orgs\/([0-9a-f-]{36})\/billing\/cancel$/, cancel],
  ['POST', /^\/api\/orgs\/([0-9a-f-]{36})\/billing\/portal$/, portal],
  ['POST', /^\/api\/stripe\/webhook$/, stripeWebhook],
  ['POST', /^\/api\/cron\/daily$/, cronExpiring],
  ['POST', /^\/api\/cron\/expiring$/, cronExpiring], // old name, kept
  // Team (Phase 3)
  ['PUT', /^\/api\/orgs\/([0-9a-f-]{36})\/rules$/, saveRules],
  ['POST', /^\/api\/orgs\/([0-9a-f-]{36})\/license$/, issueLicence],
  ['POST', /^\/api\/ext\/sync$/, extSync],
  ['POST', /^\/api\/ext\/stats$/, extStats],
  // Back office (staff)
  ['GET', /^\/api\/admin\/overview$/, overview],
  ['GET', /^\/api\/admin\/demo$/, demoList],
  ['POST', /^\/api\/admin\/demo\/([0-9a-f-]{36})$/, demoStatus],
  ['GET', /^\/api\/admin\/coupons$/, couponList],
  ['POST', /^\/api\/admin\/coupons$/, couponCreate],
  ['POST', /^\/api\/admin\/coupons\/(promo_[A-Za-z0-9]+)$/, couponToggle],
];

/** Calls from the extension (chrome-extension:// origins): CORS, no cookies, and readable errors. */
const isExt = (path: string) => path.startsWith('/api/ext/');

export async function handle(req: Request, d: Deps): Promise<Response> {
  const path = new URL(req.url).pathname.replace(/\/+$/, '');
  const res = await route(req, d, path);
  // CORS only for the extension's calls, and only for the extension's own origin (EXTENSION_ORIGINS).
  if (isExt(path)) {
    for (const [k, v] of Object.entries(corsHeaders(req, d.env))) res.headers.set(k, v);
  }
  return secured(res);
}

async function route(req: Request, d: Deps, path: string): Promise<Response> {
  if (req.method === 'OPTIONS' && isExt(path)) return new Response(null, { status: corsHeaders(req, d.env)['access-control-allow-origin'] ? 204 : 403 });
  try {
    const matches = routes.filter(([, re]) => re.test(path));
    if (!matches.length) throw new HttpError(404, 'not_found');
    const hit = matches.find(([method]) => method === req.method);
    if (!hit) throw new HttpError(405, 'method_not_allowed');
    const [method, re, fn] = hit;
    // State-changing browser calls must come from our own pages (webhook, cron and the extension excepted).
    if (method !== 'GET' && !path.startsWith('/api/stripe/') && !path.startsWith('/api/cron/') && !isExt(path)) checkOrigin(req, d);
    return await fn(d, req, re.exec(path)!.slice(1));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code }, e.status, e.headers);
    if (e instanceof StripeError) {
      console.error(`[api] ${req.method} ${path}: Stripe ${e.status} ${e.type}`);
      return json({ error: 'stripe_error' }, 502);
    }
    // Log the error type and message only: never request bodies.
    console.error(`[api] ${req.method} ${path}: ${(e as Error).message}`);
    return json({ error: 'server_error' }, 500);
  }
}

function checkOrigin(req: Request, d: Deps) {
  const origin = req.headers.get('origin');
  if (!origin) return; // non-browser clients; auth still applies
  const allowed = new Set([new URL(d.env.SITE_URL).origin, new URL(req.url).origin]);
  if (!allowed.has(origin)) throw new HttpError(403, 'bad_origin');
}


// ------------------------------------------------------------------ website

/** Signs contact-form tokens. Derived from a server secret so there's nothing extra to configure. */
const formSecret = (d: Deps) => d.env.SUPABASE_SERVICE_ROLE_KEY;

async function contact(d: Deps, req: Request): Promise<Response> {
  const b = await readJson(req);
  if (str(b.website)) return json({ ok: true }); // honeypot: pretend success
  const tok = await checkFormToken(formSecret(d), b.token, d.now());
  if (tok === 'invalid') throw new HttpError(400, 'form_expired'); // the form fetches a fresh token and retries
  if (tok === 'too_fast') return json({ ok: true }); // a bot: pretend success
  const r = {
    topic: TOPICS.includes(str(b.topic)) ? str(b.topic) : 'other',
    name: str(b.name, 120),
    email: str(b.email, 200).toLowerCase(),
    company: str(b.company, 160) || null,
    company_size: str(b.size, 20) || null,
    message: str(b.message, 4000),
  };
  if (!r.name || !r.message || !EMAIL_RE.test(r.email)) throw new HttpError(400, 'invalid');
  // Repeats and floods from one address: accepted quietly, not stored again.
  const recent = await d.db.recentDemoRequests(r.email, new Date(d.now() - 86_400_000).toISOString());
  if (recent.length >= MAX_PER_EMAIL_PER_DAY || recent.some((x) => x.message === r.message)) return json({ ok: true });
  // Link-heavy messages are kept for review (status "spam" in the back office) but don't email sales.
  if (linkCount(r.message) > MAX_LINKS) {
    await d.db.insertDemoRequest({ ...r, status: 'spam' });
    return json({ ok: true });
  }
  await d.db.insertDemoRequest(r);
  if (d.env.SALES_INBOX) {
    await sendMail(d.env, { to: [d.env.SALES_INBOX], ...templates.demoNotice(r) }, d.fetch).catch((e: Error) => console.error(`[api] contact email: ${e.message}`));
  }
  return json({ ok: true });
}

const FEEDBACK_REASONS = ['not_needed', 'too_many_prompts', 'broke_a_site', 'slow', 'found_alternative', 'privacy', 'other'];

/**
 * POST /api/feedback: the uninstall page. Anonymous: a fixed reason and an optional short comment, stored with a
 * timestamp only. Same signed-token and honeypot protection as the contact form, plus a global hourly cap (we keep
 * no addresses to limit by).
 */
async function feedback(d: Deps, req: Request): Promise<Response> {
  const b = await readJson(req, 4096);
  if (str(b.website)) return json({ ok: true });
  const tok = await checkFormToken(formSecret(d), b.token, d.now());
  if (tok === 'invalid') throw new HttpError(400, 'form_expired');
  if (tok === 'too_fast') return json({ ok: true });
  const reason = str(b.reason, 40);
  if (!FEEDBACK_REASONS.includes(reason)) throw new HttpError(400, 'invalid');
  const comment = str(b.comment, 500) || null;
  await limit(d, 'feedback:all', 3600, 300);
  await d.db.insertFeedback(reason, comment);
  return json({ ok: true }, 201);
}

// ------------------------------------------------------------------ organisations and members

async function createOrg(d: Deps, req: Request): Promise<Response> {
  const user = await getUser(req, d.env, d.fetch);
  const b = await readJson(req);
  const name = str(b.name, 120);
  const locale = b.locale === 'en' ? 'en' : 'th';
  if (!name) throw new HttpError(400, 'name_required');
  await limit(d, `org-create:${user.id}`, 86_400, 5);
  const org = await d.db.createOrg(name, locale, user);
  await d.db.audit({ org_id: org.id, actor_id: user.id, action: 'org.create', target: org.id });
  const t = templates.welcome(locale, org.name, `${d.env.SITE_URL}${locale === 'en' ? '/en' : ''}/app/`);
  await sendMail(d.env, { to: [user.email], ...t }, d.fetch).catch((e: Error) => console.error(`[api] welcome email: ${e.message}`));
  return json({ org: { id: org.id, name: org.name } }, 201);
}

async function invite(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  const user = await getUser(req, d.env, d.fetch);
  const org = await member(d, user, orgId!, ADMINS);
  const b = await readJson(req);
  const email = str(b.email, 200).toLowerCase();
  const role: Role = b.role === 'admin' ? 'admin' : 'member';
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'invalid_email');

  // Each member and each open invite takes a seat of the Team plan.
  const sub = await d.db.getSubscription(org.id);
  if (!isEntitled(sub, d.now())) throw new HttpError(402, 'plan_required');
  const used = (await d.db.countMembers(org.id)) + (await d.db.countOpenInvites(org.id));
  if (used >= sub!.seats) throw new HttpError(409, 'no_seats_left');

  await limit(d, `invite:${user.id}`, 3600, 30);
  const token = randomToken();
  try {
    await d.db.createInvite({ org_id: org.id, email, role, token_hash: await sha256Hex(token), invited_by: user.id });
  } catch (e) {
    if (/23505|duplicate|unique/i.test((e as Error).message)) throw new HttpError(409, 'already_invited');
    throw e;
  }
  await d.db.audit({ org_id: org.id, actor_id: user.id, action: 'member.invite', target: email, meta: { role } });
  const link = `${d.env.SITE_URL}${org.locale === 'en' ? '/en' : ''}/app/#/invite/${token}`;
  await sendMail(d.env, { to: [email], ...templates.invite(org.locale, org.name, user.email, link) }, d.fetch);
  return json({ ok: true }, 201);
}

async function acceptInvite(d: Deps, req: Request): Promise<Response> {
  const user = await getUser(req, d.env, d.fetch);
  const b = await readJson(req);
  const token = str(b.token, 200);
  if (!token) throw new HttpError(400, 'invalid_invite');
  await limit(d, `invite-accept:${user.id}`, 3600, 20);
  const inv = await d.db.findInviteByTokenHash(await sha256Hex(token));
  if (!inv || inv.revoked_at || inv.accepted_at || Date.parse(inv.expires_at) < d.now()) throw new HttpError(410, 'invite_expired');
  // The invite is for one address: someone else holding the link can't use it.
  if (inv.email.toLowerCase() !== user.email) throw new HttpError(403, 'invite_other_email');
  await d.db.acceptInvite(inv, user);
  await d.db.audit({ org_id: inv.org_id, actor_id: user.id, action: 'member.join', target: user.id, meta: { role: inv.role } });
  return json({ org_id: inv.org_id });
}

const BILLING_FIELDS = ['billing_name', 'billing_address', 'tax_id', 'branch', 'billing_email'] as const;

/**
 * PATCH /api/orgs/:id: the organisation's name, language and buyer details. These used to be written from
 * the browser; now every edit is validated here, changing buyer details needs a fresh second-factor check
 * (they end up on tax invoices), and each change is audited (field names only, never values).
 */
async function updateOrg(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  const user = await getUser(req, d.env, d.fetch);
  await member(d, user, orgId!, ADMINS);
  const b = await readJson(req);
  const patch: OrgPatch = {};
  if ('name' in b) {
    const name = str(b.name, 120);
    if (!name) throw new HttpError(400, 'name_required');
    patch.name = name;
  }
  if ('locale' in b) {
    if (b.locale !== 'th' && b.locale !== 'en') throw new HttpError(400, 'invalid_locale');
    patch.locale = b.locale;
  }
  const opt = (k: (typeof BILLING_FIELDS)[number], max: number): string | null | undefined => {
    if (!(k in b)) return undefined;
    if (b[k] === null || b[k] === '') return null;
    if (typeof b[k] !== 'string') throw new HttpError(400, `invalid_${k}`);
    const v = str(b[k], max + 1);
    if (v.length > max) throw new HttpError(400, `invalid_${k}`);
    return v;
  };
  const billing = { billing_name: opt('billing_name', 200), billing_address: opt('billing_address', 500), tax_id: opt('tax_id', 13), branch: opt('branch', 60), billing_email: opt('billing_email', 200) };
  if (billing.tax_id && !/^[0-9]{13}$/.test(billing.tax_id)) throw new HttpError(400, 'invalid_tax_id');
  if (billing.billing_email && !EMAIL_RE.test(billing.billing_email)) throw new HttpError(400, 'invalid_billing_email');
  for (const k of BILLING_FIELDS) if (billing[k] !== undefined) (patch as Record<string, string | null>)[k] = billing[k]!;
  const fields = Object.keys(patch);
  if (!fields.length) throw new HttpError(400, 'nothing_to_update');
  if (BILLING_FIELDS.some((k) => k in patch)) requireFresh(user, d.now());
  const org = await d.db.updateOrg(orgId!, patch);
  await d.db.audit({ org_id: orgId!, actor_id: user.id, action: 'org.update', target: orgId!, meta: { fields: fields.join(',') } });
  return json({ org });
}

/** Subscription states in which nothing more will be charged. */
const NOT_CHARGING = new Set(['canceled', 'incomplete', 'incomplete_expired', 'unpaid']);

/**
 * DELETE /api/orgs/:id {confirm: <organisation name>}: owners only, with a fresh second-factor check, and only
 * once the subscription is cancelled (we never delete an organisation that is still being charged). Members,
 * rules, licences and stats go with it; issued receipts and tax invoices are kept for 5 years.
 */
async function deleteOrg(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  const user = await getUser(req, d.env, d.fetch);
  const org = await member(d, user, orgId!, ['owner']);
  requireFresh(user, d.now());
  const b = await readJson(req);
  if (str(b.confirm, 200) !== org.name) throw new HttpError(400, 'confirmation_mismatch');
  const sub = await d.db.getSubscription(org.id);
  if (sub && !NOT_CHARGING.has(sub.status)) throw new HttpError(409, 'cancel_subscription_first');
  await d.db.deleteOrg(org.id);
  await d.db.audit({ org_id: null, actor_id: user.id, action: 'org.delete', target: org.id });
  return json({ ok: true });
}

// ------------------------------------------------------------------ billing

function assertTestMode(d: Deps) {
  try {
    assertStripeTestMode(d.env);
  } catch (e) {
    console.error(`[api] ${(e as Error).message}`);
    throw new HttpError(503, 'payments_unavailable');
  }
}

/** POST /api/orgs/:id/trial: 14 days of Team, no card. One per organisation and per person. */
async function trial(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  const user = await getUser(req, d.env, d.fetch);
  const org = await member(d, user, orgId!, ADMINS);
  await limit(d, `trial:${user.id}`, 86_400, 5);
  return json(await startTrial(d, org, user), 201);
}

async function checkout(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  assertTestMode(d);
  const user = await getUser(req, d.env, d.fetch);
  const org = await member(d, user, orgId!, ADMINS);
  const b = await readJson(req);
  const interval = b.interval === 'year' ? 'year' : 'month';
  const method = b.method === 'promptpay' ? 'promptpay' : 'card';
  const seats = int(b.seats, 1, MAX_SEATS);
  await limit(d, `checkout:${user.id}`, 3600, 10);
  const r = await startCheckout(d, org, user, interval, seats, method);
  await d.db.audit({ org_id: org.id, actor_id: user.id, action: 'billing.checkout', meta: { interval, seats, method } });
  return json(r);
}

async function seats(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  assertTestMode(d);
  const user = await getUser(req, d.env, d.fetch);
  await member(d, user, orgId!, ADMINS);
  const b = await readJson(req);
  const n = int(b.seats, 1, MAX_SEATS);
  await limit(d, `billing:${user.id}`, 3600, 30);
  await changeSeats(d, orgId!, n);
  await d.db.audit({ org_id: orgId!, actor_id: user.id, action: 'billing.seats', meta: { seats: n } });
  return json({ ok: true });
}

async function cancel(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  assertTestMode(d);
  const user = await getUser(req, d.env, d.fetch);
  await member(d, user, orgId!, ['owner']);
  const b = await readJson(req);
  await limit(d, `billing:${user.id}`, 3600, 30);
  await setCancelAtPeriodEnd(d, orgId!, b.cancel !== false);
  await d.db.audit({ org_id: orgId!, actor_id: user.id, action: 'billing.cancel', meta: { cancel: b.cancel !== false } });
  return json({ ok: true });
}

async function portal(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  assertTestMode(d);
  const user = await getUser(req, d.env, d.fetch);
  const org = await member(d, user, orgId!, ADMINS);
  requireFresh(user, d.now()); // the portal is where card and billing details change
  await limit(d, `billing:${user.id}`, 3600, 30);
  await d.db.audit({ org_id: org.id, actor_id: user.id, action: 'billing.portal' });
  return json(await portalSession(d, org));
}

/** Stripe → us. The signature over the exact raw body is checked before anything is parsed or used. */
async function stripeWebhook(d: Deps, req: Request): Promise<Response> {
  const raw = await req.text();
  let event;
  try {
    event = await verifyStripeEvent(raw, req.headers.get('stripe-signature'), d.env.STRIPE_WEBHOOK_SECRET, Math.floor(d.now() / 1000));
  } catch (e) {
    console.warn(`[api] webhook rejected: ${(e as Error).message}`);
    throw new HttpError(400, 'bad_signature');
  }
  if ((event as { livemode?: boolean }).livemode && d.env.ALLOW_LIVE_PAYMENTS !== 'true') throw new HttpError(400, 'live_event_refused');
  const result = await handleStripeEvent(d, event);
  return json({ received: true, result });
}

async function cronExpiring(d: Deps, req: Request): Promise<Response> {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? '';
  if (!d.env.CRON_SECRET || !safeEqual(token, d.env.CRON_SECRET)) throw new HttpError(401, 'unauthorized');
  // Retention: organisation stats are kept 13 months (privacy policy).
  const cutoff = new Date(d.now());
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 13);
  await d.db.pruneStats(cutoff.toISOString().slice(0, 10));
  // Retention: rate-limit counters 2 days, audit log 24 months (privacy policy).
  const audit = new Date(d.now());
  audit.setUTCMonth(audit.getUTCMonth() - 24);
  await d.db.pruneOperational(new Date(d.now() - 2 * 86_400_000).toISOString(), audit.toISOString(), new Date(d.now() - 90 * 86_400_000).toISOString());
  return json({ sent: await sendExpiringNotices(d), trial: await sendTrialNotices(d) });
}
