-- DINO-032: AI Coach actions (gợi ý món & buổi tập từ kho ứng viên, cài đặt bật/tắt theo khách, nhật ký thao tác)
-- CHỈ TẠO FILE — Claude chạy qua Supabase Dashboard.

alter table public.ai_messages add column if not exists actions jsonb;
alter table public.ai_settings add column if not exists allow_meal_actions boolean not null default true;
alter table public.ai_settings add column if not exists allow_session_actions boolean not null default true;

create table if not exists public.ai_action_log (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('meal','session')),
  ref_id uuid,            -- meal_extras.id hoặc sessions.id đã tạo
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.ai_action_log enable row level security;
drop policy if exists ai_action_log_rw on public.ai_action_log;
create policy ai_action_log_rw on public.ai_action_log for all to authenticated
  using (private.can_access(client_id)) with check (private.can_access(client_id));

grant select, insert on public.ai_action_log to authenticated;
grant all on public.ai_action_log to service_role;
