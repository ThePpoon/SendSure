-- Phase 3: licences, organisation rules from the console, opt-in stats, staff back office.
--
-- Hard rule still applies: rules are what the organisation's admins write (like the Chrome policy they
-- replace); stats are (day, entity type, count) only. Nothing here can hold what people type or send.

-- ------------------------------------------------------------------ organisation rules (Team)

create table public.org_rules (
  org_id uuid primary key references public.orgs (id) on delete cascade,
  rules jsonb not null default '[]'::jsonb check (jsonb_typeof(rules) = 'array'),
  allow jsonb not null default '[]'::jsonb check (jsonb_typeof(allow) = 'array'),
  -- Opt-in by the organisation's admins: members' extensions send per-day counts by entity type.
  stats_enabled boolean not null default false,
  version integer not null default 0,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ licences

create table public.licenses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  kid text not null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  -- A revoked licence still verifies offline until it expires (it's signed), but can no longer sync.
  revoked_at timestamptz,
  issued_by uuid references auth.users (id) on delete set null
);
create index licenses_org on public.licenses (org_id, issued_at desc);

-- ------------------------------------------------------------------ stats (opt-in, content-free)

create table public.org_stats (
  org_id uuid not null references public.orgs (id) on delete cascade,
  day date not null,
  type text not null check (type ~ '^[A-Z_]{2,20}$'),
  count bigint not null default 0 check (count >= 0),
  primary key (org_id, day, type)
);

-- Upload batches already counted (a retried upload must not count twice).
create table public.stats_batches (
  org_id uuid not null references public.orgs (id) on delete cascade,
  batch text not null check (char_length(batch) <= 200),
  received_at timestamptz not null default now(),
  primary key (org_id, batch)
);

-- Adds one upload's counts atomically. Service role only.
create function public.add_stats(p_org uuid, p_batch text, p_rows jsonb)
returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.stats_batches (org_id, batch) values (p_org, p_batch);
  insert into public.org_stats (org_id, day, type, count)
    select p_org, (r->>'day')::date, r->>'type', (r->>'count')::bigint from jsonb_array_elements(p_rows) r
  on conflict (org_id, day, type) do update set count = public.org_stats.count + excluded.count;
  return true;
exception when unique_violation then
  return false; -- this batch was already counted
end;
$$;

-- ------------------------------------------------------------------ back office

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- For MRR: the seat price Stripe charges (smallest unit) and its currency.
alter table public.subscriptions add column unit_amount bigint, add column currency text;

-- ------------------------------------------------------------------ row-level security

alter table public.org_rules enable row level security;
alter table public.licenses enable row level security;
alter table public.org_stats enable row level security;
alter table public.stats_batches enable row level security;
alter table public.staff enable row level security;

create policy org_rules_read on public.org_rules for select to authenticated using (public.is_member(org_id));
create policy licenses_read on public.licenses for select to authenticated
  using (public.is_member(org_id, array['owner', 'admin']::public.member_role[]));
create policy org_stats_read on public.org_stats for select to authenticated
  using (public.is_member(org_id, array['owner', 'admin']::public.member_role[]));
-- Staff can see that they are staff (the console shows the back office tab); nothing else.
create policy staff_self on public.staff for select to authenticated using (user_id = auth.uid());

revoke insert, update, delete, truncate, references, trigger on public.org_rules, public.licenses, public.org_stats, public.staff from anon, authenticated;
revoke all on public.stats_batches from anon, authenticated;
revoke execute on function public.add_stats(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.add_stats(uuid, text, jsonb) to service_role;
