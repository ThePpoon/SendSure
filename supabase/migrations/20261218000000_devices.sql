-- Deployment status: how many devices synced, and when. Counts only.
--
-- Each extension install makes one random id the first time it syncs (never before: with no licence nothing is
-- sent). The server stores only SHA-256(org id + that id): not linkable across organisations, not tied to a person,
-- a user agent or an address, and meaningless without the install. Rows not seen for 90 days are deleted.

create table public.org_devices (
  org_id uuid not null references public.orgs (id) on delete cascade,
  device text not null check (device ~ '^[0-9a-f]{64}$'),
  first_seen timestamptz not null default now(),
  last_sync timestamptz not null default now(),
  rules_version integer not null default 0,
  primary key (org_id, device)
);
alter table public.org_devices enable row level security;
revoke all on public.org_devices from anon, authenticated;

create function public.record_device(p_org uuid, p_device text, p_version integer)
returns void
language sql security definer set search_path = public
as $$
  insert into public.org_devices (org_id, device, rules_version) values (p_org, p_device, p_version)
  on conflict (org_id, device) do update set last_sync = now(), rules_version = excluded.rules_version
$$;
revoke execute on function public.record_device(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.record_device(uuid, text, integer) to service_role;

-- What the console shows: three numbers and a time, for owners and admins with a second factor.
create function public.deployment_status(p_org uuid)
returns table (devices_7d integer, devices_total integer, on_latest integer, last_sync timestamptz)
language plpgsql stable security definer set search_path = public
as $$
declare latest integer;
begin
  if not public.is_member(p_org, array['owner', 'admin']::public.member_role[]) or not public.is_aal2() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select coalesce(version, 0) into latest from public.org_rules where org_id = p_org;
  return query
    select count(*) filter (where d.last_sync > now() - interval '7 days')::integer,
           count(*)::integer,
           count(*) filter (where d.last_sync > now() - interval '7 days' and d.rules_version = coalesce(latest, 0))::integer,
           max(d.last_sync)
    from public.org_devices d where d.org_id = p_org;
end;
$$;
revoke execute on function public.deployment_status(uuid) from public, anon;
grant execute on function public.deployment_status(uuid) to authenticated;
