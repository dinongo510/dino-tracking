-- =====================================================================
-- DINO COACH — 0022: Đồng bộ buổi chạy Amazfit/Zepp qua Intervals.icu (bản thử 029b)
-- Viết & chạy bởi Claude (03/12/2026). Idempotent.
-- intervals_links: chỉ service_role đọc/ghi (chứa API key) — KHÔNG có policy cho authenticated.
-- run_imports: khách/coach đọc (can_access), chỉ service_role ghi.
-- Cron: gọi function intervals-sync mỗi 15 phút (thay __FUNCTIONS_URL__, __ANON_KEY__ khi chạy).
-- =====================================================================

create table if not exists public.intervals_links (
  client_id      uuid primary key references public.profiles(id) on delete cascade,
  athlete_id     text not null check (char_length(athlete_id) between 1 and 40),
  api_key        text not null check (char_length(api_key) between 10 and 200),
  enabled        boolean not null default true,
  last_synced_at timestamptz,
  last_error     text,
  created_at     timestamptz not null default now()
);
alter table public.intervals_links enable row level security;
revoke all on public.intervals_links from anon, authenticated;
grant select, insert, update, delete on public.intervals_links to service_role;

create table if not exists public.run_imports (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.profiles(id) on delete cascade,
  session_id   uuid references public.sessions(id) on delete set null,
  source       text not null default 'intervals' check (source in ('intervals','gpx','tcx','fit')),
  external_id  text not null,
  name         text,
  started_at   timestamptz,
  distance_m   numeric,
  moving_s     int,
  elapsed_s    int,
  avg_hr       int,
  max_hr       int,
  elev_gain_m  numeric,
  created_at   timestamptz not null default now(),
  unique (client_id, source, external_id)
);
create index if not exists run_imports_client_started_idx on public.run_imports (client_id, started_at desc);
alter table public.run_imports enable row level security;

drop policy if exists run_imports_read on public.run_imports;
create policy run_imports_read on public.run_imports
  for select to authenticated
  using (private.can_access(client_id));

grant select on public.run_imports to authenticated;
grant select, insert, update, delete on public.run_imports to service_role;

-- Cron mỗi 15 phút
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'dinomet-intervals-sync';
    perform cron.schedule(
      'dinomet-intervals-sync',
      '*/15 * * * *',
      $cron$
      select net.http_post(
        url := '__FUNCTIONS_URL__/intervals-sync',
        headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer __ANON_KEY__'),
        body := '{}'::jsonb
      );
      $cron$
    );
  end if;
end $$;
