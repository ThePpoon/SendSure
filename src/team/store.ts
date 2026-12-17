import { LICENSE_PUBLIC_KEYS } from '../license/key';
import { verifyLicense, type LicenseCheck } from '../license/license';
import { EMPTY_ORG, parseOrg, type OrgConfig } from '../org/rules';
import { loadAudit } from '../storage/audit';
import { aggregateStats } from './stats';

/**
 * Team plan in the extension. Everything here is optional: with no licence nothing runs and nothing is
 * sent. With a licence:
 *   - the licence is checked offline (Ed25519, src/license);
 *   - while it is valid, the organisation's rules are fetched from the console every few hours and cached,
 *     so they keep applying offline. The only thing sent is the licence key;
 *   - if the organisation's admin turned stats on, per-day counts by entity type go with it (src/team/stats).
 * When the licence expires, syncing and stats stop. Rules already downloaded keep protecting, like local
 * rules: only the Team features turn off.
 *
 * Network: plain CORS requests to the SendSure API. No host permission needed, none requested.
 */

export const DEFAULT_API_BASE = 'https://sendsure.example';

/** Where the licence came from: Chrome policy (admin, read-only) or pasted on the options page. */
export type LicenseSource = 'policy' | 'user';

export interface TeamCache {
  /** Freshest licence we know for this org (sync hands out renewed ones). */
  license: string;
  org: string;
  name: string;
  rules: OrgConfig['rules'];
  allow: string[];
  stats: boolean;
  version: number;
  syncedAt: number;
  /** Last sync problem: offline, expired, plan_inactive, revoked, … Cleared on success. */
  error?: string;
  /** Audit entries up to this time were already counted (or predate the opt-in). */
  statsSince: number;
}

const USER_KEY = 'teamLicense';
const CACHE_KEY = 'team';

export async function apiBase(): Promise<string> {
  try {
    const got = (await chrome.storage.managed.get('apiBase')) as { apiBase?: unknown };
    const v = typeof got.apiBase === 'string' ? got.apiBase.trim().replace(/\/+$/, '') : '';
    if (/^https:\/\/[^/]+$/.test(v) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(v)) return v;
  } catch {
    // no policy
  }
  return DEFAULT_API_BASE;
}

async function policyLicense(): Promise<string> {
  try {
    const got = (await chrome.storage.managed.get('license')) as { license?: unknown };
    return typeof got.license === 'string' ? got.license.trim() : '';
  } catch {
    return '';
  }
}

export async function loadCache(): Promise<TeamCache | null> {
  const got = await chrome.storage.local.get(CACHE_KEY);
  return (got[CACHE_KEY] as TeamCache | undefined) ?? null;
}

async function saveCache(c: TeamCache | null): Promise<void> {
  if (c) await chrome.storage.local.set({ [CACHE_KEY]: c });
  else await chrome.storage.local.remove(CACHE_KEY);
}

export interface LicenseState {
  key: string;
  source: LicenseSource;
  check: LicenseCheck;
}

/** The licence in force: policy first, else the pasted one; a renewed copy from sync wins if newer. */
export async function currentLicense(nowSec = Math.floor(Date.now() / 1000)): Promise<LicenseState | null> {
  const fromPolicy = await policyLicense();
  const source: LicenseSource = fromPolicy ? 'policy' : 'user';
  const key = fromPolicy || (((await chrome.storage.local.get(USER_KEY))[USER_KEY] as string | undefined) ?? '').trim();
  if (!key) return null;
  const check = await verifyLicense(key, LICENSE_PUBLIC_KEYS, nowSec);
  const cache = await loadCache();
  if (check.ok && cache?.license && cache.license !== key) {
    const renewed = await verifyLicense(cache.license, LICENSE_PUBLIC_KEYS, nowSec);
    if (renewed.ok && renewed.payload.org === check.payload.org && renewed.payload.exp > check.payload.exp) return { key: cache.license, source, check: renewed };
  }
  return { key, source, check };
}

/** Saves a pasted licence after checking it offline. Returns the check so the UI can explain problems. */
export async function setUserLicense(key: string): Promise<LicenseCheck> {
  const check = await verifyLicense(key, LICENSE_PUBLIC_KEYS);
  if (check.ok) await chrome.storage.local.set({ [USER_KEY]: key.trim() });
  return check;
}

/** Removes the pasted licence and the organisation's synced rules. */
export async function removeUserLicense(): Promise<void> {
  await chrome.storage.local.remove(USER_KEY);
  await saveCache(null);
}

/** The organisation's synced rules, read-only, ids prefixed "team:". Empty without a sync. */
export async function loadTeamOrg(): Promise<OrgConfig> {
  const c = await loadCache();
  if (!c) return EMPTY_ORG;
  const cfg = parseOrg({ rules: c.rules, allow: c.allow });
  return { ...cfg, rules: cfg.rules.map((r) => ({ ...r, id: `team:${r.id}` })) };
}

interface SyncResponse {
  license: string;
  org: string;
  name: string;
  rules: unknown;
  allow: unknown;
  stats: boolean;
  version: number;
}

/**
 * A random id for this install, made the first time it syncs (never without a licence). The server stores only
 * an organisation-specific hash of it, to count devices in the console: no name, address or user agent.
 */
export async function installId(): Promise<string> {
  const got = (await chrome.storage.local.get('installId')) as { installId?: unknown };
  if (typeof got.installId === 'string' && /^[0-9a-f]{32}$/.test(got.installId)) return got.installId;
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await chrome.storage.local.set({ installId: id });
  return id;
}

async function post(path: string, body: unknown): Promise<Response> {
  return fetch(`${await apiBase()}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'omit',
    cache: 'no-store',
  });
}

/** Fetches the organisation's rules. Never throws: problems are recorded on the cache for the options page. */
export async function syncTeam(now = Date.now()): Promise<TeamCache | null> {
  const lic = await currentLicense(Math.floor(now / 1000));
  const prev = await loadCache();
  if (!lic) {
    if (prev) await saveCache(null); // licence removed from policy: drop the org's rules
    return null;
  }
  if (!lic.check.ok) return prev;
  // A different organisation's licence: start from scratch.
  const base = prev && prev.org === lic.check.payload.org ? prev : null;
  const note = async (error: string) => {
    if (!base) return null;
    const next = { ...base, error };
    await saveCache(next);
    return next;
  };
  // An expired licence still asks once: if the plan was renewed, the answer carries the new key.
  let r: Response;
  try {
    r = await post('/api/ext/sync', { license: lic.key, device: await installId() });
  } catch {
    return note('offline');
  }
  if (!r.ok) {
    const code = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? `http_${r.status}`;
    return note(lic.check.expired && code !== 'revoked' ? 'expired' : code);
  }
  const d = (await r.json()) as SyncResponse;
  const cfg = parseOrg({ rules: d.rules, allow: d.allow });
  const next: TeamCache = {
    license: typeof d.license === 'string' && d.license ? d.license : lic.key,
    org: lic.check.payload.org,
    name: d.name || lic.check.payload.name,
    rules: cfg.rules,
    allow: cfg.allow,
    stats: d.stats === true,
    version: Number(d.version) || 0,
    syncedAt: now,
    // Stats count only what happens after the organisation turned them on, never history.
    statsSince: base?.stats && d.stats ? base.statsSince : now,
  };
  await saveCache(next);
  return next;
}

/** Sends per-day counts by entity type, only if the organisation turned stats on and the licence is valid. */
export async function uploadStats(now = Date.now()): Promise<number> {
  const c = await loadCache();
  if (!c?.stats) return 0;
  const lic = await currentLicense(Math.floor(now / 1000));
  if (!lic?.check.ok || lic.check.expired || lic.check.payload.org !== c.org) return 0;
  const { days, until } = aggregateStats(await loadAudit(), c.statsSince);
  if (!days.length) return 0;
  try {
    // Same range → same batch id, so a retry after a lost response is not counted twice.
    const r = await post('/api/ext/stats', { license: lic.key, batch: `${lic.check.payload.id}:${c.statsSince}:${until}`, days });
    if (!r.ok) return 0;
  } catch {
    return 0;
  }
  const latest = await loadCache();
  if (latest) await saveCache({ ...latest, statsSince: until });
  return days.length;
}

export function onTeamChanged(cb: () => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if ((area === 'managed' && (changes.license || changes.apiBase)) || (area === 'local' && (changes[USER_KEY] || changes[CACHE_KEY]))) cb();
  });
}

export const TEAM_KEYS = { USER_KEY, CACHE_KEY };
