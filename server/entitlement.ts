import type { Subscription } from './db';

/**
 * Whether an organisation's paid (Team) features are on. Only Team features depend on this; the
 * extension's own protection never does.
 *
 *   active / trialing           on (a card-less trial only until its end date)
 *   past_due                    on for GRACE_DAYS after the first failed payment, then off
 *   anything else               off (canceled, unpaid, incomplete, incomplete_expired, paused)
 */
export const GRACE_DAYS = 14;
const DAY = 86_400_000;

/** The 14-day trial without a card: a "trialing" row that has no Stripe subscription behind it. */
export const isCardlessTrial = (sub: Pick<Subscription, 'status' | 'stripe_subscription_id'> | null): boolean => !!sub && sub.status === 'trialing' && !sub.stripe_subscription_id;

export function isEntitled(sub: Pick<Subscription, 'status' | 'past_due_since'> & Partial<Pick<Subscription, 'stripe_subscription_id' | 'current_period_end'>> | null, now = Date.now()): boolean {
  if (!sub) return false;
  if (sub.status === 'trialing' && !sub.stripe_subscription_id && sub.stripe_subscription_id !== undefined) {
    // No Stripe subscription ends the trial for us, so the end date is enforced here.
    return !!sub.current_period_end && Date.parse(sub.current_period_end) > now;
  }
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
