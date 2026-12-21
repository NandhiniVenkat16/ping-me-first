import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, monitorFor, nextIntervalSec, errorVerdict, parseRetryAfter } from '../supabase/functions/_shared/access.ts';
import { analyze } from '../supabase/functions/_shared/analyze.ts';
import { evaluate, pageMeta, pickBookingLink, describeChange, visibleText } from '../supabase/functions/_shared/extract.ts';

const filler = 'Lorem ipsum dolor sit amet consectetur. '.repeat(40);              // a page with real readable content
const page = (body, head = '') => `<html><head><title>T</title>${head}</head><body>${body}</body></html>`;
const F = (o) => ({ status: 200, headers: {}, html: '', finalUrl: 'https://shop.example/p/1', requestedUrl: 'https://shop.example/p/1', ...o });
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;

test('access: a normal readable page is ok', () => assert.equal(classify(F({ html: page(filler + 'Add to cart') })).access, 'ok'));
test('access: Cloudflare challenge is blocked (header and page text)', () => {
  assert.equal(classify(F({ status: 403, headers: { 'cf-mitigated': 'challenge' }, html: '<html>x</html>' })).access, 'blocked');
  assert.equal(classify(F({ status: 403, html: '<title>Just a moment...</title><div id="challenge-platform"></div>' })).access, 'blocked');
});
test('access: CAPTCHA wall is captcha; a big normal page that merely loads reCAPTCHA is not', () => {
  assert.equal(classify(F({ html: page('<div class="g-recaptcha"></div><p>Please verify you are human</p>') })).access, 'captcha');
  assert.equal(classify(F({ html: page(filler + '<script src="https://www.google.com/recaptcha/api.js"></script>') })).access, 'ok');
});
test('access: login walls (redirect, 401, password form)', () => {
  assert.equal(classify(F({ finalUrl: 'https://shop.example/login?next=/p/1', html: page(filler) })).access, 'login');
  assert.equal(classify(F({ status: 401 })).access, 'login');
  assert.equal(classify(F({ html: page('<form><input type="password"></form><p>Sign in to continue</p>') })).access, 'login');
});
test('access: JavaScript-only shells are js_required, not "ok"', () => {
  assert.equal(classify(F({ html: '<html><body><div id="root"></div><script src="/app.js"></script></body></html>' })).access, 'js_required');
  assert.equal(classify(F({ html: page('<noscript>You need to enable JavaScript to run this app.</noscript>') })).access, 'js_required');
});
test('access: rate limits, not found, server errors, refusals', () => {
  const r = classify(F({ status: 429, retryAfterSec: 120 })); assert.equal(r.access, 'rate_limited'); assert.equal(r.retryAfterSec, 120);
  assert.equal(classify(F({ status: 404 })).access, 'not_found');
  assert.equal(classify(F({ status: 503, html: 'down' })).access, 'error');
  assert.equal(classify(F({ status: 403, html: 'Forbidden' })).access, 'blocked');
  assert.equal(classify(F({ status: 304 })).access, 'not_modified');
});
test('access: errors from the fetch layer map to honest verdicts', () => {
  assert.equal(errorVerdict('blocked_by_robots').access, 'robots'); assert.equal(errorVerdict('timeout').access, 'error');
  assert.equal(errorVerdict('blocked_address').access, 'blocked');
});
test('access: only readable pages count as active; failures map to honest watch states', () => {
  const m = (a) => monitorFor({ access: a, reason: '' });
  assert.deepEqual(['ok', 'not_modified', 'blocked', 'captcha', 'robots', 'login', 'js_required', 'rate_limited', 'error', 'not_found'].map(m),
    ['watching', 'watching', 'blocked', 'blocked', 'blocked', 'browser', 'browser', 'retrying', 'retrying', 'limited']);
});
test('access: blocked pages are rechecked rarely, rate limits obey Retry-After, errors back off', () => {
  const o = { base: 60, fails: 0, watchers: 1 };
  assert.equal(nextIntervalSec({ access: 'ok', reason: '' }, o), 60);
  assert.equal(nextIntervalSec({ access: 'ok', reason: '' }, { ...o, watchers: 25 }), 20);
  assert.equal(nextIntervalSec({ access: 'captcha', reason: '' }, o), 6 * 3600);
  assert.equal(nextIntervalSec({ access: 'js_required', reason: '' }, o), 12 * 3600);
  assert.equal(nextIntervalSec({ access: 'rate_limited', reason: '', retryAfterSec: 900 }, o), 900);
  assert.equal(nextIntervalSec({ access: 'rate_limited', reason: '', retryAfterSec: 5 }, o), 120);
  assert.deepEqual([0, 1, 2, 3, 9].map(f => nextIntervalSec({ access: 'error', reason: '' }, { ...o, fails: f })), [60, 120, 240, 480, 3600]);
  assert.equal(parseRetryAfter('90'), 90); assert.equal(parseRetryAfter('garbage'), null);
});

test('analyze: shopping page with price and stock -> full monitoring, price suggestion', () => {
  const html = page(filler, ld({ '@type': 'Product', offers: { price: 1000, availability: 'OutOfStock' } }) + '<meta property="og:title" content="Fancy Phone"><meta property="og:image" content="/img/p.jpg">');
  const a = analyze(F({ html }), 'https://shop.example/p/1');
  assert.equal(a.category, 'shopping'); assert.equal(a.title, 'Fancy Phone'); assert.equal(a.image, 'https://shop.example/img/p.jpg');
  assert.equal(a.monitoring.level, 'full'); assert.equal(a.monitoring.canMonitor, true);
  assert.deepEqual(a.suggestions.map(s => s.type), ['price', 'stock', 'custom']); assert.equal(a.suggestions[0].suggested, '950');
});
test('analyze: movie page without booking yet -> movie suggestions; with link -> link returned', () => {
  const none = analyze(F({ finalUrl: 'https://in.bookmyshow.com/movies/x', html: page(filler + '<p>Coming soon</p>') }), 'https://in.bookmyshow.com/movies/x');
  assert.equal(none.category, 'movie'); assert.deepEqual(none.suggestions.map(s => s.type), ['tickets', 'seats', 'custom']);
  const some = analyze(F({ finalUrl: 'https://cinema.example/m/1', html: page(filler + '<a href="/book/123">Book Tickets</a>') }), 'https://cinema.example/m/1');
  assert.deepEqual(some.signals.bookingLinks, ['https://cinema.example/book/123']); assert.equal(some.monitoring.level, 'full');
});
test('analyze: blocked / login / JS pages are NEVER reported as monitorable', () => {
  for (const f of [F({ status: 403, headers: { 'cf-mitigated': 'challenge' } }), F({ status: 401 }), F({ html: '<div id="root"></div>' })]) {
    const a = analyze(f, 'https://x.example/'); assert.equal(a.monitoring.canMonitor, false); assert.equal(a.monitoring.method, 'browser');
    assert.match(a.monitoring.message, /not available yet/); assert.deepEqual(a.suggestions.map(s => s.type), ['custom']);
  }
});
test('analyze: readable page with no signals -> limited, offers text matching', () => {
  const a = analyze(F({ html: page(filler) }), 'https://blog.example/'); assert.equal(a.monitoring.level, 'limited'); assert.equal(a.monitoring.canMonitor, true);
});
test('analyze: temporary failures can be saved but are not promised', () => {
  const a = analyze(F({ status: 503, html: 'down' }), 'https://x.example/'); assert.equal(a.monitoring.level, 'unknown'); assert.equal(a.monitoring.canMonitor, true);
});

test('custom text watch: fires only when the text is really on the page', () => {
  const a = { id: 1, type: 'custom', item: 'u', cond: 'Bookings Open' };
  const s = { price: null, open: null, seats: null };
  assert.equal(evaluate(a, s, visibleText(page('<p>Coming soon</p>'))).fire, undefined);
  assert.equal(evaluate(a, s, visibleText(page('<p>BOOKINGS   open now!</p>'))).fire, true);   // case and spacing tolerant? spacing is collapsed by visibleText
  assert.equal(evaluate({ ...a, cond: '' }, s, 'x').limited, true);
});
test('limited states are reported when a page has no usable signal', () => {
  const s = { price: null, open: null, seats: null };
  assert.equal(evaluate({ id: 1, type: 'price', item: '', cond: '100' }, s).limited, true);
  assert.equal(evaluate({ id: 1, type: 'tickets', item: '', cond: '' }, s).limited, true);
  assert.equal(evaluate({ id: 1, type: 'tickets', item: '', cond: '' }, { ...s, open: false }).limited, undefined);
});
test('change detection and booking-link trust', () => {
  assert.equal(describeChange({ price: 70000, open: false, seats: null, links: [] }, { price: 65000, open: true, seats: null, links: ['https://a.example/b'] }),
    'Price 70000 to 65000; Became available; New booking link found');
  assert.equal(describeChange(null, { price: 1, open: true, seats: null }), '');
  assert.equal(pickBookingLink(['https://evil.example/x', 'https://in.bookmyshow.com/buy/1'], 'https://cinema.example/m'), 'https://in.bookmyshow.com/buy/1');
  assert.equal(pickBookingLink(['https://evil.example/x'], 'https://cinema.example/m'), null);
  assert.equal(pageMeta('<a href="javascript:alert(1)">Book now</a>', 'https://a.example').bookingLinks.length, 0);
});
