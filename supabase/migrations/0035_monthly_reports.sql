-- Đã chạy trên production 19–20/12/2026 — không chạy lại.
-- DINO-072 — Báo cáo tháng cho khách (coach đọc/ghi nháp & gửi; khách chỉ đọc báo cáo status = 'sent')

create table if not exists public.monthly_reports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  coach_id uuid references public.profiles(id) on delete set null,
  month_key text not null check (month_key ~ '^\d{4}-\d{2}$'),
  summary jsonb not null default '{}'::jsonb,
  coach_note text,
  next_goals text,
  status text not null default 'draft' check (status in ('draft', 'sent')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (client_id, month_key)
);

create index if not exists monthly_reports_client_idx
  on public.monthly_reports (client_id, month_key desc);

alter table public.monthly_reports enable row level security;

drop policy if exists monthly_reports_coach_all on public.monthly_reports;
create policy monthly_reports_coach_all on public.monthly_reports
  for all to authenticated
  using (private.is_coach() and private.can_access(client_id))
  with check (private.is_coach() and private.can_access(client_id));

drop policy if exists monthly_reports_client_select on public.monthly_reports;
create policy monthly_reports_client_select on public.monthly_reports
  for select to authenticated
  using (client_id = auth.uid() and status = 'sent');
