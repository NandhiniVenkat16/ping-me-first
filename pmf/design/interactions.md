# Interactions

## Hover and pointer
Only under `@media (hover: hover)`. Rows shift to `--sunken`; links underline; buttons never change hue. Touch devices get pressed state only.

## Focus
`:focus-visible` shows a 2 px `--focus` ring with 2 px gap on every control. After a dialog closes, focus returns to its trigger. After a route change, focus moves to the page heading. Skip link ("Skip to content") is the first tab stop.

## Loading behaviour
- Submit buttons: label stays, tick progress appears, control is `aria-busy` and blocks double submits.
- Lists: skeleton rows after 400 ms; never an empty flash.
- Check now: row shows "Checking…", then the new "checked just now" time and the result. If it takes over 10 s, say so and let the user leave.
- Optimistic updates (pause/resume, delete, mark read) apply immediately and roll back with an error toast if the server refuses.

## Transitions
| Change | Treatment | Time |
|---|---|---|
| Sheet/dialog open and close | Slide up 16 px plus fade | 200 ms |
| Row appears/removed | Height collapse plus fade | 200 ms |
| Tab/route change | Content fade only | 120 ms |
| Status change | Mark cross-fades; label swaps | 200 ms |
No parallax, no staggered entrances, no bouncing.

## Signature microinteraction: "the cue"
When a tracker becomes Available/Triggered while the app is open: the cue dot scales 1 to 1.4 and back **twice** with a soft ring (320 ms each), the row washes in `--go-wash`, and the alert moment opens. It never loops. With reduced motion: instant wash, no scale.
Other microinteractions are limited to: host chip appearing on paste (fade, 120 ms), toggle slide (120 ms), copy-to-clipboard "Copied" text swap.

## Mobile gestures
Gestures are shortcuts, never the only way.
- **Swipe a tracker row left** to reveal *Pause* and *Delete*. The same actions are in the detail view.
- **Pull to refresh** on Trackers and Alerts triggers a real refetch (and shows the new last-checked time); it never fakes progress.
- **Drag handle** on bottom sheets closes them; the Close button is always present.
- No long-press-only features. Horizontal gestures never conflict with browser back swipe (swipe starts inside the row, with a 16 px dead zone at the screen edge).

## Success and error feedback
- **Success:** toast with `--go` mark and text ("Tracking started. We'll tell you the moment it opens."), then the new row is highlighted for 1 s. No celebration animation.
- **Soft error (retryable):** inline message with a *Try again* button; the user's input is kept.
- **Hard error:** notice band with reason and next step; never a blank screen.
- **Destructive:** confirm dialog naming the item, then toast with **Undo** for 6 s.
- **Validation:** on blur for the first time, on input after that; summary at top only for long forms; focus moves to the first invalid field on submit.

## The alert moment (full screen)
Opens when an alert fires and the app is open, or from tapping a notification. Layout: the cue dot (lit), the plain sentence ("Bookings are open for *Movie name*"), host and time in mono, one **Go** button ("Open booking page"), and a quiet "Dismiss". The sound, if enabled, plays once; there is no looping alarm. The user is never auto-redirected and nothing is purchased for them.
