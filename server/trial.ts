import type { User } from './auth';
import type { Deps } from './billing';
import type { Org } from './db';
import { sendMail, templates } from './email';
import { isCardlessTrial } from './entitlement';
import { HttpError } from './http';

/**
 * The 14-day Team trial, without a card. It is an ordinary subscription row (status "trialing", no Stripe
 * subscription) whose end date is the licence's expiry, so everything that already gates Team features
 * (rules, licence, sync, stats) works unchanged, and ends by itself. Nothing is ever charged.
 */
export const TRIAL_DAYS = 14;
export const TRIAL_SEATS = 5;
const DAY = 86_400_000;

const consoleUrl = (d: Deps, org: Org, hash: string) => `${d.env.SITE_URL}${org.locale === 'en' ? '/en' : ''}/app/#${hash}`;

export async function startTrial(d: Deps, org: Org, user: User): Promise<{ ends_at: string; seats: number }> {
  if (await d.db.getSubscription(org.id)) throw new HttpError(409, 'trial_unavailable'); // already has (or had) a plan
  const claim = await d.db.claimTrial(org.id, user.id);
  if (claim !== 'ok') throw new HttpError(409, claim === 'org_used' ? 'trial_used' : 'trial_used_by_you');
  const ends = new Date(d.now() + TRIAL_DAYS * DAY).toISOString();
  await d.db.upsertSubscription({
    org_id: org.id,
    stripe_subscription_id: null,
    status: 'trialing',
    plan: 'team',
    billing_interval: null,
    seats: TRIAL_SEATS,
    collection_method: null,
    current_period_end: ends,
    cancel_at_period_end: false,
    past_due_since: null,
    trial_notice: 0,
  });
  await d.db.audit({ org_id: org.id, actor_id: user.id, action: 'trial.start', meta: { days: TRIAL_DAYS, seats: TRIAL_SEATS } });
  const t = templates.trialStarted(org.locale, org.name, ends, TRIAL_SEATS, consoleUrl(d, org, '/'));
  await sendMail(d.env, { to: await d.db.billingContacts(org.id), ...t }, d.fetch).catch((e: Error) => console.error(`[api] trial email: ${e.message}`));
  return { ends_at: ends, seats: TRIAL_SEATS };
}

/**
 * Reminder emails for card-less trials: 3 days before the end, on the last day, and once it has ended. Each is
 * sent once (subscriptions.trial_notice); a missed day catches up with the stage that applies now.
 * Run by the daily job.
 */
export async function sendTrialNotices(d: Deps): Promise<number> {
  const now = d.now();
  const due = await d.db.trialsDue(new Date(now + 3 * DAY).toISOString());
  let sent = 0;
  for (const s of due) {
    if (!isCardlessTrial(s) || !s.current_period_end) continue;
    const end = Date.parse(s.current_period_end);
    const left = end - now;
    const have = s.trial_notice ?? 0;
    const stage = left <= 0 ? 3 : left <= DAY ? 2 : 1;
    if (stage <= have) continue;
    const org = await d.db.getOrg(s.org_id);
    if (!org) continue;
    const link = consoleUrl(d, org, '/billing');
    const mail =
      stage === 3 ? templates.trialEnded(org.locale, org.name, link) : templates.trialEnding(org.locale, org.name, stage === 2 ? 1 : Math.max(2, Math.ceil(left / DAY)), s.current_period_end, link);
    await sendMail(d.env, { to: await d.db.billingContacts(org.id), ...mail }, d.fetch);
    await d.db.setTrialNotice(org.id, stage);
    sent++;
  }
  return sent;
}
