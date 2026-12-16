// "Preview alert" button: sends a test notification for one of the caller's own alerts.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { notifyUser } from '../_shared/notify.ts';

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'unauthorized' }, 401);
  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const { alert_id } = await req.json().catch(() => ({}));
  const { data: a } = await asUser.from('alerts').select('user_id,item,style,target').eq('id', alert_id).maybeSingle(); // RLS: own alerts only
  if (!a) return json({ error: 'not_found' }, 404);

  const { data: p } = await admin.from('profiles').select('last_test_at').eq('id', a.user_id).maybeSingle();
  if (p?.last_test_at && Date.now() - Date.parse(p.last_test_at) < 20_000) return json({ error: 'rate_limited' }, 429);
  await admin.from('profiles').update({ last_test_at: new Date().toISOString() }).eq('id', a.user_id);

  return json({ sent: await notifyUser(admin, a, `Test alert for ${a.item}`) });
});
