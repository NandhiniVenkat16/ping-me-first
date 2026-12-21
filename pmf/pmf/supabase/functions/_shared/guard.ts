import { BAD_HOST, isIp, isPrivateIp } from './net.ts';

// Best-effort SSRF guard. Supabase's runtime is the primary isolation; this blocks the obvious cases.
export async function guardUrl(u: string): Promise<URL> {
  let url: URL;
  try { url = new URL(u); } catch { throw new Error('bad_url'); }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error('bad_url');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (BAD_HOST.test(host)) throw new Error('blocked_address');
  if (isIp(host)) { if (isPrivateIp(host)) throw new Error('blocked_address'); return url; }
  try {
    const [a, aaaa] = await Promise.all([
      Deno.resolveDns(host, 'A').catch(() => [] as string[]),
      Deno.resolveDns(host, 'AAAA').catch(() => [] as string[]),
    ]);
    if ([...a, ...aaaa].some(isPrivateIp)) throw new Error('blocked_address');
  } catch (e) { if ((e as Error).message === 'blocked_address') throw e; }
  return url;
}
