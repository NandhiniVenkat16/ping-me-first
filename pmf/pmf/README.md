# OnCue

*Set a condition. Get an alert.* OnCue watches web pages (movie bookings, prices, stock, slots, any text) and alerts you the moment your condition is met. It tells you honestly when a page cannot be watched.

**Stack:** static front end on a Cloudflare Worker (`oncue`) · Supabase (Postgres, Auth, Realtime, Edge Functions, pg_cron) · GitHub.

```
web/                         the app (no build step). index.html, css/, js/, fonts/, assets/, _headers
supabase/migrations/         001 init, 002 free-plan + seats, 003 OnCue v2 (this release)
supabase/functions/
  check-alerts/              scheduled: reads each due page once, classifies access, updates watches, notifies
  analyze-url/               public: "what would OnCue do with this link?" (rate-limited)
  send-test/                 Settings: sends one real test notification on one channel
  _shared/                   access classifier, page reading, robots.txt, SSRF guard, notifications
tests/                       logic, monitoring engine, database (real migrations), and real-browser tests
design/                      design system (source of truth)      docs/audit.md   audit and decisions
```

## Deploy this release (do staging first if you can)
**0. Read the impact.** The migration is additive: nothing is dropped, no data is lost. One behaviour change: **creating a new watch now needs a real account** (database policy). Existing guests keep their watches and can pause, edit and delete them. To undo only that rule later:
`drop policy "insert own alerts" on public.alerts; create policy "insert own alerts" on public.alerts for insert to authenticated with check ((select auth.uid()) = user_id);`

**1. Database.** Open `supabase/migrations/20261220000000_oncue_v2.sql` on GitHub, copy all, paste into Supabase **SQL Editor** and Run once. Then run `select count(*) from public.check_history;` (should return 0, not an error).

**2. Functions.** In the Codespace terminal, one command at a time (replace the ref):
```
npx supabase@latest functions deploy check-alerts --no-verify-jwt --use-api --yes --project-ref YOUR_REF
npx supabase@latest functions deploy analyze-url --use-api --yes --project-ref YOUR_REF
npx supabase@latest functions deploy send-test --use-api --yes --project-ref YOUR_REF
```
Your token needs **Edge Functions: read and write**. The cron job from before keeps working unchanged.

**3. Supabase Auth settings.**
- *URL Configuration:* Site URL = your Worker address; add it (and `https://YOUR-WORKER/`) to Redirect URLs.
- *Providers, Email:* on, **Confirm email** on. *Custom SMTP* (Resend) is required for confirmation emails to real users.
- *Providers, Google:* create an OAuth client in Google Cloud Console (Web application). Authorised redirect URI = `https://YOUR_REF.supabase.co/auth/v1/callback`. Paste the client ID and secret into Supabase. Until this is done, the Google button shows "not available right now".
- Keep **Allow anonymous sign-ins** on so existing guest users are not locked out.
- Optional function secrets: `RESEND_API_KEY`, `RESEND_FROM`, `SITE_URL` (for the email settings link), `DAILY_EMAIL_CAP`.

**4. Front end.**
```
cd /workspaces/Ping-me && unzip -o oncue-v2.zip && rm -f pmf/web/app.js && git add -A && git commit -m "OnCue v2" && git push
```
The zip does not contain `web/config.js`, so your Supabase keys are untouched. Cloudflare rebuilds on push.

**5. Cloudflare checks (I could not see these).** Worker `oncue` should serve the `web` folder as static assets (reference `wrangler.jsonc`: `{"name":"oncue","compatibility_date":"2026-12-01","assets":{"directory":"./web"}}`). If your repo root is `Ping-me`, the build root or assets path must point at `pmf/web`. `_headers` (security headers and CSP) is honoured by Worker static assets.

**6. Prove it works (live checks I could not run).**
(a) SQL Editor: run the "knock" test from the setup notes and confirm `status_code = 200`. **If this is still 401, no scheduled checks run.**
(b) Sign up with email, confirm, start a watch from the homepage.
(c) Paste a real product page and check the analysis. (d) Settings: send a test on each channel. (e) Google sign-in.

## What was tested here, and how
| Suite | Result | Notes |
|---|---|---|
| Database (all 3 migrations, in-memory Postgres) | 19 pass (10 earlier + 9 for v2) | RLS, column grants, anonymous gate, dedupe, rate limit, atomic claim, cleanup |
| Logic | 9 pass | Page reading, evaluation, robots.txt, SSRF helpers |
| Monitoring engine (fixtures) | 17 pass | Cloudflare / CAPTCHA / login / JS-only / 429 / 404 / 5xx pages, intervals and backoff, analysis, change detection, booking-link trust |
| Edge Functions | Type-checked with Deno | Not executed against live Supabase |
| **Real browser** (headless Chromium, real CSP) | 119 pass (run: `cd tests/browser && npm i && node run.mjs`) | 119 checks at 360, 390, 768, 1024 and 1440 px | Backend is an in-memory stand-in, so this proves the UI, not your live configuration |

## Known limitations
Browser extension, web push and WhatsApp are not built (Settings says so). Sites that block servers or render with JavaScript show as Blocked or Requires browser access. Google, email delivery, live cron, Realtime and live page fetching are unverified until you complete step 6. The logo files are raster (the supplied SVG wraps a bitmap).
