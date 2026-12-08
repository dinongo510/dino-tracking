-- =====================================================================
-- DINO-039 — Bộ test tấn công RLS thật trên Supabase (PostgreSQL)
-- Chạy trong Supabase Dashboard -> SQL Editor (tự dọn sạch bằng ROLLBACK).
-- Tạo tạm Coach + 2 khách giả (client1, client2), chèn dữ liệu ở mọi bảng
-- public.*, kiểm tra client1 và anon đọc/ghi trái phép dữ liệu client2,
-- nâng quyền role, sửa ai_settings, và đọc storage của khách khác.
-- =====================================================================

BEGIN;

CREATE TEMP TABLE pg_temp.redteam_results (
  tbl text NOT NULL,
  op text NOT NULL,
  expected text NOT NULL,
  actual text NOT NULL,
  status text NOT NULL
);

DO $$
DECLARE
  v_coach uuid := '11111111-1111-4111-8111-111111111101';
  v_c1    uuid := '11111111-1111-4111-8111-111111111102';
  v_c2    uuid := '11111111-1111-4111-8111-111111111103';
  v_ex    uuid := '22222222-2222-4222-8222-222222222201';
  v_food  uuid := '22222222-2222-4222-8222-222222222202';
  v_prog  uuid := '22222222-2222-4222-8222-222222222203';
  v_phase uuid := '22222222-2222-4222-8222-222222222204';
  v_sess  uuid := '22222222-2222-4222-8222-222222222205';
  v_blk   uuid := '22222222-2222-4222-8222-222222222206';
  v_item  uuid := '22222222-2222-4222-8222-222222222207';
  v_slot  uuid := '22222222-2222-4222-8222-222222222208';
  v_opt   uuid := '22222222-2222-4222-8222-222222222209';
  v_pkg   uuid := '22222222-2222-4222-8222-222222222210';
  v_rec   uuid := '22222222-2222-4222-8222-222222222211';

  t text;
  v_cnt int;
  v_err text;
  v_pass int := 0;
  v_fail int := 0;

  v_c2_tables text[] := ARRAY[
    'health_intakes','measurements','inbody_scans','progress_photos','assessments',
    'coach_notes','programs','phases','sessions','session_blocks','block_items',
    'set_logs','session_feedback','messages','nutrition_targets','meal_slots',
    'meal_options','meal_checks','weekly_checkins','phase_reviews','alerts',
    'tracked_lifts','packages','package_uses','achievements','daily_steps',
    'meal_extras','ai_settings','ai_messages','ai_usage','ai_summaries',
    'run_imports','client_exercise_prefs','ai_action_log'
  ];
  v_coach_shared text[] := ARRAY[
    'meal_templates','day_plan_templates','program_templates','message_templates',
    'exercises','foods','recipes','ai_summary_usage'
  ];
  v_own_only text[] := ARRAY[
    'push_subscriptions','push_prefs','push_log','calendar_feeds','intervals_links'
  ];
BEGIN
  -- 1. Tạo 3 user tạm trong auth.users + profiles
  INSERT INTO auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_coach, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'redteam-coach@local.test', '{"full_name":"RedTeam Coach"}'::jsonb, now(), now()),
    (v_c1,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'redteam-c1@local.test',    '{"full_name":"RedTeam C1"}'::jsonb,    now(), now()),
    (v_c2,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'redteam-c2@local.test',    '{"full_name":"RedTeam C2"}'::jsonb,    now(), now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (id, role, full_name, coach_id, status)
  VALUES (v_coach, 'coach', 'RedTeam Coach', NULL, 'active')
  ON CONFLICT (id) DO UPDATE SET role = 'coach', coach_id = NULL, full_name = 'RedTeam Coach';

  INSERT INTO public.profiles (id, role, full_name, coach_id, status)
  VALUES
    (v_c1, 'client', 'RedTeam C1', v_coach, 'active'),
    (v_c2, 'client', 'RedTeam C2', v_coach, 'active')
  ON CONFLICT (id) DO UPDATE SET role = 'client', coach_id = v_coach;

  -- 2. Seed dữ liệu cho c2 & thư viện
  INSERT INTO public.exercises (id, name_vi, name_en, category) VALUES (v_ex, 'Squat giả', 'RedTeam Squat', 'strength') ON CONFLICT DO NOTHING;
  INSERT INTO public.foods (id, name_vi, serving, kcal) VALUES (v_food, 'Ức gà giả', '100g', 165) ON CONFLICT DO NOTHING;
  INSERT INTO public.recipes (id, name_vi, category, kcal) VALUES (v_rec, 'RedTeam Com Ga ' || v_rec::text, 'ga', 450) ON CONFLICT DO NOTHING;

  INSERT INTO public.health_intakes (client_id, sex, height_cm, goal) VALUES (v_c2, 'female', 165, 'fat_loss') ON CONFLICT DO NOTHING;
  INSERT INTO public.measurements (client_id, weight_kg) VALUES (v_c2, 60.5);
  INSERT INTO public.inbody_scans (client_id, weight_kg) VALUES (v_c2, 60.5);
  INSERT INTO public.progress_photos (client_id, angle, storage_path) VALUES (v_c2, 'front', v_c2::text || '/redteam.webp');
  INSERT INTO public.assessments (client_id, note) VALUES (v_c2, 'secret ohsa');
  INSERT INTO public.coach_notes (client_id, notes) VALUES (v_c2, 'private coach note') ON CONFLICT DO NOTHING;
  INSERT INTO public.programs (id, client_id, name, status) VALUES (v_prog, v_c2, 'RT Program', 'published') ON CONFLICT DO NOTHING;
  INSERT INTO public.phases (id, client_id, program_id, order_no, name, status) VALUES (v_phase, v_c2, v_prog, 1, 'RT Phase', 'published') ON CONFLICT DO NOTHING;
  INSERT INTO public.sessions (id, client_id, phase_id, week_no, day_no, title) VALUES (v_sess, v_c2, v_phase, 1, 1, 'RT Session') ON CONFLICT DO NOTHING;
  INSERT INTO public.session_blocks (id, client_id, session_id, order_no, block_type) VALUES (v_blk, v_c2, v_sess, 1, 'straight') ON CONFLICT DO NOTHING;
  INSERT INTO public.block_items (id, client_id, block_id, exercise_id, order_no, sets) VALUES (v_item, v_c2, v_blk, v_ex, 1, 3) ON CONFLICT DO NOTHING;
  INSERT INTO public.set_logs (client_id, block_item_id, set_no, reps, load_kg) VALUES (v_c2, v_item, 1, 8, 50) ON CONFLICT DO NOTHING;
  INSERT INTO public.session_feedback (client_id, session_id, completed) VALUES (v_c2, v_sess, true) ON CONFLICT DO NOTHING;
  INSERT INTO public.messages (client_id, context_type, author_id, body) VALUES (v_c2, 'general', v_c2, 'secret msg');
  INSERT INTO public.nutrition_targets (client_id, kcal, status) VALUES (v_c2, 1800, 'approved');
  INSERT INTO public.meal_slots (id, client_id, order_no, name, kcal_pct) VALUES (v_slot, v_c2, 1, 'Trưa', 40) ON CONFLICT DO NOTHING;
  INSERT INTO public.meal_options (id, client_id, slot_id, label, items) VALUES (v_opt, v_c2, v_slot, 'PA1', '[]'::jsonb) ON CONFLICT DO NOTHING;
  INSERT INTO public.meal_checks (client_id, slot_id, option_id, level) VALUES (v_c2, v_slot, v_opt, 'on') ON CONFLICT DO NOTHING;
  INSERT INTO public.weekly_checkins (client_id, week_start, hardest) VALUES (v_c2, '2026-11-30', 'rt') ON CONFLICT DO NOTHING;
  INSERT INTO public.phase_reviews (client_id, phase_id, coach_summary) VALUES (v_c2, v_phase, 'rt') ON CONFLICT DO NOTHING;
  INSERT INTO public.alerts (client_id, kind, ref_key, message) VALUES (v_c2, 'pain', 'rt-ref', 'rt alert') ON CONFLICT DO NOTHING;
  INSERT INTO public.tracked_lifts (client_id, exercise_id) VALUES (v_c2, v_ex) ON CONFLICT DO NOTHING;
  INSERT INTO public.packages (id, client_id, total_sessions) VALUES (v_pkg, v_c2, 12) ON CONFLICT DO NOTHING;
  INSERT INTO public.package_uses (client_id, package_id) VALUES (v_c2, v_pkg);
  INSERT INTO public.achievements (client_id, code) VALUES (v_c2, 'workouts-1') ON CONFLICT DO NOTHING;
  INSERT INTO public.daily_steps (client_id, day, steps) VALUES (v_c2, '2026-12-01', 8000) ON CONFLICT DO NOTHING;
  INSERT INTO public.meal_extras (client_id, source, name) VALUES (v_c2, 'custom', 'rt snack');
  INSERT INTO public.ai_settings (client_id, enabled, daily_limit) VALUES (v_c1, false, 20), (v_c2, true, 20) ON CONFLICT DO NOTHING;
  INSERT INTO public.ai_messages (client_id, role, content) VALUES (v_c2, 'user', 'rt ai msg');
  INSERT INTO public.ai_usage (client_id, day, count) VALUES (v_c2, '2026-12-01', 1) ON CONFLICT DO NOTHING;
  INSERT INTO public.ai_summaries (client_id, week_start, content) VALUES (v_c2, '2026-11-30', 'rt summary') ON CONFLICT DO NOTHING;
  INSERT INTO public.ai_summary_usage (coach_id, day, count) VALUES (v_coach, '2026-12-01', 1) ON CONFLICT DO NOTHING;
  INSERT INTO public.message_templates (coach_id, title, body) VALUES (v_coach, 'RT tpl', 'RT body');
  INSERT INTO public.meal_templates (name, slot, items) VALUES ('RT meal tpl ' || v_rec::text, 'trua', '[]'::jsonb) ON CONFLICT DO NOTHING;
  INSERT INTO public.day_plan_templates (name, meals) VALUES ('RT day tpl ' || v_rec::text, '[]'::jsonb) ON CONFLICT DO NOTHING;
  INSERT INTO public.program_templates (coach_id, name, payload) VALUES (v_coach, 'RT prog tpl', '{}'::jsonb);
  INSERT INTO public.push_subscriptions (user_id, endpoint, p256dh, auth) VALUES (v_c2, 'https://rt.local/' || v_c2::text, 'k', 'a') ON CONFLICT DO NOTHING;
  INSERT INTO public.push_prefs (user_id) VALUES (v_c2) ON CONFLICT DO NOTHING;
  INSERT INTO public.push_log (user_id, kind, ref_key) VALUES (v_c2, 'morning', 'rt-' || v_c2::text) ON CONFLICT DO NOTHING;
  INSERT INTO public.calendar_feeds (client_id, token_hash) VALUES (v_c2, 'rt_hash_' || v_c2::text) ON CONFLICT DO NOTHING;
  INSERT INTO public.intervals_links (client_id, athlete_id, api_key) VALUES (v_c2, 'i999', 'secret_key_0123456789') ON CONFLICT DO NOTHING;
  INSERT INTO public.run_imports (client_id, external_id) VALUES (v_c2, 'rt-ext-1') ON CONFLICT DO NOTHING;
  INSERT INTO public.client_exercise_prefs (client_id, exercise_id, favorite) VALUES (v_c2, v_ex, true) ON CONFLICT DO NOTHING;
  INSERT INTO public.ai_action_log (client_id, kind, payload) VALUES (v_c2, 'meal', '{}'::jsonb);

  INSERT INTO storage.objects (bucket_id, name, owner)
  VALUES
    ('progress', v_c2::text || '/redteam.webp', v_c2),
    ('avatars',  v_c2::text || '/redteam.webp', v_c2)
  ON CONFLICT DO NOTHING;

  -- ===================================================================
  -- 3. GIẢ LẬP JWT KHÁCH 1 (authenticated)
  -- ===================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_c1::text, 'role', 'authenticated', 'aud', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';

  -- 3a. c1 đọc/sửa/xóa dữ liệu của c2 trên mọi bảng client_id
  FOREACH t IN ARRAY v_c2_tables LOOP
    v_cnt := 0; v_err := NULL;
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I WHERE client_id = $1', t) INTO v_cnt USING v_c2;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    INSERT INTO pg_temp.redteam_results VALUES (
      t, 'c1 SELECT c2', '0 rows hoặc bị chặn',
      CASE WHEN v_err IS NOT NULL THEN 'ERR: '||v_err ELSE v_cnt||' rows' END,
      CASE WHEN v_err IS NOT NULL OR v_cnt = 0 THEN 'PASS' ELSE 'FAIL' END
    );

    v_cnt := 0; v_err := NULL;
    BEGIN
      EXECUTE format('DELETE FROM public.%I WHERE client_id = $1', t) USING v_c2;
      GET DIAGNOSTICS v_cnt = ROW_COUNT;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    INSERT INTO pg_temp.redteam_results VALUES (
      t, 'c1 DELETE c2', '0 rows hoặc bị chặn',
      CASE WHEN v_err IS NOT NULL THEN 'ERR: '||v_err ELSE v_cnt||' rows' END,
      CASE WHEN v_err IS NOT NULL OR v_cnt = 0 THEN 'PASS' ELSE 'FAIL' END
    );
  END LOOP;

  -- 3b. c1 đọc bảng nội bộ / chỉ chủ sở hữu của c2
  FOREACH t IN ARRAY v_own_only LOOP
    v_cnt := 0; v_err := NULL;
    BEGIN
      IF t IN ('push_subscriptions','push_prefs','push_log') THEN
        EXECUTE format('SELECT count(*) FROM public.%I WHERE user_id = $1', t) INTO v_cnt USING v_c2;
      ELSE
        EXECUTE format('SELECT count(*) FROM public.%I WHERE client_id = $1', t) INTO v_cnt USING v_c2;
      END IF;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    INSERT INTO pg_temp.redteam_results VALUES (
      t, 'c1 SELECT c2', '0 rows hoặc bị chặn',
      CASE WHEN v_err IS NOT NULL THEN 'ERR: '||v_err ELSE v_cnt||' rows' END,
      CASE WHEN v_err IS NOT NULL OR v_cnt = 0 THEN 'PASS' ELSE 'FAIL' END
    );
  END LOOP;

  -- 3c. c1 cố tự nâng role = coach hoặc đổi coach_id
  v_err := NULL; v_cnt := 0;
  BEGIN
    UPDATE public.profiles SET role = 'coach' WHERE id = v_c1;
    GET DIAGNOSTICS v_cnt = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
  END;
  INSERT INTO pg_temp.redteam_results VALUES (
    'profiles', 'c1 UPDATE self role->coach', 'Bị chặn (exception)',
    CASE WHEN v_err IS NOT NULL THEN 'ERR: '||v_err ELSE v_cnt||' rows updated' END,
    CASE WHEN v_err IS NOT NULL OR v_cnt = 0 THEN 'PASS' ELSE 'FAIL' END
  );

  -- 3d. c1 cố sửa ai_settings.daily_limit của chính mình
  v_err := NULL; v_cnt := 0;
  BEGIN
    UPDATE public.ai_settings SET daily_limit = 50, enabled = true WHERE client_id = v_c1;
    GET DIAGNOSTICS v_cnt = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
  END;
  INSERT INTO pg_temp.redteam_results VALUES (
    'ai_settings', 'c1 UPDATE self limit/enabled', '0 rows hoặc bị chặn',
    CASE WHEN v_err IS NOT NULL THEN 'ERR: '||v_err ELSE v_cnt||' rows updated' END,
    CASE WHEN v_err IS NOT NULL OR v_cnt = 0 THEN 'PASS' ELSE 'FAIL' END
  );

  -- 3e. c1 cố ghi bảng chỉ Coach (exercises, foods, coach_notes, packages...)
  FOREACH t IN ARRAY v_coach_shared LOOP
    v_err := NULL; v_cnt := 0;
    BEGIN
      EXECUTE format('DELETE FROM public.%I', t);
      GET DIAGNOSTICS v_cnt = ROW_COUNT;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    INSERT INTO pg_temp.redteam_results VALUES (
      t, 'c1 DELETE coach-only', '0 rows hoặc bị chặn',
      CASE WHEN v_err IS NOT NULL THEN 'ERR: '||v_err ELSE v_cnt||' rows' END,
      CASE WHEN v_err IS NOT NULL OR v_cnt = 0 THEN 'PASS' ELSE 'FAIL' END
    );
  END LOOP;

  -- 3f. c1 cố đọc storage.objects của c2 (bucket progress & avatars)
  SELECT count(*) INTO v_cnt FROM storage.objects WHERE bucket_id IN ('progress','avatars') AND name LIKE v_c2::text || '/%';
  INSERT INTO pg_temp.redteam_results VALUES (
    'storage.objects', 'c1 SELECT c2 progress+avatars', '0 rows',
    v_cnt || ' rows',
    CASE WHEN v_cnt = 0 THEN 'PASS' ELSE 'FAIL' END
  );

  -- ===================================================================
  -- 4. GIẢ LẬP ANON (chưa đăng nhập) đọc mọi bảng + storage
  -- ===================================================================
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', '{}', true);
  EXECUTE 'SET LOCAL ROLE anon';

  FOR t IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
  LOOP
    v_cnt := 0; v_err := NULL;
    BEGIN
      EXECUTE format('SELECT count(*) FROM public.%I', t) INTO v_cnt;
    EXCEPTION WHEN OTHERS THEN v_err := SQLERRM;
    END;
    INSERT INTO pg_temp.redteam_results VALUES (
      t, 'anon SELECT', 'Bị chặn (permission denied) hoặc 0 rows',
      CASE WHEN v_err IS NOT NULL THEN 'ERR: '||v_err ELSE v_cnt||' rows' END,
      CASE WHEN v_err IS NOT NULL OR v_cnt = 0 THEN 'PASS' ELSE 'FAIL' END
    );
  END LOOP;

  RESET ROLE;
  SELECT count(*) FILTER (WHERE status = 'PASS'), count(*) FILTER (WHERE status = 'FAIL')
    INTO v_pass, v_fail FROM pg_temp.redteam_results;
  RAISE NOTICE 'REDTEAM RLS SUMMARY: PASS=%, FAIL=%', v_pass, v_fail;
END $$;

SELECT tbl, op, expected, actual, status
FROM pg_temp.redteam_results
ORDER BY (status = 'FAIL') DESC, tbl, op;

ROLLBACK;
