import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extract, evaluate, friendly } from '../supabase/functions/_shared/extract.ts';
import { parseRobots, pathAllowed } from '../supabase/functions/_shared/robots.ts';
import { isPrivateIp, isIp, BAD_HOST } from '../supabase/functions/_shared/net.ts';

const ld = (offers) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', offers })}</script>`;

test('extract reads JSON-LD price and availability', () => {
  assert.deepEqual(extract(ld({ price: '69,900'.replace(',', ''), availability: 'https://schema.org/InStock' })), { price: 69900, open: true, seats: null });
  assert.deepEqual(extract(ld([{ price: 80000, availability: 'OutOfStock' }, { price: 75000, availability: 'OutOfStock' }])), { price: 75000, open: false, seats: null });
});
test('extract falls back to meta tags and keywords', () => {
  assert.equal(extract('<meta property="product:price:amount" content="1,299.50">').price, 1299.5);
  assert.equal(extract('<button>Book Tickets</button>').open, true);
  assert.equal(extract('<p>Sold out</p><button>Book now</button>').open, false);
  assert.equal(extract('<p>hello</p>').open, null);
});
test('evaluate: price alert', () => {
  const a = { id: 1, type: 'price', item: 'x', cond: '60000' };
  assert.equal(evaluate(a, { price: 59000, open: true }).fire, true);
  assert.match(evaluate(a, { price: 70000, open: true }).note, /70000/);
  assert.match(evaluate(a, { price: null, open: null }).note, /could not find a price/);
});
test('evaluate: open/stock alert', () => {
  const a = { id: 1, type: 'tickets', item: 'x', cond: '' };
  assert.equal(evaluate(a, { price: null, open: true }).fire, true);
  assert.equal(evaluate(a, { price: null, open: false }).note, 'Not open yet');
});
test('friendly errors never leak internals', () => {
  assert.match(friendly('blocked_by_robots'), /doesn't allow automated/);
  assert.match(friendly('http_429'), /limiting/);
  assert.match(friendly('some weird stack trace'), /will retry/);
});
test('robots.txt rules', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /private\nAllow: /private/ok\n', 'OnCueBot/0.1');
  assert.equal(pathAllowed(rules, '/product'), true);
  assert.equal(pathAllowed(rules, '/private/x'), false);
  assert.equal(pathAllowed(rules, '/private/ok'), true);
  const mine = parseRobots('User-agent: oncuebot\nDisallow: /\nUser-agent: *\nDisallow:\n', 'OnCueBot/0.1');
  assert.equal(pathAllowed(mine, '/anything'), false);
});
test('SSRF helpers', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.equal(isPrivateIp(ip), true, ip);
  for (const ip of ['8.8.8.8', '151.101.1.1', '172.32.0.1']) assert.equal(isPrivateIp(ip), false, ip);
  assert.equal(isIp('1.2.3.4'), true); assert.equal(isIp('example.com'), false);
  assert.equal(BAD_HOST.test('localhost'), true); assert.equal(BAD_HOST.test('db.internal'), true); assert.equal(BAD_HOST.test('shop.com'), false);
  assert.equal(new URL('http://2130706433/').hostname, '127.0.0.1'); // numeric tricks are normalised by URL
});

test('seats: reads counts from JSON-LD and text', () => {
  const ev = (cap) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Event', remainingAttendeeCapacity: cap })}</script>`;
  assert.deepEqual(extract(ev(12)), { price: null, open: true, seats: 12 });
  assert.equal(extract(ev(0)).open, false);
  assert.equal(extract('<p>Only 3 seats left!</p>').seats, 3);
  assert.deepEqual(extract('<p>45 seats available</p>'), { price: null, open: true, seats: 45 });
  assert.equal(extract('<h1>HOUSEFULL</h1>').open, false);
});
test('seats: evaluate respects how many seats the user needs', () => {
  const a = (cond) => ({ id: 1, type: 'seats', item: 'x', cond });
  assert.equal(evaluate(a('2 seats, evening'), { price: null, open: true, seats: 12 }).fire, true);
  assert.match(evaluate(a('4 seats'), { price: null, open: true, seats: 2 }).note, /Only 2 seats left, you need 4/);
  assert.equal(evaluate(a('evening show'), { price: null, open: true, seats: null }).fire, true);   // defaults to 1 seat
  assert.match(evaluate(a('2 seats'), { price: null, open: false, seats: 0 }).note, /cancellations/);
});
