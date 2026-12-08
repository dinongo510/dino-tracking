-- Migration 0028: Cờ cảnh báo an toàn AI & chống bẻ khóa (DINO-039)
-- Chỉ viết file SQL — KHÔNG tự chạy trên Supabase Dashboard.

alter table public.ai_messages
  add column if not exists flag text check (flag in ('jailbreak', 'unsafe'));

create index if not exists ai_messages_client_flag_idx
  on public.ai_messages (client_id, flag, created_at desc)
  where flag is not null;
