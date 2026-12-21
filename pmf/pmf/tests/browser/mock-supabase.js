// In-memory stand-in for supabase-js, injected into the page BEFORE the app loads. It enforces the same rules our real
// database does (own rows only, no new watches for anonymous users) so the UI can be tested end to end.
// It is a test double: it proves the UI behaves correctly, NOT that live Supabase is configured correctly.
(function (opts) {
  const K = { db: 'mock.db', session: 'mock.session', init: 'mock.init' };
  const now = () => new Date().toISOString(), load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  if (!localStorage.getItem(K.init)) {
    localStorage.setItem(K.init, '1'); localStorage.setItem(K.db, JSON.stringify(opts.seed || {})); if (opts.session) localStorage.setItem(K.session, JSON.stringify(opts.session));
  }
  const defaults = { alerts: [], notifications: [], check_history: [], notification_deliveries: [],
    profiles: [{ id: 'u-1', ntfy_topic: 'pmf-0123456789abcdef', notify_prefs: { in_app: true, email: true, ntfy: true }, email_alerts: true }] };
  const db = Object.assign({}, defaults, load(K.db) || {});
  let session = load(K.session); const listeners = []; const calls = []; let nextId = 1000;
  const save = () => localStorage.setItem(K.db, JSON.stringify(db)), emit = (e) => listeners.forEach((cb) => cb(e, session));
  const setSession = (s) => { session = s; if (s) localStorage.setItem(K.session, JSON.stringify(s)); else localStorage.removeItem(K.session); };
  const mine = (t, r) => !session ? false : (t === 'alerts' || t === 'notifications' || t === 'notification_deliveries') ? r.user_id === session.user.id : t === 'profiles' ? r.id === session.user.id : true;
  const eqv = (a, b) => String(a) === String(b);

  function table(t) {
    const q = { op: 'select', f: [], ord: null, lim: null, p: null, one: false, maybe: false };
    const api = {
      select() { return api; }, insert(p) { q.op = 'insert'; q.p = p; return api; }, update(p) { q.op = 'update'; q.p = p; return api; }, delete() { q.op = 'delete'; return api; },
      eq(c, v) { q.f.push((r) => eqv(r[c], v)); return api; }, is(c, v) { q.f.push((r) => (r[c] ?? null) === v); return api; },
      order(c, o) { q.ord = [c, o?.ascending !== false]; return api; }, limit(n) { q.lim = n; return api; }, single() { q.one = true; return api; }, maybeSingle() { q.maybe = true; return api; },
      then(res, rej) { return Promise.resolve(run()).then(res, rej); },
    };
    function run() {
      calls.push({ table: t, op: q.op, payload: q.p });
      if (!session) return { data: null, error: { message: 'JWT required' } };
      let rows = (db[t] = db[t] || []).filter((r) => mine(t, r) && q.f.every((f) => f(r)));
      if (q.op === 'insert') {
        if (t === 'alerts' && session.user.is_anonymous) return { data: null, error: { message: 'new row violates row-level security policy for table "alerts"' } };
        const url = /^https?:\/\//i.test(q.p.item);
        const row = { id: nextId++, user_id: session.user.id, active: true, status: url ? 'watching' : 'needs_link', note: 'Waiting for the first check', target: url ? q.p.item : null, created_at: now(), last_checked: null, last_success_at: null,
          last_change_at: null, last_change: '', monitor_reason: '', failures: 0, ready: false, ...q.p };
        db[t].push(row); save(); rows = [row];
      } else if (q.op === 'update') {
        rows.forEach((r) => {
          const was = { active: r.active, cond: r.cond }; Object.assign(r, q.p);
          if (t === 'alerts' && 'active' in q.p && q.p.active !== was.active) { r.status = r.active ? 'watching' : 'paused'; r.note = r.active ? 'Resumed' : 'Paused'; if (r.active) r.triggered_at = null; }
        }); save();
      } else if (q.op === 'delete') { db[t] = db[t].filter((r) => !rows.includes(r)); save(); rows = []; }
      else if (q.ord) rows = [...rows].sort((a, b) => (a[q.ord[0]] > b[q.ord[0]] ? 1 : -1) * (q.ord[1] ? 1 : -1));
      if (q.lim) rows = rows.slice(0, q.lim);
      const data = JSON.parse(JSON.stringify(rows));
      if (q.one) return data.length === 1 ? { data: data[0], error: null } : { data: null, error: { message: 'no rows' } };
      if (q.maybe) return { data: data[0] ?? null, error: null };
      return { data: q.op === 'delete' ? null : data, error: null };
    }
    return api;
  }
  const err = (message, status) => ({ data: {}, error: { message, status } });
  const auth = {
    getSession: async () => ({ data: { session } }), getUser: async () => ({ data: { user: session?.user ?? null } }),
    onAuthStateChange: (cb) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
    signInWithPassword: async ({ email, password }) => { calls.push({ auth: 'signIn', email }); if (password !== 'correct-horse') return err('Invalid login credentials', 400);
      setSession({ user: { id: 'u-1', email, email_confirmed_at: now(), is_anonymous: false } }); emit('SIGNED_IN'); return { data: { session }, error: null }; },
    signUp: async ({ email, password, options }) => { calls.push({ auth: 'signUp', email, redirect: options?.emailRedirectTo }); if (email === 'taken@example.com') return { data: { user: { identities: [] }, session: null }, error: null };
      if (window.__mock.confirmEmail) return { data: { user: { identities: [1] }, session: null }, error: null };
      setSession({ user: { id: 'u-1', email, email_confirmed_at: now(), is_anonymous: false } }); emit('SIGNED_IN'); return { data: { user: session.user, session }, error: null }; },
    signInWithOAuth: async (a) => { calls.push({ auth: 'oauth', provider: a.provider, redirectTo: a.options?.redirectTo }); return { data: {}, error: window.__mock.oauthError ? { message: 'provider disabled' } : null }; },
    linkIdentity: async (a) => { calls.push({ auth: 'link', provider: a.provider }); return { data: {}, error: null }; },
    resetPasswordForEmail: async (email) => { calls.push({ auth: 'reset', email }); return { data: {}, error: null }; }, resend: async (a) => { calls.push({ auth: 'resend', email: a.email }); return { data: {}, error: null }; },
    updateUser: async (a) => { calls.push({ auth: 'updateUser', ...a }); if (a.email && session) session.user.new_email = a.email; return { data: { user: session?.user }, error: null }; },
    signOut: async () => { setSession(null); emit('SIGNED_OUT'); return { error: null }; },
  };
  const fixtures = {
    'shop.example': { url: 'https://shop.example/p/1', host: 'shop.example', title: 'Fancy Phone 128 GB', siteName: 'Shop Example', image: 'https://img.example/p.jpg', category: 'shopping',
      signals: { price: 70000, open: false, seats: null, bookingLinks: [] }, access: { state: 'ok', reason: '' }, monitoring: { method: 'server', canMonitor: true, level: 'full', message: 'We can check this page from our servers.' },
      suggestions: [{ type: 'price', label: 'Price drops below', needs: 'price', suggested: '66500' }, { type: 'stock', label: 'Back in stock', needs: null }, { type: 'custom', label: 'Some text appears on the page', needs: 'text' }] },
    'cinema.example': { url: 'https://cinema.example/m/1', host: 'cinema.example', title: 'A Very Long Movie Title That Might Wrap Onto Several Lines On Small Phones', siteName: 'Cinema', image: null, category: 'movie',
      signals: { price: null, open: false, seats: null, bookingLinks: [] }, access: { state: 'ok', reason: '' }, monitoring: { method: 'server', canMonitor: true, level: 'limited', message: 'We can read this page but found no price or booking signal. Watching for specific text on the page will still work.' },
      suggestions: [{ type: 'tickets', label: 'Bookings open', needs: null }, { type: 'seats', label: 'Seats available', needs: 'seats' }, { type: 'custom', label: 'Some text appears on the page', needs: 'text' }] },
    'blocked.example': { url: 'https://blocked.example/x', host: 'blocked.example', title: '', siteName: null, image: null, category: 'page', signals: { price: null, open: null, seats: null, bookingLinks: [] },
      access: { state: 'blocked', reason: 'The site shows a security check (Cloudflare) to automated visitors, so we cannot read it from our servers.' },
      monitoring: { method: 'browser', canMonitor: false, level: 'none', message: 'The site shows a security check (Cloudflare) to automated visitors, so we cannot read it from our servers. This needs browser-based checking, which is not available yet. You can save the watch and we will show its true status, but we cannot promise alerts.' },
      suggestions: [{ type: 'custom', label: 'Some text appears on the page', needs: 'text' }] },
  };
  const functions = { invoke: async (name, { body }) => { calls.push({ fn: name, body });
    if (name === 'analyze-url') { await new Promise((r) => setTimeout(r, window.__mock.delay ?? 120)); const k = Object.keys(fixtures).find((h) => body.url.includes(h));
      if (body.url.includes('limited.example')) return { data: null, error: { context: { json: async () => ({ error: 'rate_limited', message: 'Too many links analysed. Please wait a few minutes and try again.' }) } } };
      return k ? { data: { ok: true, ...fixtures[k], url: body.url }, error: null } : { data: { ok: true, ...fixtures['blocked.example'], url: body.url, host: new URL(body.url).hostname }, error: null }; }
    if (name === 'send-test') { const r = window.__mock.testResult?.[body.channel] || { status: 'sent', detail: 'Sent' }; return { data: { channel: body.channel, ...r }, error: null }; }
    return { data: null, error: { message: 'unknown function' } }; } };
  window.supabase = { createClient: () => ({ auth, from: table, functions, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} }) };
  window.__mock = { calls, db, confirmEmail: false, oauthError: false, testResult: null, delay: 120,
    login: (u) => { setSession({ user: u || { id: 'u-1', email: 'asha@example.com', email_confirmed_at: now(), is_anonymous: false } }); emit('SIGNED_IN'); },
    persist: save };
})
