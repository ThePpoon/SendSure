import { describe, expect, it } from 'vitest';
import { startOfDay, weekSummary } from '../../src/storage/summary';
import type { AuditEntry } from '../../src/storage/audit';

const NOW = new Date(2026, 11, 15, 14, 30).getTime(); // 15 Dec 2026, 14:30 local
const at = (daysAgo: number, hour = 10) => {
  const d = new Date(NOW);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
};
const entry = (daysAgo: number, site: string, counts: AuditEntry['counts'], action: AuditEntry['action'] = 'redacted'): AuditEntry => ({
  ts: at(daysAgo),
  site,
  trigger: 'send',
  action,
  counts,
  usedMl: false,
});

describe('weekSummary: what was protected this week, counts only', () => {
  it('totals items and events, by type and by site, most first', () => {
    const s = weekSummary(
      [entry(0, 'chatgpt', { PHONE: 2, EMAIL: 1 }), entry(1, 'chatgpt', { PHONE: 1 }), entry(2, 'claude', { THAI_ID: 1 }), entry(3, 'facebook', { PHONE: 1 })],
      NOW,
    );
    expect(s.items).toBe(6);
    expect(s.events).toBe(4);
    expect(s.byType).toEqual([
      { type: 'PHONE', items: 4 },
      { type: 'EMAIL', items: 1 },
      { type: 'THAI_ID', items: 1 },
    ]);
    expect(s.bySite[0]).toEqual({ site: 'chatgpt', items: 4, events: 2 });
    expect(s.bySite.map((x) => x.site)).toEqual(['chatgpt', 'claude', 'facebook']);
  });

  it('gives seven local days, today last, with each day\'s items', () => {
    const s = weekSummary([entry(0, 'chatgpt', { PHONE: 2 }), entry(0, 'claude', { EMAIL: 1 }), entry(6, 'chatgpt', { PHONE: 1 }), entry(3, 'chatgpt', { PHONE: 4 })], NOW);
    expect(s.days).toHaveLength(7);
    expect(s.days[6]!.start).toBe(startOfDay(NOW));
    expect(s.days.map((d) => d.items)).toEqual([1, 0, 0, 4, 0, 0, 3]);
  });

  it('ignores anything older than the seven days, and entries from the future', () => {
    const s = weekSummary([entry(7, 'chatgpt', { PHONE: 9 }), entry(30, 'chatgpt', { PHONE: 9 }), { ...entry(0, 'chatgpt', { PHONE: 9 }), ts: NOW + 5 * 86_400_000 }], NOW);
    expect(s.items).toBe(0);
    expect(s.events).toBe(0);
  });

  it('counts only what was hidden; items sent as they were are reported separately, cancelled ones not at all', () => {
    const s = weekSummary([entry(0, 'chatgpt', { PHONE: 2 }), entry(0, 'chatgpt', { EMAIL: 3 }, 'sent_original'), entry(0, 'chatgpt', { PHONE: 5 }, 'cancelled'), entry(0, 'chatgpt', { PHONE: 1 }, 'leak')], NOW);
    expect(s.items).toBe(2);
    expect(s.keptAsIs).toBe(3);
    expect(s.byType).toEqual([{ type: 'PHONE', items: 2 }]);
  });

  it('is empty, not broken, with no history', () => {
    const s = weekSummary([], NOW);
    expect(s).toMatchObject({ items: 0, events: 0, keptAsIs: 0, byType: [], bySite: [] });
    expect(s.days).toHaveLength(7);
  });

  it('only ever carries numbers, type names and site ids', () => {
    const s = weekSummary([entry(0, 'chatgpt', { PHONE: 1 })], NOW);
    expect(JSON.stringify(s)).not.toMatch(/[ก-๙@]|081-/);
  });
});
