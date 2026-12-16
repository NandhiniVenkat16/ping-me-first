// Runs the real migration in an in-memory Postgres (PGlite) with Supabase-style roles, and checks security rules.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222';
let db;
const as = async (uid, fn) => {            // run fn as an authenticated user (RLS applies)
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false)`);
  try { return await fn(); } finally { await db.exec('reset role'); }
};
const rejects = async (p, re) => { await assert.rejects(p, re); };

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    grant usage on schema public to anon, authenticated, service_role;`);
  await db.exec(readFileSync(new URL('../supabase/migrations/20261214000000_init.sql', import.meta.url), 'utf8'));
  await db.exec(`insert into auth.users(id,email) values ('${A}','a@x.com'),('${B}','b@x.com')`);
});

test('signup creates a profile with a private ntfy topic', async () => {
  const r = await db.query('select ntfy_topic from public.profiles order by id');
  assert.equal(r.rows.length, 2); assert.match(r.rows[0].ntfy_topic, /^pmf-[0-9a-f]{32}$/);
  assert.notEqual(r.rows[0].ntfy_topic, r.rows[1].ntfy_topic);
});
test('insert: links become watchable, names need a link, server controls status', async () => {
  await as(A, async () => {
    await db.exec(`insert into public.alerts(type,item,cond) values ('price','https://shop.com/p/1','60000'),('tickets','Jailer 2','Coimbatore')`);
    const r = (await db.query('select item,status,target,user_id from public.alerts order by id')).rows;
    assert.equal(r[0].status, 'watching'); assert.equal(r[0].target, 'https://shop.com/p/1'); assert.equal(r[0].user_id, A);
    assert.equal(r[1].status, 'needs_link'); assert.equal(r[1].target, null);
    await rejects(db.exec(`insert into public.alerts(type,item) values ('price','https://bad link.com')`), /bad_link/);
    await rejects(db.exec(`insert into public.alerts(type,item,status) values ('price','x','triggered')`), /permission denied/);
    await rejects(db.exec(`insert into public.alerts(type,item) values ('bogus','x')`), /check constraint/);
  });
});
test('users cannot see or change other users’ alerts', async () => {
  await as(B, async () => {
    assert.equal((await db.query('select * from public.alerts')).rows.length, 0);
    await db.exec('update public.alerts set active=false'); await db.exec('delete from public.alerts');
  });
  await as(A, async () => assert.equal((await db.query('select * from public.alerts')).rows.length, 2));
  await as(B, async () => rejects(db.exec(`insert into public.alerts(user_id,type,item) values ('${A}','price','x')`), /permission denied/));
});
test('pause/resume keeps status in step; users cannot fake results', async () => {
  await as(A, async () => {
    await db.exec(`update public.alerts set active=false where item like 'https%'`);
    assert.equal((await db.query(`select status from public.alerts where item like 'https%'`)).rows[0].status, 'paused');
    await db.exec(`update public.alerts set active=true where item like 'https%'`);
    assert.equal((await db.query(`select status from public.alerts where item like 'https%'`)).rows[0].status, 'watching');
    await rejects(db.exec(`update public.alerts set status='triggered'`), /permission denied/);
    await rejects(db.exec(`update public.alerts set target='http://evil.com'`), /permission denied/);
  });
});
test('50 alert limit', async () => {
  await as(B, async () => {
    for (let i = 0; i < 50; i++) await db.exec(`insert into public.alerts(type,item) values ('stock','https://s.com/${i}')`);
    await rejects(db.exec(`insert into public.alerts(type,item) values ('stock','https://s.com/over')`), /too_many_alerts/);
  });
});
test('targets and due_targets are server-only; shared pages are grouped', async () => {
  await as(A, async () => {
    await rejects(db.query('select * from public.targets'), /permission denied/);
    await rejects(db.query('select * from public.due_targets()'), /permission denied/);
  });
  const due = (await db.query(`select * from public.due_targets(100)`)).rows;
  assert.equal(due.length, 51);                                    // A's 1 link + B's 50
  await db.exec(`insert into public.alerts(user_id,type,item) values ('${A}','price','https://s.com/1')`); // service role, same page as one of B's
  const s1 = (await db.query(`select watchers from public.due_targets(100) where url='https://s.com/1'`)).rows[0];
  assert.equal(Number(s1.watchers), 2);                             // checked once for both people
  await db.exec(`insert into public.targets(url,next_check) values ('https://s.com/1', now() + interval '1 hour')`);
  assert.equal((await db.query(`select * from public.due_targets(100) where url='https://s.com/1'`)).rows.length, 0);
});
