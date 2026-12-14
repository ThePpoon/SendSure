import type { Subscription } from './db';

/**
 * Whether an organisation's paid (Team) features are on. Only Team features depend on this; the
 * extension's own protection never does.
 *
 *   active / trialing           on
 *   past_due                    on for GRACE_DAYS after the first failed payment, then off
 *   anything else               off (canceled, unpaid, incomplete, incomplete_expired, paused)
 */
export const GRACE_DAYS = 14;
const DAY = 86_400_000;

export function isEntitled(sub: Pick<Subscription, 'status' | 'past_due_since'> | null, now = Date.now()): boolean {
  if (!sub) return false;
  if (sub.status === 'active' || sub.status === 'trialing') return true;
  if (sub.status === 'past_due') {
    const since = sub.past_due_since ? Date.parse(sub.past_due_since) : now;
    return now < since + GRACE_DAYS * DAY;
  }
  return false;
}

/** When the grace period ends, for showing "pay by …" in the console and emails. */
export function graceEndsAt(sub: Pick<Subscription, 'status' | 'past_due_since'>): Date | null {
  if (sub.status !== 'past_due' || !sub.past_due_since) return null;
  return new Date(Date.parse(sub.past_due_since) + GRACE_DAYS * DAY);
}
