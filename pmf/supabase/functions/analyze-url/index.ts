// Public: "what would OnCue do with this link?" Runs before sign-in, so it is strictly limited:
// rate-limited per visitor, same SSRF and robots protections as monitoring, and it returns only a small
// derived summary (never the page itself).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { analyze } from '../_shared/analyze.ts';
import { classify } from '../_shared/access.ts';
import { errorVerdict } from '../_shared/access.ts';
import { monitoringFor } from '../_shared/analyze.ts';
import { fetchRaw } from '../_shared/fetch.ts';
import { guardUrl } from '../_shared/guard.ts';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } });
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const body = await req.json().catch(() => ({}));
  const raw = String(body.url ?? '').trim();
  if (!raw || raw.length > 2000) return json({ error: 'invalid_url', message: 'Enter a full web address, like https://example.com/page' }, 400);
  let url: URL;
  try { url = await guardUrl(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw); } catch { return json({ error: 'invalid_url', message: 'That address cannot be checked. Use a public http or https link.' }, 400); }

  const ip = (req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim();
  const [a, b] = await Promise.all([db.rpc('hit_rate_limit', { p_key: `an:${ip}`, p_max: 15, p_window_seconds: 600 }), db.rpc('hit_rate_limit', { p_key: 'an:all', p_max: 600, p_window_seconds: 3600 })]);
  if (a.data === false || b.data === false) return json({ error: 'rate_limited', message: 'Too many links analysed. Please wait a few minutes and try again.' }, 429);

  try {
    const f = await fetchRaw(url.href);
    return json({ ok: true, ...analyze(f, url.href) });
  } catch (e) {
    const v = errorVerdict((e as Error).message);
    return json({ ok: true, url: url.href, host: url.hostname.replace(/^www\./, ''), title: '', siteName: null, image: null, category: 'page',
      signals: { price: null, open: null, seats: null, bookingLinks: [] }, access: { state: v.access, reason: v.reason }, monitoring: monitoringFor(v, false),
      suggestions: [{ type: 'custom', label: 'Some text appears on the page', needs: 'text' }] });
  }
});
