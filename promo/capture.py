#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
promo/capture.py
Quay 12 cảnh video màn hình từ app DINOMET với dữ liệu DEMO trong fake_supabase.
Sử dụng Playwright viewport 390x844 (deviceScaleFactor: 3).
Xuất các clip vào promo/clips/
"""

import os, sys, time, json, datetime, subprocess
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))
CLIPS_DIR = os.path.join(HERE, 'clips')
os.makedirs(CLIPS_DIR, exist_ok=True)

FAKE_JS = os.path.join(ROOT, 'tests', 'coach', 'fake_supabase.js')
fake_content = open(FAKE_JS, encoding='utf-8').read()

PORT = '8792'
BASE_URL = f'http://127.0.0.1:{PORT}/coach/'

# Chuẩn bị dữ liệu demo đẹp, chỉn chu
T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())

IMG = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2210%22 height=%2210%22/%3E'

DEMO_DB = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01", "avatar_path": None},
        {"id": "a1", "role": "client", "full_name": "Alex Nguyen", "phone": "0901234567", "coach_id": "c1", "status": "active", "created_at": "2026-10-15", "avatar_path": None},
        {"id": "b1", "role": "client", "full_name": "Minh Tran", "phone": "0912345678", "coach_id": "c1", "status": "active", "created_at": "2026-10-20", "avatar_path": None}
    ],
    "health_intakes": [
        {"id": "h1", "client_id": "a1", "updated_at": "2026-11-20", "weight": 74.8, "initial_weight": 78.5, "sex": "male", "dob": "1997-04-12", "height_cm": 174, "goal": "fat_loss", "activity_factor": 1.4, "parq": {}, "lifestyle": {}, "diet": {}}
    ],
    "exercises": [
        {"id": "e_bench", "name_vi": "Đẩy ngực tạ đòn", "name_en": "Barbell Bench Press", "category": "strength", "primary_muscles": ["chest"], "equipment": ["barbell"], "tags": ["pattern:push_h"], "featured": True, "image_urls": [IMG, IMG]},
        {"id": "e_bench_db", "name_vi": "Đẩy ngực tạ đơn", "name_en": "Dumbbell Bench Press", "category": "strength", "primary_muscles": ["chest"], "equipment": ["dumbbell"], "tags": ["pattern:push_h"], "featured": True, "image_urls": [IMG, IMG]},
        {"id": "e_squat", "name_vi": "Squat tạ đòn sau lưng", "name_en": "Barbell Back Squat", "category": "strength", "primary_muscles": ["quadriceps"], "equipment": ["barbell"], "tags": ["pattern:squat"], "featured": True, "image_urls": [IMG, IMG]},
        {"id": "e_legpress", "name_vi": "Đạp đùi máy Leg Press", "name_en": "Leg Press", "category": "strength", "primary_muscles": ["quadriceps"], "equipment": ["machine"], "tags": ["pattern:squat"], "featured": False, "image_urls": [IMG, IMG]},
        {"id": "e_pullup", "name_vi": "Hít xà đơn", "name_en": "Pull-up", "category": "strength", "primary_muscles": ["lats"], "equipment": ["bodyweight"], "tags": ["pattern:pull_v"], "featured": True, "image_urls": [IMG, IMG]},
        {"id": "e_run", "name_vi": "Chạy bộ Zone 2", "name_en": "Zone 2 Running", "category": "running", "primary_muscles": ["quadriceps"], "equipment": ["none"], "tags": ["running"], "featured": True, "image_urls": [IMG, IMG]}
    ],
    "programs": [{"id": "pr1", "client_id": "a1", "name": "BFS Hybrid Rotation", "model": "linear", "status": "published", "start_date": MON.isoformat()}],
    "phases": [{"id": "ph1", "client_id": "a1", "program_id": "pr1", "order_no": 1, "name": "Hypertrophy & Base", "weeks": 4, "start_date": MON.isoformat(), "end_date": D(21), "status": "published"}],
    "sessions": [
        {"id": "s1", "client_id": "a1", "phase_id": "ph1", "week_no": 2, "day_no": 1, "scheduled_on": D(0), "title": "Upper Body & Conditioning", "session_type": "strength", "status": "in_progress", "completed_at": None},
        {"id": "s0", "client_id": "a1", "phase_id": "ph1", "week_no": 2, "day_no": 2, "scheduled_on": D(-2), "title": "Lower Body Strength", "session_type": "strength", "status": "completed", "completed_at": D(-2) + "T10:00:00Z"}
    ],
    "session_blocks": [
        {"id": "b1", "client_id": "a1", "session_id": "s1", "order_no": 1, "block_type": "straight", "rounds": None, "rest_sec": 90},
        {"id": "b2", "client_id": "a1", "session_id": "s1", "order_no": 2, "block_type": "straight", "rounds": None, "rest_sec": 90}
    ],
    "block_items": [
        {"id": "i1", "client_id": "a1", "block_id": "b1", "exercise_id": "e_bench", "order_no": 1, "sets": 3, "reps_min": 8, "reps_max": 8, "load_kg": 70, "rpe_target": 8, "rest_sec": 90},
        {"id": "i2", "client_id": "a1", "block_id": "b2", "exercise_id": "e_squat", "order_no": 1, "sets": 3, "reps_min": 6, "reps_max": 6, "load_kg": 95, "rpe_target": 8, "rest_sec": 120}
    ],
    "set_logs": [
        {"id": "l0_1", "client_id": "a1", "session_id": "s0", "block_item_id": "i0_1", "set_no": 1, "reps": 10, "load_kg": 100, "done": True, "logged_at": D(-2) + "T10:05:00"},
        {"id": "l0_2", "client_id": "a1", "session_id": "s0", "block_item_id": "i0_1", "set_no": 2, "reps": 10, "load_kg": 100, "done": True, "logged_at": D(-2) + "T10:10:00"}
    ],
    "session_feedback": [
        {"id": "fb0", "client_id": "a1", "session_id": "s0", "completed": True, "session_rpe": 8, "readiness": {"score": 85, "level": "green", "warmup_done": True}, "pain": []}
    ],
    "nutrition_targets": [
        {"id": "nt1", "client_id": "a1", "valid_from": D(-30), "kcal": 2150, "protein_g": 170, "carb_g": 220, "fat_g": 65, "formula": "mifflin", "status": "approved"}
    ],
    "meal_slots": [
        {"id": "sl1", "client_id": "a1", "order_no": 1, "name": "Sáng", "kcal_pct": 30},
        {"id": "sl2", "client_id": "a1", "order_no": 2, "name": "Trưa", "kcal_pct": 35},
        {"id": "sl3", "client_id": "a1", "order_no": 3, "name": "Tối", "kcal_pct": 25},
        {"id": "sl4", "client_id": "a1", "order_no": 4, "name": "Phụ", "kcal_pct": 10}
    ],
    "meal_options": [
        {"id": "mo1", "client_id": "a1", "slot_id": "sl1", "label": "Yến mạch trứng chuối", "kcal": 645, "protein_g": 48, "carb_g": 68, "fat_g": 20, "items": []},
        {"id": "mo2", "client_id": "a1", "slot_id": "sl2", "label": "Cơm ức gà áp chảo", "kcal": 750, "protein_g": 62, "carb_g": 80, "fat_g": 22, "items": []}
    ],
    "meal_checks": [
        {"id": "mc1", "client_id": "a1", "slot_id": "sl1", "check_date": D(0), "level": "on"},
        {"id": "mc2", "client_id": "a1", "slot_id": "sl2", "check_date": D(0), "level": "near"}
    ],
    "measurements": [
        {"id": "m1", "client_id": "a1", "measured_on": D(-45), "weight_kg": 78.5, "muscle_mass_kg": 32.5},
        {"id": "m2", "client_id": "a1", "measured_on": D(-30), "weight_kg": 77.2, "muscle_mass_kg": 32.8},
        {"id": "m3", "client_id": "a1", "measured_on": D(-15), "weight_kg": 76.0, "muscle_mass_kg": 33.1},
        {"id": "m4", "client_id": "a1", "measured_on": D(0), "weight_kg": 74.8, "muscle_mass_kg": 33.4}
    ],
    "tracked_lifts": [
        {"id": "tl1", "client_id": "a1", "exercise_id": "e_bench", "order_no": 1},
        {"id": "tl2", "client_id": "a1", "exercise_id": "e_squat", "order_no": 2}
    ],
    "achievements": [
        {"client_id": "a1", "code": "workout_1", "earned_at": D(-30), "value": 1},
        {"client_id": "a1", "code": "workout_10", "earned_at": D(-15), "value": 10},
        {"client_id": "a1", "code": "workout_25", "earned_at": D(-2), "value": 25},
        {"client_id": "a1", "code": "meal_3", "earned_at": D(-20), "value": 3},
        {"client_id": "a1", "code": "meal_7", "earned_at": D(-10), "value": 7},
        {"client_id": "a1", "code": "weight_loss_1", "earned_at": D(-35), "value": 1},
        {"client_id": "a1", "code": "weight_loss_3", "earned_at": D(-15), "value": 3},
        {"client_id": "a1", "code": "running_5", "earned_at": D(-25), "value": 5},
        {"client_id": "a1", "code": "running_21", "earned_at": D(-10), "value": 21},
        {"client_id": "a1", "code": "checkin_2", "earned_at": D(-20), "value": 2},
        {"client_id": "a1", "code": "steps_day_10k", "earned_at": D(-12), "value": 10000},
        {"client_id": "a1", "code": "steps_total_100k", "earned_at": D(-8), "value": 100000}
    ],
    "daily_steps": [
        {"id": "ds1", "client_id": "a1", "day": D(0), "steps": 8420, "created_at": D(0) + "T14:00:00Z"}
    ],
    "alerts": [
        {"id": "al1", "client_id": "a1", "kind": "readiness", "ref_key": "rd_s1", "message": "Alex Nguyen sẵn sàng tốt (85/100)", "created_at": D(0) + "T09:00:00Z"}
    ]
}

TAP_INDICATOR_JS = """
(() => {
    if (window._tapInjected) return;
    window._tapInjected = true;
    const style = document.createElement('style');
    style.innerHTML = `
        @keyframes promoTap {
            0% { transform: scale(0.4); opacity: 0.9; }
            50% { transform: scale(1.1); opacity: 0.6; }
            100% { transform: scale(1.5); opacity: 0; }
        }
        .promo-tap-dot {
            position: fixed;
            width: 44px;
            height: 44px;
            margin: -22px 0 0 -22px;
            border-radius: 50%;
            background: radial-gradient(circle, rgba(255, 46, 65, 0.7) 0%, rgba(255, 107, 0, 0.4) 60%, transparent 80%);
            border: 2.5px solid #ff2e41;
            box-shadow: 0 0 15px rgba(255, 46, 65, 0.8);
            pointer-events: none;
            z-index: 9999999;
            animation: promoTap 0.45s cubic-bezier(0.1, 0.8, 0.2, 1) forwards;
        }
    `;
    document.head.appendChild(style);
    window.addEventListener('pointerdown', (e) => {
        const dot = document.createElement('div');
        dot.className = 'promo-tap-dot';
        dot.style.left = e.clientX + 'px';
        dot.style.top = e.clientY + 'px';
        document.body.appendChild(dot);
        setTimeout(() => dot.remove(), 450);
    }, true);
})();
"""

def setup_page(ctx, auth_user='a1'):
    pg = ctx.new_page()
    pg.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_content))
    pg.goto(BASE_URL)
    pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", DEMO_DB)
    if auth_user:
        pg.evaluate("u => { sessionStorage.setItem('fake_tab_auth', JSON.stringify({user: {id: u}})); }", auth_user)
    pg.evaluate(TAP_INDICATOR_JS)
    return pg

def record_clip(browser, clip_name, action_fn, auth_user='a1', dark=True):
    out_mp4 = os.path.join(CLIPS_DIR, f"{clip_name}.mp4")
    if os.path.exists(out_mp4) and os.path.getsize(out_mp4) > 1000:
        print(f"  ⏭ Đã có sẵn: {clip_name}.mp4")
        return
    clip_temp_dir = os.path.join(CLIPS_DIR, f"temp_{clip_name}")
    os.makedirs(clip_temp_dir, exist_ok=True)
    
    ctx = browser.new_context(
        viewport={'width': 390, 'height': 844},
        device_scale_factor=3,
        record_video_dir=clip_temp_dir,
        record_video_size={'width': 390, 'height': 844}
    )
    
    pg = setup_page(ctx, auth_user)
    pg.on("console", lambda m: print(f"  [{clip_name}] {m.type}: {m.text}"))
    pg.on("pageerror", lambda e: print(f"  [{clip_name}] PAGE ERROR: {e}"))
    if not dark:
        pg.evaluate("() => { document.documentElement.setAttribute('data-theme', 'light'); localStorage.setItem('dcoach_theme_mode', 'light'); }")
    else:
        pg.evaluate("() => { document.documentElement.setAttribute('data-theme', 'dark'); localStorage.setItem('dcoach_theme_mode', 'dark'); }")
    
    pg.evaluate(TAP_INDICATOR_JS)
    action_fn(pg)
    
    # Close context to flush video
    pg.close()
    ctx.close()
    
    # Tìm file video webm vừa tạo
    files = [os.path.join(clip_temp_dir, f) for f in os.listdir(clip_temp_dir) if f.endswith(('.webm', '.mp4'))]
    if files:
        raw_video = files[0]
        out_mp4 = os.path.join(CLIPS_DIR, f"{clip_name}.mp4")
        # Chuyển đổi sang MP4 H.264
        subprocess.run([
            'ffmpeg', '-y', '-i', raw_video,
            '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
            '-r', '30', out_mp4
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        print(f"  ✓ Đã quay xong: {clip_name}.mp4")
    # Dọn dẹp temp
    for f in os.listdir(clip_temp_dir):
        try: os.remove(os.path.join(clip_temp_dir, f))
        except: pass
    try: os.rmdir(clip_temp_dir)
    except: pass

def main():
    print(f"Khởi động server tĩnh cục bộ tại port {PORT}...")
    srv = subprocess.Popen([
        sys.executable, '-m', 'http.server', PORT, '--bind', '127.0.0.1', '-d', ROOT
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.2)
    
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            print("Bắt đầu quay các phân cảnh demo cho clip quảng cáo DINOMET...\n")
            
            # Cảnh 1: Màn đăng nhập DINOMETRIC 3D (0-4s)
            def act_scene_01(pg):
                pg.goto(BASE_URL + '#/login')
                pg.wait_for_selector('#dinometricBg')
                pg.wait_for_timeout(3800)
            record_clip(browser, "01_login", act_scene_01, auth_user=None)

            # Cảnh 2: Màn Hôm nay (4-9s)
            def act_scene_02(pg):
                pg.goto(BASE_URL + '#/client')
                pg.wait_for_selector('h1')
                pg.wait_for_timeout(800)
                # Scroll nhẹ xuống để khoe banner buổi tập & thẻ chỉ số
                pg.mouse.wheel(0, 180)
                pg.wait_for_timeout(1000)
                pg.mouse.wheel(0, 120)
                pg.wait_for_timeout(1500)
            record_clip(browser, "02_home", act_scene_02, auth_user='a1')

            # Cảnh 3: Readiness check-in (9-16s)
            def act_scene_03(pg):
                pg.goto(BASE_URL + '#/client/session/s1')
                pg.wait_for_selector('#rdCard')
                pg.wait_for_timeout(600)
                # Chạm các điểm đánh giá
                pg.click('[data-score-row="sleep"] [data-val="4"]')
                pg.wait_for_timeout(350)
                pg.click('[data-score-row="soreness"] [data-val="1"]')
                pg.wait_for_timeout(350)
                pg.click('[data-score-row="stress"] [data-val="1"]')
                pg.wait_for_timeout(350)
                pg.click('[data-score-row="energy"] [data-val="5"]')
                pg.wait_for_timeout(600)
                pg.click('#rdDone')
                pg.wait_for_selector('#rdSummaryCard')
                pg.wait_for_timeout(2000)
            record_clip(browser, "03_readiness", act_scene_03, auth_user='a1')

            # Cảnh 4: Phiếu tập (16-25s)
            def act_scene_04(pg):
                pg.goto(BASE_URL + '#/client/session/s1')
                pg.wait_for_selector('[data-done]')
                pg.wait_for_timeout(600)
                # Scroll nhẹ xuống vùng bảng bài tập
                pg.mouse.wheel(0, 160)
                pg.wait_for_timeout(500)
                # Điền số 72.5 kg vào hiệp 1
                inp_kg = pg.query_selector('tr[data-set="1"] [data-k="load_kg"]')
                if inp_kg:
                    inp_kg.fill("72.5")
                    pg.wait_for_timeout(400)
                # Tick hoàn thành hiệp 1
                pg.click('tr[data-set="1"] [data-done]')
                pg.wait_for_timeout(800)
                # Đồng hồ nghỉ #restbar bật lên
                pg.wait_for_selector('#restbar')
                pg.wait_for_timeout(1400)
                # Bấm bỏ qua nghỉ
                pg.click('#rskip')
                pg.wait_for_timeout(600)
                # Tick hiệp 2
                pg.click('tr[data-set="2"] [data-done]')
                pg.wait_for_timeout(1400)
            record_clip(browser, "04_logging", act_scene_04, auth_user='a1')

            # Cảnh 5: Đổi bài trong 1 chạm (25-31s)
            def act_scene_05(pg):
                pg.goto(BASE_URL + '#/client/session/s1')
                pg.wait_for_selector('[data-swap]')
                pg.wait_for_timeout(600)
                # Bấm đổi bài
                pg.click('[data-swap] >> nth=0')
                pg.wait_for_selector('#swapSheet')
                pg.wait_for_timeout(1000)
                # Chọn lý do "Kẹt máy" (busy)
                pg.click('#swapReasonChips [data-reason="busy"]')
                pg.wait_for_timeout(800)
                # Chọn bài gợi ý
                pg.click('#swapExList [data-pick-ex] >> nth=0')
                pg.wait_for_timeout(2200)
            record_clip(browser, "05_swap", act_scene_05, auth_user='a1')

            # Cảnh 8: Tab Ăn (58-65s)
            def act_scene_08(pg):
                pg.goto(BASE_URL + '#/client/eat')
                pg.wait_for_selector('[data-slot]')
                pg.wait_for_timeout(800)
                # Check mức "Đúng" bữa 1
                pg.click('[data-slot] >> nth=0 >> [data-level="on"]')
                pg.wait_for_timeout(600)
                # Check mức "Gần đúng" bữa 2
                pg.click('[data-slot] >> nth=1 >> [data-level="near"]')
                pg.wait_for_timeout(800)
                # Scroll nhẹ ngắm thực đơn
                pg.mouse.wheel(0, 160)
                pg.wait_for_timeout(2000)
            record_clip(browser, "08_nutrition", act_scene_08, auth_user='a1')

            # Cảnh 9: Biểu đồ & Công cụ (65-72s)
            def act_scene_09(pg):
                pg.goto(BASE_URL + '#/client/dash')
                pg.wait_for_selector('#charts')
                pg.wait_for_timeout(1200)
                # Scroll xuống sơ đồ cơ giải phẫu
                pg.mouse.wheel(0, 320)
                pg.wait_for_timeout(1500)
                # Chuyển sang Công cụ
                pg.goto(BASE_URL + '#/tools')
                pg.wait_for_selector('#cardPace')
                pg.wait_for_timeout(800)
                # Scroll xuống WOD
                pg.mouse.wheel(0, 400)
                pg.wait_for_timeout(600)
                # Lăn xúc xắc WOD
                pg.click('#spinWod')
                pg.wait_for_timeout(2000)
            record_clip(browser, "09_dashboard_tools", act_scene_09, auth_user='a1')

            # Cảnh 10: Đổi Tối <-> Sáng & Avatar (72-76s)
            def act_scene_10(pg):
                pg.goto(BASE_URL + '#/client')
                pg.wait_for_selector('#btnAvatar')
                pg.wait_for_timeout(600)
                pg.click('#btnAvatar')
                pg.wait_for_selector('#accountSheet')
                pg.wait_for_timeout(700)
                # Chuyển Sáng
                pg.click('#themeModeSeg [data-theme-mode="light"]')
                pg.wait_for_timeout(1200)
                # Chuyển Tối lại
                pg.click('#themeModeSeg [data-theme-mode="dark"]')
                pg.wait_for_timeout(800)
                # Bấm đổi màu swatch
                pg.click('.swatch[data-hue="217"]')
                pg.wait_for_timeout(800)
                pg.click('.swatch[data-hue="355"]')
                pg.wait_for_timeout(800)
            record_clip(browser, "10_theme", act_scene_10, auth_user='a1')

            # Cảnh 11: Phía Coach (76-83s)
            def act_scene_11(pg):
                pg.goto(BASE_URL + '#/coach/inbox')
                pg.wait_for_selector('h1')
                pg.wait_for_timeout(1400)
                # Vào trang chủ coach danh sách khách
                pg.goto(BASE_URL + '#/coach')
                pg.wait_for_selector('#group')
                pg.wait_for_timeout(1200)
                # Vào chi tiết khách Alex Nguyen
                pg.click('#group li >> nth=0')
                pg.wait_for_selector('a[href*="/achievements"]')
                pg.wait_for_timeout(800)
                # Mở trang thành tựu của khách
                pg.click('a[href*="/achievements"]')
                pg.wait_for_selector('#userTierCard')
                pg.wait_for_timeout(2000)
            record_clip(browser, "11_coach", act_scene_11, auth_user='c1')

            # Cảnh 12: End card DINOMET (83-90s)
            def act_scene_12(pg):
                pg.goto(BASE_URL + '#/login')
                pg.wait_for_selector('#dinometricBg')
                pg.wait_for_timeout(4500)
            record_clip(browser, "12_endcard", act_scene_12, auth_user=None)

            browser.close()
            print("\n Hoàn thành toàn bộ việc ghi hình Playwright!")
    finally:
        srv.terminate()

if __name__ == '__main__':
    main()
