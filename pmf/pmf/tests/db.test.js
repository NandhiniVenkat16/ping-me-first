// Runs the real migration in an in-memory Postgres (PGlite) with Supabase-style roles, and checks security rules.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222';
let db;
const as = async (uid, fn, claims = '') => {      // run fn as an authenticated user (RLS applies)
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false); select set_config('request.jwt.claims','${claims}',false)`);
  try { return await fn(); } finally { await db.exec("reset role; select set_config('request.jwt.claims','',false)"); }
};
const rejects = async (p, re) => { await assert.rejects(p, re); };

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, email text, is_anonymous boolean not null default false, last_sign_in_at timestamptz, created_at timestamptz not null default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''), '{}')::jsonb $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; grant execute on function auth.jwt() to authenticated;
    grant usage on schema public to anon, authenticated, service_role;`);
  const dir = new URL('../supabase/migrations/', import.meta.url);
  for (const f of readdirSync(dir).sort()) await db.exec(readFileSync(new URL(f, dir), 'utf8'));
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

test('movie seats alerts can be created, and users can resume a triggered alert', async () => {
  await as(A, async () => {
    await db.exec(`insert into public.alerts(type,item,cond) values ('seats','https://book.com/show/1','2 seats, evening')`);
    assert.equal((await db.query(`select status from public.alerts where type='seats'`)).rows[0].status, 'watching');
  });
  await db.exec(`update public.alerts set active=false, status='triggered', triggered_at=now() where type='seats'`); // server fires it
  await as(A, async () => {
    await db.exec(`update public.alerts set active=true where type='seats'`);                                          // "Watch again"
    assert.equal((await db.query(`select status from public.alerts where type='seats'`)).rows[0].status, 'watching');
  });
});
test('email budget: take_email_slot enforces the daily cap and is server-only', async () => {
  const r = async () => (await db.query('select public.take_email_slot(2) ok')).rows[0].ok;
  assert.deepEqual([await r(), await r(), await r()], [true, true, false]);
  await as(A, async () => rejects(db.query('select public.take_email_slot(99)'), /permission denied/));
});
test('cleanup keeps the database small without touching live data', async () => {
  const [C, D2, E] = ['33333333-3333-3333-3333-333333333333', '44444444-4444-4444-4444-444444444444', '55555555-5555-5555-5555-555555555555'];
  await db.exec(`insert into auth.users(id,is_anonymous,last_sign_in_at) values
    ('${C}',true,now()-interval '90 days'), ('${D2}',true,now()-interval '90 days'), ('${E}',true,now()-interval '2 days')`);
  await db.exec(`insert into public.alerts(user_id,type,item) values
    ('${D2}','price','https://keep.com/active'), ('${A}','price','https://old.com/done'), ('${A}','price','https://new.com/done'), ('${A}','tickets','just a name')`);
  await db.exec(`update public.alerts set active=false,status='triggered',triggered_at=now()-interval '40 days' where item='https://old.com/done';
                 update public.alerts set active=false,status='triggered',triggered_at=now()-interval '1 day' where item='https://new.com/done';
                 update public.alerts set created_at=now()-interval '20 days' where item='just a name';
                 insert into public.targets(url,last_checked) values ('https://orphan.com', now()-interval '3 days'), ('https://keep.com/active', now()-interval '3 days')`);
  await db.exec('select public.cleanup_old_data()');
  const items = (await db.query('select item from public.alerts')).rows.map(r => r.item);
  assert.ok(!items.includes('https://old.com/done') && !items.includes('just a name'));
  assert.ok(items.includes('https://new.com/done') && items.includes('https://keep.com/active'));
  const targets = (await db.query('select url from public.targets')).rows.map(r => r.url);
  assert.ok(!targets.includes('https://orphan.com') && targets.includes('https://keep.com/active'));
  const users = (await db.query('select id from auth.users')).rows.map(r => r.id);
  assert.ok(!users.includes(C) && users.includes(D2) && users.includes(E));
  await as(A, async () => rejects(db.query('select public.cleanup_old_data()'), /permission denied/));
});
test('ping works for anonymous callers (keep-alive)', async () => {
  await db.exec('set role anon'); try { assert.ok((await db.query('select public.ping() t')).rows[0].t); } finally { await db.exec('reset role'); }
});

// ------------------------- OnCue v2 migration -------------------------
const U1 = '66666666-6666-6666-6666-666666666666', U2 = '77777777-7777-7777-7777-777777777777';
test('v2: starting a watch needs a real account; anonymous users can still manage what they have', async () => {
  await db.exec(`insert into auth.users(id,email) values ('${U1}','u1@x.com'),('${U2}','u2@x.com')`);
  await as(U1, async () => {
    await rejects(db.exec(`insert into public.alerts(type,item,cond) values ('price','https://v2.com/a','100')`), /row-level security/);
  }, '{"is_anonymous":true}');
  await as(U1, async () => {
    await db.exec(`insert into public.alerts(type,item,cond,site_name,category) values ('custom','https://v2.com/a','sold out','V2 Shop','shopping')`);
    const r = (await db.query(`select type,site_name,category,status from public.alerts where user_id='${U1}'`)).rows[0];
    assert.deepEqual(r, { type: 'custom', site_name: 'V2 Shop', category: 'shopping', status: 'watching' });
  }, '{"is_anonymous":false}');
});
test('v2: users edit the condition (re-arms a fired watch) but cannot touch engine fields', async () => {
  await db.exec(`update public.alerts set active=false,status='triggered',triggered_at=now() where user_id='${U1}'`);
  await as(U1, async () => {
    await db.exec(`update public.alerts set cond='back in stock'`);
    const r = (await db.query(`select cond,active,status,triggered_at,note from public.alerts`)).rows[0];
    assert.equal(r.cond, 'back in stock'); assert.equal(r.active, true); assert.equal(r.status, 'watching'); assert.equal(r.triggered_at, null);
    for (const col of ["status='blocked'", "monitor_reason='x'", "last_success_at=now()", "failures=0", "target='http://evil'"])
      await rejects(db.exec(`update public.alerts set ${col}`), /permission denied/);
  });
});
test('v2: new monitoring states are valid; unknown ones are not', async () => {
  for (const s of ['limited', 'blocked', 'retrying', 'browser']) await db.exec(`update public.alerts set status='${s}' where user_id='${U1}'`);
  await rejects(db.exec(`update public.alerts set status='bogus' where user_id='${U1}'`), /check constraint/);
});
test('v2: notifications and deliveries are private; users can mark read but not create', async () => {
  await db.exec(`insert into public.notifications(user_id,title,body) values ('${U1}','Bookings are open','Movie'),('${U2}','Other','x')`);
  await db.exec(`insert into public.notification_deliveries(user_id,event_key,channel,status) values ('${U1}','e1','in_app','sent')`);
  await as(U1, async () => {
    assert.equal((await db.query('select * from public.notifications')).rows.length, 1);
    assert.equal((await db.query('select * from public.notification_deliveries')).rows.length, 1);
    await db.exec('update public.notifications set read_at=now()');
    assert.ok((await db.query('select read_at from public.notifications')).rows[0].read_at);
    await rejects(db.exec(`update public.notifications set title='hacked'`), /permission denied/);
    await rejects(db.exec(`insert into public.notifications(user_id,title) values ('${U1}','fake')`), /permission denied/);
  });
  await as(U2, async () => assert.equal((await db.query('select * from public.notifications')).rows[0].title, 'Other'));
});
test('v2: a delivery can only be recorded once per alert, event and channel (dedupe)', async () => {
  const aid = (await db.query(`select id from public.alerts where user_id='${U1}'`)).rows[0].id;
  await db.exec(`insert into public.notification_deliveries(user_id,alert_id,event_key,channel,status) values ('${U1}',${aid},'fire-1','email','sent')`);
  await rejects(db.exec(`insert into public.notification_deliveries(user_id,alert_id,event_key,channel,status) values ('${U1}',${aid},'fire-1','email','sent')`), /unique|duplicate/);
  await db.exec(`insert into public.notification_deliveries(user_id,alert_id,event_key,channel,status) values ('${U1}',${aid},'fire-1','ntfy','sent')`); // other channel is fine
});
test('v2: check history is visible only for pages the user watches', async () => {
  await db.exec(`insert into public.check_history(url,outcome,price) values ('https://v2.com/a','ok',99),('https://elsewhere.com','ok',1)`);
  await as(U1, async () => { const r = (await db.query('select url from public.check_history')).rows; assert.deepEqual(r.map(x => x.url), ['https://v2.com/a']); });
  await as(U2, async () => assert.equal((await db.query('select * from public.check_history')).rows.length, 0));
});
test('v2: rate limiter allows N hits per window, then resets', async () => {
  const hit = async () => (await db.query(`select public.hit_rate_limit('ip:1.2.3.4', 3, 60) ok`)).rows[0].ok;
  assert.deepEqual([await hit(), await hit(), await hit(), await hit()], [true, true, true, false]);
  await db.exec(`update public.rate_limits set window_start = now() - interval '2 minutes'`);
  assert.equal(await hit(), true);
  await as(U1, async () => rejects(db.query(`select public.hit_rate_limit('x',1,1)`), /permission denied/));
});
test('v2: overlapping scheduled runs cannot claim the same page twice', async () => {
  await db.exec(`delete from public.targets`);
  const first = (await db.query('select * from public.claim_due_targets(100)')).rows;
  assert.ok(first.length >= 1);
  assert.equal((await db.query('select * from public.claim_due_targets(100)')).rows.length, 0);   // already claimed
  await db.exec(`update public.targets set next_check = now() - interval '1 minute'`);
  assert.equal((await db.query('select * from public.claim_due_targets(100)')).rows.length, first.length); // due again later
  await as(U1, async () => rejects(db.query('select * from public.claim_due_targets(1)'), /permission denied/));
});
test('v2: notification preferences accept known channels only', async () => {
  await as(U1, async () => {
    await db.exec(`update public.profiles set notify_prefs='{"in_app":true,"email":false,"ntfy":true}'`);
    await rejects(db.exec(`update public.profiles set notify_prefs='{"sms":true}'`), /check constraint/);
    await rejects(db.exec(`update public.profiles set ntfy_topic='pmf-steal'`), /permission denied/);
  });
});
