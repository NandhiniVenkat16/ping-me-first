// Reads what a page says about price and availability, and decides whether an alert should fire.
export type PageState = { price: number | null; open: boolean | null };
export type AlertRow = { id: number; type: string; item: string; cond: string };
export type Verdict = { fire?: boolean; msg?: string; note?: string };

const OPEN_RE = /book (now|tickets?)|buy (now|tickets?)|add to cart|enrol+ now|register now|reserve now/;
const CLOSED_RE = /sold out|out of stock|coming soon|notify me|currently unavailable|waitlist|not available|bookings? (are )?(not|yet)/;

export function extract(html: string): PageState {
  let price: number | null = null, avail: boolean | null = null;
  const walk = (n: any): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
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
  const open = avail !== null ? avail : CLOSED_RE.test(text) ? false : OPEN_RE.test(text) ? true : null;
  return { price, open };
}

export function evaluate(a: AlertRow, s: PageState): Verdict {
  if (a.type === 'price') {
    const t = parseFloat(String(a.cond).replace(/[^\d.]/g, ''));
    if (isNaN(t)) return { note: 'Set a target price to watch for' };
    if (s.price == null) return { note: 'Could not read a price on this page yet' };
    return s.price <= t ? { fire: true, msg: `Price dropped to ${s.price} (your target: ${t})` }
                        : { note: `Current price ${s.price}, waiting for ${t} or less` };
  }
  if (s.open === true) return { fire: true, msg: a.type === 'tickets' ? 'Booking looks open now' : 'It looks available now' };
  return { note: s.open === false ? 'Not open yet' : 'Page checked, no clear signal yet' };
}

export const friendly = (e: string): string =>
  e === 'blocked_by_robots' ? "This site doesn't allow automated checks. Use the browser extension for it." :
  /^http_(403|429)$/.test(e) ? 'The site is limiting automated checks right now' :
  e === 'blocked_address' ? 'This address cannot be watched' : 'Having trouble reading this page, will retry';
