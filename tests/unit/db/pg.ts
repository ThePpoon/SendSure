import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Real Postgres (PGlite, WASM) with just enough of Supabase around it to run our migrations: the
 * anon / authenticated / service_role roles, Supabase's default grants, and auth.users + auth.uid()
 * (which reads the JWT subject the same way PostgREST sets it).
 */
const SUPABASE_STUB = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`;

const MIGRATIONS = join(__dirname, '../../../supabase/migrations');

let snapshot: Promise<File | Blob> | null = null;

/** A database with every migration applied. Migrated once per test file, then cloned from a snapshot. */
export async function freshDb(): Promise<PGlite> {
  snapshot ??= (async () => {
    const db = new PGlite();
    await db.exec(SUPABASE_STUB);
    for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
      await db.exec(readFileSync(join(MIGRATIONS, f), 'utf8'));
    }
    const dump = await db.dumpDataDir('none');
    await db.close();
    return dump;
  })();
  return new PGlite({ loadDataDir: await snapshot });
}

/** Run as a signed-in user (role authenticated, JWT subject = userId), like PostgREST does. */
export async function asUser<T>(db: PGlite, userId: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role ${userId ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${userId ?? ''}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

export const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
