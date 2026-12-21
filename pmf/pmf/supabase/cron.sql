-- Run ONCE in the Supabase SQL editor (after deploying the check-alerts function).
-- Replace YOUR_PROJECT_REF and YOUR_LONG_RANDOM_SECRET (same value as the CRON_SECRET function secret).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('YOUR_LONG_RANDOM_SECRET', 'cron_secret');

-- Every minute, but the Edge Function is only called when a page is actually due.
-- (Free plan: 500,000 function calls a month. This keeps usage far below that.)
select cron.schedule('check-alerts', '* * * * *', $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/check-alerts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000)
  where exists (select 1 from public.due_targets(1));
$$);

-- Daily housekeeping at 03:00 UTC keeps the 500 MB database small.
select cron.schedule('pmf-cleanup', '0 3 * * *', $$ select public.cleanup_old_data(); $$);

-- To stop:  select cron.unschedule('check-alerts'); select cron.unschedule('pmf-cleanup');
