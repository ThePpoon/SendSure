import type { EntityType } from '../core/types';
import type { AuditEntry } from './audit';

/**
 * "What SendSure protected this week", worked out from the local audit log (src/storage/audit.ts). That log holds only
 * the time, the site's name, how it was caught, the choice made and counts per type: never any content. The summary is
 * counts too, computed in the popup, and stored nowhere else.
 */
export interface WeekSummary {
  /** Items hidden in the last 7 days. */
  items: number;
  /** Times SendSure hid something (one paste, send or file may hide several items). */
  events: number;
  /** Items the user chose to send as they were after being asked. */
  keptAsIs: number;
  /** Seven local days, oldest first, the last being today. */
  days: Array<{ start: number; items: number }>;
  byType: Array<{ type: EntityType; items: number }>;
  bySite: Array<{ site: string; items: number; events: number }>;
}

const DAY = 86_400_000;
export const startOfDay = (ts: number): number => new Date(ts).setHours(0, 0, 0, 0);
const total = (c: AuditEntry['counts']): number => Object.values(c).reduce<number>((n, v) => n + (v ?? 0), 0);

export function weekSummary(entries: AuditEntry[], now: number): WeekSummary {
  const today = startOfDay(now);
  // Calendar days in local time, so "today" is the user's today. Built by date arithmetic, not by 24 h steps (DST).
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - (6 - i));
    return { start: d.getTime(), items: 0 };
  });
  const since = days[0]!.start;
  const byType = new Map<EntityType, number>();
  const bySite = new Map<string, { items: number; events: number }>();
  let items = 0;
  let events = 0;
  let keptAsIs = 0;

  for (const a of entries) {
    if (a.ts < since || a.ts > now + DAY) continue;
    const n = total(a.counts);
    if (a.action === 'sent_original') keptAsIs += n;
    if (a.action !== 'redacted') continue;
    items += n;
    events++;
    const day = days.findLast((d) => a.ts >= d.start);
    if (day) day.items += n;
    for (const [t, c] of Object.entries(a.counts)) if (c) byType.set(t as EntityType, (byType.get(t as EntityType) ?? 0) + c);
    const s = bySite.get(a.site) ?? { items: 0, events: 0 };
    s.items += n;
    s.events++;
    bySite.set(a.site, s);
  }
  return {
    items,
    events,
    keptAsIs,
    days,
    byType: [...byType].map(([type, n]) => ({ type, items: n })).sort((x, y) => y.items - x.items),
    bySite: [...bySite].map(([site, v]) => ({ site, ...v })).sort((x, y) => y.items - x.items),
  };
}
