import { guardUrl } from './guard.ts';
import { parseRetryAfter, type Fetched } from './access.ts';
import { parseRobots, pathAllowed, type Rule } from './robots.ts';

export const UA = 'OnCueBot/0.1 (+https://example.com/bot)'; // replace example.com with your real site so site owners can contact you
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

async function readText(r: Response, max = 5e5): Promise<string> {
  const reader = r.body!.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  while (size < max) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); size += value.length; }
  await reader.cancel().catch(() => {});
  const all = new Uint8Array(size); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
  return new TextDecoder().decode(all);
}

export type FetchOpts = { etag?: string | null; lastModified?: string | null };

// Returns the response whatever its HTTP status. Throws only for: robots, bad/unsafe address, network, timeout.
export async function fetchRaw(url: string, o: FetchOpts = {}): Promise<Fetched> {
  let u = url;
  for (let hop = 0; hop < 4; hop++) {
    await guardUrl(u);
    if (!(await robotsAllowed(u))) throw new Error('blocked_by_robots');
    const headers: Record<string, string> = { 'user-agent': UA, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8', 'accept-language': 'en' };
    if (hop === 0 && o.etag) headers['if-none-match'] = o.etag;
    if (hop === 0 && o.lastModified) headers['if-modified-since'] = o.lastModified;
    let r: Response;
    try { r = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(10000), headers }); }
    catch (e) { throw new Error((e as Error).name === 'TimeoutError' ? 'timeout' : 'network'); }
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && r.status !== 304 && loc) { u = new URL(loc, u).href; continue; }
    const html = r.status === 304 || !r.body ? '' : await readText(r);
    const h: Record<string, string> = {}; r.headers.forEach((v, k) => { h[k.toLowerCase()] = v; });
    return { status: r.status, headers: h, html, finalUrl: u, requestedUrl: url, retryAfterSec: parseRetryAfter(h['retry-after']) };
  }
  throw new Error('too_many_redirects');
}
