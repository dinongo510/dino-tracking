-- Migration 0014: avatar_path cho profiles và storage bucket avatars (DINO-021)
-- Claude review: thêm giới hạn file (1 MB, chỉ ảnh) + khách đọc được ảnh của coach.
-- Trigger lock_profile_fields không cấm sửa avatar_path.

alter table public.profiles add column if not exists avatar_path text null;

-- Bucket riêng tư 'avatars': tối đa 1 MB, chỉ webp/jpeg/png
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/webp','image/jpeg','image/png'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 1. Đọc: chính mình; coach đọc tất cả; mọi user đăng nhập đọc được ảnh của coach
drop policy if exists avatars_select on storage.objects;
create policy avatars_select on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and (
      (select auth.uid())::text = (storage.foldername(name))[1]
      or private.is_coach()
      or exists (
        select 1 from public.profiles p
        where p.id::text = (storage.foldername(name))[1] and p.role = 'coach'
      )
    )
  );

-- 2. Thêm ảnh: chỉ vào thư mục auth.uid()/
drop policy if exists avatars_insert on storage.objects;
create policy avatars_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

-- 3. Cập nhật ảnh: chỉ trong thư mục auth.uid()/
drop policy if exists avatars_update on storage.objects;
create policy avatars_update on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'avatars'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

-- 4. Xóa ảnh: chỉ trong thư mục auth.uid()/
drop policy if exists avatars_delete on storage.objects;
create policy avatars_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars';
