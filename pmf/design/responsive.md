# Responsive behaviour

Mobile first; styles are written for the smallest screen and enhanced upward.

## Breakpoints
| Name | Width | Layout |
|---|---|---|
| Mobile | < 640 px | One column, 16 px margins, bottom tab bar |
| Tablet | 640 to 1023 px | One wide column (max 640) centred, or two columns for settings; bottom tab bar |
| Desktop | >= 1024 px | Left nav rail, margin column plus main column, max width 1120 px |
Use `min-width` media queries, `rem`/`clamp()` for type, and `100dvh` (not `100vh`) for full-height screens.

## Reference viewports for testing
Android 360 x 800 · iPhone 390 x 844 (and a short 375 x 667) · Tablet 768 x 1024 · Desktop 1280 x 800 and 1920 x 1080.
Also test 200% zoom and landscape on phones.

## Navigation behaviour
| Context | Mobile | Tablet | Desktop |
|---|---|---|---|
| Signed in | Bottom tab bar (4 tabs) | Bottom tab bar | Left rail |
| Signed out | Wordmark and "Sign in" only | Same | Same, plus "How it works" anchor |
| Back | Top-left back control on detail views | Same | Breadcrumb-free; rail stays |
Safe areas: padding uses `env(safe-area-inset-*)` so nothing sits under notches, home indicators or the tab bar.

## Component adaptation
| Component | Mobile | Desktop |
|---|---|---|
| Link input and button | Stacked, full width; button below | Inline: input and button on one row |
| Tracker row | Mark, title, host and status stack in two lines | One line with columns (status, title, condition, last checked) |
| Tracker detail | Full screen with back | Side panel beside the list |
| Dialogs | Bottom sheet | Centred dialog, max 480 px |
| Filters | Horizontal scrolling chips plus a Sort button | Inline filter bar |
| Movie row | Poster 64 x 96 on the left | Poster 96 x 144 |
| Preferences | Single list, one channel per row | Two columns: channel list and details |
| Toasts | Above the tab bar | Bottom-left |
| Homepage preview | Below the input, as a short ledger | Right of the headline in the main column |

## Rules
- Content must never need horizontal scrolling (except explicitly scrollable filter chips and wide tables inside their own scroll container).
- Touch targets stay at least 44 px at every size; desktop does not shrink them.
- Inputs stay at 16 px or larger to avoid iOS zoom on focus.
- Images have reserved aspect ratios to avoid layout shift; posters use `loading="lazy"`.
- Layout must hold when text is 200% larger and when a string is much longer than expected (long URLs truncate in the middle with the full URL available on tap).
