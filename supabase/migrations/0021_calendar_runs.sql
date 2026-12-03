-- DINO-029 — Calendar Sync Feeds & Watch Run Imports (CHỈ VIẾT, KHÔNG TỰ CHẠY — Claude chạy)

create table if not exists public.calendar_feeds (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  token_hash text unique not null,
  train_time time not null default '18:00',
  duration_min int not null default 60 check (duration_min between 15 and 240),
  alarm_min int not null default 30 check (alarm_min between 0 and 240),
  created_at timestamptz not null default now(),
  last_fetched_at timestamptz
);

alter table public.calendar_feeds enable row level security;

drop policy if exists "calendar_feeds_client_all" on public.calendar_feeds;
create policy "calendar_feeds_client_all" on public.calendar_feeds
  for all to authenticated
  using (client_id = auth.uid())
  with check (client_id = auth.uid());

create table if not exists public.run_imports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  session_id uuid references public.sessions(id) on delete set null,
  source text not null check (source in ('gpx', 'tcx', 'fit')),
  started_at timestamptz,
  distance_m numeric,
  moving_s int,
  elapsed_s int,
  avg_hr int,
  max_hr int,
  elev_gain_m numeric,
  splits jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_run_imports_client_started
  on public.run_imports (client_id, started_at desc);

alter table public.run_imports enable row level security;

drop policy if exists "run_imports_read" on public.run_imports;
create policy "run_imports_read" on public.run_imports
  for select to authenticated
  using (private.can_access(client_id));

drop policy if exists "run_imports_client_insert" on public.run_imports;
create policy "run_imports_client_insert" on public.run_imports
  for insert to authenticated
  with check (client_id = auth.uid());

drop policy if exists "run_imports_client_update" on public.run_imports;
create policy "run_imports_client_update" on public.run_imports
  for update to authenticated
  using (client_id = auth.uid())
  with check (client_id = auth.uid());

drop policy if exists "run_imports_client_delete" on public.run_imports;
create policy "run_imports_client_delete" on public.run_imports
  for delete to authenticated
  using (client_id = auth.uid());
