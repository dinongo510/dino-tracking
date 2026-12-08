-- =====================================================================
-- DINO-036: Chuẩn bị mời khách thật — Đồng ý dữ liệu, trạng thái kích hoạt & hạn mức AI mặc định 20
-- CHỈ VIẾT MIGRATION — KHÔNG TỰ CHẠY (Claude chạy qua Supabase SQL Editor).
-- =====================================================================

-- 1. Cột lưu thời điểm đồng ý Nghị định 13/2023, thời điểm kích hoạt tài khoản và email mời
alter table public.profiles add column if not exists consent_at timestamptz;
alter table public.profiles add column if not exists activated_at timestamptz;
alter table public.profiles add column if not exists email text;

-- 2. Đồng bộ email khi invite / tạo user mới
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, coach_id, email, activated_at)
  values (
    new.id,
    new.raw_user_meta_data->>'full_name',
    coalesce(
      nullif(new.raw_user_meta_data->>'coach_id', '')::uuid,
      (select id from public.profiles where role = 'coach' order by created_at limit 1)
    ),
    new.email,
    coalesce(new.last_sign_in_at, new.email_confirmed_at)
  )
  on conflict (id) do update
    set email = coalesce(public.profiles.email, excluded.email),
        activated_at = coalesce(public.profiles.activated_at, excluded.activated_at);
  return new;
end $$;

-- 3. Backfill email & activated_at cho các tài khoản đã có trước migration
update public.profiles p
set
  email = coalesce(p.email, u.email),
  activated_at = coalesce(p.activated_at, u.last_sign_in_at, u.email_confirmed_at)
from auth.users u
where u.id = p.id;

-- 4. AI Coach: nâng mặc định daily_limit từ 10 lên 20 lượt/ngày/khách
alter table public.ai_settings alter column daily_limit set default 20;
