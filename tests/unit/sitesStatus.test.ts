import { describe, expect, it } from 'vitest';
import { SITES } from '../../src/sites/sites';
import { SITES_STATUS, validateSites } from '../../site/sitesStatus';

describe('supported-sites.json (the file the owner edits)', () => {
  it('is valid', () => {
    expect(validateSites(SITES_STATUS)).toEqual([]);
  });
  it('lists exactly the sites the extension has adapters for', () => {
    expect(SITES_STATUS.sites.map((s) => s.id).sort()).toEqual(SITES.map((s) => s.id).sort());
  });
  it('catches mistakes an editor could make', () => {
    const base = SITES_STATUS.sites[0]!;
    const bad = (over: object) => validateSites({ updated: '2026-12-15', sites: [{ ...base, ...over }] });
    expect(bad({ status: 'great' })[0]).toMatch(/status/);
    expect(bad({ status: 'working', lastLiveCheck: null })[0]).toMatch(/needs a lastLiveCheck/);
    expect(bad({ lastLiveCheck: '15/12/2026' })[0]).toMatch(/lastLiveCheck/);
    expect(bad({ notes: { th: 'x', en: '' } })[0]).toMatch(/notes/);
    expect(bad({ url: 'https://chatgpt.com/' })[0]).toMatch(/bare host/);
    expect(validateSites({ updated: 'soon', sites: [] })).toHaveLength(2);
  });
  it('does not claim a live check that was never made', () => {
    for (const s of SITES_STATUS.sites) if (s.status === 'working') expect(s.lastLiveCheck).toBeTruthy();
  });
});
