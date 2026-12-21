-- OnCue v2. ADDITIVE migration: nothing is dropped or deleted. Existing alerts, users and data are kept.
-- One behaviour change: creating a NEW alert now requires a real (non-anonymous) account.
-- Existing anonymous users keep seeing, pausing, editing and deleting their current alerts.

-- 1) Alert types and monitoring states ------------------------------------------------
alter table public.alerts drop constraint alerts_type_check;
alter table public.alerts add constraint alerts_type_check
  check (type in ('price','tickets','seats','stock','sale','course','slots','custom'));
alter table public.alerts drop constraint alerts_status_check;
alter table public.alerts add constraint alerts_status_check
  check (status in ('watching','limited','blocked','retrying','browser','paused','triggered','needs_link'));
alter table public.alerts
  add column site_name text check (site_name is null or char_length(site_name) <= 120),
  add column category text check (category is null or char_length(category) <= 40),
  add column monitor_reason text not null default '' check (char_length(monitor_reason) <= 300),
  add column last_success_at timestamptz,
  add column last_change_at timestamptz,
  add column last_change text not null default '' check (char_length(last_change) <= 300),
  add column failures int not null default 0;
create index alerts_target_user_idx on public.alerts (target, user_id);
grant insert (site_name, category) on public.alerts to authenticated;
grant update (cond) on public.alerts to authenticated;

-- Starting a watch requires a real account (server-side, not just in the UI).
drop policy "insert own alerts" on public.alerts;
create policy "insert own alerts" on public.alerts for insert to authenticated
  with check ((select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false);

-- Pause/resume and condition edits keep status in step. Editing a fired watch re-arms it.
create or replace function public.alerts_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.active is distinct from old.active and new.status = old.status then
    if new.active then
      new.status := case when new.target is null then 'needs_link' else 'watching' end;
      new.note := 'Resumed'; new.monitor_reason := '';
    else new.status := 'paused'; new.note := 'Paused'; end if;
  elsif new.cond is distinct from old.cond and new.status = old.status then
    new.note := 'Condition updated'; new.monitor_reason := '';
    if old.status = 'triggered' then
      new.active := true; new.triggered_at := null;
      new.status := case when new.target is null then 'needs_link' else 'watching' end;
    end if;
  end if;
  return new;
end $$;

-- 2) What we learned about each watched page (shared by everyone watching it) --------
alter table public.targets
  add column etag text, add column last_modified text,
  add column access text not null default 'unknown',
  add column access_reason text not null default '',
  add column last_success_at timestamptz, add column last_history_at timestamptz,
  add column signal_hash text, add column meta jsonb;

create table public.check_history (
  id bigint generated always as identity primary key,
  url text not null,
  checked_at timestamptz not null default now(),
  outcome text not null check (outcome in ('ok','not_modified','blocked','captcha','login','rate_limited','js_required','not_found','error','robots')),
  http_status int, price numeric, open boolean, seats int,
  note text not null default '' check (char_length(note) <= 300)
);
create index check_history_url_idx on public.check_history (url, checked_at desc);
alter table public.check_history enable row level security;
create policy "read history of pages I watch" on public.check_history for select to authenticated
  using (exists (select 1 from public.alerts a where a.target = check_history.url and a.user_id = (select auth.uid())));
revoke all on public.check_history from anon, authenticated;
grant select on public.check_history to authenticated;

-- 3) In-app notifications and a delivery log (also the dedupe guard) ------------------
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  alert_id bigint references public.alerts(id) on delete set null,
  title text not null check (char_length(title) <= 200),
  body text not null default '' check (char_length(body) <= 500),
  url text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
create policy "read own notifications"   on public.notifications for select to authenticated using ((select auth.uid()) = user_id);
create policy "update own notifications" on public.notifications for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own notifications" on public.notifications for delete to authenticated using ((select auth.uid()) = user_id);
revoke all on public.notifications from anon, authenticated;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create table public.notification_deliveries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  alert_id bigint references public.alerts(id) on delete cascade,
  event_key text not null,
  channel text not null check (channel in ('in_app','email','ntfy','push','whatsapp')),
  status text not null check (status in ('pending','sent','failed','skipped')),
  detail text not null default '' check (char_length(detail) <= 300),
  payload jsonb,
  attempts int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (alert_id, event_key, channel)
);
create index deliveries_user_idx on public.notification_deliveries (user_id, created_at desc);
alter table public.notification_deliveries enable row level security;
create policy "read own deliveries" on public.notification_deliveries for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.notification_deliveries from anon, authenticated;
grant select on public.notification_deliveries to authenticated;

alter table public.profiles
  add column notify_prefs jsonb not null default '{"in_app":true,"email":true,"ntfy":true}'::jsonb
  check (jsonb_typeof(notify_prefs) = 'object'
         and (notify_prefs - array['in_app','email','ntfy','push','whatsapp']) = '{}'::jsonb);
grant update (notify_prefs) on public.profiles to authenticated;

-- 4) Rate limiting for the public "analyse a link" function ---------------------------
create table public.rate_limits (key text primary key, window_start timestamptz not null, hits int not null);
alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;
create function public.hit_rate_limit(p_key text, p_max int, p_window_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare h int;
begin
  insert into public.rate_limits as r (key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end,
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end
  returning hits into h;
  return h <= p_max;
end $$;
revoke execute on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;

-- 5) Atomic "claim" so two overlapping scheduled runs never check the same page twice -
create function public.claim_due_targets(lim int default 15)
returns table (url text, watchers bigint, fails int)
language sql security definer set search_path = '' as $$
  with due as (
    select a.target as url, count(*) as watchers, coalesce(max(t.fails), 0)::int as fails
    from public.alerts a left join public.targets t on t.url = a.target
    where a.active and a.target is not null and (t.next_check is null or t.next_check <= now())
    group by a.target
    order by min(coalesce(t.next_check, '-infinity'::timestamptz))
    limit lim
  ), claimed as (
    insert into public.targets as t (url, next_check)
    select url, now() + interval '5 minutes' from due
    on conflict (url) do update set next_check = excluded.next_check
      where t.next_check is null or t.next_check <= now()
    returning t.url
  )
  select d.url, d.watchers, d.fails from due d join claimed c on c.url = d.url
$$;
revoke execute on function public.claim_due_targets(int) from public, anon, authenticated;

-- 6) Housekeeping now covers the new tables (keeps the free 500 MB database small) ----
create or replace function public.cleanup_old_data() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.alerts where status = 'triggered' and triggered_at < now() - interval '30 days';
  delete from public.alerts where status = 'needs_link' and created_at < now() - interval '14 days';
  delete from public.targets t
    where coalesce(t.last_checked, now() - interval '2 days') < now() - interval '1 day'
      and not exists (select 1 from public.alerts a where a.target = t.url and a.active);
  delete from public.usage_daily where day < current_date - 30;
  delete from public.check_history where checked_at < now() - interval '14 days';
  delete from public.notifications where created_at < now() - interval '90 days';
  delete from public.notification_deliveries where created_at < now() - interval '30 days';
  delete from public.rate_limits where window_start < now() - interval '1 day';
  delete from auth.users u
    where u.is_anonymous and coalesce(u.last_sign_in_at, u.created_at) < now() - interval '60 days'
      and not exists (select 1 from public.alerts a where a.user_id = u.id and a.active);
end $$;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
