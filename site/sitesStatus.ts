import data from './supported-sites.json';

/** The Supported sites page's data: edit site/supported-sites.json, not this file. */
export type SiteStatus = 'working' | 'mock_tested' | 'degraded' | 'broken';
export const STATUSES: SiteStatus[] = ['working', 'mock_tested', 'degraded', 'broken'];

export interface SiteEntry {
  id: string;
  name: string;
  url: string;
  status: SiteStatus;
  lastLiveCheck: string | null;
  features: { typing: boolean; paste: boolean; files: boolean; partialMasking: boolean };
  notes: { th: string; en: string };
}

export const SITES_STATUS = data as unknown as { updated: string; sites: SiteEntry[] };

/** Problems with the file, as readable messages (empty = fine). Used by the build and by tests. */
export function validateSites(d: { updated?: unknown; sites?: unknown }): string[] {
  const errs: string[] = [];
  const date = /^\d{4}-\d{2}-\d{2}$/;
  if (typeof d.updated !== 'string' || !date.test(d.updated)) errs.push('"updated" must be YYYY-MM-DD');
  if (!Array.isArray(d.sites) || !d.sites.length) return [...errs, '"sites" must be a non-empty list'];
  const ids = new Set<string>();
  for (const [i, s] of (d.sites as Array<Partial<SiteEntry>>).entries()) {
    const at = `sites[${i}] (${s.id ?? '?'})`;
    if (!s.id || !/^[a-z0-9-]+$/.test(s.id)) errs.push(`${at}: id`);
    else if (ids.has(s.id)) errs.push(`${at}: duplicate id`);
    else ids.add(s.id);
    if (!s.name) errs.push(`${at}: name`);
    if (!s.url || /[/\s]/.test(s.url)) errs.push(`${at}: url must be a bare host like chatgpt.com`);
    if (!STATUSES.includes(s.status as SiteStatus)) errs.push(`${at}: status must be one of ${STATUSES.join(', ')}`);
    if (s.lastLiveCheck !== null && !(typeof s.lastLiveCheck === 'string' && date.test(s.lastLiveCheck))) errs.push(`${at}: lastLiveCheck must be YYYY-MM-DD or null`);
    if (s.status === 'working' && !s.lastLiveCheck) errs.push(`${at}: "working" needs a lastLiveCheck date (otherwise use mock_tested)`);
    if (!s.notes?.th || !s.notes?.en) errs.push(`${at}: notes need both th and en`);
    if (!s.features || ['typing', 'paste', 'files', 'partialMasking'].some((k) => typeof (s.features as Record<string, unknown>)[k] !== 'boolean')) errs.push(`${at}: features need typing, paste, files, partialMasking as true/false`);
  }
  return errs;
}
