// OnCue front end. Talks to Supabase directly (row-level security protects every user's data).
// No inline handlers and no innerHTML with unescaped values, so the page can run under a strict CSP.
import { html, str, raw, esc, icon, googleG, safeUrl, hostOf, ago, STATUS, statusOf, CAT, TYPE_ICON, TYPE_LABEL, condText, normalizeUrl, validEmail, priceChart } from './ui.js';

const C = window.PMF_CONFIG || {};
const $ = (s) => document.querySelector(s);
const S = { user: null, watches: [], notifs: [], profile: null, loaded: false, an: { status: 'idle' }, sel: {}, modal: null, hist: {}, deliveries: null,
  filter: 'all', hint: '', testing: null, testRes: {}, route: { name: 'home' } };
let sb, rt = null, opener = null, toastTimer = null;

const isMember = () => !!S.user && !S.user.is_anonymous;
const prefs = () => ({ in_app: true, email: true, ntfy: true, ...(S.profile?.notify_prefs || {}) });
const unread = () => S.notifs.filter((n) => !n.read_at).length;
const LOGO = html`<picture><source srcset="assets/wordmark-dark.png" media="(prefers-color-scheme: dark)"><img class="logo" src="assets/wordmark-light.png" width="117" height="30" alt="OnCue"></picture>`;

/* ------------------------------------------------------------------ routing */
const parseRoute = () => { const seg = (location.hash.replace(/^#/, '') || '/').split('?')[0].split('/').filter(Boolean); return { name: seg[0] || 'home', id: seg[1] }; };
const go = (h) => { if (location.hash === h) render(); else location.hash = h; };

function toast(msg, tone = '') {
  clearTimeout(toastTimer);
  $('#toast').innerHTML = str(html`<div class="t ${tone}">${msg}</div>`);
  toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; }, 4500);
}

/* ------------------------------------------------------------------ data */
async function loadAll() {
  const [w, n, p] = await Promise.all([
    sb.from('alerts').select('*').order('id', { ascending: false }),
    sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50),
    sb.from('profiles').select('ntfy_topic,notify_prefs,email_alerts').maybeSingle(),
  ]);
  S.watches = w.data || []; S.notifs = n.data || []; S.profile = p.data || null; S.loaded = true;
}
async function refresh() {
  if (!S.user) return;
  const prev = new Map(S.watches.map((w) => [w.id, w.status]));
  const [w, n] = await Promise.all([sb.from('alerts').select('*').order('id', { ascending: false }), sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(50)]);
  if (w.data) S.watches = w.data; if (n.data) S.notifs = n.data;
  const hit = S.watches.find((x) => x.status === 'triggered' && prev.has(x.id) && prev.get(x.id) !== 'triggered');
  if (hit) toast(`${hit.site_name || hostOf(hit.item)}: ${hit.note || 'condition detected'}`);
  if (!S.modal && !['new'].includes(S.route.name)) render();
}
function syncRealtime() {
  const want = !document.hidden && S.user && S.watches.some((w) => w.active);
  if (want && !rt) rt = sb.channel('oncue').on('postgres_changes', { event: '*', schema: 'public', table: 'alerts' }, refresh).on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, refresh).subscribe();
  else if (!want && rt) { sb.removeChannel(rt); rt = null; }
}
const fnMessage = async (error, fallback) => { try { const j = await error.context.json(); return { code: j.error, message: j.message || fallback }; } catch { return { code: 'error', message: fallback }; } };

/* ------------------------------------------------------------------ analysis and watching */
async function analyse(url) {
  S.an = { status: 'loading', url }; render();
  const { data, error } = await sb.functions.invoke('analyze-url', { body: { url } });
  if (error || !data?.ok) { const e = await fnMessage(error, 'We could not read that link right now. Please try again.'); S.an = { status: 'error', url, message: e.message }; }
  else {
    S.an = { status: 'done', url: data.url, data };
    const first = data.suggestions[0] || { type: 'custom' };
    S.sel = { type: first.type, price: data.suggestions.find((s) => s.type === 'price')?.suggested || '', seats: '2', text: '' };
  }
  render();
}
function buildDraft() {
  const a = S.an.data, sel = S.sel, errs = {};
  let cond = '';
  if (sel.type === 'price') { const n = parseFloat(String(sel.price).replace(/,/g, '')); if (!(n > 0)) errs.price = 'Enter the price you are waiting for, like 49999.'; else cond = String(n); }
  if (sel.type === 'seats') { const n = parseInt(sel.seats, 10); if (!(n >= 1 && n <= 20)) errs.seats = 'Enter a number of seats from 1 to 20.'; else cond = `${n} seats`; }
  if (sel.type === 'custom') { const t = String(sel.text || '').trim(); if (t.length < 3 || t.length > 100) errs.text = 'Enter the text to look for, 3 to 100 characters.'; else cond = t; }
  return { errs, d: { url: a.url, type: sel.type, cond, site_name: (a.title || a.siteName || '').slice(0, 120) || null, category: a.category } };
}
async function startWatching() {
  const { errs, d } = buildDraft(); S.errs = errs;
  if (Object.keys(errs).length) { render(); $('[aria-invalid=true]')?.focus(); return; }
  if (!isMember()) { try { localStorage.setItem('oncue.pending', JSON.stringify({ d, t: Date.now() })); } catch { /* storage unavailable: the draft stays in memory */ } S.pending = d; openModal({ kind: 'auth', tab: 'signup', reason: 'watch' }); return; }
  await createWatch(d);
}
async function createWatch(d) {
  S.busy = true; render();
  const { data, error } = await sb.from('alerts').insert({ type: d.type, item: d.url, cond: d.cond, style: 'push', site_name: d.site_name, category: d.category }).select().single();
  S.busy = false;
  if (error) { const m = /too_many/.test(error.message) ? 'You have reached the limit of 50 watches.' : /row-level|policy|permission/i.test(error.message) ? 'Please sign in with a full account to start watching.' : 'We could not save this watch. Please try again.'; toast(m, 'fault'); render(); return false; }
  S.watches.unshift(data); S.pending = null; try { localStorage.removeItem('oncue.pending'); } catch { /* ignore */ }
  toast('Watch saved. We will show its real status after the first check.'); syncRealtime(); go(`#/watch/${data.id}`); return true;
}
async function resumePending() {
  if (!isMember()) return false;
  let p = S.pending ? { d: S.pending, t: Date.now() } : null;
  try { p = p || JSON.parse(localStorage.getItem('oncue.pending') || 'null'); } catch { p = null; }
  if (!p || Date.now() - p.t > 2 * 3600e3) { try { localStorage.removeItem('oncue.pending'); } catch { /* ignore */ } return false; }
  return createWatch(p.d);
}

/* ------------------------------------------------------------------ views */
const topbar = () => html`<header class="topbar">${LOGO}${S.user ? '' : html`<button class="btn sm ghost" data-act="signin">Sign in</button>`}</header>`;
const field = (id, label, o = {}) => html`<div class="field ${o.err ? 'bad' : ''}"><label for="${id}">${label}</label>${o.pw
  ? html`<div class="pw"><input id="${id}" name="${id}" type="password" autocomplete="${o.auto || 'current-password'}" value="${o.value || ''}" ${o.err ? raw('aria-invalid="true"') : ''} aria-describedby="${id}-e"><button type="button" data-act="showpw" data-for="${id}" aria-label="Show password" aria-pressed="false">${icon('eye')}</button></div>`
  : html`<input id="${id}" name="${id}" type="${o.type || 'text'}" autocomplete="${o.auto || 'off'}" inputmode="${o.mode || 'text'}" value="${o.value || ''}" placeholder="${o.ph || ''}" ${o.err ? raw('aria-invalid="true"') : ''} aria-describedby="${id}-e">`}
  <div id="${id}-e" aria-live="polite">${o.err ? html`<p class="err">${icon('alert', 16)}<span>${o.err}</span></p>` : ''}</div></div>`;

function viewHome() {
  const tiles = [['movie', 'film', 'Movie bookings', 'Entertainment'], ['shopping', 'tag', 'Price drops', 'Shopping'], ['shopping', 'tag', 'Back in stock', 'Availability'],
    ['appointment', 'calendar', 'Appointment slots', 'Services'], ['travel', 'compass', 'Travel availability', 'Travel'], ['page', 'text', 'Any text on a page', 'Custom']];
  return html`${topbar()}
  <section class="hero" aria-labelledby="h">
    <div class="stack"><h1 id="h" tabindex="-1">${isMember() ? 'What should we watch for you?' : html`Never miss the moment <em>it opens.</em>`}</h1>
      <p class="lead">Paste a web page. Tell us what you are waiting for. OnCue keeps an eye on it and alerts you the moment it happens.</p>
      <form class="urlbox" data-form="analyze" novalidate><label class="sr" for="u">Web page link</label>
        <input id="u" class="input" name="url" type="url" inputmode="url" autocomplete="off" placeholder="${S.hint || 'Paste a link, like https://…'}" value="${S.draftUrl || ''}" ${S.urlErr ? raw('aria-invalid="true"') : ''} aria-describedby="ue">
        <button class="btn" type="submit">Check this link</button></form>
      <div id="ue" aria-live="polite">${S.urlErr ? html`<p class="err">${icon('alert', 16)}<span>${S.urlErr}</span></p>` : ''}</div>
      <p class="sm mut">No account needed to look around. You sign in only when you start watching.</p></div>
    <div class="hero-visual"><div class="card stack" role="group" aria-label="Example of a watch">
      <div class="row between"><span class="chip coral">Example</span><span class="chip go">${icon('eye', 14)} Active</span></div>
      <div class="row"><svg class="ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18" fill="none" stroke="var(--rule)" stroke-width="5"/><circle cx="22" cy="22" r="18" fill="none" stroke="var(--coral)" stroke-width="5" stroke-linecap="round" stroke-dasharray="113" stroke-dashoffset="34" transform="rotate(-90 22 22)"/></svg>
        <div><h3>A film you are waiting for</h3><p class="mut sm">Bookings open · checked 12 sec ago</p></div></div>
      <p class="sm mut">When the booking button appears, you get an alert with the direct link.</p></div></div>
  </section>
  <section class="stack" aria-labelledby="t"><h2 id="t">What can you watch?</h2>
    <div class="tiles">${tiles.map(([c, i, t, tag]) => html`<button class="tile" data-act="tile" data-cat="${c}" type="button"><span class="badge">${icon(i, 26)}</span><b>${t}</b><span class="chip">${tag}</span></button>`)}</div></section>
  <section class="stack" aria-labelledby="hw"><h2 id="hw">How it works</h2><div class="steps">
    <div class="card step tint-info stack"><span class="n">1</span><h3>Paste a link</h3><p class="sm">Any public page: a film, a product, a booking page.</p></div>
    <div class="card step tint-go stack"><span class="n">2</span><h3>Say what you want</h3><p class="sm">Price below a number, bookings open, back in stock, or some text appearing.</p></div>
    <div class="card step tint-coral stack"><span class="n">3</span><h3>Get the alert</h3><p class="sm">In the app, by email or on your phone, the moment it happens.</p></div></div></section>
  <p class="foot mut">OnCue only reads public pages. It never gets around CAPTCHAs, sign-ins or bot protection, and it tells you honestly when a page cannot be watched.</p>`;
}

function viewNew() {
  const an = S.an;
  if (an.status === 'idle') return html`${topbar()}<div class="card empty"><h2>Paste a link first</h2><a class="btn" href="#/">Back to start</a></div>`;
  if (an.status === 'loading') return html`${topbar()}<div class="stack" aria-busy="true"><h1 id="h" tabindex="-1" class="h-sm">Reading the page…</h1><p class="mut wrap">${an.url}</p><div class="card stack"><div class="skel sk1"></div><div class="skel sk2"></div></div></div>`;
  if (an.status === 'error') return html`${topbar()}<div class="card stack"><h1 id="h" tabindex="-1">We could not check that link</h1><p>${an.message}</p><a class="btn" href="#/">Try another link</a></div>`;
  const a = an.data, m = a.monitoring, sel = S.sel, E = S.errs || {};
  const tone = m.level === 'full' ? 'go' : m.canMonitor ? 'warn' : 'info';
  const sug = a.suggestions.find((s) => s.type === sel.type) || a.suggestions[0];
  const sumTxt = { price: `the price drops to ${sel.price || '…'} or less`, tickets: 'bookings open', seats: `${sel.seats || '…'} seats are available`, stock: 'it is back in stock', slots: 'a booking or slot opens', custom: `the text “${sel.text || '…'}” appears` }[sel.type];
  return html`${topbar()}
  <a class="btn sm ghost" href="#/">${icon('back', 18)} Use a different link</a>
  <div class="card stack"><div class="analysis-top">${a.image ? html`<img class="poster" src="${safeUrl(a.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : html`<div class="poster ph">${icon(CAT[a.category] || 'globe', 32)}</div>`}
    <div><span class="chip coral">${{ movie: 'Movie', shopping: 'Shopping', travel: 'Travel', appointment: 'Appointment', page: 'Web page' }[a.category]}</span>
      <h1 id="h" tabindex="-1" class="h-sm">${a.title || a.host}</h1>${a.title ? html`<p class="mut sm wrap">${a.host}</p>` : ''}</div></div>
    <div class="banner ${tone}" role="status">${icon(m.level === 'full' ? 'check' : m.canMonitor ? 'alert' : 'info')}<div><p class="b">${m.level === 'full' ? 'We can watch this page' : m.canMonitor ? 'We can watch this page, with limits' : 'We cannot watch this page automatically'}</p><p class="sm">${m.message}</p></div></div>
    ${a.signals.price != null ? html`<p class="sm">Price we read on the page: <b>${a.signals.price}</b></p>` : ''}</div>
  <div class="card stack"><h2>What are you waiting for?</h2>
    <div class="seg boxed" role="radiogroup" aria-label="Condition">${a.suggestions.map((s) => html`<button type="button" role="radio" aria-checked="${String(s.type === sel.type)}" data-act="pick" data-type="${s.type}">${s.label}</button>`)}</div>
    ${sug.needs === 'price' ? field('price', 'Alert me when the price is at or below', { type: 'text', mode: 'decimal', value: sel.price, err: E.price, ph: 'e.g. 49999' }) : ''}
    ${sug.needs === 'seats' ? field('seats', 'How many seats do you need?', { type: 'text', mode: 'numeric', value: sel.seats, err: E.seats }) : ''}
    ${sug.needs === 'text' ? field('text', 'Alert me when this text appears', { value: sel.text, err: E.text, ph: 'e.g. Bookings open' }) : ''}
    <p class="sm mut">We will alert you when ${sumTxt}.</p>
    <button class="btn ${m.canMonitor ? '' : 'dark'} block" data-act="start" ${S.busy ? raw('disabled') : ''}>${S.busy ? html`<span class="spin"></span>` : ''}${m.canMonitor ? 'Start watching' : 'Save anyway (status only)'}</button>
    <p class="sm mut">${isMember() ? 'This watch is saved to your account.' : 'You will be asked to sign in or create a free account to save and monitor this watch.'}</p></div>`;
}

const filters = { all: () => true, active: (w) => w.status === 'watching' && w.last_success_at, attention: (w) => ['limited', 'blocked', 'retrying', 'browser', 'needs_link'].includes(w.status), detected: (w) => w.status === 'triggered' };
function watchCard(w) {
  const st = statusOf(w), name = w.site_name || hostOf(w.item);
  return html`<a class="card link watch ${w.status === 'triggered' ? 'is-go' : ''}" href="#/watch/${w.id}"><span class="badge ${w.status === 'triggered' ? 'go' : ''}">${icon(w.category ? CAT[w.category] || 'globe' : TYPE_ICON[w.type] || 'globe', 24)}</span>
    <div class="stack gap8"><div><h3>${name}</h3><p class="mut sm wrap">${name === hostOf(w.item) ? condText(w) : `${hostOf(w.item)} · ${condText(w)}`}</p></div>
      <div class="row wrapx"><span class="chip ${st.tone}">${icon(st.icon, 14)} ${st.label}</span></div>
      <p class="xs mut">${w.last_success_at ? `Last successful check ${ago(w.last_success_at)}` : w.last_checked ? `Checked ${ago(w.last_checked)}, not read yet` : 'Not checked yet'}</p>
      ${w.status === 'triggered' ? html`<p class="sm b">${w.note}</p>` : ''}</div></a>`;
}
function viewWatches() {
  const n = (k) => S.watches.filter(filters[k]).length;
  const list = S.watches.filter(filters[S.filter]);
  const anonymous = S.user?.is_anonymous;
  return html`<header class="stack"><h1 id="h" tabindex="-1">Your watches</h1><p class="mut">${S.watches.length ? `${n('active')} active, ${n('attention')} need attention, ${n('detected')} detected.` : 'Nothing is being watched yet.'}</p></header>
  ${anonymous ? html`<div class="banner info">${icon('info')}<div><p class="b">Your watches are saved on this device only</p><p class="sm">To keep them and start new ones, add an email in <a href="#/settings">Settings</a>.</p></div></div>` : ''}
  ${S.watches.length ? html`<div class="seg boxed" role="group" aria-label="Filter watches">${[['all', 'All'], ['active', 'Active'], ['attention', 'Attention'], ['detected', 'Detected']].map(([k, l]) => html`<button type="button" data-act="filter" data-k="${k}" aria-pressed="${String(S.filter === k)}">${l}${k === 'all' ? '' : ` ${n(k)}`}</button>`)}</div>
    ${list.length ? html`<div class="grid">${list.map(watchCard)}</div>` : html`<div class="card empty"><p class="b">Nothing here</p><p class="mut sm">No watches match this filter.</p></div>`}`
    : html`<div class="card empty"><div class="cue" aria-hidden="true"></div><h2>Nothing on standby</h2><p class="mut">Paste a link and OnCue will watch it for you.</p><a class="btn" href="#/">Start a watch</a></div>`}`;
}

function viewWatch(id) {
  const w = S.watches.find((x) => String(x.id) === String(id));
  if (!w) return html`<div class="card empty"><h2>${S.loaded ? 'We could not find that watch' : 'Loading…'}</h2><a class="btn" href="#/watches">Back to watches</a></div>`;
  const st = statusOf(w), h = S.hist[w.id], chart = h ? priceChart([...h.rows].reverse()) : null;
  const detail = [w.monitor_reason && w.status !== 'watching' ? w.monitor_reason : '', w.status === 'triggered' ? w.note : ''].filter(Boolean)[0];
  return html`<a class="btn sm ghost" href="#/watches">${icon('back', 18)} All watches</a>
  <header class="row"><span class="badge">${icon(w.category ? CAT[w.category] || 'globe' : TYPE_ICON[w.type] || 'globe', 24)}</span><div><h1 id="h" tabindex="-1" class="h-sm">${w.site_name || hostOf(w.item)}</h1>${w.site_name ? html`<p class="mut sm wrap">${hostOf(w.item)}</p>` : ''}</div></header>
  <div class="banner ${st.tone}" role="status">${icon(st.icon)}<div><p class="b">${st.label}</p><p class="sm">${st.explain}</p>${detail ? html`<p class="sm mt6">${detail}</p>` : ''}</div></div>
  ${w.status === 'triggered' ? html`<a class="btn" href="${safeUrl(w.item)}" target="_blank" rel="noopener noreferrer">${icon('external', 18)} Open the page</a>` : ''}
  <div class="card stack"><h2>Details</h2><dl class="facts">
    <div><dt>Waiting for</dt><dd>${condText(w)}</dd></div><div><dt>Last checked</dt><dd>${w.last_checked ? ago(w.last_checked) : 'Not yet'}</dd></div>
    <div><dt>Last successful check</dt><dd>${w.last_success_at ? ago(w.last_success_at) : 'None yet'}</dd></div>
    <div><dt>Last change seen</dt><dd>${w.last_change ? `${w.last_change} (${ago(w.last_change_at)})` : 'None yet'}</dd></div><div><dt>Added</dt><dd>${ago(w.created_at)}</dd></div></dl>
    <div class="row wrapx">${w.status === 'triggered' ? '' : w.active ? html`<button class="btn sm ghost" data-act="pause" data-id="${w.id}">${icon('pause', 18)} Pause</button>` : html`<button class="btn sm" data-act="resume" data-id="${w.id}">${icon('play', 18)} Resume</button>`}
      ${['price', 'seats', 'custom'].includes(w.type) ? html`<button class="btn sm ghost" data-act="edit" data-id="${w.id}">Edit</button>` : ''}
      ${w.status === 'triggered' ? html`<button class="btn sm ghost" data-act="resume" data-id="${w.id}">${icon('refresh', 18)} Watch again</button>` : ''}
      <a class="btn sm ghost" href="${safeUrl(w.item)}" target="_blank" rel="noopener noreferrer">${icon('external', 18)} Original page</a>
      <button class="btn sm danger" data-act="delete" data-id="${w.id}">${icon('trash', 18)} Delete</button></div></div>
  ${chart ? html`<div class="card stack"><h2>Price over time</h2>${chart}</div>` : ''}
  <div class="card stack"><h2>Recent checks</h2>${!h ? html`<div class="skel sk1"></div>` : h.rows.length ? html`<ul class="history">${h.rows.slice(0, 12).map((r) => html`<li><time datetime="${r.checked_at}">${ago(r.checked_at)}</time><span><b>${r.outcome === 'ok' || r.outcome === 'not_modified' ? 'Read the page' : STATUS[({ blocked: 'blocked', captcha: 'blocked', robots: 'blocked', login: 'browser', js_required: 'browser', rate_limited: 'retrying', error: 'retrying', not_found: 'limited' })[r.outcome]]?.label || r.outcome}</b>${r.note ? ` · ${r.note}` : ''}${r.price != null ? ` · price ${r.price}` : ''}</span></li>`)}</ul>` : html`<p class="mut sm">No checks recorded yet. The first one runs within a minute.</p>`}</div>
  ${h?.notifs?.length ? html`<div class="card stack"><h2>Alerts from this watch</h2>${h.notifs.map((n) => html`<p class="sm"><b>${n.title}</b> · ${n.body} · <span class="mut">${ago(n.created_at)}</span></p>`)}</div>` : ''}`;
}
async function loadHistory(w) {
  const [r, n] = await Promise.all([sb.from('check_history').select('*').eq('url', w.target || w.item).order('checked_at', { ascending: false }).limit(40), sb.from('notifications').select('*').eq('alert_id', w.id).order('created_at', { ascending: false }).limit(5)]);
  S.hist[w.id] = { rows: r.data || [], notifs: n.data || [] }; if (S.route.name === 'watch' && String(S.route.id) === String(w.id)) render();
}

function viewAlerts() {
  return html`<header class="row between"><h1 id="h" tabindex="-1">Alerts</h1>${unread() ? html`<button class="btn sm ghost" data-act="readall">Mark all read</button>` : ''}</header>
  ${S.notifs.length ? html`<div class="stack">${S.notifs.map((n) => html`<article class="card notif ${n.read_at ? 'read' : ''}"><span class="u" ${n.read_at ? raw('aria-hidden="true"') : raw('role="img" aria-label="Unread"')}></span>
    <div class="stack gap6"><h3>${n.title}</h3><p class="sm">${n.body}</p><p class="xs mut">${ago(n.created_at)}</p>
    <div class="row wrapx">${n.url ? html`<a class="btn sm" href="${safeUrl(n.url)}" target="_blank" rel="noopener noreferrer" data-act="read" data-id="${n.id}">${icon('external', 16)} Open</a>` : ''}${n.alert_id ? html`<a class="btn sm ghost" href="#/watch/${n.alert_id}" data-act="read" data-id="${n.id}">View watch</a>` : ''}${n.read_at ? '' : html`<button class="btn sm ghost" data-act="read" data-id="${n.id}">Mark read</button>`}</div></div></article>`)}</div>`
    : html`<div class="card empty"><div class="cue" aria-hidden="true"></div><h2>Quiet so far</h2><p class="mut">When a watch finds what you are waiting for, the alert appears here, even if you were away.</p></div>`}`;
}

function channelRow(key, title, desc, opts = {}) {
  const on = opts.disabled ? false : prefs()[key], res = S.testRes[key];
  return html`<div class="card stack"><div class="row between"><div class="row"><span class="badge">${icon(opts.icon, 22)}</span><div><h3>${title}</h3><p class="sm mut">${desc}</p></div></div>
    <button class="switch" role="switch" aria-checked="${String(!!on)}" aria-label="${title}" data-act="pref" data-key="${key}" ${opts.disabled ? raw('disabled') : ''}></button></div>
    ${opts.note ? html`<p class="sm">${opts.note}</p>` : ''}
    ${opts.testable ? html`<div class="row wrapx"><button class="btn sm ghost" data-act="test" data-ch="${key}" ${S.testing ? raw('disabled') : ''}>${S.testing === key ? html`<span class="spin"></span>` : ''}Send a test</button>
      ${res ? html`<span class="chip ${res.status === 'sent' ? 'go' : res.status === 'failed' ? 'fault' : 'warn'}">${res.status}</span><span class="sm">${res.detail}</span>` : ''}</div>` : ''}</div>`;
}
function viewSettings() {
  const u = S.user || {}, verified = u.email && u.email_confirmed_at, topic = S.profile?.ntfy_topic;
  const del = S.deliveries;
  return html`<header class="stack"><h1 id="h" tabindex="-1">Settings</h1><p class="mut">${verified ? esc(u.email) : u.is_anonymous ? 'Guest on this device' : esc(u.email || '')}</p></header>
  ${u.is_anonymous ? html`<div class="card stack tint-info"><h2>Keep your watches</h2><p class="sm">${u.new_email ? `Waiting for you to confirm ${esc(u.new_email)}. Check your inbox.` : 'Add an email to this device so your watches are not lost, and so you can start new ones.'}</p>
    <form class="stack" data-form="keep" novalidate>${field('keepemail', 'Email address', { type: 'email', mode: 'email', auto: 'email', err: S.keepErr })}<button class="btn" type="submit">Send confirmation link</button></form></div>` : ''}
  <section class="stack" aria-labelledby="nc"><h2 id="nc">How should we alert you?</h2>
    ${channelRow('in_app', 'In-app alerts', 'Saved in the Alerts tab, even if you were away.', { icon: 'bell', testable: true })}
    ${channelRow('email', 'Email', verified ? `Sent to ${u.email}` : 'Needs a confirmed email address.', { icon: 'mail', testable: true, disabled: !verified, note: verified ? '' : 'Add and confirm an email address first. Until then this channel stays off.' })}
    ${channelRow('ntfy', 'Phone alerts (ntfy)', 'Free push alerts through the ntfy app.', { icon: 'bell', testable: true, note: topic ? html`Install the <b>ntfy</b> app and subscribe to <b class="wrap">${topic}</b>. Treat this topic like a password.` : '' })}
    ${channelRow('push', 'Browser notifications', 'Not available yet.', { icon: 'bell', disabled: true, note: 'Needs a push key to be set up on the server. We will not show it as on until it really works.' })}
    ${channelRow('whatsapp', 'WhatsApp', 'Not available yet.', { icon: 'mail', disabled: true, note: 'Needs an official WhatsApp Business account and has per-message costs, so it is off until you approve it.' })}</section>
  <section class="card stack" aria-labelledby="dh"><div class="row between"><h2 id="dh">Recent deliveries</h2><button class="btn sm ghost" data-act="loaddel">${del ? 'Refresh' : 'Show'}</button></div>
    ${del ? del.length ? html`<ul class="history">${del.map((d) => html`<li><time datetime="${d.created_at}">${ago(d.created_at)}</time><span><b>${d.channel.replace('_', '-')}</b> · ${d.status}${d.detail ? ` · ${d.detail}` : ''}</span></li>`)}</ul>` : html`<p class="mut sm">Nothing delivered yet.</p>` : html`<p class="mut sm">See what was sent, and whether it worked.</p>`}</section>
  <div class="card stack"><h2>Account</h2><button class="btn ghost" data-act="signout">${icon('logout', 18)} Sign out</button></div>`;
}

/* ------------------------------------------------------------------ shell */
const navItem = (href, ic, label, on, dot) => html`<a href="${href}" ${on ? raw('aria-current="page"') : ''}><span class="ic">${icon(ic)}${dot ? html`<span class="dot"></span>` : ''}</span>${label}</a>`;
function render() {
  if (!sb) return;
  if (S.booting) { $('#app').innerHTML = '<p class="page mut" role="status">Loading OnCue…</p>'; return; }
  const r = (S.route = parseRoute());
  if (!S.user && ['watches', 'watch', 'alerts', 'settings'].includes(r.name)) { go('#/'); return; }
  document.body.classList.toggle('has-nav', !!S.user);
  const view = { home: viewHome, new: viewNew, watches: viewWatches, watch: () => viewWatch(r.id), alerts: viewAlerts, settings: viewSettings }[r.name] || viewHome;
  const titles = { home: 'OnCue: Set a condition. Get an alert.', new: 'Start watching · OnCue', watches: 'Your watches · OnCue', watch: 'Watch · OnCue', alerts: 'Alerts · OnCue', settings: 'Settings · OnCue' };
  document.title = titles[r.name] || titles.home;
  const nav = S.user ? html`<nav class="nav" aria-label="Main">${navItem('#/watches', 'eye', 'Watches', ['watches', 'watch'].includes(r.name))}${navItem('#/', 'plus', 'New', ['home', 'new'].includes(r.name))}${navItem('#/alerts', 'bell', 'Alerts', r.name === 'alerts', unread() > 0)}${navItem('#/settings', 'sliders', 'Settings', r.name === 'settings')}</nav>` : '';
  $('#app').innerHTML = str(html`<a class="skip" href="#main">Skip to content</a><div class="shell">${nav}<main id="main" class="page" tabindex="-1">${view()}</main></div>`);
  if (S.focusH) { $('#h')?.focus({ preventScroll: true }); S.focusH = false; }
}

/* ------------------------------------------------------------------ modals */
function openModal(m) { opener = document.activeElement; S.modal = m; renderModal(); }
function closeModal(clear = true) { if (clear && !S.modal?.awaiting) { S.pending = null; try { localStorage.removeItem('oncue.pending'); } catch { /* ignore */ } } S.modal = null; $('#modal').innerHTML = ''; document.body.style.overflow = ''; opener?.focus?.(); }
const authMsg = (e) => { const m = (e?.message || '').toLowerCase(); return m.includes('invalid login') ? 'That email and password do not match.' : /already (been )?registered/.test(m) ? 'An account with this email already exists. Try signing in.' : m.includes('not confirmed') ? 'Please confirm your email first. Check your inbox for the link.' : e?.status === 429 || m.includes('rate') ? 'Too many attempts. Please wait a minute and try again.' : m.includes('weak') ? 'Please choose a stronger password.' : 'Something went wrong. Please try again.'; };

function renderModal() {
  const m = S.modal; if (!m) return;
  let inner;
  if (m.kind === 'auth') inner = authView(m);
  else if (m.kind === 'confirm') inner = html`<h2 id="mt">${m.title}</h2><p>${m.body}</p><div class="row wrapx"><button class="btn danger" data-act="confirm-yes">${m.yes}</button><button class="btn ghost" data-act="close">Cancel</button></div>`;
  else if (m.kind === 'edit') { const w = S.watches.find((x) => x.id === m.id); inner = html`<h2 id="mt">Edit condition</h2><form class="stack" data-form="edit" novalidate>${w.type === 'price' ? field('cond', 'Price at or below', { value: w.cond, mode: 'decimal', err: m.err }) : w.type === 'seats' ? field('cond', 'Seats needed', { value: parseInt(w.cond, 10) || 2, mode: 'numeric', err: m.err }) : field('cond', 'Text to look for', { value: w.cond, err: m.err })}<button class="btn block" type="submit">Save</button></form>`; }
  $('#modal').innerHTML = str(html`<div class="scrim" data-act="scrim"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="mt"><button class="x" data-act="close" aria-label="Close">${icon('close')}</button>${inner}</div></div>`);
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => ($('#modal [aria-invalid=true]') || $('#modal input') || $('#modal button.x'))?.focus());
}
function authView(m) {
  const E = m.errs || {}, t = m.tab, anon = S.user?.is_anonymous && S.watches.length;
  if (t === 'check') return html`<h2 id="mt">Check your inbox</h2><p>We sent a confirmation link to <b>${m.email}</b>. Open it on this device and your watch will start right away.</p><p class="sm mut">No email? Check spam, or <button class="linkbtn" data-act="resend">send it again</button>.</p><button class="btn ghost block" data-act="close">Close</button>`;
  if (t === 'reset') return html`<h2 id="mt">Reset your password</h2><form class="stack" data-form="auth" novalidate>${field('email', 'Email', { type: 'email', mode: 'email', auto: 'email', value: m.email, err: E.email })}${m.error ? html`<p class="err">${icon('alert', 16)}<span>${m.error}</span></p>` : ''}<button class="btn block" type="submit">Send reset link</button><button type="button" class="btn ghost block" data-act="tab" data-tab="signin">Back to sign in</button></form>`;
  if (t === 'newpass') return html`<h2 id="mt">Choose a new password</h2><form class="stack" data-form="auth" novalidate>${field('password', 'New password', { pw: true, auto: 'new-password', err: E.password })}${m.error ? html`<p class="err">${icon('alert', 16)}<span>${m.error}</span></p>` : ''}<button class="btn block" type="submit">Save password</button></form>`;
  const up = t === 'signup';
  return html`<h2 id="mt">${up ? 'Create your account' : 'Welcome back'}</h2>
    <p class="mut">${m.reason === 'watch' ? 'An account is needed to save this watch and keep monitoring it, even when you are away.' : 'Sign in to see your watches and alerts.'}</p>
    ${anon ? html`<p class="banner info sm">${icon('info', 18)}<span>You have ${S.watches.length} watch${S.watches.length === 1 ? '' : 'es'} saved on this device. To keep them, add your email in Settings instead.</span></p>` : ''}
    <button class="btn ghost block" data-act="google">${googleG} Continue with Google</button>
    <p class="sm mut tc">or use your email</p>
    <form class="stack" data-form="auth" novalidate>${field('email', 'Email', { type: 'email', mode: 'email', auto: 'email', value: m.email, err: E.email })}
      ${field('password', 'Password', { pw: true, auto: up ? 'new-password' : 'current-password', err: E.password })}
      ${up ? field('confirm', 'Confirm password', { pw: true, auto: 'new-password', err: E.confirm }) : ''}
      ${m.error ? html`<p class="err" role="alert">${icon('alert', 16)}<span>${m.error}</span></p>` : ''}
      <button class="btn block" type="submit" ${m.busy ? raw('disabled') : ''}>${m.busy ? html`<span class="spin"></span>` : ''}${up ? 'Create account and start watching' : 'Sign in'}</button></form>
    <div class="row between wrapx">${up ? html`<button class="linkbtn" data-act="tab" data-tab="signin">I already have an account</button>` : html`<button class="linkbtn" data-act="tab" data-tab="signup">Create an account</button><button class="linkbtn" data-act="tab" data-tab="reset">Forgot password?</button>`}</div>`;
}

/* ------------------------------------------------------------------ actions */
const find = (id) => S.watches.find((w) => String(w.id) === String(id));
const patch = async (id, p) => { const { error } = await sb.from('alerts').update(p).eq('id', id); if (error) { toast('That did not work. Please try again.', 'fault'); return false; } await refresh(); return true; };
const A = {
  signin: () => openModal({ kind: 'auth', tab: 'signin' }), close: () => closeModal(), scrim: (el, e) => { if (e.target === el) closeModal(); },
  tab: (el) => { S.modal = { ...S.modal, tab: el.dataset.tab, errs: {}, error: '' }; renderModal(); },
  showpw: (el) => { const i = $(`#${el.dataset.for}`), show = i.type === 'password'; i.type = show ? 'text' : 'password'; el.setAttribute('aria-pressed', String(show)); el.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); },
  tile: (el) => { S.hint = { movie: 'Paste a movie page link…', shopping: 'Paste a product link…', appointment: 'Paste a booking page link…', travel: 'Paste a travel page link…', page: 'Paste any page link…' }[el.dataset.cat]; $('#u').placeholder = S.hint; $('#u').focus(); $('#u').scrollIntoView({ block: 'center' }); },
  pick: (el) => { S.sel.type = el.dataset.type; S.errs = {}; render(); },
  start: () => startWatching(),
  filter: (el) => { S.filter = el.dataset.k; render(); },
  pause: (el) => patch(el.dataset.id, { active: false }), resume: (el) => patch(el.dataset.id, { active: true }),
  edit: (el) => openModal({ kind: 'edit', id: +el.dataset.id }),
  delete: (el) => openModal({ kind: 'confirm', id: +el.dataset.id, title: 'Delete this watch?', body: 'It will stop being watched and its history will be removed. This cannot be undone.', yes: 'Delete watch' }),
  'confirm-yes': async () => { const id = S.modal.id; closeModal(); const { error } = await sb.from('alerts').delete().eq('id', id); if (error) return toast('Could not delete. Please try again.', 'fault'); S.watches = S.watches.filter((w) => w.id !== id); toast('Watch deleted.'); go('#/watches'); },
  read: async (el) => { const id = +el.dataset.id; await sb.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id); const n = S.notifs.find((x) => x.id === id); if (n) n.read_at = new Date().toISOString(); render(); },
  readall: async () => { const now = new Date().toISOString(); await sb.from('notifications').update({ read_at: now }).is('read_at', null); S.notifs.forEach((n) => { n.read_at ||= now; }); render(); },
  pref: async (el) => { const k = el.dataset.key, next = { ...prefs(), [k]: !prefs()[k] }; S.profile = { ...(S.profile || {}), notify_prefs: next }; render(); const { error } = await sb.from('profiles').update({ notify_prefs: next }).eq('id', S.user.id); if (error) toast('Could not save that setting.', 'fault'); },
  test: async (el) => { const ch = el.dataset.ch; S.testing = ch; render(); const { data, error } = await sb.functions.invoke('send-test', { body: { channel: ch } }); S.testing = null;
    if (error || !data) { const e = await fnMessage(error, 'The test could not run.'); S.testRes[ch] = { status: 'failed', detail: e.message }; } else S.testRes[ch] = { status: data.status, detail: data.detail }; render(); },
  loaddel: async () => { const { data } = await sb.from('notification_deliveries').select('*').order('created_at', { ascending: false }).limit(10); S.deliveries = data || []; render(); },
  signout: async () => { await sb.auth.signOut(); },
  google: async () => { S.modal = { ...S.modal, awaiting: true }; const fn = S.user?.is_anonymous ? 'linkIdentity' : 'signInWithOAuth'; const { error } = await sb.auth[fn]({ provider: 'google', options: { redirectTo: location.origin + '/' } });
    if (error) { S.modal = { ...S.modal, awaiting: false, error: 'Google sign-in is not available right now. Use your email instead.' }; renderModal(); } },
  resend: async () => { const { error } = await sb.auth.resend({ type: 'signup', email: S.modal.email }); toast(error ? 'Could not resend. Try again in a minute.' : 'Sent again. Check your inbox.', error ? 'fault' : ''); },
};
const F = {
  analyze: (f) => { const raw = new FormData(f).get('url'), u = normalizeUrl(raw); S.draftUrl = String(raw || '');
    if (!u) { S.urlErr = 'That does not look like a web address. Paste the full link, like https://example.com/page'; render(); $('#u').focus(); return; }
    S.urlErr = ''; S.errs = {}; S.focusH = true; go('#/new'); analyse(u); },
  keep: async (f) => { const e = String(new FormData(f).get('keepemail') || '').trim(); S.keepErr = validEmail(e) ? '' : 'Enter a valid email address.'; if (S.keepErr) return render();
    const { error } = await sb.auth.updateUser({ email: e }, { emailRedirectTo: location.origin + '/' }); if (error) S.keepErr = 'Could not send the link. Please try again.'; else { S.user = (await sb.auth.getUser()).data.user; toast('Check your inbox and tap the link.'); } render(); },
  edit: async (f) => { const w = find(S.modal.id), v = String(new FormData(f).get('cond') || '').trim(); let cond = v, err = '';
    if (w.type === 'price') { const n = parseFloat(v.replace(/,/g, '')); if (!(n > 0)) err = 'Enter a price above zero.'; else cond = String(n); }
    if (w.type === 'seats') { const n = parseInt(v, 10); if (!(n >= 1 && n <= 20)) err = 'Enter 1 to 20 seats.'; else cond = `${n} seats`; }
    if (w.type === 'custom' && (v.length < 3 || v.length > 100)) err = 'Enter 3 to 100 characters.';
    if (err) { S.modal.err = err; return renderModal(); } closeModal(); if (await patch(w.id, { cond })) toast('Condition updated.'); },
  auth: async (f) => {
    const m = S.modal, d = new FormData(f), email = String(d.get('email') ?? m.email ?? '').trim(), pw = String(d.get('password') || ''), cf = String(d.get('confirm') || ''), errs = {};
    m.email = email;
    if (m.tab !== 'newpass' && !validEmail(email)) errs.email = 'Enter a valid email address, like name@example.com.';
    if (m.tab !== 'reset' && (m.tab === 'signup' || m.tab === 'newpass') && pw.length < 8) errs.password = 'Use at least 8 characters.';
    if (m.tab === 'signin' && !pw) errs.password = 'Enter your password.';
    if (m.tab === 'signup' && cf !== pw) errs.confirm = 'The two passwords do not match.';
    if (Object.keys(errs).length) { m.errs = errs; m.error = ''; return renderModal(); }
    m.errs = {}; m.error = ''; m.busy = true; renderModal();
    let res;
    if (m.tab === 'signup') { res = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.origin + '/' } });
      if (!res.error && res.data?.user && !res.data.session) { if (res.data.user.identities?.length === 0) res = { error: { message: 'already registered' } }; else { m.busy = false; m.tab = 'check'; m.awaiting = true; return renderModal(); } } }
    else if (m.tab === 'signin') res = await sb.auth.signInWithPassword({ email, password: pw });
    else if (m.tab === 'reset') { res = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/' }); if (!res.error) { m.busy = false; m.tab = 'check'; m.awaiting = false; return renderModal(); } }
    else res = await sb.auth.updateUser({ password: pw });
    m.busy = false;
    if (res.error) { m.error = authMsg(res.error); return renderModal(); }
    if (m.tab === 'newpass') toast('Password updated.');
    closeModal(false);
  },
};

/* ------------------------------------------------------------------ events and boot */
document.addEventListener('click', (e) => { const el = e.target.closest('[data-act]'); if (!el || !A[el.dataset.act]) return; if (el.dataset.act === 'scrim' && e.target !== el) return;   // clicks INSIDE the dialog are not backdrop clicks
  if (el.tagName !== 'A') e.preventDefault(); A[el.dataset.act](el, e); });
document.addEventListener('submit', (e) => { const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault(); F[f.dataset.form]?.(f); });
document.addEventListener('input', (e) => { const t = e.target; if (t.closest('#app') && S.sel && ['price', 'seats', 'text'].includes(t.id)) S.sel[t.id] = t.value; });
document.addEventListener('keydown', (e) => {
  if (!S.modal) return; if (e.key === 'Escape') { e.preventDefault(); return closeModal(); }
  if (e.key !== 'Tab') return; const f = [...$('#modal .sheet').querySelectorAll('button:not([disabled]),input,a[href]')].filter((x) => x.offsetParent !== null); if (!f.length) return;
  const first = f[0], last = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
window.addEventListener('hashchange', () => { S.focusH = true; render(); const r = parseRoute(); if (r.name === 'watch') { const w = find(r.id); if (w && !S.hist[w.id]) loadHistory(w); } });
document.addEventListener('visibilitychange', () => { if (sb) { syncRealtime(); if (!document.hidden) refresh(); } });

async function onSession(session, event) {
  S.user = session?.user || null;
  if (S.user) { await loadAll(); if (S.modal?.kind === 'auth' && event !== 'PASSWORD_RECOVERY') closeModal(false); } else { S.watches = []; S.notifs = []; S.profile = null; S.loaded = false; if (rt) { sb.removeChannel(rt); rt = null; } }
  if (event === 'PASSWORD_RECOVERY') { openModal({ kind: 'auth', tab: 'newpass' }); }
  const resumed = await resumePending();
  if (!resumed && S.user && !location.hash && event !== 'SIGNED_OUT') location.hash = '#/watches';
  if (event === 'SIGNED_OUT') location.hash = '#/';
  render(); syncRealtime();
  const r = parseRoute(); if (r.name === 'watch') { const w = find(r.id); if (w && !S.hist[w.id]) loadHistory(w); }
}
async function boot() {
  if (!C.SUPABASE_URL || /YOUR-/.test(C.SUPABASE_URL)) { $('#app').innerHTML = '<p class="page">Set your Supabase URL and key in config.js to get started.</p>'; return; }
  sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true } });
  sb.auth.onAuthStateChange((event, session) => { if (event === 'INITIAL_SESSION') return; setTimeout(() => onSession(session, event), 0); });   // never await Supabase calls inside this callback
  S.booting = true; render();
  const { data } = await sb.auth.getSession();
  S.booting = false; await onSession(data.session, 'INITIAL_SESSION');
  setInterval(() => { if (!document.hidden) refresh(); }, 30000);
}
boot();
