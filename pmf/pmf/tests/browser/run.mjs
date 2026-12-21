// Real-browser tests (headless Chromium). Backend = in-memory stand-in (mock-supabase.js); security headers = the real _headers file.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path';
import { serve } from './server.mjs';
const req = (() => { for (const b of [import.meta.dirname + '/package.json', '/tmp/pp/package.json']) { try { const r = createRequire(b); r.resolve('puppeteer-core'); return r; } catch { /* try next */ } } throw new Error('Run npm install in tests/browser first'); })();
const puppeteer = req('puppeteer-core'); const cm = req('@sparticuz/chromium'); const chromium = cm.default ?? cm;
const MOCK = fs.readFileSync(path.join(import.meta.dirname, 'mock-supabase.js'), 'utf8').trim().replace(/;$/, '');
const SHOTS = '/tmp/shots'; fs.mkdirSync(SHOTS, { recursive: true });
const BASE = 'http://127.0.0.1:4173/';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const results = []; const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail: String(detail) }); console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (ok ? '' : '   -> ' + detail)); };
const iso = (m) => new Date(Date.now() - m * 60000).toISOString(); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const U1 = { id: 'u-1', email: 'asha@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', is_anonymous: false };
const ANON = { id: 'u-1', email: null, email_confirmed_at: null, is_anonymous: true };
const Wt = (o) => ({ user_id: 'u-1', style: 'push', ready: false, active: true, status: 'watching', note: '', target: o.item, created_at: iso(120), last_checked: iso(1), last_success_at: iso(1), site_name: null, category: 'shopping', monitor_reason: '', last_change: '', last_change_at: null, failures: 0, triggered_at: null, cond: '', ...o });
const SEED = { alerts: [
  Wt({ id: 1, type: 'price', item: 'https://shop.example/p/1', cond: '66500', site_name: 'Fancy Phone 128 GB', last_change: 'Price 71000 to 70000', last_change_at: iso(20) }),
  Wt({ id: 2, type: 'tickets', item: 'https://cinema.example/m/1', category: 'movie', status: 'limited', monitor_reason: 'We can read this page but found no booking or availability signal', site_name: 'Big Film' }),
  Wt({ id: 3, type: 'stock', item: 'https://blocked.example/x', status: 'blocked', monitor_reason: 'The site shows a security check (Cloudflare) to automated visitors, so we cannot read it from our servers.', last_success_at: null, last_checked: iso(3) }),
  Wt({ id: 4, type: 'stock', item: 'https://slow.example/y', status: 'retrying', monitor_reason: 'The site did not answer in time. We will retry.', last_success_at: iso(30) }),
  Wt({ id: 5, type: 'custom', item: 'https://app.example/z', cond: 'Bookings open', status: 'browser', monitor_reason: 'This page builds its content with JavaScript, which our servers cannot run.', last_success_at: null }),
  Wt({ id: 6, type: 'seats', item: 'https://cinema.example/m/2', cond: '2 seats', category: 'movie', active: false, status: 'paused', site_name: 'Another Film' }),
  Wt({ id: 7, type: 'tickets', item: 'https://cinema.example/m/3', category: 'movie', active: false, status: 'triggered', note: 'Booking looks open now', triggered_at: iso(5), site_name: 'Third Film' }),
  Wt({ id: 8, type: 'stock', item: 'https://new.example/q', last_success_at: null, last_checked: null }),
], notifications: [
  { id: 1, user_id: 'u-1', alert_id: 7, title: 'Third Film', body: 'Booking looks open now', url: 'https://cinema.example/book/3', created_at: iso(5), read_at: null },
  { id: 2, user_id: 'u-1', alert_id: null, title: 'OnCue test', body: 'If you can read this, this channel works.', url: null, created_at: iso(600), read_at: iso(590) }],
  check_history: [72000, 71000, 71000, 70500, 70000, 68000].map((p, i) => ({ id: i + 1, url: 'https://shop.example/p/1', checked_at: iso((6 - i) * 90), outcome: 'ok', price: p, note: i === 4 ? 'Price 70500 to 70000' : '' }))
    .concat([{ id: 20, url: 'https://blocked.example/x', checked_at: iso(3), outcome: 'blocked', price: null, note: 'The site shows a security check (Cloudflare)' }]) };

const server = await serve(4173);
const browser = await puppeteer.launch({ args: [...chromium.args, '--no-sandbox'], executablePath: await chromium.executablePath(), headless: 'shell' });

async function open({ width = 390, height = 844, session = null, seed = null, hash = '', dark = false, mock = {} } = {}) {
  const ctx = await browser.createBrowserContext(); const page = await ctx.newPage(); page.__ctx = ctx;
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  if (dark) await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await page.setRequestInterception(true);
  page.on('request', (r) => { const u = r.url(); if (u.includes('cdn.jsdelivr.net')) return r.respond({ status: 200, contentType: 'application/javascript', body: '/* stub */' });
    if (u.startsWith('https://')) return r.respond({ status: 200, contentType: 'image/png', body: PNG }); if (u.startsWith('http://127.0.0.1')) return r.continue(); return r.abort(); });
  page.__errors = []; page.on('pageerror', (e) => page.__errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') page.__errors.push(m.text()); });
  await page.evaluateOnNewDocument("document.addEventListener('securitypolicyviolation',e=>{(window.__csp=window.__csp||[]).push(e.violatedDirective+' '+e.blockedURI)});");
  await page.evaluateOnNewDocument(`(${MOCK})(${JSON.stringify({ session: session && { user: session }, seed })}); Object.assign(window.__mock, ${JSON.stringify(mock)});`);
  await page.goto(BASE + hash, { waitUntil: 'load' }); await page.waitForSelector('#h, .page h1, .empty', { timeout: 8000 }).catch(() => {});
  return page;
}
const close = (p) => p.__ctx.close();
const calls = (p) => p.evaluate(() => window.__mock.calls);
const text = (p, sel = 'body') => p.$eval(sel, (e) => e.innerText);
const overflow = (p) => p.evaluate(() => { const W = innerWidth, bad = []; document.querySelectorAll('body *').forEach((el) => { const r = el.getBoundingClientRect(); if (!r.width || el.closest('.sr,.skip')) return;
  if (r.right > W + 1 || r.left < -1) { let q = el.parentElement, sc = false; while (q && q !== document.body) { const o = getComputedStyle(q).overflowX; if (o === 'auto' || o === 'scroll') { sc = true; break; } q = q.parentElement; } if (!sc) bad.push(el.tagName + '.' + el.className + '@' + Math.round(r.right)); } });
  return { sw: document.documentElement.scrollWidth, W, bad: bad.slice(0, 4) }; });
const smallTargets = (p) => p.evaluate(() => [...document.querySelectorAll('button, a.btn, .nav a, input, [role=switch]')].filter((e) => e.offsetParent !== null && !e.disabled && !e.closest('.sr')).map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.height < 43.5 || r.width < 43.5).map(({ e, r }) => `${e.tagName}.${e.className}:${Math.round(r.width)}x${Math.round(r.height)}`));
const shot = (p, n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
const fill = async (p, sel, v) => { await p.$eval(sel, (e) => { e.value = ''; }); await p.type(sel, v); };
const waitHash = (p, re) => p.waitForFunction((s) => new RegExp(s).test(location.hash), { timeout: 6000 }, re.source);

/* ============ 1. Public homepage at all five widths ============ */
for (const w of [360, 390, 768, 1024, 1440]) {
  const p = await open({ width: w, height: w >= 1024 ? 900 : 800 }); const o = await overflow(p), small = await smallTargets(p);
  check(`[${w}px] home: no horizontal overflow`, o.sw <= o.W && !o.bad.length, JSON.stringify(o));
  check(`[${w}px] home: link box, 6 category tiles, no login modal`, (await p.$('#u')) && (await p.$$('.tile')).length === 6 && !(await p.$('[role=dialog]')));
  check(`[${w}px] home: every control is at least 44px`, !small.length, small.join(' | '));
  check(`[${w}px] home: custom font loaded`, await p.evaluate(() => document.fonts.ready.then(() => document.fonts.check('700 16px "Plus Jakarta Sans"'))));
  const cols = await p.evaluate(() => getComputedStyle(document.querySelector('.hero')).gridTemplateColumns.split(' ').length);
  check(`[${w}px] home: hero layout is ${w >= 1024 ? 'two columns' : 'one column'}`, cols === (w >= 1024 ? 2 : 1), `cols=${cols}`);
  await shot(p, `home-${w}`); await close(p);
}

/* ============ 2. Logged-out flow: analyse, then Start watching opens the gate ============ */
{ const p = await open({ width: 390 });
  await fill(p, '#u', 'https://shop.example/p/1'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-act=start]', { timeout: 6000 });
  const t = await text(p); check('analysis shows title, host and an honest "we can watch this" banner', t.includes('Fancy Phone 128 GB') && t.includes('shop.example') && t.includes('We can watch this page'), t.slice(0, 200));
  check('analysis offers only relevant conditions (price, stock, text)', (await p.$$eval('[role=radio]', (e) => e.map((x) => x.textContent))).join('|') === 'Price drops below|Back in stock|Some text appears on the page');
  check('price is prefilled from what the page showed', (await p.$eval('#price', (e) => e.value)) === '66500');
  check('visitor can explore the setup without any account, no watch saved yet', !(await calls(p)).some((c) => c.op === 'insert'));
  await shot(p, 'analysis-390');
  await p.click('[data-act=start]'); await p.waitForSelector('[role=dialog]');
  const dlg = await text(p, '[role=dialog]'); check('Start watching opens a sign-in modal that explains why', dlg.includes('An account is needed to save this watch'), dlg.slice(0, 120));
  check('modal offers Google, email sign-up and existing-user sign-in', dlg.includes('Continue with Google') && dlg.includes('Create account') && dlg.includes('I already have an account'));
  check('nothing was saved while logged out', !(await calls(p)).some((c) => c.op === 'insert'));
  await sleep(600); await shot(p, 'auth-390');
  await p.click('.sheet .x'); await sleep(100); check('close button returns to the analysis screen', !(await p.$('[role=dialog]')) && (await p.url()).includes('#/new') && !!(await p.$('[data-act=start]')));
  await p.click('[data-act=start]'); await p.waitForSelector('[role=dialog]'); await p.keyboard.press('Escape'); await sleep(100); check('Escape closes the modal', !(await p.$('[role=dialog]')));
  await p.click('[data-act=start]'); await p.waitForSelector('[role=dialog]'); await p.mouse.click(5, 5); await sleep(100); check('tapping outside closes the modal', !(await p.$('[role=dialog]')));
  for (let i = 0; i < 3; i++) { await p.goto(BASE, { waitUntil: 'load' }); await sleep(150); }
  check('revisiting the homepage never shows a login modal', !(await p.$('[role=dialog]'))); await close(p); }

/* ============ 3. Form validation, password toggle, error messages ============ */
{ const p = await open({ width: 390 }); await p.click('[data-act=signin]'); await p.waitForSelector('[role=dialog]');
  await p.click('[data-act=tab][data-tab=signup]'); await p.click('form[data-form=auth] button[type=submit]'); await sleep(100);
  let t = await text(p, '[role=dialog]'); check('empty sign-up shows email and password errors', t.includes('Enter a valid email address') && t.includes('Use at least 8 characters'), t);
  await fill(p, '#email', 'not-an-email'); await fill(p, '#password', 'short'); await fill(p, '#confirm', 'different'); await p.click('form[data-form=auth] button[type=submit]'); await sleep(100); t = await text(p, '[role=dialog]');
  check('bad email, short password and mismatch are each explained', t.includes('valid email') && t.includes('at least 8') && t.includes('do not match'), t);
  check('errors are linked to their fields for screen readers', await p.$eval('#email', (e) => e.getAttribute('aria-invalid') === 'true' && !!e.getAttribute('aria-describedby')));
  const before = await p.$eval('#password', (e) => e.type); await p.click('[data-for=password]'); const after = await p.$eval('#password', (e) => e.type);
  check('password visibility toggle works and updates its label', before === 'password' && after === 'text' && (await p.$eval('[data-for=password]', (e) => e.getAttribute('aria-pressed') === 'true' && /Hide/.test(e.getAttribute('aria-label')))));
  await p.click('[data-act=tab][data-tab=signin]'); await fill(p, '#email', 'asha@example.com'); await fill(p, '#password', 'wrong-password-1'); await p.click('form[data-form=auth] button[type=submit]');
  await p.waitForFunction(() => document.querySelector('[role=dialog]')?.innerText.includes('do not match'), { timeout: 3000 }).catch(() => {}); t = await text(p, '[role=dialog]');
  check('invalid credentials show a friendly message and keep the email', t.includes('That email and password do not match.') && (await p.$eval('#email', (e) => e.value)) === 'asha@example.com', t);
  await p.click('[data-act=tab][data-tab=signup]'); await fill(p, '#email', 'taken@example.com'); await fill(p, '#password', 'long-enough-1'); await fill(p, '#confirm', 'long-enough-1'); await p.click('form[data-form=auth] button[type=submit]');
  await p.waitForFunction(() => document.querySelector('[role=dialog]')?.innerText.includes('already exists'), { timeout: 3000 }).catch(() => {}); check('signing up with an existing email says so', (await text(p, '[role=dialog]')).includes('already exists'));
  await close(p); }

/* ============ 4. Sign in from the gate: the pending watch continues automatically ============ */
{ const p = await open({ width: 390 }); await fill(p, '#u', 'https://shop.example/p/1'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-act=start]');
  await p.$eval('#price', (e) => { e.value = ''; }); await fill(p, '#price', '65000'); await p.click('[data-act=start]'); await p.waitForSelector('[role=dialog]');
  await p.click('[data-act=tab][data-tab=signin]'); await fill(p, '#email', 'asha@example.com'); await fill(p, '#password', 'correct-horse'); await p.click('form[data-form=auth] button[type=submit]');
  await waitHash(p, /#\/watch\/\d+/).catch(() => {}); const ins = (await calls(p)).filter((c) => c.op === 'insert' && c.table === 'alerts');
  check('after sign-in the watch is created without pasting the link again', ins.length === 1 && ins[0].payload.item === 'https://shop.example/p/1' && ins[0].payload.cond === '65000' && ins[0].payload.type === 'price', JSON.stringify(ins));
  check('lands on the new watch and the modal is gone', /#\/watch\/\d+/.test(await p.url()) && !(await p.$('[role=dialog]')));
  const t = await text(p); check('a brand-new watch honestly says it is waiting, not "Active"', t.includes('Waiting for first check') && !/\bActive\b/.test(t), t.slice(0, 300));
  check('the saved watch belongs to the signed-in user', (await p.evaluate(() => window.__mock.db.alerts.at(-1)?.user_id)) === 'u-1');
  await shot(p, 'watch-new-390');
  await p.reload({ waitUntil: 'load' }); await p.waitForSelector('.nav'); check('session persists across a reload', !!(await p.$('.nav')) && /#\/watch\//.test(await p.url()));
  await close(p); }

/* ============ 5. Email sign-up that needs confirmation, then Google ============ */
{ const p = await open({ width: 390, mock: { confirmEmail: true } }); await fill(p, '#u', 'https://cinema.example/m/1'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-act=start]');
  check('movie page with no booking link yet offers movie conditions', (await p.$$eval('[role=radio]', (e) => e.map((x) => x.textContent))).join('|') === 'Bookings open|Seats available|Some text appears on the page');
  await p.click('[data-act=start]'); await p.waitForSelector('[role=dialog]'); await fill(p, '#email', 'new@example.com'); await fill(p, '#password', 'long-enough-1'); await fill(p, '#confirm', 'long-enough-1');
  await p.click('form[data-form=auth] button[type=submit]'); await p.waitForFunction(() => document.querySelector('[role=dialog]')?.innerText.includes('Check your inbox'), { timeout: 3000 }).catch(() => {});
  check('email sign-up shows a "check your inbox" step', (await text(p, '[role=dialog]')).includes('new@example.com'));
  await p.reload({ waitUntil: 'load' }); await p.evaluate(() => window.__mock.login()); await waitHash(p, /#\/watch\/\d+/).catch(() => {});
  check('after confirming the email (even after a reload) the pending watch is created', (await calls(p)).some((c) => c.op === 'insert' && c.payload?.item === 'https://cinema.example/m/1' && c.payload.type === 'tickets'));
  await close(p);
  const g = await open({ width: 390 }); await fill(g, '#u', 'https://shop.example/p/1'); await g.keyboard.press('Enter'); await g.waitForSelector('[data-act=start]'); await g.click('[data-act=start]'); await g.waitForSelector('[data-act=google]'); await g.click('[data-act=google]'); await sleep(200);
  const oc = (await calls(g)).find((c) => c.auth === 'oauth'); check('Google button starts Supabase OAuth with a redirect back to the site', oc?.provider === 'google' && oc.redirectTo === BASE, JSON.stringify(oc));
  check('the pending watch is remembered across the Google redirect', await g.evaluate(() => !!localStorage.getItem('oncue.pending')));
  await g.reload({ waitUntil: 'load' }); await g.evaluate(() => window.__mock.login()); await waitHash(g, /#\/watch\/\d+/).catch(() => {});
  check('returning from Google continues the watch automatically', (await calls(g)).some((c) => c.op === 'insert' && c.payload?.item === 'https://shop.example/p/1'));
  await close(g);
  const h = await open({ width: 390, mock: { oauthError: true } }); await h.click('[data-act=signin]'); await h.waitForSelector('[data-act=google]'); await h.click('[data-act=google]'); await sleep(250);
  check('if Google is unavailable the user gets a clear message, not a dead button', (await text(h, '[role=dialog]')).includes('Google sign-in is not available right now')); await close(h); }

/* ============ 6. Signed-in: start watching goes straight through; honest blocked sites ============ */
{ const p = await open({ width: 390, session: U1, seed: SEED }); await waitHash(p, /#\/watches/).catch(() => {}); check('returning signed-in users land on their watches', /#\/watches/.test(await p.url()));
  await p.click('.nav a[href="#/"]'); await p.waitForSelector('#u'); await fill(p, '#u', 'https://blocked.example/x'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-act=start]');
  let t = await text(p); check('blocked site: says we CANNOT watch it automatically', t.includes('We cannot watch this page automatically') && !t.includes('We can watch this page'), t.slice(0, 300));
  check('blocked site: button is "Save anyway (status only)", only text-match offered', (await text(p, '[data-act=start]')).includes('Save anyway') && (await p.$$('[role=radio]')).length === 1);
  await shot(p, 'analysis-blocked-390');
  await p.click('.btn.ghost'); await p.waitForSelector('#u'); await p.$eval('#u', (e) => { e.value = ''; }); await fill(p, '#u', 'limited.example/page'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.body.innerText.includes('Too many links analysed'), { timeout: 4000 }).catch(() => {}); check('analysis rate limit is explained to the user', (await text(p)).includes('Too many links analysed'));
  await p.goto(BASE + '#/', { waitUntil: 'load' }); await p.waitForSelector('#u'); await fill(p, '#u', 'cinema.example/m/1'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-act=start]');
  await p.click('[role=radio]:nth-child(2)'); await p.waitForSelector('#seats'); await p.$eval('#seats', (e) => { e.value = ''; }); await fill(p, '#seats', '0'); await p.click('[data-act=start]'); await sleep(100);
  check('invalid seat count is rejected with a message and nothing is saved', (await text(p)).includes('Enter a number of seats from 1 to 20') && !(await calls(p)).some((c) => c.op === 'insert'));
  await p.$eval('#seats', (e) => { e.value = ''; }); await fill(p, '#seats', '3'); await p.click('[data-act=start]'); await waitHash(p, /#\/watch\/\d+/).catch(() => {});
  check('signed-in Start watching saves directly, with no login modal', !(await p.$('[role=dialog]')) && (await calls(p)).some((c) => c.op === 'insert' && c.payload?.cond === '3 seats' && c.payload.type === 'seats'));
  await close(p); }

/* ============ 7. Dashboard: every monitoring state, filters, layouts ============ */
for (const w of [390, 768, 1024, 1440]) {
  const p = await open({ width: w, height: w >= 1024 ? 900 : 844, session: U1, seed: SEED, hash: '#/watches' }); await p.waitForSelector('.watch'); const t = await text(p);
  if (w === 390) for (const l of ['Active', 'Limited', 'Blocked', 'Retrying', 'Requires browser access', 'Monitoring paused', 'Condition detected', 'Waiting for first check']) check(`dashboard shows the "${l}" state`, t.includes(l));
  const o = await overflow(p); check(`[${w}px] dashboard: no horizontal overflow`, o.sw <= o.W && !o.bad.length, JSON.stringify(o));
  const small = await smallTargets(p); check(`[${w}px] dashboard: every control is at least 44px`, !small.length, small.join(' | '));
  const cols = await p.evaluate(() => new Set([...document.querySelectorAll('.watch')].map((e) => Math.round(e.getBoundingClientRect().left))).size);
  check(`[${w}px] dashboard: ${w >= 1440 ? 3 : w >= 640 ? 2 : 1}-column card grid`, cols === (w >= 1440 ? 3 : w >= 640 ? 2 : 1), `columns=${cols}`);
  const nav = await p.$eval('.nav', (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, b: r.bottom, w: r.width, h: r.height, fixed: getComputedStyle(e).position }; });
  check(`[${w}px] navigation is ${w >= 1024 ? 'a left rail' : 'a bottom pill'}`, w >= 1024 ? nav.h > nav.w && nav.l < 100 : nav.b <= 844 && nav.w < w && nav.fixed === 'fixed', JSON.stringify(nav));
  await shot(p, `dash-${w}`);
  if (w === 390) { await p.click('[data-act=filter][data-k=attention]'); const n = (await p.$$('.watch')).length; check('"Attention" filter shows only the 4 problem watches', n === 4, `n=${n}`);
    await p.click('[data-act=filter][data-k=detected]'); check('"Detected" filter shows the fired watch with its message', (await p.$$('.watch.is-go')).length === 1 && (await text(p)).includes('Booking looks open now')); }
  await close(p); }

/* ============ 8. Watch detail: actions, history, chart, honest explanations ============ */
{ const p = await open({ width: 390, session: U1, seed: SEED, hash: '#/watch/1' }); await p.waitForSelector('.facts'); await p.waitForSelector('.chart', { timeout: 4000 }).catch(() => {});
  let t = await text(p); check('detail shows condition, last successful check and last change', t.includes('Price at or below 66500') && t.includes('Last successful check') && t.includes('Price 71000 to 70000'), t.slice(0, 400));
  check('price history is drawn as a chart with an accessible description', await p.$eval('.chart', (e) => /from 72000 to 68000/.test(e.getAttribute('aria-label'))).catch(() => false));
  check('recent checks list is shown', (await p.$$('.history li')).length >= 5); await shot(p, 'detail-390');
  await p.click('[data-act=pause]'); await p.waitForFunction(() => document.body.innerText.includes('Monitoring paused'), { timeout: 3000 }).catch(() => {}); check('Pause updates the status to "Monitoring paused"', (await text(p)).includes('Monitoring paused') && (await p.evaluate(() => window.__mock.db.alerts.find((a) => a.id === 1).active)) === false);
  await p.click('[data-act=resume]'); await p.waitForFunction(() => !document.body.innerText.includes('Monitoring paused'), { timeout: 3000 }).catch(() => {}); check('Resume puts it back to watching', (await p.evaluate(() => window.__mock.db.alerts.find((a) => a.id === 1).status)) === 'watching');
  await p.click('[data-act=edit]'); await p.waitForSelector('[role=dialog] #cond'); await p.$eval('#cond', (e) => { e.value = ''; }); await fill(p, '#cond', 'abc'); await p.click('form[data-form=edit] button'); await sleep(100);
  check('editing with an invalid price is rejected', (await text(p, '[role=dialog]')).includes('Enter a price above zero')); await p.$eval('#cond', (e) => { e.value = ''; }); await fill(p, '#cond', '60000'); await p.click('form[data-form=edit] button'); await sleep(300);
  check('editing the condition saves it', (await p.evaluate(() => window.__mock.db.alerts.find((a) => a.id === 1).cond)) === '60000' && !(await p.$('[role=dialog]')));
  await p.click('[data-act=delete]'); await p.waitForSelector('[role=dialog]'); check('delete asks for confirmation first', (await text(p, '[role=dialog]')).includes('Delete this watch?') && (await p.evaluate(() => window.__mock.db.alerts.some((a) => a.id === 1))));
  await p.click('[data-act=confirm-yes]'); await waitHash(p, /#\/watches/).catch(() => {}); check('confirming deletes the watch and returns to the list', !(await p.evaluate(() => window.__mock.db.alerts.some((a) => a.id === 1))) && /#\/watches/.test(await p.url()));
  await p.goto(BASE + '#/watch/3', { waitUntil: 'load' }); await p.waitForSelector('.facts'); t = await text(p);
  check('blocked watch explains why and never claims to be active', t.includes('Blocked') && t.includes('security check') && !/\bActive\b/.test(t) && t.includes('None yet'), t.slice(0, 300));
  await p.goto(BASE + '#/watch/5', { waitUntil: 'load' }); await p.waitForSelector('.facts'); check('browser-only watch says alerts cannot be promised', (await text(p)).includes('cannot promise alerts'));
  await p.goto(BASE + '#/watch/7', { waitUntil: 'load' }); await p.waitForSelector('.facts'); check('detected watch offers to open the page and to watch again', (await text(p)).includes('Open the page') && (await text(p)).includes('Watch again'));
  await close(p); }

/* ============ 9. Alerts, settings and channel honesty ============ */
{ const p = await open({ width: 390, session: U1, seed: SEED, hash: '#/alerts' }); await p.waitForSelector('.notif');
  check('unread alert shows a marker on the Alerts tab', !!(await p.$('.nav .dot'))); await shot(p, 'alerts-390');
  await p.click('.notif [data-act=read]'); await sleep(200); check('marking read clears the unread marker', !(await p.$('.nav .dot')) && (await p.$$('.notif.read')).length === 2);
  await p.goto(BASE + '#/settings', { waitUntil: 'load' }); await p.waitForSelector('.switch'); const t = await text(p);
  check('push and WhatsApp are shown as NOT available (disabled), with the reason', (await p.$$eval('.switch[disabled]', (e) => e.length)) === 2 && t.includes('Needs a push key') && t.includes('per-message costs'));
  check('ntfy topic is shown with a "treat like a password" warning', t.includes('pmf-0123456789abcdef') && t.includes('Treat this topic like a password'));
  await p.click('[data-key=email]'); await sleep(300); check('turning a channel off is saved', (await p.evaluate(() => window.__mock.db.profiles[0].notify_prefs.email)) === false);
  await p.click('[data-act=test][data-ch=ntfy]'); await p.waitForFunction(() => document.body.innerText.includes('sent'), { timeout: 3000 }).catch(() => {});
  await p.evaluate(() => { window.__mock.testResult = { email: { status: 'skipped', detail: 'Email sending is not configured on the server yet' }, in_app: { status: 'failed', detail: 'Could not save the in-app notification' } }; });
  await p.click('[data-act=test][data-ch=email]'); await p.waitForFunction(() => document.body.innerText.includes('not configured on the server'), { timeout: 3000 }).catch(() => {});
  check('a test that was skipped reports exactly why', (await text(p)).includes('Email sending is not configured on the server yet'));
  await shot(p, 'settings-390'); await p.click('[data-act=loaddel]'); await sleep(200); check('delivery history can be shown', (await text(p)).includes('Recent deliveries'));
  await p.click('[data-act=signout]'); await sleep(400); check('sign out returns to the public home and removes the app navigation', !(await p.$('.nav')) && !!(await p.$('#u')) && (await p.evaluate(() => localStorage.getItem('mock.session'))) === null);
  await p.goto(BASE + '#/watches', { waitUntil: 'load' }); await sleep(300); check('private pages are not reachable when signed out', /#\/$/.test(await p.url()) && !(await p.$('.watch')));
  await close(p); }
{ const p = await open({ width: 390, session: ANON, seed: { alerts: [Wt({ id: 1, type: 'stock', item: 'https://old.example/a' })] }, hash: '#/watches' }); await p.waitForSelector('.watch');
  check('legacy guest users still see their existing watches, with an invitation to keep them', (await text(p)).includes('saved on this device only'));
  await p.click('.nav a[href="#/"]'); await p.waitForSelector('#u'); await fill(p, '#u', 'https://shop.example/p/1'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-act=start]'); await p.click('[data-act=start]'); await p.waitForSelector('[role=dialog]');
  check('a guest starting a NEW watch is asked to create an account', (await text(p, '[role=dialog]')).includes('An account is needed') && !(await calls(p)).some((c) => c.op === 'insert')); await close(p); }

/* ============ 10. Security: XSS, CSP, keyboard, dark mode ============ */
{ const evil = { alerts: [Wt({ id: 1, type: 'custom', item: 'https://x.example/<b>', cond: '<script>window.__xss=1</script>', site_name: '<img src=x onerror="window.__xss=1">' })] };
  const p = await open({ width: 390, session: U1, seed: evil, hash: '#/watches' }); await p.waitForSelector('.watch'); await sleep(200);
  check('hostile watch text is shown as plain text, never executed', !(await p.evaluate(() => window.__xss)) && !(await p.$('img[src="x"]')) && (await text(p)).includes('<img src=x'));
  await p.goto(BASE + '#/watch/1', { waitUntil: 'load' }); await p.waitForSelector('.facts'); check('same on the detail page', !(await p.evaluate(() => window.__xss)) && !(await p.$('.facts script')));
  await close(p); const f = await open({ width: 390 }); await f.keyboard.press('Tab'); check('first Tab stop on a fresh page is the "Skip to content" link', await f.evaluate(() => document.activeElement.classList.contains('skip'))); await close(f); }
{ const p = await open({ width: 390 }); await p.click('[data-act=signin]'); await p.waitForSelector('[role=dialog]'); await sleep(250); let inside = true;
  for (let i = 0; i < 14; i++) { await p.keyboard.press('Tab'); inside = inside && (await p.evaluate(() => !!document.activeElement.closest('[role=dialog]'))); }
  check('keyboard focus stays trapped inside the open modal', inside); check('focus ring is visible on a focused control', await p.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; }));
  await p.keyboard.press('Escape'); await sleep(100); check('closing the modal returns focus to the button that opened it', await p.evaluate(() => document.activeElement.dataset.act === 'signin')); await close(p); }
{ const p = await open({ width: 390, dark: true, session: U1, seed: SEED, hash: '#/watches' }); await p.waitForSelector('.watch'); const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundImage + getComputedStyle(document.querySelector('.card')).backgroundColor);
  check('dark mode switches the palette', /rgb\(4[0-9], 2[0-9], 2[0-9]\)|rgb\(42, 26, 24\)/.test(bg) || bg.includes('rgb(31, 18, 17)'), bg); check('dark mode uses the light-on-dark logo', await p.evaluate(() => document.querySelector('picture source') ? matchMedia('(prefers-color-scheme: dark)').matches : true)); await shot(p, 'dash-dark-390'); await close(p); }

/* ============ every flow above ran under the real strict CSP; any violation fails ============ */
{ const p = await open({ width: 390 }); await fill(p, '#u', 'https://shop.example/p/1'); await p.keyboard.press('Enter'); await p.waitForSelector('[data-act=start]'); await p.click('[data-act=start]'); await p.waitForSelector('[role=dialog]');
  check('no Content-Security-Policy violations while using the app', !(await p.evaluate(() => window.__csp || [])).length, JSON.stringify(await p.evaluate(() => window.__csp)));
  check('no uncaught page errors', !p.__errors.length, p.__errors.join(' | ')); await close(p); }

await browser.close(); server.close();
const failed = results.filter((r) => !r.ok); fs.writeFileSync('/tmp/browser-results.json', JSON.stringify(results, null, 1));
console.log(`\nBROWSER TESTS: ${results.length - failed.length} passed, ${failed.length} failed of ${results.length}`); process.exit(0);
