# Design tokens

Tokens are named by **meaning**, not by colour. Components may only use semantic tokens. Raw hex values appear only in this file and in the CSS variable definitions that mirror it.

## Colour: light "Paper" / dark "House lights down"
Brand colours come from the supplied OnCue logo: **Navy `#11244B`** and **Cue Blue `#2368F5`** (tagline slate `#4B5B75`). Light surfaces are a warm paper; dark surfaces are a deep navy-black.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F5F2EA` | `#0A1122` | Page |
| `--surface` | `#FCFBF7` | `#121B30` | Raised objects (dialog, poster row) |
| `--sunken` | `#EAE6DA` | `#060B17` | Input wells, skeletons |
| `--ink` | `#11244B` | `#E9EEF8` | Primary text and primary button fill (OnCue Navy) |
| `--ink-muted` | `#4B5B75` | `#9FB0CC` | Secondary text (the logo tagline slate) |
| `--rule` | `#D8D3C4` | `#223052` | Decorative hairlines between rows |
| `--rule-strong` | `#76809A` | `#5F7196` | Input borders, essential boundaries |
| `--brand` | `#2368F5` | `#4C86FF` | Logo blue: wordmark, focus accents, large graphics. **Not for small text** |
| `--link` | `#1B50C9` | `#7AA6FF` | Links and small blue text |
| `--brand-wash` | `#E7EEFC` | `#16264A` | Selected/active backgrounds |
| `--on-brand` | `#FFFFFF` | `#0A1122` | Text on a brand-blue fill |
| `--go` | `#0B6B35` | `#47D98A` | Available/fired mark and text |
| `--go-wash` | `#D6EFDF` | `#12301F` | Background of an available row |
| `--standby` | `#7A4F00` | `#F2B33D` | Waiting mark and text |
| `--standby-wash` | `#F6E4B8` | `#3A2C0D` | Background of a waiting notice |
| `--fault` | `#A82219` | `#FF8077` | Failed mark, errors, destructive |
| `--fault-wash` | `#F4D5CF` | `#3D1714` | Background of an error notice |
| `--on-ink` | `#F5F2EA` | `#0A1122` | Text on the primary (ink) button |
| `--focus` | `#11244B` | `#E9EEF8` | Focus ring |

### Verified contrast (computed with WCAG 2.x relative luminance; 26 pairs, 0 failures)
| Pair | Light | Dark | Needed |
|---|---|---|---|
| ink on bg | 13.62 | 16.17 | 4.5 |
| ink on surface | 14.72 | 14.73 | 4.5 |
| muted on bg | 6.15 | 8.56 | 4.5 |
| muted on surface | 6.64 | 7.80 | 4.5 |
| muted on sunken | 5.51 | 8.95 | 4.5 |
| link on bg | 6.18 | 7.82 | 4.5 |
| link on surface | 6.68 | 7.12 | 4.5 |
| link on sunken | 5.54 | 8.17 | 4.5 |
| link on brand-wash | 5.94 | 6.19 | 4.5 |
| text on brand button | 4.81 | 5.52 | 4.5 |
| brand vs bg (wordmark, focus, graphics) | 4.30 | 5.52 | 3.0 |
| go on bg | 5.92 | 10.36 | 4.5 |
| standby on bg | 6.37 | 10.12 | 4.5 |
| fault on bg | 6.46 | 7.71 | 4.5 |
| rule-strong on bg (input border) | 3.53 | 3.84 | 3.0 |
| rule-strong on surface | 3.81 | 3.50 | 3.0 |
| ink on go-wash | 12.54 | 12.29 | 4.5 |
| ink on standby-wash | 12.13 | 11.68 | 4.5 |
| ink on fault-wash | 11.08 | 13.56 | 4.5 |
| muted on go-wash | 5.66 | 6.51 | 4.5 |
| muted on standby-wash | 5.47 | 6.18 | 4.5 |
| muted on fault-wash | 5.00 | 7.18 | 4.5 |
| go on go-wash (mark) | 5.45 | 7.87 | 3.0 |
| standby on standby-wash (mark) | 5.67 | 7.30 | 3.0 |
| fault on fault-wash (mark) | 5.25 | 6.47 | 3.0 |
| bg on ink (primary button text) | 13.62 | 16.17 | 4.5 |

**Rules that come from these numbers**
1. The exact logo blue is **4.30:1** on the light page, enough for the wordmark, focus ring and large graphics (3:1) but **not for small text**. Small blue text and links use `--link`.
2. In light mode, never use bright green or amber *fills* as lone status marks (they measured 2.08 and 1.82 against the page). Status marks use the darker `--go / --standby / --fault`; large areas use the `*-wash` tokens with ink text.
3. `--rule` is decorative only. Anything a user must perceive (input borders) uses `--rule-strong`.
4. Blue is the flat brand colour only. **No gradients.**

## Typography tokens
| Token | Value |
|---|---|
| `--font-display` | `"Fraunces", "Noto Serif Tamil", Georgia, serif` |
| `--font-ui` | `"Instrument Sans", "Noto Sans Tamil", system-ui, sans-serif` |
| `--font-mono` | `"JetBrains Mono", ui-monospace, Menlo, monospace` (use `font-variant-numeric: tabular-nums`) |
| `--text-xs` | 12 px / 16 (mono labels only) |
| `--text-sm` | 14 px / 20 |
| `--text-base` | 16 px / 24 (minimum for form inputs, prevents iOS zoom) |
| `--text-lg` | 18 px / 26 |
| `--text-xl` | 24 px / 30 (display, section titles) |
| `--text-2xl` | clamp(32px, 7vw, 56px) / 1.05 (display, page title, once per page) |
| `--text-3xl` | clamp(40px, 9vw, 88px) / 1.0 (home headline only) |
| Weights | Fraunces 400, 600 (+ italic 400); Instrument Sans 400, 600; JetBrains Mono 400, 500 |

## Spacing (4 px base)
`--space-0: 0` · `-1: 4` · `-2: 8` · `-3: 12` · `-4: 16` · `-5: 24` · `-6: 32` · `-7: 48` · `-8: 64` · `-9: 96` (px)

## Radius
`--radius-0: 0` (rules, ledger rows) · `--radius-1: 2px` (buttons, inputs, chips) · `--radius-2: 6px` (dialogs, sheets, poster) · `--radius-dot: 50%` (cue dot only).
No pill-shaped buttons and no radius above 6 px.

## Elevation
| Token | Light | Dark | Use |
|---|---|---|---|
| `--elev-0` | none | none | Everything by default |
| `--elev-1` | `0 1px 0 var(--rule)` | same | Sticky headers, tab bar top edge |
| `--elev-2` | `0 8px 24px rgb(22 20 15 / .14)` | border `1px solid var(--rule-strong)` instead of shadow | Dialogs, sheets, toasts only |

## Motion
`--dur-fast: 120ms` · `--dur-base: 200ms` · `--dur-slow: 320ms` · `--ease-out: cubic-bezier(.2,0,0,1)` · `--ease-in-out: cubic-bezier(.4,0,.2,1)`.
Under `prefers-reduced-motion: reduce` all durations become 0 ms except opacity fades (80 ms).

## Status tokens (shape + label + colour; all three are required)
| Status (UI) | Mark shape | Label | Colour | Maps to DB status (planned) |
|---|---|---|---|---|
| Active | solid ink dot | Watching | ink | `active` |
| Waiting for availability | ring (hollow) | Standby | standby | `waiting` |
| Available | solid dot with ray | Go | go (+ go-wash row) | `available` |
| Triggered | check in dot | Fired | go | `triggered` |
| Paused | two bars | Hold | ink-muted | `paused` |
| Failed | triangle | Fault | fault | `failed` |
| Expired | dot with strike | Ended | ink-muted | `expired` |

## Component states (apply to every interactive component)
| State | Rule |
|---|---|
| Default | Per component |
| Hover (`@media (hover:hover)` only) | Surface shifts one step (`--bg` to `--sunken`) or underline appears; never a colour change to a new hue |
| Focus-visible | 2 px `--focus` ring, 2 px `--bg` gap; never removed |
| Pressed | Translate 1 px down, no colour change |
| Disabled | 50% opacity text, `aria-disabled`, no pointer; explain why nearby if the reason isn't obvious |
| Loading | Label stays, a mono "tick" progress replaces the icon; control is `aria-busy` and ignores repeat taps |
| Error | `--fault` border + message below with a triangle mark and text |
| Success | Brief `--go` mark + text; no confetti |
