import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { Page } from '@playwright/test';
import { handle } from '../../server/api';
import { FAKE_NOW, fakeWorld, mintJwt, USERS } from '../unit/server/fakes';
import { startSite } from './static';

/**
 * Everything a browser test of the website needs, in one process:
 *   - the built site (site/dist) with its real headers (static.ts);
 *   - /api/* served by the real API handler (server/api.ts) over in-memory fakes of the database, Stripe,
 *     Supabase Auth and email (tests/unit/server/fakes.ts), on the real clock;
 *   - /supabase/* standing in for Supabase in the browser: GoTrue's MFA calls and the few PostgREST reads and
 *     RPCs the console makes, answered from the same fake database and honouring the session's MFA level.
 *
 * The site build must have been made with VITE_SUPABASE_URL=http://127.0.0.1:5198/supabase (scripts/test-site.mjs).
 * All data in these tests is fabricated.
 */
export const SITE_PORT = 5198;
export const SITE_URL = `http://127.0.0.1:${SITE_PORT}`;
const STORAGE_KEY = 'sb-127-auth-token'; // supabase-js: sb-<first label of the host>-auth-token

interface AuthState {
  name: string; // tok-owner …
  factors: Array<{ id: string; status: 'verified' | 'unverified' }>;
  aal: 'aal1' | 'aal2';
  /** How long ago the last authenticator check happened (aal2 sessions), ms. */
  mfaAgeMs: number;
}

export type World = ReturnType<typeof fakeWorld>;

export async function startHarness() {
  const w = fakeWorld(Date.now());
  w.deps.now = Date.now;
  w.db.clockNow = Date.now;
  w.clock.now = Date.now();
  // The console's links in emails and Stripe return URLs point at this server.
  w.env.SITE_URL = SITE_URL;

  const flags = { failRest: false }; // tests switch this on to simulate the database being unreachable
  const state = new Map<string, AuthState>(); // by user name
  let enrolSeq = 0;
  const codes = { bad: '000000' };

  const userOf = (name: string) => ({ ...USERS[name]!, aud: 'authenticated', role: 'authenticated', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' });
  const sessionOf = (s: AuthState) => {
    const nowMs = Date.now();
    const access_token = mintJwt(s.name, { aal: s.aal, mfaAt: s.aal === 'aal2' ? nowMs - s.mfaAgeMs : null, now: nowMs });
    return {
      access_token,
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: Math.floor(nowMs / 1000) + 3600,
      refresh_token: 'refresh',
      user: { ...userOf(s.name), factors: s.factors.map((f) => ({ ...f, factor_type: 'totp', friendly_name: 'SendSure' })) },
    };
  };
  const nameFromAuth = (req: IncomingMessage): string | null => {
    const jwt = /Bearer (\S+)/.exec(String(req.headers.authorization ?? ''))?.[1] ?? '';
    try {
      return (JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString()) as { t?: string }).t ?? null;
    } catch {
      return null;
    }
  };
  const reply = (res: ServerResponse, status: number, data: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }).end(JSON.stringify(data));
    return true;
  };

  // ---------------------------------------------------------------- the PostgREST reads the console makes
  const rec = (x: unknown[]) => x as Array<Record<string, unknown>>;
  const rowsFor = (table: string, name: string): Array<Record<string, unknown>> | null => {
    const me = USERS[name]!;
    const s = state.get(name)!;
    const adminData = s.aal === 'aal2'; // row-level security: owner/admin data needs the second factor
    const myOrgs = w.db.members.filter((m) => m.user_id === me.id);
    const adminOrgs = new Set(myOrgs.filter((m) => m.role !== 'member').map((m) => m.org_id));
    const mine = new Set(myOrgs.map((m) => m.org_id));
    const iso = (ms: number) => new Date(ms).toISOString();
    switch (table) {
      case 'orgs':
        return rec([...w.db.orgs.values()].filter((o) => mine.has(o.id)));
      case 'org_members':
        return w.db.members.filter((m) => mine.has(m.org_id)).map((m) => ({ ...m, created_at: iso(Date.now() - 86_400_000), orgs: w.db.orgs.get(m.org_id) }));
      case 'invites':
        return adminData ? rec(w.db.invites.filter((i) => adminOrgs.has(i.org_id))) : [];
      case 'subscriptions':
        return rec([...w.db.subs.values()].filter((x) => mine.has(x.org_id)));
      case 'invoices':
        return rec(w.db.invoices.filter((i) => !!i.org_id && mine.has(i.org_id)));
      case 'staff':
        return w.db.staffIds.has(me.id) ? [{ user_id: me.id }] : [];
      case 'org_rules':
        return [...w.db.rules.entries()].filter(([id]) => mine.has(id)).map(([org_id, r]) => ({ org_id, ...r, updated_at: iso(Date.now()) }));
      case 'org_stats':
        return adminData
          ? [...w.db.stats.entries()].map(([k, count]) => ({ org_id: k.split('|')[0], day: k.split('|')[1], type: k.split('|')[2], count })).filter((r) => adminOrgs.has(r.org_id!))
          : [];
      case 'audit_log':
        return adminData
          ? w.db.auditLog
              .filter((e) => e.org_id && adminOrgs.has(e.org_id))
              .map((e, i) => ({ id: i + 1, org_id: e.org_id, actor_email: w.db.members.find((m) => m.user_id === e.actor_id)?.email ?? null, action: e.action, target: e.target ?? null, meta: e.meta ?? {}, created_at: e.at }))
          : [];
      case 'licenses':
        return adminData ? rec(w.db.licenses.filter((l) => adminOrgs.has(l.org_id))) : [];
      default:
        return null;
    }
  };
  const applyFilters = (rows: Array<Record<string, unknown>>, params: URLSearchParams) => {
    let out = rows;
    for (const [k, v] of params) {
      if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
      const [op, ...rest] = v.split('.');
      const val = rest.join('.');
      out = out.filter((r) => {
        const x = r[k];
        if (op === 'eq') return String(x) === val;
        if (op === 'is') return val === 'null' ? x == null : x != null;
        if (op === 'gt') return String(x) > val;
        return true;
      });
    }
    const order = params.get('order');
    if (order) {
      const [col, dir] = order.split('.');
      out = [...out].sort((a, b) => (String(a[col!]) < String(b[col!]) ? -1 : 1) * (dir === 'desc' ? -1 : 1));
    }
    const limit = Number(params.get('limit'));
    return limit ? out.slice(0, limit) : out;
  };

  const supabase = async (req: IncomingMessage, res: ServerResponse, body: Buffer, path: string): Promise<boolean> => {
    if (req.method === 'OPTIONS') return res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }).end(), true;
    const url = new URL(req.url!, SITE_URL);
    const name = nameFromAuth(req);
    const s = name ? state.get(name) : undefined;
    const json = body.length ? (JSON.parse(body.toString()) as Record<string, unknown>) : {};

    if (path === '/auth/v1/user') return s ? reply(res, 200, sessionOf(s).user) : reply(res, 401, { msg: 'invalid' });
    if (path === '/auth/v1/logout') return res.writeHead(204).end(), true;
    if (!s) return reply(res, 401, { message: 'JWT expired' });
    if (flags.failRest && path.startsWith('/rest/')) return reply(res, 500, { message: 'down' });

    if (path === '/auth/v1/factors' && req.method === 'POST') {
      const id = `factor-${++enrolSeq}`;
      s.factors.push({ id, status: 'unverified' });
      return reply(res, 200, {
        id,
        type: 'totp',
        friendly_name: json.friendly_name,
        totp: { qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180"><rect width="180" height="180" fill="black"/></svg>', secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/SendSure:test?secret=JBSWY3DPEHPK3PXP' },
      });
    }
    let m = /^\/auth\/v1\/factors\/([^/]+)\/challenge$/.exec(path);
    if (m) return reply(res, 200, { id: `challenge-${m[1]}`, type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 });
    m = /^\/auth\/v1\/factors\/([^/]+)\/verify$/.exec(path);
    if (m) {
      if (String(json.code) === codes.bad || !/^\d{6}$/.test(String(json.code))) return reply(res, 400, { code: 400, error_code: 'mfa_verification_failed', msg: 'Invalid TOTP code entered' });
      const f = s.factors.find((x) => x.id === m![1]);
      if (!f) return reply(res, 404, { msg: 'not found' });
      f.status = 'verified';
      s.aal = 'aal2';
      s.mfaAgeMs = 0;
      return reply(res, 200, sessionOf(s));
    }
    m = /^\/auth\/v1\/factors\/([^/]+)$/.exec(path);
    if (m && req.method === 'DELETE') {
      s.factors = s.factors.filter((x) => x.id !== m![1]);
      if (!s.factors.some((x) => x.status === 'verified')) s.aal = 'aal1';
      return reply(res, 200, { id: m[1] });
    }

    m = /^\/rest\/v1\/rpc\/(\w+)$/.exec(path);
    if (m) {
      const me = USERS[name!]!;
      const org = String(json.p_org ?? '');
      const role = w.db.members.find((x) => x.org_id === org && x.user_id === me.id)?.role;
      if (m[1] === 'remove_member' || m[1] === 'set_member_role') {
        if (!role || role === 'member') return reply(res, 403, { message: 'forbidden', code: '42501' });
        if (s.aal !== 'aal2') return reply(res, 403, { message: 'mfa_required', code: '42501' });
        const target = w.db.members.find((x) => x.org_id === org && x.user_id === json.p_user);
        if (!target) return reply(res, 404, { message: 'not_found', code: 'P0002' });
        if (m[1] === 'remove_member') w.db.members = w.db.members.filter((x) => x !== target);
        else target.role = json.p_role as typeof target.role;
        await w.db.audit({ org_id: org, actor_id: me.id, action: m[1] === 'remove_member' ? 'member.remove' : 'member.role', target: target.user_id });
        return reply(res, 200, null);
      }
      if (m[1] === 'deployment_status') {
        if (!role || role === 'member' || s.aal !== 'aal2') return reply(res, 403, { message: 'forbidden', code: '42501' });
        const mine = [...w.db.devices.values()].filter((x) => x.org === org);
        const latest = w.db.rules.get(org)?.version ?? 0;
        const recent = mine.filter((x) => x.last > Date.now() - 7 * 86_400_000);
        return reply(res, 200, [{ devices_7d: recent.length, devices_total: mine.length, on_latest: recent.filter((x) => x.version === latest).length, last_sync: mine.length ? new Date(Math.max(...mine.map((x) => x.last))).toISOString() : null }]);
      }
      return reply(res, 404, { message: 'unknown function' });
    }
    m = /^\/rest\/v1\/(\w+)$/.exec(path);
    if (m && req.method === 'GET') {
      const rows = rowsFor(m[1]!, name!);
      if (!rows) return reply(res, 404, { message: `no table ${m[1]}` });
      const out = applyFilters(rows, url.searchParams);
      if (String(req.headers.accept).includes('vnd.pgrst.object')) return out.length === 1 ? reply(res, 200, out[0]) : reply(res, 406, { code: 'PGRST116', message: 'no single row' });
      return reply(res, 200, out);
    }
    return reply(res, 404, { message: `unhandled ${req.method} ${path}` });
  };

  const server: Server = await startSite(SITE_PORT, async (req, res, body) => {
    const url = new URL(req.url ?? '/', SITE_URL);
    if (url.pathname.startsWith('/supabase/')) return supabase(req, res, body, url.pathname.slice('/supabase'.length));
    if (url.pathname.startsWith('/api/')) {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
      const r = await handle(new Request(`${SITE_URL}${req.url}`, { method: req.method, headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : new Uint8Array(body) }), w.deps);
      res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
      return true;
    }
    return false;
  });

  return {
    w,
    url: SITE_URL,
    codes,
    flags,
    close: () => new Promise<void>((ok) => server.close(() => ok())),
    /**
     * Opens the browser already signed in as a fixture user (tok-owner, tok-admin, tok-member…):
     * `aal2` with a recent authenticator check, an old one (`mfaAgeMs`), or no second factor at all.
     */
    async signIn(page: Page, name: string, o: { aal?: 'aal1' | 'aal2'; mfaAgeMs?: number; enrolled?: boolean } = {}) {
      const aal = o.aal ?? 'aal2';
      const s: AuthState = { name, aal, mfaAgeMs: o.mfaAgeMs ?? 30_000, factors: o.enrolled === false ? [] : [{ id: `f-${name}`, status: 'verified' }] };
      state.set(name, s);
      const session = sessionOf(s);
      await page.addInitScript(([key, value]) => localStorage.setItem(key!, value!), [STORAGE_KEY, JSON.stringify(session)]);
      return s;
    },
    auth: state,
    FAKE_NOW,
  };
}
