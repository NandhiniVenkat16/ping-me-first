// Reads what a page says about price and availability, and decides whether an alert should fire.
export type PageState = { price: number | null; open: boolean | null; seats: number | null };
export type AlertRow = { id: number; type: string; item: string; cond: string };
export type Verdict = { fire?: boolean; msg?: string; note?: string; limited?: boolean };

const OPEN_RE = /book (now|tickets?)|buy (now|tickets?)|add to cart|enrol+ now|register now|reserve now|(select|choose) (your )?seats?|seats? (are )?available|fast filling/;
const CLOSED_RE = /house ?full|sold out|out of stock|coming soon|notify me|currently unavailable|waitlist|not available|bookings? (are )?(not|yet)/;

export function extract(html: string): PageState {
  let price: number | null = null, avail: boolean | null = null, seats: number | null = null;
  const walk = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.remainingAttendeeCapacity != null && !isNaN(+n.remainingAttendeeCapacity)) seats = +n.remainingAttendeeCapacity;
    if (n.offers) ([] as any[]).concat(n.offers).forEach((o) => {
      if (!o) return;
      const p = parseFloat(o.price ?? o.lowPrice);
      if (!isNaN(p) && (price === null || p < price)) price = p;
      if (o.availability) avail = avail === true || /InStock|OnlineOnly|LimitedAvailability/i.test(String(o.availability));
    });
    Object.values(n).forEach(walk);
  };
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1])); } catch { /* ignore bad JSON-LD */ }
  }
  if (price === null) {
    const m = html.match(/<meta[^>]+(?:product:price:amount|og:price:amount)[^>]+content=["']([\d.,]+)/i) ||
              html.match(/<meta[^>]+content=["']([\d.,]+)["'][^>]+(?:product:price:amount|og:price:amount)/i);
    if (m) price = parseFloat(m[1].replace(/,/g, ''));
  }
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').toLowerCase();
  if (seats === null) {
    const sm = text.match(/(\d{1,4})\s+seats?\s+(?:are\s+)?(?:available|left|remaining|open)/) || text.match(/only\s+(\d{1,4})\s+seats?/);
    if (sm) seats = +sm[1];
  }
  let open = avail !== null ? avail : CLOSED_RE.test(text) ? false : OPEN_RE.test(text) ? true : null;
  if (seats === 0) open = false; else if (seats !== null && open === null) open = true;
  return { price, open, seats };
}

export function evaluate(a: AlertRow, s: PageState, text?: string): Verdict {
  if (a.type === 'custom') {
    const phrase = String(a.cond).trim().toLowerCase();
    if (!phrase) return { note: 'Set the text to look for', limited: true };
    if (text === undefined) return { note: 'Waiting for a full read of the page', limited: true };
    return text.toLowerCase().includes(phrase) ? { fire: true, msg: `The text "${String(a.cond).trim().slice(0, 60)}" appeared on the page` } : { note: 'The text is not on the page yet' };
  }
  if (a.type === 'price') {
    const t = parseFloat(String(a.cond).replace(/[^\d.]/g, ''));
    if (isNaN(t)) return { note: 'Set a target price to watch for', limited: true };
    if (s.price == null) return { note: 'We can read this page but could not find a price on it', limited: true };
    return s.price <= t ? { fire: true, msg: `Price dropped to ${s.price} (your target: ${t})` }
                        : { note: `Current price ${s.price}, waiting for ${t} or less` };
  }
  if (a.type === 'seats') {
    const m = String(a.cond).match(/(\d{1,2})\s*seats?/i) || String(a.cond).match(/^\s*(\d{1,2})\b/);
    const want = m ? Math.max(1, +m[1]) : 1;
    if (s.open === true) {
      if (s.seats !== null && s.seats < want) return { note: `Only ${s.seats} seats left, you need ${want}` };
      return { fire: true, msg: s.seats !== null ? `${s.seats} seats available now` : 'Seats look available now' };
    }
    return s.open === false ? { note: 'Sold out. Watching for cancellations' } : { note: 'We can read this page but found no seat or booking signal', limited: true };
  }
  if (s.open === true) return { fire: true, msg: a.type === 'tickets' ? 'Booking looks open now' : 'It looks available now' };
  return s.open === false ? { note: 'Not open yet' } : { note: 'We can read this page but found no booking or availability signal', limited: true };
}

export const friendly = (e: string): string =>
  e === 'blocked_by_robots' ? "This site doesn't allow automated checks. Use the browser extension for it." :
  /^http_(403|429)$/.test(e) ? 'The site is limiting automated checks right now' :
  e === 'blocked_address' ? 'This address cannot be watched' : 'Having trouble reading this page, will retry';

// ---------- page details shown to the user, and change detection ----------
export type PageMeta = { title: string; image: string | null; siteName: string | null; kinds: string[]; bookingLinks: string[] };
const dec = (t: string) => t.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const BOOKING_HOSTS = /bookmyshow|ticketnew|paytm|pvrcinemas|pvr|inox|cinepolis|district\.in|ticketmaster|eventbrite|insider\.in|redbus|irctc|makemytrip|goibibo/i;

export function visibleText(html: string): string {
  return dec(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>|<!--[\s\S]*?-->/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' '));
}

export function pageMeta(html: string, baseUrl: string): PageMeta {
  const one = (re: RegExp) => { const m = html.match(re); return m ? dec(m[1]) : null; };
  const og = (p: string) => one(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]+content=["']([^"']*)["']`, 'i')) ??
                            one(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${p}["']`, 'i'));
  const abs = (u: string | null) => { if (!u) return null; try { const x = new URL(u, baseUrl); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
  let host = ''; try { host = new URL(baseUrl).hostname.replace(/^www\./, ''); } catch { /* ignore */ }
  const kinds = new Set<string>();
  const walk = (n: any): void => { if (!n || typeof n !== 'object') return; if (Array.isArray(n)) return n.forEach(walk);
    if (n['@type']) ([] as unknown[]).concat(n['@type']).forEach((t) => typeof t === 'string' && kinds.add(t)); Object.values(n).forEach(walk); };
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) { try { walk(JSON.parse(m[1])); } catch { /* ignore */ } }
  const links = new Set<string>();
  for (const m of html.matchAll(/<a\s[^>]*href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const label = dec(m[2].replace(/<[^>]+>/g, ' '));
    if (/book|ticket|buy now|reserve/i.test(label) && !/sold out|notify/i.test(label)) { const u = abs(m[1]); if (u) links.add(u); }
    if (links.size >= 5) break;
  }
  return {
    title: (og('og:title') ?? one(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? '').slice(0, 140),
    image: abs(og('og:image')), siteName: (og('og:site_name') ?? host) || null,
    kinds: [...kinds].slice(0, 8), bookingLinks: [...links],
  };
}

// A booking link is only trusted if it is on the same site or a known booking platform.
export function pickBookingLink(links: string[] | undefined, pageUrl: string): string | null {
  let host = ''; try { host = new URL(pageUrl).hostname.replace(/^www\./, ''); } catch { return null; }
  for (const l of links ?? []) { try { const h = new URL(l).hostname.replace(/^www\./, ''); if (h === host || h.endsWith('.' + host) || BOOKING_HOSTS.test(h)) return l; } catch { /* skip */ } }
  return null;
}

export type Signals = PageState & { links?: string[] };
export function describeChange(prev: Signals | null | undefined, next: Signals): string {
  if (!prev) return '';
  const p: string[] = [];
  if (next.price != null && prev.price !== next.price) p.push(prev.price == null ? `Price found: ${next.price}` : `Price ${prev.price} to ${next.price}`);
  if (prev.open != null && next.open != null && prev.open !== next.open) p.push(next.open ? 'Became available' : 'Became unavailable');
  if (prev.seats != null && next.seats != null && prev.seats !== next.seats) p.push(`Seats ${prev.seats} to ${next.seats}`);
  if ((next.links ?? []).some((l) => !(prev.links ?? []).includes(l))) p.push('New booking link found');
  return p.join('; ').slice(0, 300);
}
