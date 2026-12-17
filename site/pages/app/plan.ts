import type { Subscription } from './client';

/**
 * What state an organisation's plan is in, for the console. Mirrors server/entitlement.ts:
 *   none         never had a plan (free; may start the 14-day trial)
 *   trial        card-less 14-day trial, still running
 *   trial_ended  the trial ran out (Team features paused)
 *   paid         a Stripe subscription that is active
 *   past_due     a failed payment, still inside the 14-day grace
 *   ended        cancelled / unpaid / expired
 */
export type PlanState = 'none' | 'trial' | 'trial_ended' | 'paid' | 'past_due' | 'ended';
const DAY = 86_400_000;

export function planState(sub: Subscription | null, now = Date.now()): PlanState {
  if (!sub) return 'none';
  if (sub.status === 'trialing' && !sub.stripe_subscription_id) return sub.current_period_end && Date.parse(sub.current_period_end) > now ? 'trial' : 'trial_ended';
  if (sub.status === 'active' || sub.status === 'trialing') return 'paid';
  if (sub.status === 'past_due') return sub.past_due_since && now >= Date.parse(sub.past_due_since) + 14 * DAY ? 'ended' : 'past_due';
  return 'ended';
}

/** Are Team features on right now? */
export const isLive = (sub: Subscription | null, now = Date.now()): boolean => ['trial', 'paid', 'past_due'].includes(planState(sub, now));

/** Whole days left, rounded up (a trial ending in 3 hours has 1 day left). */
export const daysLeft = (iso: string | null, now = Date.now()): number => (iso ? Math.max(0, Math.ceil((Date.parse(iso) - now) / DAY)) : 0);
