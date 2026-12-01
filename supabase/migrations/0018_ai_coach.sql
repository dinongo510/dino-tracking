-- DINO-024: AI Coach cho khách (cài đặt, lịch sử hỏi đáp, quota theo ngày)
-- Không thêm cột vào profiles để khách không tự bật được.
-- Khách và coach đọc theo private.can_access(client_id); chỉ coach sửa/bật tắt cài đặt & xóa lịch sử;
-- ghi ai_messages và cập nhật ai_usage chỉ thực hiện từ Edge Function qua service_role.

-- 1. Cài đặt AI cho từng khách (mặc định tắt)
create table if not exists public.ai_settings (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default false,
  daily_limit int not null default 10 check (daily_limit between 1 and 50),
  updated_at timestamptz not null default now()
);
alter table public.ai_settings enable row level security;

drop policy if exists ai_settings_read on public.ai_settings;
create policy ai_settings_read on public.ai_settings for select to authenticated
  using (private.can_access(client_id));

drop policy if exists ai_settings_coach_insert on public.ai_settings;
create policy ai_settings_coach_insert on public.ai_settings for insert to authenticated
  with check (private.is_coach() and private.can_access(client_id));

drop policy if exists ai_settings_coach_update on public.ai_settings;
create policy ai_settings_coach_update on public.ai_settings for update to authenticated
  using (private.is_coach() and private.can_access(client_id))
  with check (private.is_coach() and private.can_access(client_id));

drop policy if exists ai_settings_coach_delete on public.ai_settings;
create policy ai_settings_coach_delete on public.ai_settings for delete to authenticated
  using (private.is_coach() and private.can_access(client_id));

-- 2. Lịch sử hội thoại AI (chỉ đọc qua RLS; ghi qua service_role; coach được xóa dọn)
create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists ai_messages_client_created_idx on public.ai_messages (client_id, created_at desc);
alter table public.ai_messages enable row level security;

drop policy if exists ai_messages_read on public.ai_messages;
create policy ai_messages_read on public.ai_messages for select to authenticated
  using (private.can_access(client_id));

drop policy if exists ai_messages_coach_delete on public.ai_messages;
create policy ai_messages_coach_delete on public.ai_messages for delete to authenticated
  using (private.is_coach() and private.can_access(client_id));

-- 3. Đếm lượt hỏi theo ngày (chỉ đọc qua RLS; ghi qua RPC service_role)
create table if not exists public.ai_usage (
  client_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  count int not null default 0 check (count >= 0),
  primary key (client_id, day)
);
alter table public.ai_usage enable row level security;

drop policy if exists ai_usage_read on public.ai_usage;
create policy ai_usage_read on public.ai_usage for select to authenticated
  using (private.can_access(client_id));

-- 4. Hàm trừ & hoàn quota atomic (chỉ service_role được gọi)
create or replace function public.ai_take_quota(p_client uuid, p_day date, p_limit int)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if p_limit is null or p_limit < 1 then
    return -1;
  end if;

  insert into public.ai_usage (client_id, day, count)
  values (p_client, p_day, 1)
  on conflict (client_id, day) do update
    set count = public.ai_usage.count + 1
    where public.ai_usage.count < p_limit
  returning count into v_count;

  if v_count is null then
    return -1;
  end if;

  return p_limit - v_count;
end $$;

create or replace function public.ai_refund_quota(p_client uuid, p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ai_usage
  set count = greatest(count - 1, 0)
  where client_id = p_client
    and day = p_day
    and count > 0;
end $$;

revoke execute on function public.ai_take_quota(uuid, date, int) from public, anon, authenticated;
grant execute on function public.ai_take_quota(uuid, date, int) to service_role;

revoke execute on function public.ai_refund_quota(uuid, date) from public, anon, authenticated;
grant execute on function public.ai_refund_quota(uuid, date) to service_role;

grant select, insert, update, delete on public.ai_settings to authenticated;
grant select, delete on public.ai_messages to authenticated;
grant select on public.ai_usage to authenticated;
grant select, insert, update, delete on public.ai_settings, public.ai_messages, public.ai_usage to service_role;
