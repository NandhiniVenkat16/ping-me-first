# Design tokens (v2, warm direction)

Tokens are named by meaning. Components use semantic tokens only; raw hex values live in `web/css/oncue.css` and here.

## Colour
Sampled from the reference image (page gradient `#FDD182` to `#F6E99C`, cream surface `#FAF5F3`, coral `#F79067`, burgundy `#3E0909`), then adjusted where accessibility required it.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg-top / --bg-bot` | `#FDD182` to `#F6E99C` | `#1F1211` to `#170D0C` | Page background: a soft top-to-bottom yellow gradient (sampled from the reference) |
| `--surface` | `#FBF7F4` | `#2A1A18` | Cards and sheets (cream) |
| `--raised` | `#FFFFFF` | `#34211F` | Inputs, nested surfaces (white) |
| `--sunken` | `#F1E7DF` | `#150B0A` | Chips, wells, skeletons |
| `--ink` | `#36201F` | `#F8EDE6` | Primary text (warm dark brown) |
| `--muted` | `#6E5550` | `#CDB5AA` | Secondary text |
| `--rule-strong` | `#8F7A72` | `#8C7167` | Input borders and essential boundaries |
| `--burgundy` | `#3E0909` | `#5A1C1C` | Navigation pill, dark buttons |
| `--on-burgundy` | `#FBF3EC` | `#FBF3EC` | Text and icons on burgundy |
| `--coral` | `#F79067` | `#FF9A74` | Primary button fill, selected pills, highlights |
| `--on-coral` | `#3A1111` | `#2A0D0D` | Text on coral (dark burgundy, see note) |
| `--coral-text` | `#B23F18` | `#FFA886` | Links and small coral text |
| `--coral-wash` | `#FDE1D3` | `#4A2417` | Icon badges, example chips |
| `--go / --go-wash` | `#1F6B3F` / `#D5E5D0` | `#7BD99B` / `#17301F` | Active, detected (sage green) |
| `--warn / --warn-wash` | `#8A5200` / `#FBE3A8` | `#F2B33D` / `#3A2C0D` | Limited, retrying (amber) |
| `--fault / --fault-wash` | `#A82219` / `#F8D9D2` | `#FF8077` / `#3D1714` | Blocked, errors |
| `--info / --info-wash` | `#1F4F9A` / `#D3E1F5` | `#8DB4F5` / `#16264A` | Requires browser access (blue) |

### Verified contrast (WCAG 2.x, computed; 29 pairs, 0 failures)
| Pair | Light | Dark | Needed |
|---|---|---|---|
| ink on bg-top | 10.57 | 15.83 | 4.5 |
| ink on bg-bottom | 12.33 | 16.60 | 4.5 |
| ink on surface | 14.25 | 14.49 | 4.5 |
| ink on raised | 15.18 | 13.19 | 4.5 |
| muted on bg-top | 4.75 | 9.36 | 4.5 |
| muted on bg-bottom | 5.54 | 9.81 | 4.5 |
| muted on surface | 6.40 | 8.56 | 4.5 |
| muted on raised | 6.82 | 7.80 | 4.5 |
| muted on sunken | 5.60 | 9.95 | 4.5 |
| on-coral text on coral (primary button) | 7.21 | 8.72 | 4.5 |
| coral-text on surface | 5.45 | 8.89 | 4.5 |
| coral-text on raised | 5.81 | 8.09 | 4.5 |
| coral-text on coral-wash | 4.67 | 7.20 | 4.5 |
| on-burgundy on burgundy (nav, buttons) | 15.33 | 11.83 | 4.5 |
| coral on burgundy (active icon) | 7.32 | 6.26 | 3.0 |
| go on surface | 6.10 | 9.72 | 4.5 |
| go on go-wash | 4.93 | 8.28 | 4.5 |
| warn on surface | 6.00 | 8.97 | 4.5 |
| warn on warn-wash | 5.07 | 7.30 | 4.5 |
| fault on surface | 6.78 | 6.83 | 4.5 |
| fault on fault-wash | 5.45 | 6.47 | 4.5 |
| info on surface | 7.46 | 7.92 | 4.5 |
| info on info-wash | 6.00 | 7.08 | 4.5 |
| ink on go-wash | 11.53 | 12.34 | 4.5 |
| ink on info-wash | 11.46 | 12.94 | 4.5 |
| ink on warn-wash | 12.04 | 11.80 | 4.5 |
| ink on fault-wash | 11.46 | 13.71 | 4.5 |
| rule-strong on surface (input border) | 3.79 | 3.71 | 3.0 |
| rule-strong on raised | 4.04 | 3.38 | 3.0 |

**Findings that changed the design**
1. The reference puts white text on coral. Measured: **2.30:1**, which fails. OnCue uses dark burgundy text on coral (7.21:1).
2. Coral is too light for small text on cream, so links and small coral text use `--coral-text`.
3. The logo's exact blue is 4.51:1 on cream and 3.35:1 on the yellow. That is fine for the large wordmark (3:1) but not for small text, so blue is used only in the logo.
4. Status is never colour alone: every state has an icon and a text label.

## Typography
**Plus Jakarta Sans** (variable, open licence), self-hosted: `latin` (27 KB) plus `latin-ext` (22 KB, needed for the rupee sign) = **49 KB**, `font-display: swap`. Fallback: system UI and Noto Sans Tamil.
| Token | Size / line | Use |
|---|---|---|
| h1 | clamp(32px, 8vw, 60px) / 1.1, 700, -0.02em | One per page |
| h1 small | clamp(22px, 5vw, 32px) | Detail and analysis pages |
| h2 | clamp(22px, 4vw, 28px) | Section titles |
| h3 | 18px / 1.25 | Card titles |
| body | 16px / 1.5 | Default (inputs never go below 16px) |
| small | 14px | Helper text |
| chip | 12px, 700 | Chips and labels |
Numerals are tabular.

## Spacing, radius, elevation
Spacing is a 4 px scale (4, 8, 12, 16, 20, 24, 32, 48). Radius: **cards 22px**, fields 14px, **buttons, chips and nav fully rounded**, sheets 28px. Elevation is one soft warm shadow (`0 6px 18px rgb(110 60 20 / .09)`), with a stronger one for modals and the nav.

## Motion
Fast 180 ms with `cubic-bezier(.2,0,0,1)`. Modals fade and rise 16 px. Everything is disabled under `prefers-reduced-motion`.

## Component states
Default; hover (only where hover exists); `:focus-visible` = 3 px burgundy ring with 2 px offset (cream in dark mode); pressed = 1 px down; disabled = 55% opacity plus `disabled`/`aria-disabled`; loading = spinner inside the button, label kept; error = fault border plus icon plus message linked with `aria-describedby`.
