-- =====================================================================
-- DINO COACH — 0020: Đồ nghề cho Coach (AI tóm tắt tuần + Mẫu tin nhắn nhanh)
-- Chạy SAU 0019. Status: PROPOSED (thuộc DINO-028 — Claude review & chạy)
-- =====================================================================

-- 1. Bản tóm tắt tuần bằng AI (ghi chú nội bộ cho Coach, KHÁCH KHÔNG đọc được)
create table if not exists public.ai_summaries (
  id         uuid        primary key default gen_random_uuid(),
  client_id  uuid        not null references public.profiles(id) on delete cascade,
  week_start date        not null,
  content    text        not null check (char_length(content) between 1 and 4000),
  model      text,
  created_at timestamptz not null default now(),
  unique (client_id, week_start)
);
create index if not exists ai_summaries_client_week_idx
  on public.ai_summaries (client_id, week_start desc);

alter table public.ai_summaries enable row level security;

drop policy if exists ai_summaries_coach_read on public.ai_summaries;
create policy ai_summaries_coach_read on public.ai_summaries
  for select to authenticated
  using (private.is_coach() and private.can_access(client_id));

-- 2. Đếm lượt tạo tóm tắt tuần của Coach theo ngày (tối đa 30/ngày; ghi qua service_role)
create table if not exists public.ai_summary_usage (
  coach_id uuid not null references public.profiles(id) on delete cascade,
  day      date not null,
  count    int  not null default 0 check (count >= 0),
  primary key (coach_id, day)
);

alter table public.ai_summary_usage enable row level security;

drop policy if exists ai_summary_usage_coach_read on public.ai_summary_usage;
create policy ai_summary_usage_coach_read on public.ai_summary_usage
  for select to authenticated
  using (coach_id = auth.uid() and private.is_coach());

-- Hàm trừ & hoàn quota atomic cho ai_summary_usage (chỉ service_role được gọi)
create or replace function public.ai_take_summary_quota(p_coach uuid, p_day date, p_limit int)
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

  insert into public.ai_summary_usage (coach_id, day, count)
  values (p_coach, p_day, 1)
  on conflict (coach_id, day) do update
    set count = public.ai_summary_usage.count + 1
    where public.ai_summary_usage.count < p_limit
  returning count into v_count;

  if v_count is null then
    return -1;
  end if;

  return p_limit - v_count;
end $$;

create or replace function public.ai_refund_summary_quota(p_coach uuid, p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ai_summary_usage
  set count = greatest(count - 1, 0)
  where coach_id = p_coach
    and day = p_day
    and count > 0;
end $$;

revoke all on function public.ai_take_summary_quota(uuid, date, int) from public, anon, authenticated;
grant execute on function public.ai_take_summary_quota(uuid, date, int) to service_role;

revoke all on function public.ai_refund_summary_quota(uuid, date) from public, anon, authenticated;
grant execute on function public.ai_refund_summary_quota(uuid, date) to service_role;

-- 3. Thư viện mẫu tin nhắn nhanh của Coach
create table if not exists public.message_templates (
  id         uuid        primary key default gen_random_uuid(),
  coach_id   uuid        not null references public.profiles(id) on delete cascade,
  title      text        not null check (char_length(title) between 1 and 60),
  body       text        not null check (char_length(body) between 1 and 1000),
  sort       int         not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists message_templates_coach_sort_idx
  on public.message_templates (coach_id, sort asc, created_at asc);

alter table public.message_templates enable row level security;

drop policy if exists message_templates_coach_all on public.message_templates;
create policy message_templates_coach_all on public.message_templates
  for all to authenticated
  using (coach_id = auth.uid() and private.is_coach())
  with check (coach_id = auth.uid() and private.is_coach());

-- 4. Quyền bảng
grant select on public.ai_summaries to authenticated;
grant select on public.ai_summary_usage to authenticated;
grant select, insert, update, delete on public.message_templates to authenticated;
grant select, insert, update, delete on public.ai_summaries, public.ai_summary_usage, public.message_templates to service_role;
