import { ADMINS, member } from './access';
import { couponCreate, couponList, couponToggle, demoList, demoStatus, overview } from './admin';
import { getUser } from './auth';
import { changeSeats, handleStripeEvent, portalSession, sendExpiringNotices, setCancelAtPeriodEnd, startCheckout, type Deps } from './billing';
import type { Role } from './db';
import { sendMail, templates } from './email';
import { isEntitled } from './entitlement';
import { assertStripeTestMode } from './env';
import { EMAIL_RE, HttpError, int, json, randomToken, readJson, safeEqual, sha256Hex, str } from './http';
import { MAX_LINKS, MAX_PER_EMAIL_PER_DAY, checkFormToken, formToken, linkCount } from './spam';
import { StripeError, verifyStripeEvent } from './stripe';
import { CORS, extStats, extSync, issueLicence, saveRules } from './team';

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
  ['GET', /^\/api\/contact\/token$/, async (d) => json({ token: await formToken(formSecret(d), d.now()) }, 200, { 'cache-control': 'no-store' })],
  ['POST', /^\/api\/orgs$/, createOrg],
  ['POST', /^\/api\/orgs\/([0-9a-f-]{36})\/invites$/, invite],
  ['POST', /^\/api\/invites\/accept$/, acceptInvite],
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
  if (req.method === 'OPTIONS' && isExt(path)) return new Response(null, { status: 204, headers: CORS });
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
    const extra = isExt(path) ? CORS : {};
    if (e instanceof HttpError) return json({ error: e.code }, e.status, extra);
    if (e instanceof StripeError) {
      console.error(`[api] ${req.method} ${path}: Stripe ${e.status} ${e.type}`);
      return json({ error: 'stripe_error' }, 502, extra);
    }
    // Log the error type and message only: never request bodies.
    console.error(`[api] ${req.method} ${path}: ${(e as Error).message}`);
    return json({ error: 'server_error' }, 500, extra);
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

// ------------------------------------------------------------------ organisations and members

async function createOrg(d: Deps, req: Request): Promise<Response> {
  const user = await getUser(req, d.env, d.fetch);
  const b = await readJson(req);
  const name = str(b.name, 120);
  const locale = b.locale === 'en' ? 'en' : 'th';
  if (!name) throw new HttpError(400, 'name_required');
  const org = await d.db.createOrg(name, locale, user);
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

  const token = randomToken();
  try {
    await d.db.createInvite({ org_id: org.id, email, role, token_hash: await sha256Hex(token), invited_by: user.id });
  } catch (e) {
    if (/23505|duplicate|unique/i.test((e as Error).message)) throw new HttpError(409, 'already_invited');
    throw e;
  }
  const link = `${d.env.SITE_URL}${org.locale === 'en' ? '/en' : ''}/app/#/invite/${token}`;
  await sendMail(d.env, { to: [email], ...templates.invite(org.locale, org.name, user.email, link) }, d.fetch);
  return json({ ok: true }, 201);
}

async function acceptInvite(d: Deps, req: Request): Promise<Response> {
  const user = await getUser(req, d.env, d.fetch);
  const b = await readJson(req);
  const token = str(b.token, 200);
  if (!token) throw new HttpError(400, 'invalid_invite');
  const inv = await d.db.findInviteByTokenHash(await sha256Hex(token));
  if (!inv || inv.revoked_at || inv.accepted_at || Date.parse(inv.expires_at) < d.now()) throw new HttpError(410, 'invite_expired');
  // The invite is for one address: someone else holding the link can't use it.
  if (inv.email.toLowerCase() !== user.email) throw new HttpError(403, 'invite_other_email');
  await d.db.acceptInvite(inv, user);
  return json({ org_id: inv.org_id });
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

async function checkout(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  assertTestMode(d);
  const user = await getUser(req, d.env, d.fetch);
  const org = await member(d, user, orgId!, ADMINS);
  const b = await readJson(req);
  const interval = b.interval === 'year' ? 'year' : 'month';
  const method = b.method === 'promptpay' ? 'promptpay' : 'card';
  return json(await startCheckout(d, org, user, interval, int(b.seats, 1, MAX_SEATS), method));
}

async function seats(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  assertTestMode(d);
  const user = await getUser(req, d.env, d.fetch);
  await member(d, user, orgId!, ADMINS);
  const b = await readJson(req);
  await changeSeats(d, orgId!, int(b.seats, 1, MAX_SEATS));
  return json({ ok: true });
}

async function cancel(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  assertTestMode(d);
  const user = await getUser(req, d.env, d.fetch);
  await member(d, user, orgId!, ['owner']);
  const b = await readJson(req);
  await setCancelAtPeriodEnd(d, orgId!, b.cancel !== false);
  return json({ ok: true });
}

async function portal(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  assertTestMode(d);
  const user = await getUser(req, d.env, d.fetch);
  const org = await member(d, user, orgId!, ADMINS);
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
  return json({ sent: await sendExpiringNotices(d) });
}
