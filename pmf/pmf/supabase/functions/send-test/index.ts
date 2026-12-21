// "Send a test" in Settings: sends ONE real notification on ONE channel and reports exactly what happened.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { deliverOne, type Channel } from '../_shared/notify.ts';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'unauthorized' }, 401);
  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json({ error: 'unauthorized' }, 401);

  const { channel } = await req.json().catch(() => ({}));
  if (!['in_app', 'email', 'ntfy'].includes(channel)) return json({ error: 'unknown_channel' }, 400);
  const { data: p } = await admin.from('profiles').select('last_test_at').eq('id', user.id).maybeSingle();
  if (p?.last_test_at && Date.now() - Date.parse(p.last_test_at) < 15_000) return json({ error: 'rate_limited', message: 'Please wait a few seconds between tests.' }, 429);
  await admin.from('profiles').update({ last_test_at: new Date().toISOString() }).eq('id', user.id);

  const o = await deliverOne(admin, channel as Channel, user.id, null, { title: 'OnCue test', body: 'If you can read this, this channel works.', url: null, urgent: false });
  await admin.from('notification_deliveries').insert({ user_id: user.id, event_key: `test-${Date.now()}`, channel, status: o.status, detail: o.detail });
  return json({ channel, ...o });
});
