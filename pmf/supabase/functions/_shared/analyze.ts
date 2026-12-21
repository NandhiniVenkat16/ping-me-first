// Turns a fetched page into what the user needs BEFORE they start watching: what we found,
// whether we can really monitor it, and which conditions make sense. Never claims more than we know.
import { extract, pageMeta, type PageState } from './extract.ts';
import { classify, type Fetched, type Verdict } from './access.ts';

export type Suggestion = { type: 'price' | 'stock' | 'tickets' | 'seats' | 'slots' | 'custom'; label: string; needs: 'price' | 'seats' | 'text' | null; suggested?: string };
export type Monitoring = { method: 'server' | 'browser' | 'manual'; canMonitor: boolean; level: 'full' | 'limited' | 'unknown' | 'none'; message: string };
export type Analysis = {
  url: string; host: string; title: string; siteName: string | null; image: string | null; category: 'movie' | 'shopping' | 'travel' | 'appointment' | 'page';
  signals: PageState & { bookingLinks: string[] }; access: { state: string; reason: string }; monitoring: Monitoring; suggestions: Suggestion[];
};

const MOVIE_HOST = /bookmyshow|ticketnew|paytm\.com\/movies|pvrcinemas|inoxmovies|cinepolis|district\.in/i;
const TRAVEL_HOST = /irctc|makemytrip|goibibo|redbus|cleartrip|ixigo|airindia|indigo|booking\.com|airbnb|skyscanner/i;

export function monitoringFor(v: Verdict, hasSignals: boolean): Monitoring {
  switch (v.access) {
    case 'ok': case 'not_modified':
      return hasSignals ? { method: 'server', canMonitor: true, level: 'full', message: 'We can check this page from our servers.' }
        : { method: 'server', canMonitor: true, level: 'limited', message: 'We can read this page but found no price or booking signal. Watching for specific text on the page will still work.' };
    case 'blocked': case 'captcha': case 'robots': case 'login': case 'js_required':
      return { method: 'browser', canMonitor: false, level: 'none', message: `${v.reason} This needs browser-based checking, which is not available yet. You can save the watch and we will show its true status, but we cannot promise alerts.` };
    case 'not_found': return { method: 'manual', canMonitor: false, level: 'none', message: v.reason };
    default: return { method: 'server', canMonitor: true, level: 'unknown', message: `${v.reason || 'The site did not answer properly.'} You can still save this watch and we will keep trying.` };
  }
}

export function analyze(f: Fetched, url: string): Analysis {
  const v = classify(f); const readable = v.access === 'ok';
  const st: PageState = readable ? extract(f.html) : { price: null, open: null, seats: null };
  const m = readable ? pageMeta(f.html, f.finalUrl) : { title: '', image: null, siteName: null, kinds: [], bookingLinks: [] };
  let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { /* ignore */ }
  const hasBooking = m.bookingLinks.length > 0 || /book(ing)? (now|tickets?)|showtimes?/i.test(m.title);
  const kinds = m.kinds.join(' ');
  const category: Analysis['category'] =
    MOVIE_HOST.test(url) || /Movie|ScreeningEvent|Event/.test(kinds) && hasBooking ? 'movie'
    : TRAVEL_HOST.test(host) || /Flight|TrainTrip|BusTrip|LodgingBusiness|Hotel/.test(kinds) ? 'travel'
    : st.price !== null || /Product/.test(kinds) ? 'shopping'
    : /appointment|slot|visa|passport/i.test(m.title + ' ' + url) ? 'appointment' : 'page';
  const s: Suggestion[] = [];
  if (category === 'movie') { s.push({ type: 'tickets', label: 'Bookings open', needs: null }); s.push({ type: 'seats', label: 'Seats available', needs: 'seats' }); }
  if (st.price !== null) s.push({ type: 'price', label: 'Price drops below', needs: 'price', suggested: String(Math.floor(st.price * 0.95)) });
  if (category === 'shopping' || (st.open !== null && category === 'page')) s.push({ type: 'stock', label: 'Back in stock', needs: null });
  if (category === 'travel' || category === 'appointment') s.push({ type: 'slots', label: 'A booking or slot opens', needs: null });
  s.push({ type: 'custom', label: 'Some text appears on the page', needs: 'text' });
  return {
    url, host, title: m.title, siteName: m.siteName, image: m.image, category,
    signals: { ...st, bookingLinks: m.bookingLinks }, access: { state: v.access, reason: v.reason },
    monitoring: monitoringFor(v, st.price !== null || st.open !== null || st.seats !== null || m.bookingLinks.length > 0), suggestions: s,
  };
}
