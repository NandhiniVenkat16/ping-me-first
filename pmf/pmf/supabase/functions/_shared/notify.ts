import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

async function ntfy(topic: string, message: string, urgent: boolean, click?: string | null): Promise<boolean> {
  try {
    const r = await fetch(`${Deno.env.get('NTFY_SERVER') || 'https://ntfy.sh'}/${topic}`, {
      method: 'POST', body: message, signal: AbortSignal.timeout(8000),
      headers: { Title: 'OnCue', Priority: urgent ? '5' : '3', Tags: urgent ? 'rotating_light' : 'bell', ...(click ? { Click: click } : {}) },
    });
    return r.ok;
  } catch { return false; }
}

async function email(to: string, message: string, link?: string | null): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY'), from = Deno.env.get('RESEND_FROM');
  if (!key || !from) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from, to, subject: `OnCue: ${message}`.slice(0, 150),
        html: `<p style="font-size:16px">${esc(message)}</p>${link ? `<p><a href="${esc(link)}" style="font-size:18px">Open it now</a></p>` : ''}<p style="color:#888;font-size:12px">You asked OnCue to watch this.</p>`,
      }),
    });
    return r.ok;
  } catch { return false; }
}

// Sends via every channel the user has set up. Returns which ones succeeded.
export async function notifyUser(db: SupabaseClient, a: { user_id: string; style: string; target: string | null }, message: string): Promise<string[]> {
  const sent: string[] = [];
  const { data: p } = await db.from('profiles').select('ntfy_topic,email_alerts').eq('id', a.user_id).maybeSingle();
  if (p?.ntfy_topic && await ntfy(p.ntfy_topic, message, a.style === 'alarm', a.target)) sent.push('push');
  if (p?.email_alerts) {
    const { data } = await db.auth.admin.getUserById(a.user_id);
    const u = data?.user;
    if (u?.email && u.email_confirmed_at) {
      // Free email plans cap daily sends, so email is budgeted; push is unlimited.
      const { data: slot } = await db.rpc('take_email_slot', { cap: +(Deno.env.get('DAILY_EMAIL_CAP') || 80) });
      if (slot && await email(u.email, message, a.target)) sent.push('email');
    }
  }
  return sent;
}
