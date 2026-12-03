-- =====================================================================
-- DINO COACH — 0023: Cấp lại quyền cho service_role trên schema public
-- Đã chạy bởi Claude trên Supabase 03/12/2026 (Dino đồng ý).
-- Lý do: các bảng gốc (0001…) chỉ grant cho authenticated → Edge Functions dùng service_role
-- (intervals-link, intervals-sync, push-cron…) không đọc/ghi được profiles, sessions, set_logs…
-- service_role chỉ dùng phía server, không lộ cho client. Idempotent.
-- =====================================================================
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
