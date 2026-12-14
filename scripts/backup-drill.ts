/**
 * Backup and restore drill, run against a REAL Postgres (the same image Supabase uses locally), with
 * fabricated data only. Proves the procedure in docs/LAUNCH.md ("Backups and restore"): a custom-format
 * pg_dump of the `public` schema (tables, policies, privileges and data) plus auth.users (which members and
 * audit rows point to), a simulated disaster (the database is dropped), a fresh database, pg_restore, then checks that
 *   - every table has the same row count and the same content fingerprint,
 *   - row-level security still holds (a member sees only their own organisation; admin data needs aal2),
 *   - identity sequences and the audit log keep working after the restore.
 *
 *   npm run db:drill          (needs Docker and the image from `npm run db:start`, or pulls it)
 *
 * The container is named sendsure-drill-<pid> and is removed at the end; nothing else is touched.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const IMAGE = process.env.DRILL_IMAGE ?? 'public.ecr.aws/supabase/postgres:17.12.0.006';
const NAME = `sendsure-drill-${process.pid}`;
const MIGRATIONS = join(import.meta.dirname, '../supabase/migrations');

const docker = (args: string[], input?: string) => {
  const r = spawnSync('docker', args, { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`docker ${args.join(' ')}\n${r.stderr}`);
  return r.stdout;
};
/** Runs SQL in the container as superuser against one database; returns rows as text. */
const psql = (db: string, sql: string, role?: string) =>
  docker(['exec', '-i', NAME, 'psql', '-U', 'postgres', '-h', 'localhost', '-d', db, '-v', 'ON_ERROR_STOP=1', '-tAq'], role ? `set role ${role};\n${sql}` : sql).trim();

// What a Supabase project has before our migrations run: Supabase's default privileges on public (the migrations
// then revoke what clients must not have), and the auth pieces our policies call.
const STUB = `
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create or replace function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
`;

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SEED = `
insert into auth.users (id, email) values ('${U(1)}', 'owner@example.com'), ('${U(2)}', 'admin@example.com'), ('${U(3)}', 'member@example.com'), ('${U(4)}', 'outsider@example.com');
insert into public.orgs (id, name, billing_name, tax_id) values ('${U(100)}', 'บริษัท ตัวอย่าง จำกัด', 'บริษัท ตัวอย่าง จำกัด', '0105556000001'), ('${U(200)}', 'Other Co', null, null);
insert into public.org_members (org_id, user_id, email, role) values
  ('${U(100)}', '${U(1)}', 'owner@example.com', 'owner'), ('${U(100)}', '${U(2)}', 'admin@example.com', 'admin'),
  ('${U(100)}', '${U(3)}', 'member@example.com', 'member'), ('${U(200)}', '${U(4)}', 'outsider@example.com', 'owner');
insert into public.subscriptions (org_id, stripe_subscription_id, status, seats) values ('${U(100)}', 'sub_drill', 'active', 5);
insert into public.invoices (org_id, stripe_invoice_id, number, kind, currency, subtotal, total, paid_at, seller, buyer, lines)
  values ('${U(100)}', 'in_drill', 'RC-2026-000001', 'receipt', 'thb', 30000, 30000, now(), '{}', '{}', '[]');
select public.next_doc_number('RC', 2026);
insert into public.org_rules (org_id, rules, stats_enabled) values ('${U(100)}', '[{"name":"โครงการสมมติ","terms":["Project Falcon"]}]', true);
insert into public.licenses (org_id, kid, expires_at) values ('${U(100)}', 'dev1', now() + interval '30 days');
select public.add_stats('${U(100)}', 'batch1', '[{"day":"2026-12-14","type":"PHONE","count":3}]'::jsonb);
select public.write_audit('${U(100)}', '${U(1)}', 'rules.save', '1', '{"rules":1}'::jsonb);
select public.write_audit('${U(100)}', '${U(1)}', 'licence.rotate');
insert into public.demo_requests (topic, name, email, message) values ('demo', 'สมชาย ตัวอย่าง', 'somchai@example.com', 'ขอเดโม (ข้อมูลสมมติ)');
`;

/** One line per table: name, row count, md5 of all rows' text. Identical before and after = nothing lost or altered. */
const FINGERPRINT = `
do $$ declare t text; begin
  create temp table fp (tbl text, n bigint, h text);
  for t in select tablename from pg_tables where schemaname = 'public' order by 1 loop
    execute format('insert into fp select %L, count(*), coalesce(md5(string_agg(x::text, ''|'' order by x::text)), '''') from public.%I x', t, t);
  end loop;
  insert into fp select 'auth.users', count(*), md5(string_agg(x::text, '|' order by x::text)) from auth.users x;
end $$;
select tbl || ' ' || n || ' ' || h from fp order by 1;
`;

function step(msg: string) {
  console.log(`\n▸ ${msg}`);
}
function check(ok: boolean, msg: string) {
  console.log(`  ${ok ? '✓' : '✗'} ${msg}`);
  if (!ok) throw new Error(`drill failed: ${msg}`);
}

try {
  step(`starting ${IMAGE} as ${NAME}`);
  docker(['run', '-d', '--rm', '--name', NAME, '-e', 'POSTGRES_PASSWORD=drill', IMAGE]);
  for (let i = 0; i < 60; i++) {
    if (spawnSync('docker', ['exec', NAME, 'pg_isready', '-U', 'postgres', '-h', 'localhost']).status === 0) break;
    await new Promise((r) => setTimeout(r, 2000));
  }

  step('creating the database from the migrations, with fabricated data');
  psql('postgres', 'create database app');
  psql('app', STUB);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) psql('app', readFileSync(join(MIGRATIONS, f), 'utf8'));
  psql('app', SEED);
  const before = psql('app', FINGERPRINT).split('\n');
  console.log(before.map((l) => `    ${l.split(' ').slice(0, 2).join(' ')}`).join('\n'));
  check(before.length >= 15, `${before.length} tables fingerprinted`);

  step('backup: pg_dump, custom format: the public schema, and auth.users (members point to it)');
  docker(['exec', NAME, 'sh', '-c', 'pg_dump -U postgres -h localhost -Fc --no-owner -n public -f /tmp/public.dump app && pg_dump -U postgres -h localhost -Fc --no-owner -t auth.users -f /tmp/users.dump app']);
  const toc = docker(['exec', NAME, 'pg_restore', '-l', '/tmp/public.dump']) + docker(['exec', NAME, 'pg_restore', '-l', '/tmp/users.dump']);
  check(/TABLE public org_rules/.test(toc) && /TABLE public audit_log/.test(toc) && /TABLE auth users/.test(toc), 'the dumps list our tables');

  step('disaster: the database is dropped');
  psql('postgres', 'drop database app with (force)');
  check(psql('postgres', "select count(*) from pg_database where datname = 'app'") === '0', 'database "app" is gone');

  step('restore into a fresh database');
  psql('postgres', 'create database app');
  psql('app', STUB); // the auth schema is Supabase's own; users come back from their own dump
  psql('app', 'drop schema public cascade'); // a new project starts with an empty public schema; the dump creates it
  docker([
    'exec',
    NAME,
    'sh',
    '-c',
    `pg_restore -U postgres -h localhost --data-only --exit-on-error -d app /tmp/users.dump && pg_restore -U postgres -h localhost --no-owner --exit-on-error -d app /tmp/public.dump`,
  ]);
  // Every Supabase project already has these on its public schema (the dump of one schema does not carry them).
  psql('app', 'grant usage on schema public to anon, authenticated, service_role; grant usage on schema auth to anon, authenticated, service_role');
  const after = psql('app', FINGERPRINT).split('\n');
  check(JSON.stringify(after) === JSON.stringify(before), 'every table has the same rows (count and content fingerprint)');

  step('after the restore');
  check(psql('app', `select count(*) from public.licenses`) === '1', 'licences are back');
  psql('app', `select public.write_audit('${U(100)}', '${U(1)}', 'drill.after_restore')`);
  check(psql('app', `select max(id) - min(id) from public.audit_log`) === '2', 'the audit log\'s identity sequence continues after the restore');
  check(psql('app', `select public.next_doc_number('RC', 2026)`) === 'RC-2026-000002', 'document numbers continue without a gap or a repeat');
  check(psql('app', `select public.rate_hit('drill', 60, 1)`) === 't', 'functions work');

  step('row-level security after the restore');
  const asMember = (uid: string, aal: string, sql: string) =>
    psql('app', `select set_config('request.jwt.claim.sub', '${uid}', false), set_config('request.jwt.claims', '{"sub":"${uid}","aal":"${aal}"}', false); ${sql}`, 'authenticated').split('\n').at(-1);
  check(asMember(U(3), 'aal1', 'select string_agg(name, \',\') from public.orgs') === 'บริษัท ตัวอย่าง จำกัด', 'a member sees only their own organisation');
  check(asMember(U(2), 'aal1', 'select count(*) from public.licenses') === '0' && asMember(U(2), 'aal2', 'select count(*) from public.licenses') === '1', 'admin data needs a second factor (aal2)');
  check(asMember(U(4), 'aal1', 'select count(*) from public.org_rules') === '0', 'an outsider sees none of its rules');

  console.log('\nBackup and restore drill passed.');
} catch (e) {
  console.error(`\n${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  spawnSync('docker', ['rm', '-f', NAME], { stdio: 'ignore' });
  void execFileSync;
}
