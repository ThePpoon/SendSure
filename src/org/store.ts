import { loadTeamOrg } from '../team/store';
import { EMPTY_ORG, mergeOrg, parseOrg, type OrgConfig } from './rules';

/**
 * Where organisation rules live:
 *   - admin: chrome.storage.managed, pushed by Chrome enterprise policy (schema in public/managed_schema.json).
 *     Read-only for the user.
 *   - team: the organisation's rules synced from the SendSure console (Team plan, src/team). Read-only,
 *     cached locally, so they keep applying offline.
 *   - user: chrome.storage.local, edited on the options page.
 */
const KEY = 'org';

export async function loadUserOrg(): Promise<OrgConfig> {
  const got = await chrome.storage.local.get(KEY);
  return parseOrg(got[KEY] ?? EMPTY_ORG, true);
}

export async function saveUserOrg(cfg: OrgConfig): Promise<void> {
  await chrome.storage.local.set({ [KEY]: parseOrg(cfg, true) });
}

export async function loadAdminOrg(): Promise<OrgConfig> {
  try {
    const got = await chrome.storage.managed.get(['rules', 'allow']);
    const cfg = parseOrg(got);
    // Admin rules keep stable, distinct ids so they never clash with the user's.
    return { ...cfg, rules: cfg.rules.map((r) => ({ ...r, id: `admin:${r.id}` })) };
  } catch {
    return EMPTY_ORG; // no policy set, or managed storage unavailable
  }
}

export async function loadOrg(): Promise<OrgConfig> {
  const [admin, team, user] = await Promise.all([loadAdminOrg(), loadTeamOrg(), loadUserOrg()]);
  return mergeOrg(mergeOrg(admin, team), user);
}

export function onOrgChanged(cb: () => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'managed' || (area === 'local' && (changes[KEY] || changes.team))) cb();
  });
}
