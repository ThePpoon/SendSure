import { ENTITY_TYPES, type EntityType } from '../core/types';
import type { AuditEntry } from '../storage/audit';

/**
 * Organisation stats (Team, opt-in by the organisation's admin): per day, how many of each KIND of data
 * SendSure caught on this device. Built from the local audit log, which itself never holds content.
 * What leaves the device is exactly this: a date, an entity type and a number. No text, no values, no
 * site, no user or device identifier.
 */
export interface StatsDay {
  /** Local calendar day, YYYY-MM-DD. */
  day: string;
  counts: Partial<Record<EntityType, number>>;
}

const KNOWN = new Set<string>(ENTITY_TYPES);

export const localDay = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Counts from audit entries newer than `since` (exclusive). Returns the days and the newest entry's time. */
export function aggregateStats(audit: AuditEntry[], since: number): { days: StatsDay[]; until: number } {
  const byDay = new Map<string, Partial<Record<EntityType, number>>>();
  let until = since;
  for (const e of audit) {
    if (!(e.ts > since)) continue;
    until = Math.max(until, e.ts);
    const day = localDay(e.ts);
    const counts = byDay.get(day) ?? {};
    for (const [type, n] of Object.entries(e.counts ?? {})) {
      if (!KNOWN.has(type) || typeof n !== 'number' || !Number.isFinite(n) || n <= 0) continue;
      counts[type as EntityType] = (counts[type as EntityType] ?? 0) + Math.floor(n);
    }
    byDay.set(day, counts);
  }
  const days = [...byDay.entries()].filter(([, c]) => Object.keys(c).length > 0).map(([day, counts]) => ({ day, counts }));
  days.sort((a, b) => a.day.localeCompare(b.day));
  return { days, until };
}
