# OnCue design (v2)

*Source of truth for UI work. Implemented in `web/css/oncue.css` and `web/js/*.js`.*

## Reference analysis
The supplied reference is a habit-tracking app. What we studied, and what we did with it:
| Reference quality | How OnCue uses it |
|---|---|
| Soft yellow gradient page, cream and white surfaces | Same page gradient and cream cards, so the product feels warm and calm |
| Coral accents on selected pills and the main action | Coral for the primary button, selected filter pill and icon badges |
| Deep burgundy floating navigation with a raised circle on the active item | Same pill on mobile; a vertical pill rail on laptops and large screens |
| Large rounded cards (about 22px), circular icon badges, small category chips | Same: tiles and watch cards use badge + title + chip |
| Pill-shaped segmented control | Filters (All, Active, Attention, Detected) and the condition chooser |
| Line chart with a soft fill | Price history chart on a watch (real data from checks) |
| Dense list next to large feature cards | Dense watch list; larger explanatory cards on the home page |
We did **not** copy its content, labels, photos or feature set. Two things we deliberately changed: white text on coral (2.3:1, fails) became dark text on coral, and tiny low-contrast labels became 12 px bold chips.

## Personality
Warm, friendly, reliable. OnCue is the calm friend who watches the page so you do not have to, and who is honest when it cannot. Copy is plain and specific; it never overclaims.

## Principles
1. **Truth before comfort.** A watch is "Active" only after a real successful check. Blocked, limited, retrying and browser-only states are shown plainly with a reason.
2. **Explore first, sign in when it matters.** The public home and the link analysis need no account. The sign-in sheet appears only when someone presses Start watching, and the link and choices are kept.
3. **One main action per screen**, in coral.
4. **Colour carries meaning, never alone.** Icons and words accompany every colour.
5. **Mobile first, thumb first.** Controls are at least 44 px; the primary navigation sits at the bottom.
6. **Quiet motion.** Motion explains cause and effect only.

## Brand
Logo files and rules: see `design-tokens.md` and `web/assets/`. The logo is navy and blue; the UI palette is warm. The logo sits on cream and yellow with strong contrast (navy 10.6:1) and the blue appears only in the wordmark. A warm-palette logo variant can be commissioned if you want the two fully unified.

## Layout
Mobile: single column, 16 px margins, floating bottom nav. Tablet: 2-column card grid. Laptop (1024+): left pill rail and a 1040 px content column, two-column hero. Large (1440+): 1240 px content, three-column grid. See `responsive.md`.

## Accessibility requirements (and how they are tested)
Text contrast 4.5:1 and non-text 3:1 (computed, see tokens); every control at least 44 px (measured in the browser at 5 widths); visible focus ring; modal traps focus, closes on Escape and returns focus; status never by colour alone; errors linked to fields; reduced-motion respected; no horizontal overflow from 360 px to 1440 px (measured); hostile text rendered as text (tested).
