-- Ping Me First: schema, security (RLS) and helper functions.

-- ---------- profiles (one per user, created automatically) ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  ntfy_topic text not null unique default ('pmf-' || replace(gen_random_uuid()::text, '-', '')),
  email_alerts boolean not null default true,
  last_test_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "read own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "update own profile" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (email_alerts) on public.profiles to authenticated;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- alerts ----------
create table public.alerts (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null check (type in ('price','tickets','stock','sale','course','slots')),
  item text not null check (char_length(item) between 1 and 2000),
  cond text not null default '' check (char_length(cond) <= 200),
  style text not null default 'push' check (style in ('push','wa','alarm')),
  ready boolean not null default false,
  active boolean not null default true,
  status text not null default 'watching' check (status in ('watching','paused','triggered','needs_link')),
  note text not null default '',
  target text,
  created_at timestamptz not null default now(),
  last_checked timestamptz,
  triggered_at timestamptz
);
create index alerts_user_idx on public.alerts (user_id);
create index alerts_target_idx on public.alerts (target) where active;
alter table public.alerts enable row level security;
create policy "read own alerts"   on public.alerts for select to authenticated using ((select auth.uid()) = user_id);
create policy "insert own alerts" on public.alerts for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "update own alerts" on public.alerts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own alerts" on public.alerts for delete to authenticated using ((select auth.uid()) = user_id);
-- Users may only set these columns. Status, target and results are controlled by the server.
revoke all on public.alerts from anon, authenticated;
grant select, delete on public.alerts to authenticated;
grant insert (type, item, cond, style, ready) on public.alerts to authenticated;
grant update (active) on public.alerts to authenticated;

create function public.alerts_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.alerts where user_id = new.user_id) >= 50 then
    raise exception 'too_many_alerts';
  end if;
  new.item := btrim(new.item); new.cond := btrim(new.cond);
  new.active := true; new.last_checked := null; new.triggered_at := null;
  if new.item ~* '^https?://' then
    if new.item !~* '^https?://[^\s/?#]+([/?#]\S*)?$' then raise exception 'bad_link'; end if;
    new.target := new.item; new.status := 'watching'; new.note := 'Waiting for the first check';
  else
    new.target := null; new.status := 'needs_link'; new.note := 'Paste a product or event link so we can watch it';
  end if;
  return new;
end $$;
create trigger alerts_before_insert before insert on public.alerts
  for each row execute function public.alerts_before_insert();

-- When a user pauses/resumes (changes only `active`), keep status and note in step.
create function public.alerts_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.active is distinct from old.active and new.status = old.status then
    if new.active then
      new.status := case when new.target is null then 'needs_link' else 'watching' end;
      new.note := 'Resumed';
    else new.status := 'paused'; new.note := 'Paused'; end if;
  end if;
  return new;
end $$;
create trigger alerts_before_update before update on public.alerts
  for each row execute function public.alerts_before_update();

-- ---------- targets: one row per distinct watched page (shared across users) ----------
create table public.targets (
  url text primary key,
  last_checked timestamptz,
  next_check timestamptz,
  state jsonb,
  error text,
  fails int not null default 0
);
alter table public.targets enable row level security; -- no policies: only the service role can touch it
revoke all on public.targets from anon, authenticated;

create function public.due_targets(lim int default 20)
returns table (url text, watchers bigint, fails int)
language sql stable set search_path = '' as $$
  select a.target, count(*), coalesce(max(t.fails), 0)::int
  from public.alerts a left join public.targets t on t.url = a.target
  where a.active and a.target is not null and (t.next_check is null or t.next_check <= now())
  group by a.target
  order by min(coalesce(t.next_check, '-infinity'::timestamptz))
  limit lim
$$;
revoke execute on function public.due_targets(int) from public, anon, authenticated;

-- ---------- realtime: lets the app show the alarm the instant an alert fires ----------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.alerts;
  end if;
end $$;
