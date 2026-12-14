import { ENTITY_TYPES } from '../src/core/types';
import { parseOrg, termError } from '../src/org/rules';
import { ADMINS, limit, member } from './access';
import { getUser, requireFresh } from './auth';
import type { Deps } from './billing';
import type { StatsRow } from './db';
import { isEntitled } from './entitlement';
import { HttpError, json, readJson, sha256Hex, str } from './http';
import { checkLicence, licenceExpiry, signer, signRow } from './license';

/**
 * Team features: organisation rules managed in the console, licences, and the two calls the extension
 * makes (sync rules, send opt-in stats).
 *
 * The extension's calls carry only a licence key (and, for stats, day/type/count). They are CORS requests
 * from chrome-extension:// origins, so they allow any origin and use no cookies.
 */

const MAX_RULES = 200;
const MAX_TERMS = 1000;
const MAX_ALLOW = 1000;
const DAY = 86_400_000;

// ------------------------------------------------------------------ console: rules

interface Problem {
  rule: number;
  term?: string;
  message: string;
}

/**
 * Validates with the extension's own rule code (src/org/rules.ts), so what the console accepts is exactly
 * what every member's extension will compile.
 */
export function validateRules(raw: unknown): { rules: ReturnType<typeof parseOrg>['rules']; allow: string[]; problems: Problem[] } {
  const o = (raw ?? {}) as { rules?: unknown; allow?: unknown };
  const cfg = parseOrg({ rules: o.rules, allow: o.allow }, true);
  const problems: Problem[] = [];
  if (cfg.rules.length > MAX_RULES) problems.push({ rule: -1, message: `at most ${MAX_RULES} rules` });
  if (cfg.allow.length > MAX_ALLOW) problems.push({ rule: -1, message: `at most ${MAX_ALLOW} allow-list values` });
  const ids = new Set<string>();
  cfg.rules.forEach((r, i) => {
    if (ids.has(r.id)) r.id = `${r.id}-${i}`;
    ids.add(r.id);
    if (!r.terms.length) problems.push({ rule: i, message: 'ไม่มีคำหรือรูปแบบ / no terms' });
    if (r.terms.length > MAX_TERMS) problems.push({ rule: i, message: `at most ${MAX_TERMS} terms per rule` });
    for (const term of r.terms) {
      const err = termError(r.kind, term);
      if (err) problems.push({ rule: i, term, message: err });
    }
  });
  return { rules: cfg.rules, allow: cfg.allow, problems };
}

export async function saveRules(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  const user = await getUser(req, d.env, d.fetch);
  await member(d, user, orgId!, ADMINS);
  await limit(d, `rules:${user.id}`, 3600, 60);
  // Managing rules centrally is the Team feature; reading them stays possible after a plan ends.
  if (!isEntitled(await d.db.getSubscription(orgId!), d.now())) throw new HttpError(402, 'plan_required');
  const b = await readJson(req, 256 * 1024);
  const { rules, allow, problems } = validateRules(b);
  if (problems.length) return json({ error: 'invalid_rules', problems }, 400);
  const prev = await d.db.getOrgRules(orgId!);
  const stats = typeof b.stats_enabled === 'boolean' ? b.stats_enabled : (prev?.stats_enabled ?? false);
  const version = await d.db.saveOrgRules(orgId!, { rules, allow, stats_enabled: stats }, user.id);
  await d.db.audit({ org_id: orgId!, actor_id: user.id, action: 'rules.save', target: String(version), meta: { rules: rules.length, allow: allow.length, stats: stats } });
  return json({ ok: true, version, rules, allow, stats_enabled: stats });
}

// ------------------------------------------------------------------ console: licences

/** Issues (or re-issues) the organisation's licence key. `rotate` revokes every earlier key first. */
export async function issueLicence(d: Deps, req: Request, [orgId]: string[]): Promise<Response> {
  const user = await getUser(req, d.env, d.fetch);
  const org = await member(d, user, orgId!, ADMINS);
  const sub = await d.db.getSubscription(org.id);
  if (!isEntitled(sub, d.now())) throw new HttpError(402, 'plan_required');
  const b = await readJson(req);
  await limit(d, `licence:${user.id}`, 3600, 20);
  if (b.revoke === true) {
    // Revoke without issuing a new key: every device stops syncing; keys still verify offline until they expire.
    await d.db.revokeLicenses(org.id);
    await d.db.audit({ org_id: org.id, actor_id: user.id, action: 'licence.revoke' });
    return json({ revoked: true });
  }
  // Showing a key needs a second-factor check from the last few minutes.
  requireFresh(user, d.now());
  if (b.rotate === true) {
    await d.db.revokeLicenses(org.id);
    await d.db.audit({ org_id: org.id, actor_id: user.id, action: 'licence.rotate' });
  }
  const s = await signer(d.env);
  const exp = licenceExpiry(sub!, d.now());
  let row = await d.db.latestLicense(org.id);
  if (!row || row.kid !== s.kid || Math.abs(Date.parse(row.expires_at) - exp.getTime()) > DAY) {
    row = await d.db.insertLicense({ org_id: org.id, kid: s.kid, expires_at: exp.toISOString(), issued_by: user.id });
  }
  await d.db.audit({ org_id: org.id, actor_id: user.id, action: 'licence.reveal', target: row.id });
  return json({ license: await signRow(d.env, row, org, sub), expires_at: row.expires_at, id: row.id });
}

// ------------------------------------------------------------------ extension calls (CORS)

/**
 * CORS for the extension's calls: only the extension's own origin (chrome-extension://<id>, listed in
 * EXTENSION_ORIGINS, comma-separated) is allowed; a web page on any other origin gets no CORS headers, so
 * its browser refuses to read the answer. No cookies are involved either way. With the list unset nothing
 * is allowed (the extension's calls from a real browser fail closed).
 */
export function corsHeaders(req: Request, env: { EXTENSION_ORIGINS?: string }): Record<string, string> {
  const origin = req.headers.get('origin');
  const allowed = (env.EXTENSION_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const base = { vary: 'Origin' };
  if (!origin || !allowed.includes(origin)) return base;
  return { ...base, 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
}

/** Checks the key offline-style (signature), then online (not revoked, plan active). */
async function licensedOrg(d: Deps, key: string, allowExpired: boolean, kind: 'sync' | 'stats') {
  const check = await checkLicence(d.env, key, Math.floor(d.now() / 1000));
  if (!check.ok) throw new HttpError(401, 'invalid_license');
  if (check.expired && !allowExpired) throw new HttpError(401, 'expired');
  // Per licence, not per address (we keep no IPs): a leaked key can't be used to hammer the database.
  await limit(d, `ext-${kind}:${check.payload.id}`, 3600, kind === 'sync' ? 30 : 30);
  const row = await d.db.getLicense(check.payload.id);
  if (!row || row.org_id !== check.payload.org) throw new HttpError(401, 'invalid_license');
  if (row.revoked_at) throw new HttpError(403, 'revoked');
  const org = await d.db.getOrg(row.org_id);
  if (!org) throw new HttpError(401, 'invalid_license');
  const sub = await d.db.getSubscription(org.id);
  if (!isEntitled(sub, d.now())) throw new HttpError(402, 'plan_inactive');
  return { org, sub: sub!, row, payload: check.payload };
}

/**
 * POST /api/ext/sync {license} → the organisation's rules, and a renewed licence when the plan was renewed
 * (so devices keep working without anyone re-deploying the policy). An expired key is accepted here only
 * to hand out its renewal.
 */
export async function extSync(d: Deps, req: Request): Promise<Response> {
  const b = await readJson(req, 4096);
  const { org, sub, row, payload } = await licensedOrg(d, str(b.license, 2000), true, 'sync');
  const s = await signer(d.env);
  const exp = licenceExpiry(sub, d.now());
  let current = row;
  if (Date.parse(row.expires_at) < exp.getTime() - DAY || row.kid !== s.kid) {
    // Renewed (or the signing key rotated): reuse the org's newest key if it already covers the period.
    const latest = await d.db.latestLicense(org.id);
    current =
      latest && latest.kid === s.kid && Date.parse(latest.expires_at) >= exp.getTime() - DAY
        ? latest
        : await d.db.insertLicense({ org_id: org.id, kid: s.kid, expires_at: exp.toISOString(), issued_by: null });
  }
  const license = current.id === payload.id && current.kid === payload.kid && Date.parse(current.expires_at) / 1000 === payload.exp ? str(b.license, 2000) : await signRow(d.env, current, org, sub);
  const rules = await d.db.getOrgRules(org.id);
  // Deployment status: one org-specific hash per install, counts only (see supabase/migrations/…_devices.sql).
  if (b.device !== undefined) {
    if (typeof b.device !== 'string' || !/^[0-9a-f]{32}$/.test(b.device)) throw new HttpError(400, 'invalid_device');
    await d.db.recordDevice(org.id, await sha256Hex(`${org.id}:${b.device}`), rules?.version ?? 0);
  }
  return json(
    { license, org: org.id, name: org.name, rules: rules?.rules ?? [], allow: rules?.allow ?? [], stats: rules?.stats_enabled ?? false, version: rules?.version ?? 0 },
    200,
  );
}

const TYPES = new Set<string>(ENTITY_TYPES);

/**
 * POST /api/ext/stats {license, batch, days:[{day, counts:{TYPE: n}}]}. Accepted only when the organisation
 * turned stats on. Anything that isn't a date, a known entity type and a number is refused: there is no
 * field where content could go.
 */
export async function extStats(d: Deps, req: Request): Promise<Response> {
  const b = await readJson(req, 64 * 1024);
  const { org } = await licensedOrg(d, str(b.license, 2000), false, 'stats');
  const rules = await d.db.getOrgRules(org.id);
  if (!rules?.stats_enabled) throw new HttpError(403, 'stats_off');
  const batch = str(b.batch, 200);
  if (!batch || !Array.isArray(b.days) || b.days.length > 62) throw new HttpError(400, 'invalid_stats');
  const now = d.now();
  const rows: StatsRow[] = [];
  for (const x of b.days as unknown[]) {
    const o = (x ?? {}) as { day?: unknown; counts?: unknown };
    const day = typeof o.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.day) ? o.day : '';
    const t = Date.parse(`${day}T00:00:00Z`);
    if (!day || !Number.isFinite(t) || t > now + 2 * DAY || t < now - 400 * DAY) throw new HttpError(400, 'invalid_stats');
    if (!o.counts || typeof o.counts !== 'object' || Array.isArray(o.counts)) throw new HttpError(400, 'invalid_stats');
    for (const [type, n] of Object.entries(o.counts as Record<string, unknown>)) {
      if (!TYPES.has(type) || typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 1_000_000) throw new HttpError(400, 'invalid_stats');
      rows.push({ day, type, count: n });
    }
  }
  const added = rows.length ? await d.db.addStats(org.id, batch, rows) : false;
  return json({ ok: true, duplicate: rows.length > 0 && !added });
}
