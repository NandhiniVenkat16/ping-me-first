// Decides whether a page was REALLY readable. An inaccessible page is never a successful check.
import { extract, visibleText } from './extract.ts';

export type Access = 'ok' | 'not_modified' | 'blocked' | 'captcha' | 'login' | 'rate_limited' | 'js_required' | 'not_found' | 'error' | 'robots';
export type Fetched = { status: number; headers: Record<string, string>; html: string; finalUrl: string; requestedUrl?: string; retryAfterSec?: number | null };
export type Verdict = { access: Access; reason: string; retryAfterSec?: number };
export type MonitorStatus = 'watching' | 'limited' | 'blocked' | 'retrying' | 'browser';

const CHALLENGE = /just a moment\.\.\.|cf-chl|challenge-platform|attention required! \| cloudflare|checking your browser before accessing/i;
const CAPTCHA = /g-recaptcha|recaptcha\/api|h-captcha|hcaptcha\.com|cf-turnstile|captcha-delivery|px-captcha|are you a robot|verify you are (a )?human|press (and|&) hold/i;
const LOGIN_PATH = /(^|\/)(login|log-in|signin|sign-in|sso|auth)(\/|$)/i;
const JS_SHELL = /<div[^>]+id=["'](root|app|__next|__nuxt)["']|enable javascript|requires javascript|you need to enable javascript/i;

export function parseRetryAfter(v?: string | null): number | null {
  if (!v) return null;
  if (/^\d+$/.test(v.trim())) return Math.min(+v, 86400);
  const t = Date.parse(v); return isNaN(t) ? null : Math.max(0, Math.min(Math.round((t - Date.now()) / 1000), 86400));
}

export function classify(f: Fetched): Verdict {
  const s = f.status, h = f.headers;
  if (s === 304) return { access: 'not_modified', reason: 'The page has not changed since the last check.' };
  if (s === 429) return { access: 'rate_limited', reason: 'The site asked us to slow down. We will check again later.', retryAfterSec: f.retryAfterSec ?? undefined };
  if (s === 404 || s === 410) return { access: 'not_found', reason: 'This page was not found. Check that the link still works.' };
  if (h['cf-mitigated'] === 'challenge' || ([403, 429, 503].includes(s) && CHALLENGE.test(f.html)))
    return { access: 'blocked', reason: 'The site shows a security check (Cloudflare) to automated visitors, so we cannot read it from our servers.' };
  const text = visibleText(f.html);
  if (CAPTCHA.test(f.html) && ([403, 429, 503].includes(s) || text.length < 800))
    return { access: 'captcha', reason: 'The site asks visitors to prove they are human (CAPTCHA). We never bypass that.' };
  if (s === 401) return { access: 'login', reason: 'This page needs you to be signed in, which our servers cannot do.' };
  try {
    const was = new URL(f.requestedUrl ?? f.finalUrl), now = new URL(f.finalUrl);
    if (LOGIN_PATH.test(now.pathname) && !LOGIN_PATH.test(was.pathname)) return { access: 'login', reason: 'The site sent us to a sign-in page, so this content needs you to be signed in.' };
  } catch { /* ignore bad URL */ }
  if (s === 403) return { access: 'blocked', reason: 'The site refused automated access (HTTP 403).' };
  if (s >= 500) return { access: 'error', reason: `The site is having trouble right now (HTTP ${s}). We will retry.` };
  if (s >= 400) return { access: 'error', reason: `The site answered with HTTP ${s}.` };
  if (/type=["']password["']/i.test(f.html) && text.length < 1500) return { access: 'login', reason: 'This looks like a sign-in page, so the content needs you to be signed in.' };
  if (text.length < 300 && JS_SHELL.test(f.html))
    return { access: 'js_required', reason: 'This page builds its content with JavaScript, which our servers cannot run. It needs to be read in a real browser.' };
  if (text.length < 600 && (f.html.match(/<script/gi)?.length ?? 0) > 5) {
    const st = extract(f.html);
    if (st.price === null && st.open === null) return { access: 'js_required', reason: 'This page seems to load its content with JavaScript, which our servers cannot run.' };
  }
  return { access: 'ok', reason: '' };
}

export function monitorFor(v: Verdict): MonitorStatus {
  switch (v.access) {
    case 'ok': case 'not_modified': return 'watching';
    case 'blocked': case 'captcha': case 'robots': return 'blocked';
    case 'login': case 'js_required': return 'browser';
    case 'not_found': return 'limited';
    default: return 'retrying';
  }
}

// Seconds until the next check. Pages that refuse us are rechecked rarely instead of hammered.
export function nextIntervalSec(v: Verdict, o: { base: number; fails: number; watchers: number }): number {
  const hot = o.watchers >= 20 ? Math.max(o.base / 3, 5) : o.base;
  switch (v.access) {
    case 'ok': case 'not_modified': return hot;
    case 'rate_limited': return Math.min(Math.max(v.retryAfterSec ?? 300, 120), 3600);
    case 'blocked': case 'captcha': case 'robots': return 6 * 3600;
    case 'login': case 'js_required': return 12 * 3600;
    case 'not_found': return 3 * 3600;
    default: return Math.min(hot * 2 ** Math.min(o.fails, 6), 3600);
  }
}

export function errorVerdict(code: string): Verdict {
  if (code === 'blocked_by_robots') return { access: 'robots', reason: "This site's robots.txt does not allow automated checks, so we do not check it from our servers." };
  if (code === 'blocked_address' || code === 'bad_url') return { access: 'blocked', reason: 'This address cannot be watched.' };
  if (code === 'timeout') return { access: 'error', reason: 'The site did not answer in time. We will retry.' };
  return { access: 'error', reason: 'We could not reach the site. We will retry.' };
}
