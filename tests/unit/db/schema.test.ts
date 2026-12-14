import type { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';
import { asUser, freshDb, uid } from './pg';

/** The migration, run in real Postgres: row-level security, column grants and the SQL functions. */

const OWNER = uid(1);
const ADMIN = uid(2);
const MEMBER = uid(3);
const OUTSIDER = uid(4);
const ORG = uid(100);
const OTHER_ORG = uid(200);

async function seed(db: PGlite) {
  await db.exec(`
    insert into auth.users (id, email) values
      ('${OWNER}', 'owner@example.com'), ('${ADMIN}', 'admin@example.com'),
      ('${MEMBER}', 'member@example.com'), ('${OUTSIDER}', 'outsider@example.com');
    insert into public.orgs (id, name) values ('${ORG}', 'Acme'), ('${OTHER_ORG}', 'Other');
    insert into public.org_members (org_id, user_id, email, role) values
      ('${ORG}', '${OWNER}', 'owner@example.com', 'owner'),
      ('${ORG}', '${ADMIN}', 'admin@example.com', 'admin'),
      ('${ORG}', '${MEMBER}', 'member@example.com', 'member'),
      ('${OTHER_ORG}', '${OUTSIDER}', 'outsider@example.com', 'owner');
    insert into public.subscriptions (org_id, stripe_subscription_id, status, seats) values ('${ORG}', 'sub_1', 'active', 5);
    insert into public.invites (org_id, email, token_hash) values ('${ORG}', 'new@example.com', 'h1');
    insert into public.demo_requests (topic, name, email, message) values ('demo', 'Somchai', 'somchai@example.com', 'hello');
  `);
}

describe('database schema (PGlite)', () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await freshDb();
    await seed(db);
  });

  it('members see only their own organisation', async () => {
    const rows = await asUser(db, MEMBER, () => db.query<{ name: string }>('select name from public.orgs'));
    expect(rows.rows.map((r) => r.name)).toEqual(['Acme']);
    const subs = await asUser(db, OUTSIDER, () => db.query('select * from public.subscriptions'));
    expect(subs.rows).toHaveLength(0);
  });

  it('anonymous visitors see nothing', async () => {
    for (const table of ['orgs', 'org_members', 'invites', 'subscriptions', 'invoices']) {
      const r = await asUser(db, null, () => db.query(`select * from public.${table}`).catch(() => ({ rows: [] })));
      expect(r.rows, table).toHaveLength(0);
    }
  });

  it('demo requests, Stripe events and counters are closed to every client', async () => {
    for (const user of [null, OWNER]) {
      for (const table of ['demo_requests', 'stripe_events', 'doc_counters']) {
        await expect(asUser(db, user, () => db.query(`select * from public.${table}`)), table).rejects.toThrow(/permission denied/);
      }
    }
  });

  it('only owners and admins see invites', async () => {
    expect((await asUser(db, ADMIN, () => db.query('select * from public.invites'))).rows).toHaveLength(1);
    expect((await asUser(db, MEMBER, () => db.query('select * from public.invites'))).rows).toHaveLength(0);
  });

  it('admins can edit buyer details but not the Stripe link; members can edit nothing', async () => {
    await asUser(db, ADMIN, () => db.query(`update public.orgs set billing_name = 'Acme Co., Ltd.', tax_id = '0105556000001' where id = $1`, [ORG]));
    const r = await db.query<{ billing_name: string }>('select billing_name from public.orgs where id = $1', [ORG]);
    expect(r.rows[0]!.billing_name).toBe('Acme Co., Ltd.');
    await expect(asUser(db, ADMIN, () => db.query(`update public.orgs set stripe_customer_id = 'cus_x' where id = $1`, [ORG]))).rejects.toThrow(
      /permission denied/,
    );
    const m = await asUser(db, MEMBER, () => db.query(`update public.orgs set name = 'Hacked' where id = $1 returning id`, [ORG]));
    expect(m.rows).toHaveLength(0); // RLS: no row matches
  });

  it('nobody can grant themselves seats or a subscription from the browser', async () => {
    await expect(asUser(db, OWNER, () => db.query(`update public.subscriptions set seats = 999 where org_id = $1`, [ORG]))).rejects.toThrow(
      /permission denied/,
    );
    await expect(asUser(db, OUTSIDER, () => db.query(`insert into public.org_members (org_id, user_id, email) values ($1, $2, 'x@example.com')`, [ORG, OUTSIDER]))).rejects.toThrow(
      /permission denied/,
    );
  });

  it('clients cannot truncate tables (TRUNCATE ignores row-level security)', async () => {
    for (const table of ['orgs', 'org_members', 'subscriptions', 'invoices']) {
      await expect(asUser(db, OWNER, () => db.query(`truncate public.${table} cascade`)), table).rejects.toThrow(/permission denied/);
    }
  });

  it('rejects malformed tax IDs and emails', async () => {
    await expect(db.query(`update public.orgs set tax_id = '12345' where id = $1`, [ORG])).rejects.toThrow(/check/);
    await expect(db.query(`insert into public.demo_requests (topic, name, email, message) values ('demo', 'a', 'not-an-email', 'x')`)).rejects.toThrow(/check/);
  });

  it('remove_member: admins remove members, members cannot remove others, the last owner stays', async () => {
    await expect(asUser(db, MEMBER, () => db.query('select public.remove_member($1, $2)', [ORG, ADMIN]))).rejects.toThrow(/forbidden/);
    await expect(asUser(db, ADMIN, () => db.query('select public.remove_member($1, $2)', [ORG, OWNER]))).rejects.toThrow(/forbidden/);
    await expect(asUser(db, OWNER, () => db.query('select public.remove_member($1, $2)', [ORG, OWNER]))).rejects.toThrow(/last_owner/);
    await asUser(db, ADMIN, () => db.query('select public.remove_member($1, $2)', [ORG, MEMBER]));
    const left = await db.query('select user_id from public.org_members where org_id = $1', [ORG]);
    expect(left.rows).toHaveLength(2);
  });

  it('members may leave on their own', async () => {
    await asUser(db, MEMBER, () => db.query('select public.remove_member($1, $2)', [ORG, MEMBER]));
    const r = await db.query('select 1 from public.org_members where user_id = $1', [MEMBER]);
    expect(r.rows).toHaveLength(0);
  });

  it('set_member_role: owners only, and the last owner cannot be demoted', async () => {
    await expect(asUser(db, ADMIN, () => db.query(`select public.set_member_role($1, $2, 'owner')`, [ORG, ADMIN]))).rejects.toThrow(/forbidden/);
    await expect(asUser(db, OWNER, () => db.query(`select public.set_member_role($1, $2, 'member')`, [ORG, OWNER]))).rejects.toThrow(/last_owner/);
    await asUser(db, OWNER, () => db.query(`select public.set_member_role($1, $2, 'owner')`, [ORG, ADMIN]));
    await asUser(db, OWNER, () => db.query(`select public.set_member_role($1, $2, 'member')`, [ORG, OWNER]));
    const r = await db.query<{ role: string }>('select role from public.org_members where user_id = $1', [OWNER]);
    expect(r.rows[0]!.role).toBe('member');
  });

  it('revoke_invite: admins only', async () => {
    const inv = (await db.query<{ id: string }>('select id from public.invites')).rows[0]!.id;
    await expect(asUser(db, MEMBER, () => db.query('select public.revoke_invite($1)', [inv]))).rejects.toThrow(/forbidden/);
    await asUser(db, ADMIN, () => db.query('select public.revoke_invite($1)', [inv]));
    const r = await db.query<{ revoked_at: string | null }>('select revoked_at from public.invites where id = $1', [inv]);
    expect(r.rows[0]!.revoked_at).not.toBeNull();
  });

  it('one open invite per email per organisation', async () => {
    await expect(db.query(`insert into public.invites (org_id, email, token_hash) values ($1, 'NEW@example.com', 'h2')`, [ORG])).rejects.toThrow(/unique/);
  });

  it('next_doc_number is gap-free per prefix and year, and closed to clients', async () => {
    const next = async () => (await db.query<{ n: string }>(`select public.next_doc_number('RC', 2026) as n`)).rows[0]!.n;
    expect(await next()).toBe('RC-2026-000001');
    expect(await next()).toBe('RC-2026-000002');
    expect((await db.query<{ n: string }>(`select public.next_doc_number('RC', 2027) as n`)).rows[0]!.n).toBe('RC-2027-000001');
    await expect(asUser(db, OWNER, () => db.query(`select public.next_doc_number('RC', 2026)`))).rejects.toThrow(/permission denied/);
  });

  it('no table has a column for message content, files or detected values', async () => {
    const cols = await db.query<{ table_name: string; column_name: string }>(
      `select table_name, column_name from information_schema.columns where table_schema = 'public'`,
    );
    const names = cols.rows.map((c) => `${c.table_name}.${c.column_name}`);
    // demo_requests.message is the contact-form text the visitor wrote to us, not product content.
    const suspicious = names.filter((n) => /(prompt|content|detected|span|original|file|payload|text)/i.test(n) && n !== 'demo_requests.message');
    expect(suspicious).toEqual([]);
  });
});

describe('phase 3 tables (PGlite)', () => {
  let db: PGlite;
  beforeEach(async () => {
    db = await freshDb();
    await seed(db);
    await db.exec(`
      insert into public.org_rules (org_id, rules, stats_enabled) values ('${ORG}', '[{"name":"x","terms":["Falcon"]}]', true);
      insert into public.licenses (org_id, kid, expires_at) values ('${ORG}', 'dev1', now() + interval '30 days');
      insert into public.org_stats (org_id, day, type, count) values ('${ORG}', '2026-12-14', 'PHONE', 3);
      insert into public.staff (user_id) values ('${OUTSIDER}');
    `);
  });

  it('members read their rules; outsiders do not; nobody writes them from the browser', async () => {
    expect((await asUser(db, MEMBER, () => db.query('select * from public.org_rules'))).rows).toHaveLength(1);
    expect((await asUser(db, OUTSIDER, () => db.query('select * from public.org_rules'))).rows).toHaveLength(0);
    await expect(asUser(db, OWNER, () => db.query(`update public.org_rules set stats_enabled = false`))).rejects.toThrow(/permission denied/);
  });

  it('licences and stats are visible to admins only', async () => {
    expect((await asUser(db, ADMIN, () => db.query('select * from public.licenses'))).rows).toHaveLength(1);
    expect((await asUser(db, MEMBER, () => db.query('select * from public.licenses'))).rows).toHaveLength(0);
    expect((await asUser(db, ADMIN, () => db.query('select * from public.org_stats'))).rows).toHaveLength(1);
    expect((await asUser(db, MEMBER, () => db.query('select * from public.org_stats'))).rows).toHaveLength(0);
  });

  it('staff rows: you can see only whether you are staff, and cannot make yourself staff', async () => {
    expect((await asUser(db, OUTSIDER, () => db.query('select * from public.staff'))).rows).toHaveLength(1);
    expect((await asUser(db, OWNER, () => db.query('select * from public.staff'))).rows).toHaveLength(0);
    await expect(asUser(db, OWNER, () => db.query(`insert into public.staff (user_id) values ('${OWNER}')`))).rejects.toThrow(/permission denied/);
  });

  it('add_stats adds counts once per batch, and only the service role may call it', async () => {
    const rows = JSON.stringify([{ day: '2026-12-14', type: 'PHONE', count: 2 }, { day: '2026-12-14', type: 'THAI_ID', count: 1 }]);
    const add = () => db.query<{ ok: boolean }>(`select public.add_stats($1, 'b1', $2::jsonb) as ok`, [ORG, rows]);
    expect((await add()).rows[0]!.ok).toBe(true);
    expect((await add()).rows[0]!.ok).toBe(false);
    const r = await db.query<{ type: string; count: string }>(`select type, count from public.org_stats where org_id = $1 order by type`, [ORG]);
    expect(r.rows.map((x) => `${x.type}=${x.count}`)).toEqual(['PHONE=5', 'THAI_ID=1']);
    await expect(asUser(db, OWNER, () => db.query(`select public.add_stats($1, 'b2', '[]'::jsonb)`, [ORG]))).rejects.toThrow(/permission denied/);
  });

  it('stats hold only a day, a type and a number', async () => {
    const cols = await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'org_stats' order by ordinal_position`);
    expect(cols.rows.map((c) => c.column_name)).toEqual(['org_id', 'day', 'type', 'count']);
    await expect(db.query(`insert into public.org_stats (org_id, day, type, count) values ($1, '2026-12-14', 'นายสมชาย ใจดี', 1)`, [ORG])).rejects.toThrow(/check/);
  });
});
