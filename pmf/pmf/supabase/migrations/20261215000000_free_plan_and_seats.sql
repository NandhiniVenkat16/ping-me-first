-- 1) New alert type: movie seats
alter table public.alerts drop constraint alerts_type_check;
alter table public.alerts add constraint alerts_type_check
  check (type in ('price','tickets','seats','stock','sale','course','slots'));

-- 2) Free-plan guard rails ------------------------------------------------------------
-- Daily email budget (free email providers cap sends per day). Push alerts are unlimited.
create table public.usage_daily (day date primary key, emails int not null default 0);
alter table public.usage_daily enable row level security;
revoke all on public.usage_daily from anon, authenticated;

create function public.take_email_slot(cap int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.usage_daily as u (day, emails) values (current_date, 1)
  on conflict (day) do update set emails = u.emails + 1 where u.emails < cap
  returning emails into n;
  return n is not null;
end $$;
revoke execute on function public.take_email_slot(int) from public, anon, authenticated;
-- Edge Functions use the service-role key; explicitly grant their server-side RPC access.
grant execute on function public.take_email_slot(int) to service_role;

-- Keeps the 500 MB database small. Run daily by pg_cron.
create function public.cleanup_old_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.alerts where status = 'triggered' and triggered_at < now() - interval '30 days';
  delete from public.alerts where status = 'needs_link' and created_at < now() - interval '14 days';
  delete from public.targets t
    where coalesce(t.last_checked, now() - interval '2 days') < now() - interval '1 day'
      and not exists (select 1 from public.alerts a where a.target = t.url and a.active);
  delete from public.usage_daily where day < current_date - 30;
  delete from auth.users u
    where u.is_anonymous and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '60 days'
      and not exists (select 1 from public.alerts a where a.user_id = u.id and a.active);
end $$;
revoke execute on function public.cleanup_old_data() from public, anon, authenticated;

-- Tiny public function used by the optional keep-alive workflow.
create function public.ping() returns timestamptz language sql stable set search_path = '' as $$ select now() $$;
grant execute on function public.ping() to anon, authenticated;
