-- Đã chạy trên production 19–20/12/2026 — không chạy lại.
-- DINO-070 — Đánh giá tư thế với MediaPipe (chỉ coach đọc cột/bảng AI, khách chỉ INSERT & đọc coach_confirmed)

alter table public.assessments
  add column if not exists coach_confirmed boolean not null default true,
  add column if not exists coach_summary text,
  add column if not exists submission_id uuid;

create table if not exists public.posture_submissions (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'submitted' check (status in ('requested', 'submitted', 'confirmed')),
  coach_confirmed boolean not null default false,
  coach_summary text,
  coach_ohsa jsonb not null default '{}'::jsonb,
  confirmed_assessment_id uuid references public.assessments(id) on delete set null,
  requested_by uuid references public.profiles(id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists posture_submissions_client_idx
  on public.posture_submissions (client_id, created_at desc);

alter table public.posture_submissions enable row level security;

drop policy if exists posture_submissions_coach_all on public.posture_submissions;
create policy posture_submissions_coach_all on public.posture_submissions
  for all to authenticated
  using (private.is_coach() and private.can_access(client_id))
  with check (private.is_coach() and private.can_access(client_id));

drop policy if exists posture_submissions_client_select on public.posture_submissions;
create policy posture_submissions_client_select on public.posture_submissions
  for select to authenticated
  using (client_id = auth.uid());

drop policy if exists posture_submissions_client_insert on public.posture_submissions;
create policy posture_submissions_client_insert on public.posture_submissions
  for insert to authenticated
  with check (
    client_id = auth.uid()
    and coach_confirmed = false
    and status = 'submitted'
  );

drop policy if exists posture_submissions_client_update on public.posture_submissions;
create policy posture_submissions_client_update on public.posture_submissions
  for update to authenticated
  using (client_id = auth.uid() and coach_confirmed = false)
  with check (
    client_id = auth.uid()
    and coach_confirmed = false
    and status = 'submitted'
  );

-- Kết quả AI thô + landmarks + ảnh khung tĩnh: khách CHỈ ĐƯỢC INSERT, KHÔNG ĐƯỢC SELECT/UPDATE/DELETE
create table if not exists public.posture_ai_results (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique references public.posture_submissions(id) on delete cascade,
  client_id uuid not null references public.profiles(id) on delete cascade,
  metrics jsonb not null default '{}'::jsonb,
  landmarks_summary jsonb not null default '{}'::jsonb,
  frame_paths text[] not null default '{}'::text[],
  flags jsonb not null default '{}'::jsonb,
  coach_overrides jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists posture_ai_results_client_idx
  on public.posture_ai_results (client_id, created_at desc);

alter table public.posture_ai_results enable row level security;

drop policy if exists posture_ai_results_coach_all on public.posture_ai_results;
create policy posture_ai_results_coach_all on public.posture_ai_results
  for all to authenticated
  using (private.is_coach() and private.can_access(client_id))
  with check (private.is_coach() and private.can_access(client_id));

drop policy if exists posture_ai_results_client_insert on public.posture_ai_results;
create policy posture_ai_results_client_insert on public.posture_ai_results
  for insert to authenticated
  with check (client_id = auth.uid());

-- Bucket ảnh khung tĩnh đánh giá tư thế (chỉ coach đọc được; khách chỉ INSERT vào thư mục của mình)
insert into storage.buckets (id, name, public)
  values ('posture_frames', 'posture_frames', false)
  on conflict (id) do nothing;

drop policy if exists posture_frames_client_insert on storage.objects;
create policy posture_frames_client_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'posture_frames'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists posture_frames_coach_all on storage.objects;
create policy posture_frames_coach_all on storage.objects
  for all to authenticated
  using (
    case when bucket_id = 'posture_frames' and private.is_coach()
      then private.can_access(((storage.foldername(name))[1])::uuid) else false end
  )
  with check (
    case when bucket_id = 'posture_frames' and private.is_coach()
      then private.can_access(((storage.foldername(name))[1])::uuid) else false end
  );
