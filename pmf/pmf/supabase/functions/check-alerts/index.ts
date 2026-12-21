// Called every minute by pg_cron. Checks each due page ONCE, works out whether it was REALLY readable,
// updates every watch on it with the truth, and notifies when a condition is met.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { describeChange, evaluate, extract, pageMeta, pickBookingLink, visibleText, type Signals } from '../_shared/extract.ts';
import { classify, errorVerdict, monitorFor, nextIntervalSec, type Fetched, type Verdict } from '../_shared/access.ts';
import { fetchRaw, sleep } from '../_shared/fetch.ts';
import { notifyAlert, retryFailed } from '../_shared/notify.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const BASE = +(Deno.env.get('CHECK_INTERVAL_SECONDS') || 60);
const MAX = +(Deno.env.get('MAX_TARGETS_PER_RUN') || 15);
const HOST_GAP = +(Deno.env.get('HOST_GAP_MS') || 2000);
const DEADLINE = 100_000;

const same = (a: string, b: string) => { if (a.length !== b.length || !b) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const sha = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

type Due = { url: string; watchers: number; fails: number };

async function checkTarget(t: Due): Promise<number> {
  const { data: alerts } = await db.from('alerts').select('*').eq('target', t.url).eq('active', true);
  if (!alerts?.length) return 0;
  const { data: prev } = await db.from('targets').select('*').eq('url', t.url).maybeSingle();
  const needFull = alerts.some((a) => !a.last_success_at);          // a brand-new watch needs a full read, not "not modified"
  const nowMs = Date.now(), nowIso = new Date(nowMs).toISOString();

  let f: Fetched | null = null, v: Verdict;
  try { f = await fetchRaw(t.url, needFull ? {} : { etag: prev?.etag, lastModified: prev?.last_modified }); v = classify(f); }
  catch (e) { v = errorVerdict((e as Error).message); }
  const readable = v.access === 'ok', unchanged = v.access === 'not_modified';

  let state: Signals | null = prev?.state ?? null, meta = prev?.meta ?? null, html = '';
  if (readable && f) {
    html = f.html; const m = pageMeta(html, f.finalUrl); meta = { title: m.title, image: m.image, siteName: m.siteName, kinds: m.kinds };
    state = { ...extract(html), links: m.bookingLinks };
  }
  const change = readable && state ? describeChange(prev?.state, state) : '';
  const hash = readable && state ? await sha(JSON.stringify(state)) : prev?.signal_hash ?? null;

  // History: log changes, state changes, and at most one heartbeat an hour (keeps the free database small).
  const outcomeChanged = (prev?.access ?? 'unknown') !== v.access;
  const lastLog = prev?.last_history_at ? Date.parse(prev.last_history_at) : 0;
  const logIt = outcomeChanged || !!change || nowMs - lastLog > 3600_000;
  if (logIt) await db.from('check_history').insert({ url: t.url, outcome: v.access, http_status: f?.status ?? null, price: state?.price ?? null, open: state?.open ?? null, seats: state?.seats ?? null, note: (change || v.reason).slice(0, 300) });

  const fails = readable || unchanged ? 0 : t.fails + 1;
  const gap = nextIntervalSec(v, { base: BASE, fails, watchers: t.watchers });
  await db.from('targets').upsert({
    url: t.url, last_checked: nowIso, next_check: new Date(nowMs + gap * 1000).toISOString(), fails, state, meta, signal_hash: hash,
    error: readable || unchanged ? null : v.reason, access: v.access, access_reason: v.reason,
    etag: readable ? f!.headers['etag'] ?? null : prev?.etag ?? null, last_modified: readable ? f!.headers['last-modified'] ?? null : prev?.last_modified ?? null,
    last_success_at: readable || unchanged ? nowIso : prev?.last_success_at ?? null, last_history_at: logIt ? nowIso : prev?.last_history_at ?? null,
  });

  let fired = 0;
  const text = html && alerts.some((a) => a.type === 'custom') ? visibleText(html) : undefined;
  for (const a of alerts) {
    const upd: Record<string, unknown> = { last_checked: nowIso };
    if (!meta?.siteName || a.site_name) { /* keep the user's saved name */ } else upd.site_name = meta.siteName;

    if (!readable && !unchanged) {                                    // NOT a successful check: say so honestly
      upd.status = monitorFor(v); upd.monitor_reason = v.reason; upd.note = v.reason; upd.failures = fails;
      await db.from('alerts').update(upd).eq('id', a.id); continue;
    }
    upd.last_success_at = nowIso; upd.failures = 0;
    if (unchanged && a.last_success_at) { upd.status = 'watching'; upd.monitor_reason = ''; await db.from('alerts').update(upd).eq('id', a.id); continue; }
    if (change) { upd.last_change_at = nowIso; upd.last_change = change; }

    const r = evaluate(a, state ?? { price: null, open: null, seats: null }, text);
    if (!r.fire) { upd.status = r.limited ? 'limited' : 'watching'; upd.monitor_reason = r.limited ? r.note ?? '' : ''; upd.note = r.note ?? ''; await db.from('alerts').update(upd).eq('id', a.id); continue; }

    const link = ['tickets', 'seats', 'slots'].includes(a.type) ? pickBookingLink(state?.links, t.url) : null;
    const { data: won } = await db.from('alerts')                     // only one run can win this, so only one run notifies
      .update({ ...upd, active: false, status: 'triggered', note: r.msg, monitor_reason: '', triggered_at: nowIso })
      .eq('id', a.id).eq('active', true).select('id');
    if (won?.length) {
      fired++;
      const name = meta?.title || a.site_name || hostOf(t.url);
      await notifyAlert(db, a, { title: name.slice(0, 120), body: r.msg!, url: link ?? t.url, urgent: a.style === 'alarm' }, `fire-${a.id}-${nowMs}`);
    }
  }
  return fired;
}

Deno.serve(async (req) => {
  if (!same(req.headers.get('x-cron-secret') ?? '', Deno.env.get('CRON_SECRET') ?? '')) return json({ error: 'unauthorized' }, 401);
  const started = Date.now();
  const retried = await retryFailed(db).catch(() => 0);
  const { data: due, error } = await db.rpc('claim_due_targets', { lim: MAX });   // atomic: overlapping runs never share a page
  if (error) return json({ error: error.message }, 500);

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
  return json({ checked, fired, retried, ms: Date.now() - started });
});
