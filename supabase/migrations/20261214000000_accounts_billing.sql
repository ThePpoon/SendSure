-- Phase 2: accounts, organisations, seats, subscriptions, invoices, demo requests.
--
-- Hard rule: nothing here can hold what users type, attach or what SendSure detects. Only accounts,
-- billing, licences (Phase 3) and organisation rules (Phase 3) are stored server-side.
--
-- Access model
--   * The console (browser) reads with the user's JWT; row-level security limits every row to members.
--   * Everything that changes money, seats or membership goes through the API (service role), or through
--     the SECURITY DEFINER functions below, which check the caller's role themselves.

create type public.member_role as enum ('owner', 'admin', 'member');

-- ------------------------------------------------------------------ organisations

create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  locale text not null default 'th' check (locale in ('th', 'en')),
  -- Buyer details printed on receipts / tax invoices.
  billing_name text check (billing_name is null or char_length(billing_name) <= 200),
  billing_address text check (billing_address is null or char_length(billing_address) <= 500),
  tax_id text check (tax_id is null or tax_id ~ '^[0-9]{13}$'),
  branch text check (branch is null or char_length(branch) <= 60), -- 'สำนักงานใหญ่' or a branch number
  billing_email text check (billing_email is null or billing_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  stripe_customer_id text unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.org_members (
  org_id uuid not null references public.orgs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null,
  role public.member_role not null default 'member',
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index org_members_user on public.org_members (user_id);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role public.member_role not null default 'member' check (role <> 'owner'),
  -- SHA-256 of the token in the invite link; the token itself is never stored.
  token_hash text not null unique,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at timestamptz
);
create unique index invites_one_open_per_email on public.invites (org_id, lower(email)) where accepted_at is null and revoked_at is null;

-- ------------------------------------------------------------------ billing (written by the Stripe webhook only)

create table public.subscriptions (
  org_id uuid primary key references public.orgs (id) on delete cascade,
  stripe_subscription_id text not null unique,
  status text not null, -- Stripe's status: active, trialing, past_due, canceled, unpaid, incomplete, …
  plan text not null default 'team',
  billing_interval text check (billing_interval in ('month', 'year')),
  seats integer not null check (seats > 0),
  collection_method text check (collection_method in ('charge_automatically', 'send_invoice')),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  -- First time payment failed in the current run of failures; drives the 14-day grace period.
  past_due_since timestamptz,
  -- Period end we already sent the "expiring soon" email for.
  expiring_notice_for timestamptz,
  updated_at timestamptz not null default now()
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  stripe_invoice_id text not null unique,
  -- Our own running document number (e.g. RC-2026-000001), allocated once per paid invoice.
  number text not null unique,
  kind text not null check (kind in ('tax_invoice', 'receipt')),
  currency text not null,
  subtotal bigint not null, -- smallest unit (satang)
  tax bigint not null default 0,
  total bigint not null,
  period_start timestamptz,
  period_end timestamptz,
  paid_at timestamptz not null,
  -- Snapshots at the time of payment, so later edits don't change issued documents.
  seller jsonb not null,
  buyer jsonb not null,
  lines jsonb not null,
  hosted_invoice_url text,
  created_at timestamptz not null default now()
);
create index invoices_org on public.invoices (org_id, paid_at desc);

create table public.doc_counters (
  prefix text not null,
  year integer not null,
  last integer not null default 0,
  primary key (prefix, year)
);

-- Stripe event ids already processed (webhook idempotency).
create table public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ website

create table public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('demo', 'team', 'enterprise', 'support', 'other')),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  company text check (company is null or char_length(company) <= 160),
  company_size text check (company_size is null or char_length(company_size) <= 20),
  message text not null check (char_length(message) between 1 and 4000),
  status text not null default 'new' check (status in ('new', 'contacted', 'won', 'lost', 'spam')),
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ helpers

-- Is the current user a member of the org (optionally with one of the given roles)?
create function public.is_member(p_org uuid, p_roles public.member_role[] default null)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.org_members
    where org_id = p_org and user_id = auth.uid() and (p_roles is null or role = any (p_roles))
  );
$$;

-- Next document number for a prefix and year: RC-2026-000001. Gap-free per (prefix, year).
create function public.next_doc_number(p_prefix text, p_year integer)
returns text
language plpgsql security definer set search_path = public
as $$
declare n integer;
begin
  insert into public.doc_counters (prefix, year, last) values (p_prefix, p_year, 1)
  on conflict (prefix, year) do update set last = public.doc_counters.last + 1
  returning last into n;
  return p_prefix || '-' || p_year || '-' || lpad(n::text, 6, '0');
end;
$$;

-- Remove a member. Admins/owners remove others; anyone may leave; only an owner may remove an owner,
-- and the last owner can never be removed.
create function public.remove_member(p_org uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  target public.member_role;
  owners integer;
begin
  select role into target from public.org_members where org_id = p_org and user_id = p_user;
  if target is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_user <> auth.uid() and not public.is_member(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if target = 'owner' then
    if p_user <> auth.uid() and not public.is_member(p_org, array['owner']::public.member_role[]) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    select count(*) into owners from public.org_members where org_id = p_org and role = 'owner';
    if owners <= 1 then raise exception 'last_owner' using errcode = 'P0001'; end if;
  end if;
  delete from public.org_members where org_id = p_org and user_id = p_user;
end;
$$;

-- Change a member's role. Owners only; the last owner can't be demoted.
create function public.set_member_role(p_org uuid, p_user uuid, p_role public.member_role)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  current_role_ public.member_role;
  owners integer;
begin
  if not public.is_member(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select role into current_role_ from public.org_members where org_id = p_org and user_id = p_user;
  if current_role_ is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if current_role_ = 'owner' and p_role <> 'owner' then
    select count(*) into owners from public.org_members where org_id = p_org and role = 'owner';
    if owners <= 1 then raise exception 'last_owner' using errcode = 'P0001'; end if;
  end if;
  update public.org_members set role = p_role where org_id = p_org and user_id = p_user;
end;
$$;

-- Revoke an open invite. Owners/admins only.
create function public.revoke_invite(p_invite uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare o uuid;
begin
  select org_id into o from public.invites where id = p_invite and accepted_at is null and revoked_at is null;
  if o is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if not public.is_member(o, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.invites set revoked_at = now() where id = p_invite;
end;
$$;

-- ------------------------------------------------------------------ row-level security

alter table public.orgs enable row level security;
alter table public.org_members enable row level security;
alter table public.invites enable row level security;
alter table public.subscriptions enable row level security;
alter table public.invoices enable row level security;
alter table public.doc_counters enable row level security;
alter table public.stripe_events enable row level security;
alter table public.demo_requests enable row level security;

create policy orgs_read on public.orgs for select to authenticated using (public.is_member(id));
create policy orgs_update on public.orgs for update to authenticated
  using (public.is_member(id, array['owner', 'admin']::public.member_role[]))
  with check (public.is_member(id, array['owner', 'admin']::public.member_role[]));

create policy members_read on public.org_members for select to authenticated using (public.is_member(org_id));
create policy invites_read on public.invites for select to authenticated
  using (public.is_member(org_id, array['owner', 'admin']::public.member_role[]));
create policy subscriptions_read on public.subscriptions for select to authenticated using (public.is_member(org_id));
create policy invoices_read on public.invoices for select to authenticated using (public.is_member(org_id));
-- doc_counters, stripe_events, demo_requests: no policies → service role only.

-- Admins may edit the organisation's name, language and buyer details, nothing else (not the Stripe link).
revoke insert, update, delete on public.orgs from anon, authenticated;
grant update (name, locale, billing_name, billing_address, tax_id, branch, billing_email) on public.orgs to authenticated;
revoke insert, update, delete on public.org_members, public.invites, public.subscriptions, public.invoices from anon, authenticated;
revoke all on public.doc_counters, public.stripe_events, public.demo_requests from anon, authenticated;

revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

revoke execute on function public.next_doc_number(text, integer) from public, anon, authenticated;
revoke execute on function public.remove_member(uuid, uuid) from public, anon;
revoke execute on function public.set_member_role(uuid, uuid, public.member_role) from public, anon;
revoke execute on function public.revoke_invite(uuid) from public, anon;
revoke execute on function public.is_member(uuid, public.member_role[]) from public, anon;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, public.member_role) to authenticated;
grant execute on function public.revoke_invite(uuid) to authenticated;
grant execute on function public.is_member(uuid, public.member_role[]) to authenticated;
grant execute on function public.next_doc_number(text, integer) to service_role;
