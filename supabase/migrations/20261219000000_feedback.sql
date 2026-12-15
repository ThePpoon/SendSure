-- Optional, anonymous feedback from the page Chrome opens when someone uninstalls the extension.
-- A fixed reason and an optional short comment. No address, no user agent, no account, no extension id.
create table public.uninstall_feedback (
  id uuid primary key default gen_random_uuid(),
  reason text not null check (reason in ('not_needed', 'too_many_prompts', 'broke_a_site', 'slow', 'found_alternative', 'privacy', 'other')),
  comment text check (comment is null or char_length(comment) <= 500),
  created_at timestamptz not null default now()
);
alter table public.uninstall_feedback enable row level security;
revoke all on public.uninstall_feedback from anon, authenticated;
