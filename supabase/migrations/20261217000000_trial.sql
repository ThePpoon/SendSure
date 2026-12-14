-- 14-day Team trial without a card. It uses the same subscription row and the same licence expiry as a paid plan:
-- status 'trialing', no Stripe subscription, current_period_end = the end of the trial.

alter table public.subscriptions alter column stripe_subscription_id drop not null;
-- 0 none sent · 1 "3 days left" sent · 2 "last day" sent · 3 "ended" sent
alter table public.subscriptions add column trial_notice smallint not null default 0 check (trial_notice between 0 and 3);

-- One trial per organisation, and (checked by the API) one per person who created organisations.
alter table public.orgs add column trial_used_at timestamptz;
