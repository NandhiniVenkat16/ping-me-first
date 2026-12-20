# OnCue

*Set a condition. Get an alert.*

Get a loud alert the moment a price drops, tickets open, movie seats appear, or a course/slot becomes available.

**Stack (all free tiers):** Supabase Free (database, anonymous login, scheduled checks) · Cloudflare Pages (the app) · GitHub (code + CI) · Resend free (email)

```
web/                       the app (static files) -> Cloudflare Pages
supabase/migrations/       database, security rules (RLS), free-plan housekeeping
supabase/functions/
  check-alerts/            checks each due page ONCE, fires alerts, notifies
  send-test/               "Preview alert" button
  _shared/                 page reading, robots.txt, SSRF guard, notifications
supabase/cron.sql          schedules the checker + daily cleanup (run once)
tests/                     19 tests (logic + the real migrations in an in-memory Postgres)
```

## Alert types
Price drop · Tickets open (new release booking opens) · **Movie seats** (seats for a specific show, including cancellations on a sold-out show) · Back in stock · Sale starts · Course seats · Slots & registrations.
Movie seats understands "2 seats, evening, Brookefields": it only fires when at least that many seats are shown. After it fires, tap **Watch again** to keep waiting for cancellations.

## Setup (about 30 minutes)

### 1. Supabase (Free plan)
1. Create a project. Note the **Project ref**, **anon key**, **DB password**.
2. **Authentication → Sign In / Providers → enable "Allow anonymous sign-ins".**
3. **Authentication → SMTP Settings → enable Custom SMTP using Resend** (host `smtp.resend.com`, port 465, user `resend`, password = your Resend API key). **This is required**: Supabase's built-in email sends only 2 emails an hour and only to your own team's addresses, so confirmation emails to real users would fail.
4. Recommended: **Authentication → Attack Protection → enable CAPTCHA (Cloudflare Turnstile)** so bots can't mass-create anonymous accounts.
5. From this folder:
   ```
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   supabase secrets set CRON_SECRET=your-long-random-string RESEND_API_KEY=re_xxx RESEND_FROM="OnCue <alerts@yourdomain.com>"
   supabase functions deploy check-alerts --no-verify-jwt
   supabase functions deploy send-test
   ```
6. Edit `supabase/cron.sql` (project ref + same secret) and run it once in the **SQL editor**.

### 2. The app
1. Put your Supabase URL and anon key in `web/config.js` (public by design).
2. Push to GitHub. In **Cloudflare → Workers & Pages → Create → Pages → Connect to Git**: no framework, no build command, output directory `web`.
3. In Supabase **Authentication → URL Configuration**, set the Site URL to your Pages address.

### 3. Optional GitHub automation
`ci.yml` runs the tests on every push. `deploy-supabase.yml` deploys database/functions on change (secrets: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`, `SUPABASE_PROJECT_REF`). `keepalive.yml` is an optional twice-weekly ping (secrets: `SUPABASE_URL`, `SUPABASE_ANON_KEY`).

## Built for the Supabase Free plan
Limits below are from Supabase's pricing page (checked December 2026; re-check, they change):

| Free limit | How this project stays inside it |
|---|---|
| 500,000 function calls / month | The scheduler only calls the function **when a page is actually due** (`WHERE EXISTS due_targets`), not blindly every minute. |
| 500 MB database | A daily job deletes old triggered alerts (30 days), unlinked alerts (14 days), unused pages, and long-inactive anonymous users. |
| 200 live Realtime connections | The app connects only while the tab is visible **and** something is being watched; otherwise it polls every 30s. |
| 5 GB bandwidth | Responses are tiny; pages are fetched once and shared between all watchers. |
| Function CPU/time caps | Max 15 pages per run, 512 KB per page, a 100s deadline, one request at a time per website. |
| Resend free email cap (~100/day) | A daily email budget (default 80). **Push alerts are unlimited**, so email is the backup channel. |
| **Pauses after 1 week of inactivity** | Not fixable on Free. If nobody uses the app for a week it pauses and alerts stop until you restore it. `keepalive.yml` may help but is not guaranteed. Upgrade once people depend on it. |

## Security
Users can only read and change their own alerts (verified by tests). They can set only the fields they should; status, results and the watched address are server-controlled. The server obeys robots.txt, rate-limits per site, and refuses internal addresses.

## Known limits
1. **Big shopping and ticketing sites (BookMyShow, Flipkart, etc.) often block server-side checks or load seats with JavaScript.** Those alerts show a clear message instead of failing silently. The fix is a browser extension that checks pages in the user's own browser; the database is ready for it. Seat alerts work best on pages that show availability in the page itself or in structured data.
2. Anonymous users who clear their browser data lose their alerts until they add an email (a "sign in with email" screen is the next step).
3. Not built yet: WhatsApp/SMS/phone-call alerts (paid providers), web push, searching by name instead of a link.
4. `Deno.resolveDns` is a best-effort internal-address check; Supabase's runtime isolation is the main protection.
5. The database and logic are tested here, and the functions are type-checked, but this has **not** been run against a live Supabase project. Test with one alert on a page you control first.
