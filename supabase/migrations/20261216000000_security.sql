-- Security hardening (Part A of the security backlog).
--
--   * audit_log: who did what, when. Never user content: ids, counts, versions, roles.
--   * rate_limits: fixed-window counters keyed by user id / licence id / org id. Never an IP address
--     (hard rule: we store no IPs). Per-IP limits are Cloudflare's job (docs/LAUNCH.md).
--   * MFA: owner/admin data is readable only from a session that completed a second factor (aal2).
--   * orgs can no longer be updated straight from the browser: edits go through the API, which
--     validates, asks for a fresh sign-in before billing changes, and writes the audit log.
--   * invoices outlive their organisation (Thai tax documents must be kept for 5 years).

-- ------------------------------------------------------------------ helpers

-- True when the session's JWT says a second factor was completed (Supabase sets aal = 'aal2').
create function public.is_aal2()
returns boolean
language sql stable
as $$ select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' $$;

-- ------------------------------------------------------------------ audit log

create table public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid references public.orgs (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  actor_email text check (actor_email is null or char_length(actor_email) <= 320),
  -- e.g. rules.save, licence.issue, licence.rotate, licence.reveal, member.remove, billing.checkout
  action text not null check (action ~ '^[a-z_]+(\.[a-z_]+)*$' and char_length(action) <= 60),
  -- What it acted on: an id or a short label, never free text typed by users of the extension.
  target text check (target is null or char_length(target) <= 200),
  -- Small, content-free details (counts, versions, roles).
  meta jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object' and pg_column_size(meta) <= 2000),
  created_at timestamptz not null default now()
);
create index audit_log_org on public.audit_log (org_id, created_at desc);

-- Writes one audit row. Called by the API (service role) and by the SQL functions below.
create function public.write_audit(p_org uuid, p_actor uuid, p_action text, p_target text default null, p_meta jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.audit_log (org_id, actor_id, actor_email, action, target, meta)
  values (p_org, p_actor, (select email from auth.users where id = p_actor), p_action, p_target, coalesce(p_meta, '{}'::jsonb));
end;
$$;

alter table public.audit_log enable row level security;
create policy audit_log_read on public.audit_log for select to authenticated
  using (org_id is not null and public.is_member(org_id, array['owner', 'admin']::public.member_role[]) and public.is_aal2());
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
revoke execute on function public.write_audit(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.write_audit(uuid, uuid, text, text, jsonb) to service_role;

-- ------------------------------------------------------------------ rate limits

create table public.rate_limits (
  key text not null check (char_length(key) <= 200),
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;

-- Counts one hit in the current fixed window; true while the key is still within p_max hits per window.
create function public.rate_hit(p_key text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n integer;
begin
  insert into public.rate_limits (key, window_start, count) values (p_key, w, 1)
  on conflict (key, window_start) do update set count = public.rate_limits.count + 1
  returning count into n;
  return n <= p_max;
end;
$$;

create function public.prune_rate_limits()
returns void
language sql security definer set search_path = public
as $$ delete from public.rate_limits where window_start < now() - interval '2 days' $$;

revoke execute on function public.rate_hit(text, integer, integer) from public, anon, authenticated;
revoke execute on function public.prune_rate_limits() from public, anon, authenticated;
grant execute on function public.rate_hit(text, integer, integer) to service_role;
grant execute on function public.prune_rate_limits() to service_role;

-- ------------------------------------------------------------------ organisations: API only

-- Name, language and buyer details used to be editable straight from the console. They now go through
-- PATCH /api/orgs/:id (validation, fresh sign-in for billing details, audit log).
revoke update on public.orgs from authenticated;
drop policy orgs_update on public.orgs;

-- ------------------------------------------------------------------ invoices outlive the organisation

alter table public.invoices alter column org_id drop not null;
alter table public.invoices drop constraint invoices_org_id_fkey;
alter table public.invoices add constraint invoices_org_id_fkey foreign key (org_id) references public.orgs (id) on delete set null;

-- ------------------------------------------------------------------ MFA: admin data needs aal2

drop policy invites_read on public.invites;
create policy invites_read on public.invites for select to authenticated
  using (public.is_member(org_id, array['owner', 'admin']::public.member_role[]) and public.is_aal2());
drop policy licenses_read on public.licenses;
create policy licenses_read on public.licenses for select to authenticated
  using (public.is_member(org_id, array['owner', 'admin']::public.member_role[]) and public.is_aal2());
drop policy org_stats_read on public.org_stats;
create policy org_stats_read on public.org_stats for select to authenticated
  using (public.is_member(org_id, array['owner', 'admin']::public.member_role[]) and public.is_aal2());

-- ------------------------------------------------------------------ member functions: aal2 + audit

create or replace function public.remove_member(p_org uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  target public.member_role;
  owners integer;
begin
  select role into target from public.org_members where org_id = p_org and user_id = p_user;
  if target is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_user <> auth.uid() then
    if not public.is_member(p_org, array['owner', 'admin']::public.member_role[]) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    if not public.is_aal2() then raise exception 'mfa_required' using errcode = '42501'; end if;
  end if;
  if target = 'owner' then
    if p_user <> auth.uid() and not public.is_member(p_org, array['owner']::public.member_role[]) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    select count(*) into owners from public.org_members where org_id = p_org and role = 'owner';
    if owners <= 1 then raise exception 'last_owner' using errcode = 'P0001'; end if;
  end if;
  delete from public.org_members where org_id = p_org and user_id = p_user;
  perform public.write_audit(p_org, auth.uid(), case when p_user = auth.uid() then 'member.leave' else 'member.remove' end, p_user::text, jsonb_build_object('role', target));
end;
$$;

create or replace function public.set_member_role(p_org uuid, p_user uuid, p_role public.member_role)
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
  if not public.is_aal2() then raise exception 'mfa_required' using errcode = '42501'; end if;
  select role into current_role_ from public.org_members where org_id = p_org and user_id = p_user;
  if current_role_ is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if current_role_ = 'owner' and p_role <> 'owner' then
    select count(*) into owners from public.org_members where org_id = p_org and role = 'owner';
    if owners <= 1 then raise exception 'last_owner' using errcode = 'P0001'; end if;
  end if;
  update public.org_members set role = p_role where org_id = p_org and user_id = p_user;
  perform public.write_audit(p_org, auth.uid(), 'member.role', p_user::text, jsonb_build_object('from', current_role_, 'to', p_role));
end;
$$;

create or replace function public.revoke_invite(p_invite uuid)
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
  if not public.is_aal2() then raise exception 'mfa_required' using errcode = '42501'; end if;
  update public.invites set revoked_at = now() where id = p_invite;
  perform public.write_audit(o, auth.uid(), 'invite.revoke', p_invite::text);
end;
$$;

-- Plain helper for the policies above; callable by signed-in users like is_member.
revoke execute on function public.is_aal2() from public, anon;
grant execute on function public.is_aal2() to authenticated, service_role;
