// Called every minute by pg_cron. Checks each due page ONCE, then evaluates every alert watching it.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { evaluate, extract, friendly } from '../_shared/extract.ts';
import { fetchPage, sleep } from '../_shared/fetch.ts';
import { notifyUser } from '../_shared/notify.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const BASE = +(Deno.env.get('CHECK_INTERVAL_SECONDS') || 60);   // seconds between checks of one page
const MAX = +(Deno.env.get('MAX_TARGETS_PER_RUN') || 20);
const HOST_GAP = +(Deno.env.get('HOST_GAP_MS') || 2000);         // politeness gap between requests to one site
const DEADLINE = 100_000;                                         // stop starting new work after 100s

const same = (a: string, b: string) => {
  if (a.length !== b.length || !b) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

type Due = { url: string; watchers: number; fails: number };

async function checkTarget(t: Due): Promise<number> {
  let state = null, err: string | null = null;
  try { state = extract(await fetchPage(t.url)); } catch (e) { err = (e as Error).message; }
  const fails = err ? t.fails + 1 : 0;
  const gap = (t.watchers >= 20 ? Math.max(BASE / 3, 5) : BASE) * 2 ** Math.min(fails, 5);
  const now = new Date().toISOString();
  await db.from('targets').upsert({ url: t.url, last_checked: now, next_check: new Date(Date.now() + gap * 1000).toISOString(), state, error: err, fails });

  const { data: alerts } = await db.from('alerts').select('*').eq('target', t.url).eq('active', true);
  let fired = 0;
  for (const a of alerts ?? []) {
    if (err) { await db.from('alerts').update({ note: friendly(err), last_checked: now }).eq('id', a.id); continue; }
    const v = evaluate(a, state!);
    if (v.fire) {
      // The `.eq('active', true)` guard makes sure only one run ever fires (and notifies) a given alert.
      const { data: won } = await db.from('alerts')
        .update({ active: false, status: 'triggered', note: v.msg, last_checked: now, triggered_at: now })
        .eq('id', a.id).eq('active', true).select('id');
      if (won?.length) { fired++; await notifyUser(db, a, `${a.item}: ${v.msg}`); }
    } else await db.from('alerts').update({ note: v.note ?? '', last_checked: now }).eq('id', a.id);
  }
  return fired;
}

Deno.serve(async (req) => {
  if (!same(req.headers.get('x-cron-secret') ?? '', Deno.env.get('CRON_SECRET') ?? '')) return json({ error: 'unauthorized' }, 401);
  const started = Date.now();
  const { data: due, error } = await db.rpc('due_targets', { lim: MAX });
  if (error) return json({ error: error.message }, 500);

  // Different sites in parallel; the same site one at a time, with a gap.
  const byHost = new Map<string, Due[]>();
  for (const t of (due ?? []) as Due[]) { const h = new URL(t.url).host; byHost.set(h, [...(byHost.get(h) ?? []), t]); }
  let checked = 0, fired = 0;
  await Promise.all([...byHost.values()].map(async (list) => {
    for (const t of list) {
      if (Date.now() - started > DEADLINE) return;
      try { fired += await checkTarget(t); checked++; } catch (e) { console.error('check failed', t.url, e); }
      await sleep(HOST_GAP);
    }
  }));
  return json({ checked, fired, ms: Date.now() - started });
});
