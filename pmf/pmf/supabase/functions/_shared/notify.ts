import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

export type Channel = 'in_app' | 'email' | 'ntfy';
export type Payload = { title: string; body: string; url: string | null; urgent: boolean };
export type Outcome = { status: 'sent' | 'failed' | 'skipped'; detail: string };
type Prefs = { in_app?: boolean; email?: boolean; ntfy?: boolean };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const safeHttp = (u: string | null) => (u && /^https?:\/\//i.test(u) ? u : null);

async function sendNtfy(topic: string, p: Payload): Promise<Outcome> {
  try {
    const r = await fetch(`${Deno.env.get('NTFY_SERVER') || 'https://ntfy.sh'}/${topic}`, {
      method: 'POST', body: `${p.title}\n${p.body}`.trim(), signal: AbortSignal.timeout(8000),
      headers: { Title: 'OnCue', Priority: p.urgent ? '5' : '3', Tags: p.urgent ? 'rotating_light' : 'bell', ...(safeHttp(p.url) ? { Click: p.url! } : {}) },
    });
    return r.ok ? { status: 'sent', detail: 'Handed to ntfy' } : { status: 'failed', detail: `ntfy answered HTTP ${r.status}` };
  } catch { return { status: 'failed', detail: 'Could not reach ntfy' }; }
}

function emailHtml(p: Payload): string {
  const site = Deno.env.get('SITE_URL');
  const link = safeHttp(p.url);
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:auto;padding:24px;background:#FBF7F4;color:#36201F">
<p style="font-size:26px;font-weight:700;margin:0 0 16px"><span style="color:#11244B">On</span><span style="color:#2368F5">Cue</span></p>
<p style="font-size:20px;font-weight:700;margin:0 0 8px">${esc(p.title)}</p><p style="font-size:16px;margin:0 0 20px">${esc(p.body)}</p>
${link ? `<p><a href="${esc(link)}" style="display:inline-block;background:#F69065;color:#3A1111;font-weight:700;padding:14px 24px;border-radius:999px;text-decoration:none">Open it now</a></p><p style="font-size:13px;color:#6E5550;word-break:break-all">${esc(link)}</p>` : ''}
<p style="font-size:12px;color:#6E5550;margin-top:28px">You asked OnCue to watch this.${site ? ` <a href="${esc(site)}/#/settings" style="color:#B23F18">Change email settings</a>` : ''}</p></div>`;
}

async function sendEmail(to: string, p: Payload): Promise<Outcome> {
  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('RESEND_FROM');
  if (!key || !from) return { status: 'skipped', detail: 'Email sending is not configured on the server yet' };
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(8000), headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from, to, subject: `OnCue: ${p.title}`.slice(0, 150), html: emailHtml(p) }),
    });
    return r.ok ? { status: 'sent', detail: 'Accepted by the email provider' } : { status: 'failed', detail: `Email provider answered HTTP ${r.status}` };
  } catch { return { status: 'failed', detail: 'Could not reach the email provider' }; }
}

// Sends one notification on one channel and reports exactly what happened.
export async function deliverOne(db: SupabaseClient, channel: Channel, userId: string, alertId: number | null, p: Payload): Promise<Outcome> {
  if (channel === 'in_app') {
    const { error } = await db.from('notifications').insert({ user_id: userId, alert_id: alertId, title: p.title.slice(0, 200), body: p.body.slice(0, 500), url: safeHttp(p.url) });
    return error ? { status: 'failed', detail: 'Could not save the in-app notification' } : { status: 'sent', detail: 'Saved to your notification centre' };
  }
  if (channel === 'ntfy') {
    const { data: pr } = await db.from('profiles').select('ntfy_topic').eq('id', userId).maybeSingle();
    return pr?.ntfy_topic ? await sendNtfy(pr.ntfy_topic, p) : { status: 'skipped', detail: 'No ntfy topic on this account' };
  }
  const { data } = await db.auth.admin.getUserById(userId);
  const u = data?.user;
  if (!u?.email || !u.email_confirmed_at) return { status: 'skipped', detail: 'No confirmed email address on this account' };
  const { data: slot } = await db.rpc('take_email_slot', { cap: +(Deno.env.get('DAILY_EMAIL_CAP') || 80) });
  if (!slot) return { status: 'skipped', detail: "Today's free email allowance is used up" };
  return await sendEmail(u.email, p);
}

// Notifies the owner of an alert on every channel they enabled. Each (alert, event, channel) is delivered at most once.
export async function notifyAlert(db: SupabaseClient, a: { id: number; user_id: string }, p: Payload, eventKey: string): Promise<void> {
  const { data: pr } = await db.from('profiles').select('notify_prefs,email_alerts').eq('id', a.user_id).maybeSingle();
  const prefs: Prefs = { in_app: true, email: true, ntfy: true, ...(pr?.notify_prefs ?? {}) };
  for (const ch of ['in_app', 'ntfy', 'email'] as Channel[]) {
    if (prefs[ch] === false || (ch === 'email' && pr?.email_alerts === false)) continue;     // a channel the user turned off never sends
    const { data: claimed } = await db.from('notification_deliveries')
      .upsert({ user_id: a.user_id, alert_id: a.id, event_key: eventKey, channel: ch, status: 'pending', payload: p, attempts: 1 },
              { onConflict: 'alert_id,event_key,channel', ignoreDuplicates: true }).select('id');
    if (!claimed?.length) continue;                                                           // already handled by another run
    const o = await deliverOne(db, ch, a.user_id, a.id, p);
    await db.from('notification_deliveries').update({ status: o.status, detail: o.detail, updated_at: new Date().toISOString() }).eq('id', claimed[0].id);
  }
}

// Failed deliveries are retried up to 3 times within an hour.
export async function retryFailed(db: SupabaseClient): Promise<number> {
  const { data } = await db.from('notification_deliveries').select('*').eq('status', 'failed').lt('attempts', 3)
    .lt('updated_at', new Date(Date.now() - 120_000).toISOString()).gt('created_at', new Date(Date.now() - 3600_000).toISOString()).limit(10);
  let n = 0;
  for (const d of data ?? []) {
    const { data: won } = await db.from('notification_deliveries').update({ attempts: d.attempts + 1, updated_at: new Date().toISOString() })
      .eq('id', d.id).eq('attempts', d.attempts).select('id');
    if (!won?.length || !d.payload) continue;
    const o = await deliverOne(db, d.channel, d.user_id, d.alert_id, d.payload);
    await db.from('notification_deliveries').update({ status: o.status, detail: o.detail }).eq('id', d.id); n++;
  }
  return n;
}
