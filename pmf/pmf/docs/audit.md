# OnCue: Phase 1 audit and implementation plan

**Scope and honesty note.** This audits the code in this repository folder (about 840 lines, 24 files). I could not see your live GitHub repo, your Supabase project or your Cloudflare setup, so anything that depends on them is listed under *To confirm*. "Tested" below means run in a local sandbox (Node tests, an in-memory Postgres, Deno type-check). **Nothing has been run against your live Supabase project, and the scheduled check is not yet confirmed working (see Open issue).**

## 1. Current architecture
| Layer | What exists |
|---|---|
| Frontend | Static HTML and one `app.js` (136 lines), no build step; `supabase-js` from jsDelivr; `_headers` sets a CSP |
| Auth | Supabase **anonymous** sign-in only; email can be attached via `updateUser` (confirmation link) |
| Database | `profiles`, `alerts`, `targets`, `usage_daily`; RLS on all; column-level grants; triggers set status/target and enforce a 50-alert cap; realtime publication on `alerts` |
| Backend | Edge Functions `check-alerts` (scheduled) and `send-test` (user-invoked); shared modules for page reading, robots.txt, SSRF guard, notifications |
| Scheduling | `pg_cron` every minute calls `check-alerts` through `pg_net`, only when `due_targets()` has work; daily `cleanup_old_data()` |
| Notifications | ntfy push (private topic per user) and email through Resend (confirmed email only, daily budget) |
| Hosting | Cloudflare static hosting of `web/` |
| CI | GitHub Actions: tests, optional Supabase deploy, optional keep-alive |
| Tests | 19 passing: extraction and evaluation logic, robots.txt, SSRF helpers, and the real migrations in an in-memory Postgres (RLS, grants, triggers, cleanup) |

## 2. What works (reuse, do not rebuild)
- Shared checking: one fetch per distinct URL regardless of how many users watch it.
- Alert types: price, tickets, **seats**, stock, sale, course, slots; price/availability/seat-count extraction from JSON-LD, meta tags and keywords.
- One-shot firing with an atomic guard (`update ... where active`), so concurrent runs cannot double-notify.
- Per-site politeness, robots.txt compliance, backoff on failures, redirect re-validation, size and time limits.
- RLS verified by tests: users cannot read, edit or insert for others, nor set status/target/results.
- Free-plan housekeeping: conditional cron, cleanup, realtime only when needed, email budget.

## 3. Gaps against the new brief
| Brief | Today |
|---|---|
| Google sign-in, email + password, verification, reset | **Missing.** Anonymous only. No password at all; no reset flow |
| Preserve pending link through sign-in | **Missing** (no sign-in step exists) |
| Anonymous to permanent upgrade | Partial (email attach). No Google link, no conflict handling |
| 7 statuses (active, waiting, available, triggered, paused, failed, expired) | 4 (`watching`, `paused`, `triggered`, `needs_link`) |
| Tracker fields: website name, category, last detected change, history | No site name, no change record, no history table; only latest state per URL |
| In-app notification centre, read/unread, history | **Missing** |
| Per-alert channel preferences, quiet hours, frequency | **Missing** (global email flag only) |
| Delivery records, retries, dedupe across channels | **Missing.** Firing is once, but no per-channel delivery log or retry |
| Email: branded templates, unsubscribe | Plain template; no unsubscribe link or preference page |
| Browser push (Web Push) | **Missing** (ntfy only) |
| WhatsApp (verified number, consent, templates) | **Missing** |
| Movie tracker (title, poster, release date, booking-link extraction, adapters, confidence) | **Missing.** Only generic "open/closed" detection |
| Dashboard (overview, search, filters, history) | Basic list only |
| Design system | Prototype styles only (orange accent; will be replaced) |

## 4. Security and quality findings
1. **CSP allows `unsafe-inline` scripts** because the UI uses inline `onclick` (10 handlers). That weakens XSS protection. *Fix:* event delegation, then remove `unsafe-inline` from `script-src`.
2. **UI is built with `innerHTML` strings** (4 sites), escaped by a hand-written `esc()`. It is correct today but easy to break. *Fix:* build DOM with a small safe template helper and add a test that dangerous strings render as text.
3. **SSRF guard is best-effort.** Redirects are re-validated, but DNS is resolved separately from the fetch (rebinding gap) and `Deno.resolveDns` support on Supabase is **unverified**. *Fix:* keep the guard, add an allow-list of supported hosts for adapters, and test on a staging project.
4. **Anonymous sign-up abuse.** Nothing stops scripts creating many anonymous users, each with 50 alerts that trigger outbound fetches. *Fix:* CAPTCHA (Turnstile) on sign-in, a global cap on distinct watched URLs, and per-user daily creation limit.
5. **`send-test` CORS is `*`.** Protected by JWT, but should be limited to the site origin.
6. **ntfy topic acts as a password** on a public server, and notification text includes the item name. Acceptable with a 128-bit random topic; document it and keep ntfy optional.
7. **Cron secret is stored in the cron job text** if Vault is unavailable (a fallback we recommended during setup). Visible only to database admins; prefer Vault and rotate if exposed.
8. **No audit of failures:** errors are written to `alerts.note` / `targets.error` only; no history to debug a missed alert.
9. **Session storage:** `supabase-js` keeps sessions in `localStorage` (Supabase's standard for browser apps). No passwords or tokens are stored by our code. For OAuth, use the PKCE flow.
10. **Untested against live services:** OAuth, email delivery, cron-to-function call, realtime, ntfy delivery.

## 5. Technical limits that shape the plan
- Edge Functions only make HTTP requests; they **cannot run a browser**. Pages that render booking buttons with JavaScript will not be visible. Options to assess in Phase 11: structured data and embedded JSON (e.g. `__NEXT_DATA__`) which many cinema sites expose; documented public endpoints; a rendering service (availability, limits and cost to be checked at that time, not assumed).
- Free-tier ceilings (500K function calls, 200 realtime connections, 1-week inactivity pause) apply to everything below.
- **WhatsApp is not free.** It needs a Meta business account and verified number, template approval, and per-conversation charges. Plan accordingly before building it.
- Big retailers and ticket sites may block server-side requests; the product must say so plainly instead of showing a false "Active".

## 6. Implementation plan (preserves production)
**Safe workflow:** create a second free Supabase project as **staging** (free plan allows two active projects), develop on a `redesign` git branch, use Cloudflare preview deployments for the branch, and only merge to `main` after the checks pass. All schema changes are **additive migrations** (new tables/columns, no drops); the existing `alerts` table is kept and presented in the UI as "trackers".

| Phase | Work | Verifiable here | Needs your credentials / live test |
|---|---|---|---|
| 3 | Fonts, CSS tokens, base components | Layout and contrast checks | Real-device look |
| 4 | Homepage and link-first flow, URL validation, host chip, "supported?" check | Logic tests | Visual check on phone |
| 5 | Auth: Google, email+password, verify, reset, pending-intent restore, anonymous upgrade | Intent-restore logic, RLS tests | **Google OAuth client; Supabase redirect URLs; live sign-in test** |
| 6 | Dashboard: overview, filters, search, detail, history; 7 statuses; `check_history` | DB tests | Live data |
| 7 | `notifications`, `notification_deliveries`, per-alert channel prefs, quiet hours; in-app centre | DB + logic tests | Live realtime |
| 8 | Email: provider-independent interface, branded templates, unsubscribe | Template rendering tests | **Resend domain and keys** |
| 9 | Web Push: service worker, `push_subscriptions`, VAPID, expiry handling | Subscription logic | **VAPID keys; real-device test** |
| 10 | WhatsApp: phone verification, consent records, templates, status webhooks with signature check | Webhook-verification tests | **Meta Business account, number, approved templates, costs** |
| 11 | Movie tracker: adapters, metadata and booking-link extraction, confidence, statuses | Fixture-based tests on saved HTML | **Live check on real sites** |
| 12 | Security and end-to-end checks | RLS, SSRF, XSS tests; Deno check | Everything marked "live" |
| 13 | Cloudflare deployment notes | Config review | Your deploy |

Planned additive migrations: extend `alerts` (site name, category, condition JSON, new statuses, last change, expiry); `check_history`; `notifications`; `notification_deliveries` (unique per alert, event and channel for dedupe); per-alert `channels` plus profile preferences (quiet hours, frequency); `push_subscriptions`; `phone_numbers` (verified) and `whatsapp_consents`; movie metadata stored on `targets`.

## 7. Open issue carried over
The scheduled check returned **HTTP 401** in your manual test, meaning the function's `CRON_SECRET` and the stored cron secret still differ. Until a test returns `200`, no scheduled tracking works, which blocks live testing of every later phase. Fixing it is the first task.

## 8. Decisions confirmed (December 2026)
1. **Hosting is Cloudflare Workers** (worker named `oncue`, static assets, Workers Logs enabled, Traces disabled). `_headers` is supported for Workers static assets. Deploy steps differ from Pages; confirm the build settings before Phase 13.
2. The repo may contain edits beyond `web/config.js` (the owner was unsure). **Before applying any update, never overwrite `web/config.js`; update packages ship without it.**
3. A free **staging** Supabase project is available.
4. **OnCue** is the new name everywhere. Logo supplied; applied to the app, favicon and install icons. Tagline: "Set a condition. Get an alert."

---
# Audit v2 and what changed (December 2026)

**Scope note.** I audited the project files supplied to me (not your live GitHub, Supabase or Cloudflare accounts). Hosting is a Cloudflare **Worker named `oncue`** serving static assets; I could not see its build settings or any Wrangler file, so those are listed as checks for you.

## Findings and what was done
| Area | Finding | Action |
|---|---|---|
| Blocked sites | The old checker treated any non-OK reply as a generic error, and a page that returned a CAPTCHA or Cloudflare challenge with HTTP 200 could look like a successful read | New classifier: Cloudflare challenge (header and page), CAPTCHA, login wall, JavaScript-only page, rate limit (honours Retry-After), 404, 5xx, robots.txt. Only a readable page counts as a successful check |
| Honest states | 4 coarse states | Active, Limited, Blocked, Retrying, Requires browser access, Paused, Condition detected, each with a reason; "Waiting for first check" until a real read |
| Polling | Fixed 60 s for every page | Per-state intervals: blocked 6 h, JS/login 12 h, not found 3 h, rate-limited per Retry-After, errors back off up to 1 h; ETag / Last-Modified conditional requests; one atomic claim per page so overlapping runs cannot duplicate checks |
| Change detection | None | Price, availability, seat and booking-link changes recorded per page and shown on each watch; history logged on change plus one heartbeat an hour (database stays small) |
| Auth gate | Anonymous sessions could create watches | Creating a watch now requires a real account, enforced by a database policy and by the UI. Existing anonymous users keep seeing, pausing, editing and deleting what they have |
| Notifications | ntfy and plain email only; no record of delivery | In-app, email and ntfy with per-user preferences, a delivery log (sent, failed, skipped, with reason), de-duplication per alert/event/channel, retries (3 within an hour), and a real "send a test" per channel |
| ntfy | Inspected: posts to a topic on ntfy.sh (or `NTFY_SERVER`) | **Kept as an optional channel.** It works today with no setup. Caveat: alert text passes through the public ntfy server, and the random topic acts as a password |
| XSS / CSP | Inline handlers forced `unsafe-inline` scripts | Rewritten with escaped templates and event delegation. CSP is now `script-src 'self' cdn.jsdelivr.net` and `style-src 'self'`, verified with zero violations in the browser tests |
| Analyse before signing in | Did not exist | `analyze-url` function: rate-limited per visitor and globally, SSRF and robots protections, returns only a small summary, never the page |
| Browser push, WhatsApp | Not implemented | Shown in Settings as not available, switch disabled, with the reason. Not claimed as working |

## Not done yet
Browser extension; web push; WhatsApp (paid, needs your approval); per-watch channel overrides; JavaScript-rendered page reading; a true vector logo.
