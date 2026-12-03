-- =====================================================================
-- DINO COACH — 0021: Calendar Sync Feeds (.ics / webcal)
-- Đã khớp bản Claude chạy trên Supabase.
-- =====================================================================

create table if not exists public.calendar_feeds (
  client_id       uuid primary key references public.profiles(id) on delete cascade,
  token_hash      text unique not null,
  train_time      time not null default '18:00',
  duration_min    int not null default 60 check (duration_min between 15 and 240),
  alarm_min       int not null default 30 check (alarm_min between 0 and 240),
  created_at      timestamptz not null default now(),
  last_fetched_at timestamptz
);

alter table public.calendar_feeds enable row level security;

drop policy if exists calendar_feeds_client_all on public.calendar_feeds;
create policy calendar_feeds_client_all on public.calendar_feeds
  for all to authenticated
  using (client_id = auth.uid() and not private.is_coach())
  with check (client_id = auth.uid() and not private.is_coach());

grant select, insert, update, delete on public.calendar_feeds to authenticated, service_role;
