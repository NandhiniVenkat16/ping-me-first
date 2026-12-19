# Components

Every component uses semantic tokens only and implements all states in `design-tokens.md`. Content rules apply to all: sentence case, plain words, say what happened and what to do next.

## Buttons
| Variant | Look | Use |
|---|---|---|
| **Primary** | Ink fill, `--on-ink` text, radius 2, 48 px tall | One per screen: "Track this link", "Continue" |
| **Go** | `--go-wash` fill, `--go` 1 px border, ink text | Only on the alert moment: "Open booking" |
| **Secondary** | Transparent, 1 px `--rule-strong` border | Back, Edit, Pause |
| **Quiet** | Text with underline on hover | Dismiss, Cancel, tertiary links |
| **Destructive** | Secondary style with `--fault` text; confirm in a dialog with undo | Delete |
Full-width on mobile. Never two primaries together. Loading keeps the label.

## Inputs
Label above (never placeholder-only), 48 px tall, 16 px text, `--rule-strong` border, `--sunken` well when focused.
Helper text below in `--ink-muted`; errors replace it with a fault-marked message linked by `aria-describedby`.
**The link input** is the hero component: large (56 px), mono text for the pasted URL, a **host chip** appears on paste (the hostname in mono, with a check mark if supported or a standby mark if unsupported) so the user sees we understood the link.
Other inputs: email, password (with show/hide button, 44 px target), phone (country code selector + number), select, toggle (switch with text "On/Off" visible), segmented control for condition type.

## Navigation
- **Mobile:** bottom tab bar, 4 tabs: *Track* (home), *Trackers*, *Alerts* (with unread count), *You*. Labels always visible. Active tab: ink text, 2 px ink bar on top.
- **Desktop:** left rail with the same four items plus the wordmark; the margin-column layout begins to the right of it.
- **Public home:** wordmark left, "Sign in" quiet link right. No tab bar for signed-out users.

## Dialogs and sheets
Mobile: bottom sheet (radius 6 top corners, drag handle, `elev-2`); desktop: centred dialog max 480 px. Focus is trapped, Escape and the scrim close, focus returns to the trigger.
The **sign-in sheet** is the continuation of tracking (see Authentication). Destructive confirmations name the item.

## Toasts
Bottom on mobile (above the tab bar), 4 s, `aria-live="polite"`, one at a time. Success, error or info mark plus text. **Undo** on delete lasts 6 s. Errors stay until dismissed.

## Notification components
- **Bell with unread count:** count in mono, capped "9+", also read out ("3 unread alerts").
- **Notification item (in-app):** mark + one-line title ("Bookings are open for *Movie name*") + host and time in mono + action link ("Open booking page"). Unread rows have a 3 px `--go` left rule and semibold title; read rows are regular. Tap marks read.
- **Channel row (preferences):** channel name, status text ("On", "Needs verification", "Not connected"), toggle. Disabled channels never send.
- **Delivery badge:** Sent, Delivered, Failed (with reason), Skipped (channel off or quiet hours). Always text plus mark.

## Tracker row (the "ledger row")
Not a card. A ruled row: **status mark and label** (left), **title** (serif for movies, sans otherwise), **host in mono**, **condition in plain words**, **last checked in mono** ("checked 42 s ago"), and a **chevron** to the detail view.
Available rows get `--go-wash`. Failed rows show the reason and the alternative ("This site blocks automated checks. Try the browser extension"). Secondary actions (pause, edit, delete) live in the detail view and in a swipe reveal on mobile.
**Movie variant:** 2:3 poster (radius 2) on the left, title, release date (only if sourced), booking status, sources.

## Empty states
Voice in serif, instruction in sans, one action. No illustration; the cue dot may be shown unlit.
- *No trackers:* "Nothing on standby. Paste a link and we'll watch it for you." + the link input.
- *No notifications:* "Quiet so far. That's the point."
- *Search with no results:* names what was searched and offers to clear filters.

## Loading states
Skeleton ledger rows (`--sunken` bars, no shimmer under reduced motion). Buttons show the tick progress. Page-level loads that exceed 400 ms show skeletons; under 400 ms show nothing, to avoid flicker.

## Error states
Always: what happened, whether the user's data is safe, what to do. Inline for fields, a notice (fault-wash band) for page-level, a full-page state only when the app cannot run.
Example: "We couldn't read this page. Your tracker is saved and we'll keep trying. [Check now]".

## Authentication components
- **Continuation sheet header:** "Sign in to start tracking" with the pending link shown as a host chip and the chosen condition in plain words, so the task is visibly preserved.
- **Provider button:** "Continue with Google" (secondary style, official mark, 48 px).
- **Email form:** email, password, and confirm password (sign-up only), with an inline strength hint, a **Sign in / Create account** switch, and "Forgot password?".
- **Verification waiting:** "Check your inbox. We sent a link to *name@example.com*." with *Resend* (30 s cooldown) and *Use a different email*.
- **Password reset:** request screen, then new-password screen reached from the emailed link, then success that continues to the saved task.
- **Upgrade notice (anonymous users):** "Your trackers are saved on this device only. Add an email or Google to keep them." Dismissible, returns weekly at most.
- **Error copy:** never reveal whether an email exists ("If that address has an account, we've sent a link").
