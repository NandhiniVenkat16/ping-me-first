import { guardUrl } from './guard.ts';
import { parseRobots, pathAllowed, type Rule } from './robots.ts';

export const UA = 'PingMeFirstBot/0.1 (+https://example.com/bot)';
const robotsCache = new Map<string, { at: number; rules: Rule[] | null }>();
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function robotsAllowed(u: string): Promise<boolean> {
  const url = new URL(u);
  let c = robotsCache.get(url.origin);
  if (!c || Date.now() - c.at > 3600e3) {
    let rules: Rule[] | null = null;
    try {
      const r = await fetch(url.origin + '/robots.txt', { redirect: 'manual', signal: AbortSignal.timeout(5000), headers: { 'user-agent': UA } });
      if (r.status === 404 || r.status === 410) rules = [];
      else if (r.status === 200) rules = parseRobots((await r.text()).slice(0, 5e5), UA);
    } catch { /* unreachable -> treated as disallowed */ }
    c = { at: Date.now(), rules }; robotsCache.set(url.origin, c);
  }
  return c.rules !== null && pathAllowed(c.rules, url.pathname + url.search);
}

async function readText(r: Response, max = 1e6): Promise<string> {
  const reader = r.body!.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  while (size < max) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); size += value.length; }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(size); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  return new TextDecoder().decode(all);
}

export async function fetchPage(url: string): Promise<string> {
  let u = url;
  for (let hop = 0; hop < 4; hop++) {
    await guardUrl(u);
    if (!(await robotsAllowed(u))) throw new Error('blocked_by_robots');
    const r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { 'user-agent': UA, accept: 'text/html,*/*;q=0.8' } });
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) { u = new URL(loc, u).href; continue; }
    if (!r.ok) throw new Error('http_' + r.status);
    return await readText(r);
  }
  throw new Error('too_many_redirects');
}
