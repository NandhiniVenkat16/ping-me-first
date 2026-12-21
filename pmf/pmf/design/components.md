# Components (as built)

| Component | Spec |
|---|---|
| **Primary button** | Coral fill, burgundy text, fully rounded, 50 px (44 px small). One per screen. |
| **Dark / ghost / danger** | Burgundy fill (used when an action cannot promise alerts); white with grey ring; white with red ring and text |
| **Link box** | 58 px pill input with a coral button beside it (stacked on phones). Accepts a bare domain; rejects non-web text with a message |
| **Fields** | Label above, 52 px, 14 px radius, 16 px text; error = red border + icon + message tied by `aria-describedby`; password field has a 44 px show/hide toggle with `aria-pressed` |
| **Segmented pills** | Radio group (condition) or toggle group (filter); selected = coral. Scrolls sideways if it must |
| **Navigation** | Burgundy pill; four items (Watches, New, Alerts, Settings), icon + label, cream circle on the active item, dot for unread alerts. Rail on laptops |
| **Watch card** | Badge (category icon) + title + host/condition + status chip + "last successful check". Detected = sage wash with the message |
| **Status chip** | Icon + label + tint: Active, Limited, Blocked, Retrying, Requires browser access, Monitoring paused, Condition detected, Waiting for first check |
| **Banner** | Tinted band with icon: explains the state in plain words (used on analysis and detail) |
| **Auth sheet** | Bottom sheet on phones, centred dialog on larger screens. Sign up / sign in / forgot / new password / check inbox states; Google button; close button, Escape and backdrop all close |
| **Toast** | One at a time, above the nav, polite live region, 4.5 s |
| **Switch** | 56 x 44 hit area; disabled with a written reason when a channel is not really available |
| **Empty state** | Coral cue circle, one sentence of voice, one action |
| **Loading** | Skeleton bars under a real heading ("Reading the page..."); spinner inside buttons |
| **Error** | What happened, whether data is safe, what to do |
| **Price chart** | SVG area + line from real check history; has a text alternative with first, last, lowest and highest values |
