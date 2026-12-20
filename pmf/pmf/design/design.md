# OnCue design

*Status: source of truth for all UI work. If code and this document disagree, fix one of them in the same change.*

## Philosophy: quiet until it matters
OnCue watches things so people don't have to. A good stage manager is invisible until the moment they say **"go."**
So the interface is calm and mostly monochrome, and colour appears only when something has happened or needs attention.
If every screen is colourful, the one that matters stops standing out.

**The idea we borrow:** a theatre *cue*, the signal that tells someone to enter. Our vocabulary follows it:
standby (waiting), go (available), hold (paused), fault (failed). Cue lights have these exact meanings backstage.

## Visual identity
- **Paper and navy ink.** Warm off-white page, the logo's navy as the ink colour, hairline rules. It reads like a printed call sheet, not a SaaS dashboard.
- **Two brand colours, one signal colour.** Navy and Cue Blue come from the OnCue logo (blue is used sparingly: wordmark, links, focus). *Go green* is the signal, shown only when something is available or has fired.
- **The cue dot.** A small circle is the brand mark's centre and the universal status marker. It lights once, briefly, at the moment of "go".
- **Editorial type pairing:** a characterful serif for voice, a clear sans for work, a mono for facts (times, hosts, prices).
- **Ledger, not cards.** Trackers are rows in a ruled list, like entries on a call sheet. Cards are reserved for the few things that need to feel like objects (a movie poster, the alert moment).

## Principles
1. **One job per screen.** Home: paste a link. Trackers: see what's waiting. Alert: go there now.
2. **Facts in mono, feelings in serif.** `19:42:07`, `₹69,900`, `bookmyshow.com` are set in mono. Headlines and empty states carry the voice.
3. **Honest status.** Never show "Active" when we can't actually check a page. "Tracking unavailable" is a first-class state with a reason and an alternative.
4. **Colour means something happened.** Never decorative.
5. **Continue, don't interrupt.** Sign-in is a step inside the tracking task. The pasted link and choices are always preserved.
6. **Mobile first, thumb first.** Primary actions sit in the lower half of the screen and are at least 44 px tall.
7. **Respect attention.** One notification per event per channel; no streaks, badges for their own sake, or nudges.

## What we avoid (and the replacement)
| Avoid | Instead |
|---|---|
| Purple/blue gradients | Flat paper and navy; the logo blue is flat, never a gradient; green only for "go" |
| Rounded card grids | Ruled ledger rows; radii of 2 to 6 px |
| Glass blur | Solid surfaces and hairlines |
| Generic AI illustration | Typography, the cue dot, real posters |
| Decorative icons | Icons only where they carry a state or action; every icon has a text label nearby |
| Big type everywhere | Display size once per page; the rest is calm 15 to 17 px |
| Identical page layouts | Home is editorial and asymmetric; Trackers is a ledger; Alert is full-bleed |

## Typography
| Role | Family | Notes |
|---|---|---|
| Display / voice | **Fraunces** (variable serif, soft optical size) | Headlines, empty states, alert moment. Italic used for one emphasised word per headline. |
| UI / body | **Instrument Sans** | Buttons, forms, paragraphs. |
| Facts / data | **JetBrains Mono** | Times, hosts, prices, IDs, status codes. Tabular numerals. |
| Tamil fallback | Noto Sans Tamil / Noto Serif Tamil | Declared in every stack; pages set `lang` correctly. |

All three are open-licence fonts. **Self-host** them (our CSP only allows our own origin and one CDN), subset to Latin plus the Tamil fallbacks,
`font-display: swap`, with a size-adjusted system fallback to prevent layout jump. Budget: **120 KB of fonts on first load** (to be measured in Phase 3, not yet verified).

## Colour (summary; full tokens in `design-tokens.md`)
Light is **"Paper"**, dark is **"House lights down"**. Every text/background pair below was computed against WCAG 2.2 AA; the table is in the tokens file.
Rules: navy ink for primary text and primary buttons, slate for secondary text, hairline rules for structure,
Cue Blue for the wordmark, links and focus accents, and three signal hues (go, standby, fault) used only for status.

## Spacing, grid and layout
- 4 px base unit; scale in tokens.
- **Mobile:** 4 columns, 16 px margins, single column.
- **Desktop (>= 1024 px):** 12 columns, max width 1120 px, with a **narrow left "margin column"** (labels, times, section names, like the margin of a call sheet) and a wide main column. This asymmetry is the signature layout.
- Whitespace separates groups; rules separate items. Do not box groups that do not need it.

## Responsive principles
Mobile first. Content reflows, it does not disappear. See `responsive.md`.

## Motion principles
Motion explains cause and effect, never decorates. Fast (120 ms) for feedback, base (200 ms) for state changes, slow (320 ms) only for the "go" moment.
One signature animation (the cue dot lighting). Everything respects `prefers-reduced-motion`. See `interactions.md`.

## Accessibility requirements (testable)
- WCAG 2.2 AA minimum: text contrast 4.5:1, graphics and input borders 3:1 (verified in tokens).
- **Never colour alone.** Every status has a distinct shape *and* a text label.
- Touch targets at least 44 x 44 px; at least 8 px between adjacent targets.
- Visible keyboard focus on every interactive element (2 px ink ring with 2 px paper gap).
- New alerts, toasts and errors announced through `aria-live` regions (alerts: `assertive` only for the alert moment, otherwise `polite`).
- Forms: real `<label>`s, errors linked with `aria-describedby`, never placeholder-as-label.
- Works at 200% zoom and with large system fonts without clipping.
- Reduced motion: no scale or pulse; state changes become instant colour changes.
- Language: `lang` on the document and on any Tamil text.
- Sign-in and alert flows fully usable without a mouse and with a screen reader (manual test plan in Phase 12).

## Brand assets and logo usage
Source: the supplied `oncue_logo.png` (the supplied SVG is a raster image wrapped in SVG, so it is not a true vector). Derived files live in `web/assets/`.
| File | Use |
|---|---|
| `wordmark-light.png` / `wordmark-dark.png` | App header (height 32 px). The dark file swaps navy for near-white and lifts the blue for dark backgrounds. |
| `logo-light.png` / `logo-dark.png` | Wordmark with the tagline "Set a condition. Get an alert." Footers, splash, email, social. |
| `favicon.ico`, `favicon-32.png` | Browser tab: the white "C" from the logo on Cue Blue (legible at 16 px). |
| `apple-touch-icon.png`, `icon-192/512.png`, `icon-maskable-512.png` | Home-screen and install icons (maskable has extra safe-zone padding). |
Rules: keep clear space of at least the height of the "O" around the logo; never recolour, stretch, rotate or add effects; minimum wordmark width 96 px; use the dark variant on dark surfaces; the tagline appears only in the lockup, not repeated beside it.
**Known limitation:** the logo files are raster (615 px wide). They are sharp up to about 40 px tall on high-density screens. A true vector SVG from the original design file is needed for large print use.
