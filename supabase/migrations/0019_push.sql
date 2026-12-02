-- =====================================================================
-- DINO-025b: Web Push Notifications (subscriptions, preferences, log, pg_cron)
-- CHỈ VIẾT MIGRATION — KHÔNG TỰ CHẠY (Dino tự chạy hoặc Claude chạy qua SQL Editor).
-- Thay placeholder __FUNCTIONS_URL__ và __ANON_KEY__ trước khi chạy phần cron.
-- =====================================================================

-- 1. Thiết bị / endpoint đăng ký Web Push của từng người dùng
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own on public.push_subscriptions
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own on public.push_subscriptions
  for delete to authenticated
  using (user_id = (select auth.uid()));
-- Không cấp policy UPDATE cho authenticated theo ràng buộc bảo mật.

-- 2. Tùy chọn loại thông báo của người dùng
create table if not exists public.push_prefs (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  coach_msg boolean not null default true,
  new_plan boolean not null default true,
  workout_reminder boolean not null default true,
  checkin_reminder boolean not null default true,
  client_activity boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.push_prefs enable row level security;

drop policy if exists push_prefs_select_own on public.push_prefs;
create policy push_prefs_select_own on public.push_prefs
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists push_prefs_insert_own on public.push_prefs;
create policy push_prefs_insert_own on public.push_prefs
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists push_prefs_update_own on public.push_prefs;
create policy push_prefs_update_own on public.push_prefs
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 3. Nhật ký chống gửi trùng & giới hạn tần suất (chỉ service_role truy cập)
create table if not exists public.push_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  ref_key text not null,
  sent_at timestamptz not null default now(),
  unique (user_id, kind, ref_key)
);
create index if not exists push_log_user_kind_sent_idx on public.push_log (user_id, kind, sent_at desc);

alter table public.push_log enable row level security;
-- Không tạo policy cho authenticated/anon → chỉ service_role đọc/ghi.

-- 4. Grants
grant select, insert, delete on public.push_subscriptions to authenticated;
grant select, insert, update on public.push_prefs to authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.push_prefs, public.push_log to service_role;

-- 5. Lịch cron nhắc buổi tập sáng (07:00 VN = 00:00 UTC) & check-in Chủ nhật (19:00 VN = 12:00 UTC)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'dinomet-push-morning';
    perform cron.schedule(
      'dinomet-push-morning',
      '0 0 * * *',
      $cron$
      select net.http_post(
        url := '__FUNCTIONS_URL__/push-cron',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer __ANON_KEY__'
        ),
        body := '{"job":"morning"}'::jsonb
      );
      $cron$
    );

    perform cron.unschedule(jobid) from cron.job where jobname = 'dinomet-push-checkin';
    perform cron.schedule(
      'dinomet-push-checkin',
      '0 12 * * 0',
      $cron$
      select net.http_post(
        url := '__FUNCTIONS_URL__/push-cron',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer __ANON_KEY__'
        ),
        body := '{"job":"checkin"}'::jsonb
      );
      $cron$
    );
  end if;
end $$;
