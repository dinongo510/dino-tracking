-- Migration 0015: Thành tựu (Achievements) & Bước chân hàng ngày (daily_steps) — DINO-022
-- KHÔNG CHẠY TRÊN SUPABASE — Chờ Claude review và phê duyệt.

-- 1. Bảng achievements: lưu huy hiệu đã đạt của học viên
create table if not exists public.achievements (
  client_id uuid not null references public.profiles(id) on delete cascade,
  code text not null,
  earned_at timestamptz not null default now(),
  value numeric null,
  primary key (client_id, code)
);

create index if not exists achievements_client_id_idx on public.achievements(client_id);

alter table public.achievements enable row level security;

-- Policies cho achievements:
drop policy if exists achievements_select on public.achievements;
create policy achievements_select on public.achievements for select to authenticated
  using (
    (select auth.uid()) = client_id
    or private.is_coach()
  );

drop policy if exists achievements_insert on public.achievements;
create policy achievements_insert on public.achievements for insert to authenticated
  with check (
    (select auth.uid()) = client_id
    or private.is_coach()
  );

drop policy if exists achievements_update on public.achievements;
create policy achievements_update on public.achievements for update to authenticated
  using (
    (select auth.uid()) = client_id
    or private.is_coach()
  )
  with check (
    (select auth.uid()) = client_id
    or private.is_coach()
  );

drop policy if exists achievements_delete on public.achievements;
create policy achievements_delete on public.achievements for delete to authenticated
  using (
    (select auth.uid()) = client_id
    or private.is_coach()
  );

-- 2. Bảng daily_steps: lưu số bước chân nhập tay mỗi ngày
create table if not exists public.daily_steps (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  steps int not null check (steps >= 0),
  created_at timestamptz not null default now(),
  unique (client_id, day)
);

create index if not exists daily_steps_client_day_idx on public.daily_steps(client_id, day);

alter table public.daily_steps enable row level security;

-- Policies cho daily_steps:
drop policy if exists daily_steps_select on public.daily_steps;
create policy daily_steps_select on public.daily_steps for select to authenticated
  using (
    (select auth.uid()) = client_id
    or private.is_coach()
  );

drop policy if exists daily_steps_insert on public.daily_steps;
create policy daily_steps_insert on public.daily_steps for insert to authenticated
  with check (
    (select auth.uid()) = client_id
  );

drop policy if exists daily_steps_update on public.daily_steps;
create policy daily_steps_update on public.daily_steps for update to authenticated
  using (
    (select auth.uid()) = client_id
  )
  with check (
    (select auth.uid()) = client_id
  );

drop policy if exists daily_steps_delete on public.daily_steps;
create policy daily_steps_delete on public.daily_steps for delete to authenticated
  using (
    (select auth.uid()) = client_id
  );

-- Cấp quyền truy cập
grant select, insert, update, delete on public.achievements to authenticated;
grant select, insert, update, delete on public.daily_steps to authenticated;

-- Test verification queries (để dành kiểm tra RLS):
-- select * from public.achievements where client_id = auth.uid();
-- select * from public.daily_steps where client_id = auth.uid();
