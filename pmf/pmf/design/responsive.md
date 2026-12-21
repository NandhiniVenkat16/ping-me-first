# Responsive behaviour (tested in a real browser)

| Width | Layout | Verified |
|---|---|---|
| 360 and 390 (phones) | One column, floating bottom pill nav, stacked link box, bottom-sheet dialogs | No horizontal overflow; all controls at least 44 px |
| 768 (tablet) | Two-column watch grid, bottom pill nav, link box on one row | Same checks |
| 1024 (laptop) | Left pill rail, two-column hero, 1040 px content | Same checks; nav measured as a vertical rail |
| 1440 (desktop) | 1240 px content, three-column watch grid | Same checks; three card columns measured |
Dialogs become centred panels from 640 px. Long titles and URLs wrap (`overflow-wrap:anywhere`). The filter row scrolls sideways only if it must. Safe-area insets keep the nav clear of phone home bars.
