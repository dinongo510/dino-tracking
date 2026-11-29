-- DINO-020: Đổi bài trong buổi tập (Exercise swap)
-- Lưu bài thực tập khi đổi: exercise_id (bài mới), swapped_from (bài gốc), swap_reason (lý do)
-- Không đổi RLS policies hiện có của set_logs

alter table public.set_logs
  add column if not exists exercise_id uuid null references public.exercises(id) on delete set null,
  add column if not exists swapped_from uuid null references public.exercises(id) on delete set null,
  add column if not exists swap_reason text null check (
    swap_reason is null or
    swap_reason in ('busy', 'equipment', 'pain', 'other', 'Kẹt máy', 'Không có dụng cụ', 'Đau/khó chịu', 'Khác')
  );

create index if not exists set_logs_exercise_id_idx on public.set_logs(exercise_id);
create index if not exists set_logs_swapped_from_idx on public.set_logs(swapped_from);
