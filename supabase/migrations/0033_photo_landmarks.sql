-- Đã chạy trên production 19–20/12/2026 — không chạy lại.
-- DINO-067: Lưu tọa độ landmark vai/hông đã chuẩn hóa (0..1) cùng ảnh tiến độ (KHÔNG lưu ảnh phụ).
-- Chạy thủ công trên Supabase SQL Editor nếu cần đồng bộ lên môi trường live.

alter table public.progress_photos
  add column if not exists pose_landmarks jsonb;
