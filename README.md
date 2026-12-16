# Ping Me First

Get a loud alert the moment a price drops, tickets open, or a course/slot becomes available.

**Stack:** Supabase (database, anonymous login, scheduled checks, email) · Cloudflare Pages (the app) · GitHub (code + CI)

```
web/                       the app (static files) -> Cloudflare Pages
supabase/migrations/       database + security rules (row-level security)
supabase/functions/
  check-alerts/            runs every minute: checks each page once, fires alerts, notifies
  send-test/               "Preview alert" button
  _shared/                 page reading, robots.txt, SSRF guard, notifications
supabase/cron.sql          schedules check-alerts every minute (run once)
tests/                     13 tests (logic + the real migration in an in-memory Postgres)
```

## Setup (about 30 minutes)

### 1. Supabase
1. Create a project at supabase.com. Note the **Project ref**, **anon key**, and **DB password**.
2. **Authentication → Sign In / Providers → enable "Allow anonymous sign-ins"** (the app needs this).
3. Install the CLI, then from this folder:
   ```
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push                       # creates tables + security rules
   ```
4. Set secrets (pick your own long random `CRON_SECRET`):
   ```
   supabase secrets set CRON_SECRET=your-long-random-string
   supabase secrets set RESEND_API_KEY=re_xxx RESEND_FROM="Ping Me First <alerts@yourdomain.com>"
   ```
   Email needs a free Resend account and a verified sending domain. Skip it to use push only.
5. Deploy the functions:
   ```
   supabase functions deploy check-alerts --no-verify-jwt
   supabase functions deploy send-test
   ```
6. Open `supabase/cron.sql`, replace `YOUR_PROJECT_REF` and the secret (same as `CRON_SECRET`), and run it in the **SQL editor**. This starts the 1-minute schedule.

### 2. The app
1. Put your Supabase URL and anon key in `web/config.js` (these are public by design).
2. Push this repo to GitHub.
3. **Cloudflare dashboard → Workers & Pages → Create → Pages → Connect to Git.** Framework: none. Build command: *(empty)*. Output directory: `web`.
4. In Supabase **Authentication → URL Configuration**, set Site URL to your Pages address (needed for the email confirmation link).

### 3. Optional: auto-deploy Supabase from GitHub
Add repo secrets `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`; the workflow in `.github/workflows` does the rest.

## How it behaves
- Each watched page is checked **once per minute** (every ~20s when 20+ people watch it), no matter how many users share it. Failures back off automatically.
- An alert fires **once**, then stops. Alerts go to the user's phone (free **ntfy** app, private topic shown in the app) and, if confirmed, their email. The app also shows the alarm screen instantly via Supabase Realtime.
- Users never see each other's data. They can only set the fields they are meant to; status, results and the watched address are server-controlled (verified by the tests).
- The server obeys robots.txt, rate-limits per site, and refuses internal addresses.

## Known limits (be honest with users)
1. **Big shopping and ticketing sites often block server-side checks.** Those alerts show a clear message. The planned fix is a browser extension that checks pages in the user's own browser (this database is ready for it).
2. Anonymous users who clear their browser data lose their alerts until they add an email (a "sign in with email" screen is the next step).
3. Not yet built: WhatsApp / SMS / phone-call alerts (need a paid provider), web push, searching by name instead of link.
4. One Edge Function run handles ~20 pages with a ~2-minute cap, which suits early use. For thousands of pages, run several workers or move the checker to a Cloudflare Worker cron.
5. Supabase's free plan pauses inactive projects; use a paid plan for real users. Check current limits on both platforms.
6. `Deno.resolveDns` is used as a best-effort check against internal addresses; Supabase's runtime isolation is the main protection.
7. The Supabase parts (cron, functions, email) are type-checked and the database is tested here, but they have **not** been run against a live Supabase project. Test with one alert on a page you control first.
