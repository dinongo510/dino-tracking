-- Migration 0014: avatar_path cho profiles và storage bucket avatars
-- Brief DINO-021: profiles.avatar_path text null; bucket private avatars;
-- policy: user ghi/xóa trong thư mục {auth.uid()}/; đọc: chính mình + coach (private.is_coach()).
-- Trigger lock_profile_fields không cấm sửa avatar_path.

alter table public.profiles add column if not exists avatar_path text null;

-- Tạo bucket riêng tư 'avatars' nếu chưa có
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', false)
on conflict (id) do nothing;

-- RLS policies cho bucket avatars:
-- 1. Đọc: chính mình đọc trong thư mục của mình hoặc coach đọc
drop policy if exists avatars_select on storage.objects;
create policy avatars_select on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      auth.uid()::text = (storage.foldername(name))[1]
      or private.is_coach()
    )
  );

-- 2. Thêm ảnh: chỉ được ghi vào thư mục auth.uid()/
drop policy if exists avatars_insert on storage.objects;
create policy avatars_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- 3. Cập nhật ảnh: chỉ được sửa trong thư mục auth.uid()/
drop policy if exists avatars_update on storage.objects;
create policy avatars_update on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- 4. Xóa ảnh: chỉ được xóa trong thư mục auth.uid()/
drop policy if exists avatars_delete on storage.objects;
create policy avatars_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
