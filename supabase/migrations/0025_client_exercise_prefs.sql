create table if not exists public.client_exercise_prefs (
  client_id uuid not null references public.profiles(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  favorite boolean not null default false,
  note text check (char_length(note) <= 1000),
  video_url text check (video_url is null or video_url ~* '^https://'),
  updated_at timestamptz not null default now(),
  primary key (client_id, exercise_id)
);
create index if not exists client_exercise_prefs_fav_idx on public.client_exercise_prefs (client_id) where favorite;
alter table public.client_exercise_prefs enable row level security;
-- Khách: chỉ đọc/ghi dòng của chính mình
create policy cep_own_rw on public.client_exercise_prefs for all to authenticated
  using (client_id = auth.uid()) with check (client_id = auth.uid());
-- Coach: xem (không sửa) ghi chú/yêu thích của khách mình phụ trách
create policy cep_coach_read on public.client_exercise_prefs for select to authenticated
  using (private.can_access(client_id));
grant select, insert, update, delete on public.client_exercise_prefs to authenticated;
grant all on public.client_exercise_prefs to service_role;
