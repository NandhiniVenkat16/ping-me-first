-- Run ONCE in the Supabase SQL editor (after deploying the check-alerts function).
-- 1) Replace YOUR_PROJECT_REF and YOUR_LONG_RANDOM_SECRET (same value as the CRON_SECRET function secret).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('YOUR_LONG_RANDOM_SECRET', 'cron_secret');

select cron.schedule('check-alerts', '* * * * *', $$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/check-alerts',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
$$);
-- To stop:  select cron.unschedule('check-alerts');
