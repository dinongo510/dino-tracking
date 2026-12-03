-- =====================================================================
-- DINO COACH — 0024: Chi tiết buổi chạy đồng bộ (số liệu đầy đủ, không làm tròn) + split từng km
-- Chạy bởi Claude 03/12/2026. Idempotent.
-- =====================================================================
alter table public.run_imports add column if not exists calories      int;
alter table public.run_imports add column if not exists avg_cadence   numeric;
alter table public.run_imports add column if not exists avg_speed     numeric;   -- m/s
alter table public.run_imports add column if not exists max_speed     numeric;   -- m/s
alter table public.run_imports add column if not exists training_load numeric;
alter table public.run_imports add column if not exists device_name   text;
alter table public.run_imports add column if not exists splits        jsonb not null default '[]'::jsonb;
-- splits: [{ "km": 1, "dist_m": 1000, "sec": 312, "hr": 151 }, ..., phần lẻ cuối có dist_m < 1000]
