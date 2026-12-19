# Design tokens

Tokens are named by **meaning**, not by colour. Components may only use semantic tokens. Raw hex values appear only in this file and in the CSS variable definitions that mirror it.

## Colour: light "Paper" / dark "House lights down"
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#F4EFE4` | `#100F0C` | Page |
| `--surface` | `#FBF8F1` | `#1A1813` | Raised objects (dialog, poster row) |
| `--sunken` | `#E9E2D2` | `#0A0907` | Inputs' wells, code, skeletons |
| `--ink` | `#16140F` | `#F2ECDD` | Primary text, primary button fill |
| `--ink-muted` | `#5A5447` | `#A8A08C` | Secondary text |
| `--rule` | `#D9D0BD` | `#2E2A21` | Decorative hairlines between rows |
| `--rule-strong` | `#857B63` | `#756D58` | Input borders, essential boundaries |
| `--go` | `#0B6B35` | `#47D98A` | Available/fired mark and text |
| `--go-wash` | `#D2EFDC` | `#12301F` | Background of an available row |
| `--standby` | `#7A4F00` | `#F2B33D` | Waiting mark and text |
| `--standby-wash` | `#F6E3B4` | `#3A2C0D` | Background of a waiting notice |
| `--fault` | `#A82219` | `#FF8077` | Failed mark, errors, destructive |
| `--fault-wash` | `#F4D3CD` | `#3D1714` | Background of an error notice |
| `--on-ink` | `#F4EFE4` | `#100F0C` | Text on primary button |
| `--focus` | `#16140F` | `#F2ECDD` | Focus ring |

### Verified contrast (computed, WCAG 2.x relative luminance)
| Pair | Light | Dark | Needed |
|---|---|---|---|
| ink on bg | 16.05 | 16.26 | 4.5 |
| ink on surface | 17.35 | 15.05 | 4.5 |
| ink-muted on bg | 6.55 | 7.37 | 4.5 |
| ink-muted on surface | 7.09 | 6.82 | 4.5 |
| ink-muted on sunken | 5.82 | 7.65 | 4.5 |
| go on bg | 5.78 | 10.55 | 4.5 |
| standby on bg | 6.22 | 10.30 | 4.5 |
| fault on bg | 6.30 | 7.85 | 4.5 |
| rule-strong on bg (input border) | 3.65 | 3.73 | 3.0 |
| rule-strong on surface | 3.95 | 3.45 | 3.0 |
| ink on go / standby / fault wash | 15.0 / 14.52 / 13.19 | 12.14 / 11.53 / 13.39 | 4.5 |
| ink-muted on go / standby / fault wash | 6.13 / 5.93 / 5.39 | 5.5 / 5.22 / 6.06 | 4.5 |
| mark on its own wash | 5.4 / 5.62 / 5.17 | 7.87 / 7.3 / 6.47 | 3.0 |
| on-ink on ink (button) | 16.05 | 16.26 | 4.5 |

**Found and resolved during verification:** in light mode a bright green or amber *fill* is too faint against paper (2.08 and 1.82, needs 3.0),
and dark text on a bright red fill is 3.99. Therefore **status marks use the darker `--go / --standby / --fault` tokens, never bright fills,**
and large status areas use the `*-wash` tokens with ink text. Do not introduce bright fills in light mode.
`--rule` is decorative only; any boundary a user must perceive (inputs, focus targets) uses `--rule-strong`.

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
