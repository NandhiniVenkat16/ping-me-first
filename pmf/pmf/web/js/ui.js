// Small, dependency-free UI helpers. Every interpolated value is HTML-escaped unless it is explicitly raw().
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const raw = (s) => ({ __raw: String(s) });
const val = (v) => (v === false || v == null ? '' : Array.isArray(v) ? v.map(val).join('') : typeof v === 'object' && '__raw' in v ? v.__raw : esc(v));
export const html = (s, ...v) => raw(s.reduce((a, x, i) => a + x + (i < v.length ? val(v[i]) : ''), ''));
export const str = (h) => h.__raw;
export const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '#');

const P = {
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  pause: '<path d="M8 5v14M16 5v14"/>', play: '<path d="M7 4l13 8-13 8z"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>', alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M15 5l-7 7 7 7"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1"/>', compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', refresh: '<path d="M20 11a8 8 0 0 0-14-4L4 9M4 5v4h4M4 13a8 8 0 0 0 14 4l2-2M20 19v-4h-4"/>',
  block: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  logout: '<path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9"/>', eyeoff: '<path d="M3 3l18 18M10.6 6.2A10 10 0 0 1 12 6c6.4 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.5 7.6C3.9 9.3 2 12 2 12s3.6 6 10 6a9.8 9.8 0 0 0 4-.8"/>',
};
export const icon = (n, size = 22) => raw(`<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[n] || ''}</svg>`);
export const googleG = raw('<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-3l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.4 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.4a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z"/></svg>');

export const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return String(u || ''); } };
export function ago(iso, now = Date.now()) {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 20) return 'just now'; if (s < 90) return `${s} sec ago`; if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 129600) return `${Math.round(s / 3600)} h ago`; return `${Math.round(s / 86400)} d ago`;
}

// What each monitoring state means, in plain words. Colour is never the only signal: every state has an icon and a label.
export const STATUS = {
  watching: { label: 'Active', tone: 'go', icon: 'eye', explain: 'We are checking this page and will alert you when your condition is met.' },
  limited: { label: 'Limited', tone: 'warn', icon: 'alert', explain: 'We can reach this page but cannot fully check your condition yet.' },
  blocked: { label: 'Blocked', tone: 'fault', icon: 'block', explain: 'This site refuses automated checks, so we cannot watch it from our servers.' },
  retrying: { label: 'Retrying', tone: 'warn', icon: 'refresh', explain: 'The last check did not work. We are trying again automatically.' },
  browser: { label: 'Requires browser access', tone: 'info', icon: 'globe', explain: 'This page can only be read in a real browser. Browser-based checking is not available yet, so we cannot promise alerts for it.' },
  paused: { label: 'Monitoring paused', tone: 'mute', icon: 'pause', explain: 'You paused this watch. Resume it to start checking again.' },
  triggered: { label: 'Condition detected', tone: 'go', icon: 'check', explain: 'Your condition was met.' },
  needs_link: { label: 'Needs a link', tone: 'mute', icon: 'link', explain: 'Add a web address so we can watch it.' },
};
export function statusOf(w) {
  if (w.status === 'watching' && !w.last_success_at) return { label: 'Waiting for first check', tone: 'mute', icon: 'clock', explain: 'Saved. We will read the page within a minute and then show its true status here.' };
  return STATUS[w.status] || STATUS.needs_link;
}
export const CAT = { movie: 'film', shopping: 'tag', travel: 'compass', appointment: 'calendar', page: 'globe' };
export const TYPE_ICON = { tickets: 'film', seats: 'film', price: 'tag', stock: 'tag', slots: 'calendar', custom: 'text', sale: 'tag', course: 'calendar' };
export const TYPE_LABEL = { price: 'Price drop', tickets: 'Bookings open', seats: 'Seats available', stock: 'Back in stock', slots: 'Booking or slot opens', custom: 'Text appears', sale: 'Sale starts', course: 'Course seats' };
export function condText(w) {
  const c = String(w.cond || '');
  if (w.type === 'price') return `Price at or below ${c}`; if (w.type === 'seats') return c ? `Seats: ${c}` : 'Seats become available';
  if (w.type === 'custom') return `Text appears: \u201C${c}\u201D`; return TYPE_LABEL[w.type] || 'Condition';
}
export const normalizeUrl = (v) => {
  let s = String(v || '').trim(); if (!s) return null; if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  try { const u = new URL(s); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') && !/\s/.test(s) ? u.href : null; } catch { return null; }
};
export const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export function priceChart(points) {
  const pts = points.filter((p) => p.price != null).slice(-30); if (pts.length < 2) return null;
  const W = 560, H = 150, L = 8, R = 8, T = 16, B = 28;
  const ps = pts.map((p) => +p.price), lo = Math.min(...ps), hi = Math.max(...ps), span = hi - lo || 1;
  const x = (i) => L + (i * (W - L - R)) / (pts.length - 1), y = (v) => T + (H - T - B) * (1 - (v - lo) / span);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(+p.price).toFixed(1)}`).join('');
  return html`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${`Price over the last ${pts.length} readings, from ${ps[0]} to ${ps[ps.length - 1]}. Lowest ${lo}, highest ${hi}.`}">
    <path class="area" d="${d}L${x(pts.length - 1)},${H - B}L${L},${H - B}Z"/><path class="line" d="${d}"/>
    <text x="${L}" y="${H - 8}">${lo}</text><text x="${W - R}" y="${H - 8}" text-anchor="end">${hi}</text></svg>`;
}
