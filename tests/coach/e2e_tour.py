# DINO-035 fix — E2E toàn diện Guided Tour cụm điểm đánh số + Hồ sơ 1 dòng + Sheet lưới 2 cột
import argparse
import datetime
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

try:
    from PIL import Image, ImageDraw
except ImportError:
    Image = None

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '035fix_shots')
SHOT_036_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '036_shots')

PORT = '8793'
B = f'http://localhost:{PORT}/coach/'

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())

RICH_DB = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Minh Anh", "coach_id": "c1", "status": "active", "coach_mode": "online", "created_at": "2026-11-01"},
    ],
    "health_intakes": [{"id": "h1", "client_id": "a1", "updated_at": "2026-11-05", "goal": "fat_loss", "sex": "female", "dob": "1996-05-10", "height_cm": 162, "activity_factor": 1.375, "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": [
        {"id": "ex1", "name_vi": "Squat tạ đòn", "name_en": "Barbell Back Squat", "category": "strength", "tags": [], "featured": True, "primary_muscles": ["quads"], "equipment": ["barbell"], "image_urls": ["/coach/icons/logo-mark.png"], "cues": "Gối hướng mũi chân"},
        {"id": "ex2", "name_vi": "Đẩy ngực ghế phẳng", "name_en": "Barbell Bench Press", "category": "strength", "tags": [], "featured": True, "primary_muscles": ["chest"], "equipment": ["barbell"], "image_urls": ["/coach/icons/logo-mark.png"], "cues": "Giữ vai ổn định"},
    ],
    "programs": [{"id": "pr1", "client_id": "a1", "name": "Hybrid Base", "model": "linear", "status": "published", "start_date": MON.isoformat()}],
    "phases": [{"id": "ph1", "client_id": "a1", "program_id": "pr1", "order_no": 1, "name": "Giai đoạn 1", "weeks": 4, "start_date": MON.isoformat(), "end_date": D(28), "status": "published"}],
    "sessions": [
        {"id": "s1", "client_id": "a1", "phase_id": "ph1", "week_no": 1, "day_no": T.weekday() + 1, "scheduled_on": D(0), "title": "Full Body A", "session_type": "strength", "mode": "online"},
        {"id": "s_done", "client_id": "a1", "phase_id": "ph1", "week_no": 1, "day_no": 1, "scheduled_on": D(-2), "title": "Upper Power", "session_type": "strength", "mode": "online"},
    ],
    "session_blocks": [
        {"id": "b1", "client_id": "a1", "session_id": "s1", "order_no": 1, "block_type": "straight", "label": "A"},
        {"id": "b2", "client_id": "a1", "session_id": "s_done", "order_no": 1, "block_type": "straight", "label": "A"},
    ],
    "block_items": [
        {"id": "i1", "client_id": "a1", "block_id": "b1", "exercise_id": "ex1", "order_no": 1, "sets": 3, "reps_min": 8, "reps_max": 10, "load_kg": 60, "rest_sec": 90, "progression_rule": {"type": "linear", "step_kg": 2.5}},
        {"id": "i2", "client_id": "a1", "block_id": "b2", "exercise_id": "ex2", "order_no": 1, "sets": 3, "reps_min": 8, "reps_max": 10, "load_kg": 40, "rest_sec": 90, "progression_rule": {"type": "none"}},
    ],
    "set_logs": [
        {"id": "l1", "client_id": "a1", "block_item_id": "i2", "set_no": 1, "reps": 10, "load_kg": 40, "rpe": 8, "done": True, "logged_at": f"{D(-2)}T10:00:00Z"},
    ],
    "session_feedback": [
        {"id": "fb1", "session_id": "s_done", "client_id": "a1", "completed": True, "session_rpe": 8, "coach_reviewed": False, "created_at": f"{D(-2)}T11:00:00Z"},
    ],
    "measurements": [
        {"id": "m1", "client_id": "a1", "measured_on": D(-8), "weight_kg": 62.0},
        {"id": "m2", "client_id": "a1", "measured_on": D(-1), "weight_kg": 61.5},
    ],
    "nutrition_targets": [{"id": "nt1", "client_id": "a1", "kcal": 1900, "protein_g": 130, "carb_g": 200, "fat_g": 55, "status": "approved", "valid_from": D(-10)}],
    "meal_slots": [{"id": "ms1", "client_id": "a1", "name": "Bữa trưa", "kcal_share": 0.4, "order_no": 1}],
    "meal_options": [{"id": "mo1", "slot_id": "ms1", "label": "Cơm gà", "items": [{"food_id": "f1", "qty": 1}]}],
    "foods": [{"id": "f1", "name_vi": "Ức gà áp chảo", "serving": "150g", "kcal": 240, "protein_g": 45, "carb_g": 0, "fat_g": 5}],
    "meal_checks": [{"id": "mc1", "client_id": "a1", "check_date": D(0), "slot_id": "ms1", "option_id": "mo1", "level": "on"}],
    "weekly_checkins": [{"id": "wc1", "client_id": "a1", "week_start": (MON - datetime.timedelta(days=7)).isoformat(), "avg_weight_kg": 61.5, "sleep_score": 4, "stress_score": 2, "energy_score": 4, "coach_reply": "Tuần rồi rất ổn!"}],
    "messages": [{"id": "msg1", "client_id": "a1", "author_id": "c1", "context_type": "session", "context_id": "s1", "body": "Hôm nay khởi động kỹ gối nhé!"}],
    "ai_settings": [{"client_id": "a1", "enabled": True, "daily_limit": 10, "allow_meal_actions": True, "allow_session_actions": True}],
    "packages": [{"id": "pk1", "client_id": "a1", "name": "12 buổi PT", "total_sessions": 12, "start_date": MON.isoformat(), "end_date": D(60), "price_vnd": 3000000, "paid_vnd": 3000000}],
}

EMPTY_DB = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Coach Dino", "coach_id": None, "status": "active", "consent_at": "2026-10-01T00:00:00Z", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Khách Mới", "coach_id": "c1", "status": "active", "consent_at": "2026-11-20T00:00:00Z", "created_at": "2026-11-20"},
    ],
    "health_intakes": [{"id": "h1", "client_id": "a1", "updated_at": "2026-11-20", "goal": "health", "parq": {}, "lifestyle": {}, "diet": {}}],
}

# Trạng thái (b): đã có giáo án & thực đơn, nhưng CHƯA tập/ăn/check-in buổi nào
STATE_B_DB = {
    "profiles": EMPTY_DB["profiles"],
    "health_intakes": EMPTY_DB["health_intakes"],
    "exercises": RICH_DB["exercises"],
    "programs": RICH_DB["programs"],
    "phases": RICH_DB["phases"],
    "sessions": [RICH_DB["sessions"][0]],
    "session_blocks": [RICH_DB["session_blocks"][0]],
    "block_items": [RICH_DB["block_items"][0]] if "block_items" in RICH_DB else [],
    "nutrition_targets": RICH_DB["nutrition_targets"],
    "meal_slots": RICH_DB["meal_slots"],
    "meal_options": RICH_DB["meal_options"],
    "foods": RICH_DB["foods"],
    "ai_settings": RICH_DB["ai_settings"],
}

def check_tooltip_bounds(pg):
    return pg.evaluate("""() => {
        const card = document.getElementById('tourCard');
        if (!card || card.hidden) return { ok: false, reason: 'missing/hidden card' };
        const cr = card.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const inView = cr.left >= 0 && cr.top >= 0 && cr.right <= vw + 1 && cr.bottom <= vh + 1 && cr.width > 120;
        const rings = [...document.querySelectorAll('.tour-hole-ring')];
        const pins = [...document.querySelectorAll('.tour-pin')];
        const rows = [...document.querySelectorAll('.tour-point-row')];
        const rects = [...document.querySelectorAll('#tourMaskHoles rect')];
        const hasMask = rects.length === rings.length;
        return {
            ok: inView && hasMask,
            inView,
            hasMask,
            rings: rings.length,
            pins: pins.length,
            rows: rows.length,
            isSheet: card.classList.contains('tour-card--sheet'),
            badge: document.getElementById('tourStepBadge')?.textContent || '',
        };
    }""")

def stitch_overview(shot_paths, out_path):
    if not Image or not shot_paths:
        return
    imgs = [Image.open(p).convert('RGB') for p in shot_paths if os.path.exists(p)]
    if not imgs:
        return
    cols = 4
    w, h = 260, int(260 * imgs[0].height / imgs[0].width)
    rows = (len(imgs) + cols - 1) // cols
    pad = 12
    canvas = Image.new('RGB', (cols * w + (cols + 1) * pad, rows * h + (rows + 1) * pad), (16, 17, 22))
    draw = ImageDraw.Draw(canvas)
    for idx, im in enumerate(imgs):
        r, c = divmod(idx, cols)
        x = pad + c * (w + pad)
        y = pad + r * (h + pad)
        canvas.paste(im.resize((w, h), Image.Resampling.LANCZOS), (x, y))
        name = os.path.basename(shot_paths[idx])
        draw.rectangle([x, y, x + w, y + 20], fill=(0, 0, 0))
        draw.text((x + 6, y + 4), name, fill=(255, 190, 90))
    canvas.save(out_path, optimize=True)

def run_suite(engine_name, capture_shots=False):
    R = []
    errs = []
    shots = []

    def save_shot(pg, name):
        if not capture_shots:
            return
        os.makedirs(SHOT_DIR, exist_ok=True)
        p = os.path.join(SHOT_DIR, name)
        pg.screenshot(path=p)
        shots.append(p)

    def ok(name, cond):
        res = 'PASS' if cond else 'FAIL'
        R.append(f'{res} [{engine_name}] {name}')
        print(f'{res} [{engine_name}] {name}')

    with sync_playwright() as p:
        btype = p.webkit if engine_name == 'webkit' else p.chromium
        browser = btype.launch()
        fake = open(FAKE, encoding='utf-8').read()

        def new_ctx(width=390, height=844, light=False):
            ctx = browser.new_context(
                viewport={'width': width, 'height': height},
                is_mobile=(engine_name == 'webkit'),
                has_touch=(engine_name == 'webkit'),
            )
            ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
            ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
            if light:
                ctx.add_init_script("localStorage.setItem('dcoach_theme_mode', 'light');")
            return ctx

        # 1. Khách mới: cụm điểm đánh số + pulse khi chạm dòng + vuốt ngang + Xong
        ctx = new_ctx()
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.emulate_media(reduced_motion='reduce')
        pg.goto(B + '#/client')
        pg.evaluate("""d => {
            localStorage.clear();
            sessionStorage.clear();
            sessionStorage.setItem('dcoach_intro_shown', '1');
            localStorage.setItem('fakedb', JSON.stringify(d));
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } }));
        }""", RICH_DB)
        pg.reload()
        pg.wait_for_selector('#tourCard:not([hidden])', timeout=6000)

        step_bounds_ok = True
        cluster_pins_ok = False
        pulse_ok = False
        step_idx = 0
        while True:
            step_idx += 1
            pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
            pg.wait_for_timeout(140)
            b = check_tooltip_bounds(pg)
            if not b['ok']:
                step_bounds_ok = False
                print('  BOUND FAIL:', b)
            if b['rings'] >= 2 and b['pins'] == b['rings'] and b['rows'] == b['rings']:
                cluster_pins_ok = True
                if not pulse_ok:
                    pg.click('.tour-point-row[data-pin-idx="0"]')
                    pg.wait_for_timeout(120)
                    pulse_ok = pg.evaluate("""() => {
                        const r0 = document.querySelector('.tour-hole-ring[data-pin-idx="0"]');
                        const p0 = document.querySelector('.tour-pin[data-pin-idx="0"]');
                        const p1 = document.querySelector('.tour-pin[data-pin-idx="1"]');
                        return Boolean(r0?.classList.contains('is-active') && p0?.classList.contains('is-active') && p1?.classList.contains('is-dim'));
                    }""")
                    pg.click('.tour-point-row[data-pin-idx="0"]')
            save_shot(pg, f'client_app_{step_idx:02d}.png')
            if pg.locator('#tourNext').inner_text().strip() == 'Xong' or step_idx >= 10:
                break
            prev_step = pg.locator('#tourCard').get_attribute('data-step-id')
            if step_idx == 2:
                # Test vuốt trái đổi bước trên thẻ giải thích
                pg.evaluate("""() => {
                    const card = document.getElementById('tourCard');
                    const ts = new Event('touchstart', { bubbles: true });
                    Object.defineProperty(ts, 'touches', { value: [{ clientX: 280, clientY: 200 }] });
                    const te = new Event('touchend', { bubbles: true });
                    Object.defineProperty(te, 'changedTouches', { value: [{ clientX: 160, clientY: 202 }] });
                    card.dispatchEvent(ts);
                    card.dispatchEvent(te);
                }""")
            else:
                pg.click('#tourNext')
            pg.wait_for_function("p => !document.getElementById('tourCard') || document.getElementById('tourCard').getAttribute('data-step-id') !== p", arg=prev_step, timeout=4000)

        # Kiểm tra vuốt phải lùi bước
        prev_before_back = pg.locator('#tourCard').get_attribute('data-step-id')
        pg.evaluate("""() => {
            const card = document.getElementById('tourCard');
            const ts = new Event('touchstart', { bubbles: true });
            Object.defineProperty(ts, 'touches', { value: [{ clientX: 140, clientY: 200 }] });
            const te = new Event('touchend', { bubbles: true });
            Object.defineProperty(te, 'changedTouches', { value: [{ clientX: 260, clientY: 202 }] });
            card.dispatchEvent(ts);
            card.dispatchEvent(te);
        }""")
        pg.wait_for_function("p => document.getElementById('tourCard')?.getAttribute('data-step-id') !== p", arg=prev_before_back, timeout=4000)
        pg.click('#tourNext')
        pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
        pg.click('#tourNext')
        pg.wait_for_selector('#tourOverlay', state='detached')
        ok('1 client_app_tour cụm nhiều số (SVG mask) + pulse khi chạm + vuốt trái/phải đổi bước + <= 6 bước', step_idx <= 6 and step_bounds_ok and cluster_pins_ok and pulse_ok)

        # 2. Hồ sơ chỉ còn 1 dòng + mở Sheet 2 cột + bấm ô mở tour + tick đã xem + reset hints
        pg.goto(B + '#/client/profile')
        pg.wait_for_selector('#btnProfileHelp', timeout=5000)
        btn_h = pg.locator('#btnProfileHelp').bounding_box()['height']
        btn_txt = pg.inner_text('#btnProfileHelp')
        save_shot(pg, 'profile_1line.png')

        pg.click('#btnProfileHelp')
        pg.wait_for_selector('.tour-help-panel', timeout=4000)
        save_shot(pg, 'help_sheet_dark.png')
        tile_count = pg.locator('.tour-help-tile').count()
        first_tile_h = pg.locator('.tour-help-tile').first.bounding_box()['height']
        has_tick = pg.locator('[data-launch-tour="client_app_tour"] .tour-help-tile__tick').count() == 1
        replay_ok = pg.locator('#btnTourReplayAll').is_visible()

        # Mở 2 bước đầu của client_session + chụp ảnh
        pg.click('[data-launch-tour="client_session"]')
        pg.wait_for_selector('#tourCard:not([hidden])', timeout=6000)
        pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
        pg.wait_for_timeout(150)
        save_shot(pg, 'client_session_01.png')
        pg.click('#tourNext')
        pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
        pg.wait_for_timeout(150)
        save_shot(pg, 'client_session_02.png')
        while pg.locator('#tourNext').inner_text().strip() != 'Xong':
            pg.click('#tourNext')
            pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
        pg.click('#tourNext')
        pg.wait_for_selector('#tourOverlay', state='detached')

        pg.goto(B + '#/client/profile')
        pg.wait_for_selector('#btnProfileHelp', timeout=5000)
        updated_txt = pg.inner_text('#btnProfileHelp')
        pg.click('#btnProfileHelp')
        pg.wait_for_selector('.tour-help-panel', timeout=4000)
        ses_tick = pg.locator('[data-launch-tour="client_session"] .tour-help-tile__tick').count() == 1
        pg.click('#btnTourResetHints')
        pg.wait_for_timeout(80)
        pg.click('#btnTourReplayAll')
        pg.wait_for_selector('#tourCard:not([hidden])', timeout=5000)
        pg.click('#tourSkip')
        pg.wait_for_selector('#tourOverlay', state='detached')
        ok('2 Hồ sơ 1 dòng -> sheet lưới 2 cột >=64px -> mở session tour -> xong hiện tick + đếm tăng', btn_h < 64 and 'đã xem 1/11' in btn_txt and 'đã xem 2/11' in updated_txt and tile_count == 11 and first_tile_h >= 64 and has_tick and ses_tick and replay_ok)

        # 3. Skip giữa chừng -> reload không tự bật lại
        pg.evaluate("() => { localStorage.removeItem('dcoach_tour_done_client_app_tour'); localStorage.removeItem('dcoach_onboarded_v1'); }")
        pg.goto(B + '#/client')
        pg.wait_for_load_state('networkidle')
        pg.reload()
        pg.wait_for_selector('#tourCard:not([hidden])', timeout=6000)
        pg.click('#tourSkip')
        pg.wait_for_selector('#tourOverlay', state='detached')
        pg.reload()
        pg.wait_for_selector('#btnNewAdhoc', timeout=5000)
        pg.wait_for_timeout(200)
        ok('3 Bỏ qua tour -> tải lại không tự hiện lại', pg.locator('#tourOverlay').count() == 0)

        # 4. Khách cũ dcoach_onboarded_v1 + gợi ý màn + timer guard
        pg.evaluate("""d => {
            localStorage.clear();
            sessionStorage.clear();
            sessionStorage.setItem('dcoach_intro_shown', '1');
            localStorage.setItem('dcoach_onboarded_v1', '1');
            localStorage.setItem('dcoach_seen_version', 'v80');
            localStorage.setItem('fakedb', JSON.stringify(d));
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } }));
        }""", RICH_DB)
        pg.goto(B + '#/client')
        pg.wait_for_load_state('networkidle')
        pg.reload()
        pg.wait_for_selector('#tourLegacyCard', timeout=5000)
        pg.click('#btnLegacyTourLater')
        pg.wait_for_selector('#tourLegacyCard', state='detached')
        pg.goto(B + '#/client/eat')
        pg.wait_for_selector('.tour-hint-card[data-hint-screen="eat"]', timeout=5000)
        pg.click('[data-hint-dismiss]')
        pg.wait_for_selector('.tour-hint-card[data-hint-screen="eat"]', state='detached')
        ok('4 khách cũ thấy banner mới 1 lần & gợi ý theo màn Ăn ẩn khi bấm Không', True)

        # 5. Khách mới tinh (trạng thái a) chạy đủ >= 4 bước tour tổng quan & soi đúng empty state + biến thể emptyText
        pg.evaluate("""d => {
            localStorage.clear();
            sessionStorage.clear();
            sessionStorage.setItem('dcoach_intro_shown', '1');
            localStorage.setItem('fakedb', JSON.stringify(d));
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } }));
        }""", EMPTY_DB)
        pg.goto(B + '#/client')
        pg.wait_for_load_state('networkidle')
        pg.reload()
        pg.wait_for_selector('#tourCard:not([hidden])', timeout=6000)
        cnt_empty = 0
        saw_empty_copy = False
        saw_empty_eat_copy = False
        empty_bounds_ok = True
        while pg.locator('#tourNext').count() and cnt_empty < 8:
            pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
            pg.wait_for_timeout(120)
            step_id = pg.locator('#tourCard').get_attribute('data-step-id') or ''
            card_txt = pg.locator('#tourCard').inner_text()
            if 'Khi Coach giao lịch' in card_txt:
                saw_empty_copy = True
            if 'Chưa có bữa ăn' in card_txt:
                saw_empty_eat_copy = True
            b_e = check_tooltip_bounds(pg)
            if not b_e['ok']:
                empty_bounds_ok = False
            if capture_shots and step_id in ('home-top', 'home-bottom'):
                os.makedirs(SHOT_036_DIR, exist_ok=True)
                pg.screenshot(path=os.path.join(SHOT_036_DIR, f'tour_empty_{step_id}.png'))
            txt = pg.locator('#tourNext').inner_text().strip()
            pg.click('#tourNext')
            pg.wait_for_timeout(120)
            cnt_empty += 1
            if txt == 'Xong':
                break
        pg.wait_for_selector('#tourOverlay', state='detached')
        ok('5 Khách mới tinh (trạng thái a) chạy >= 4 bước, soi empty state & hiện đúng emptyText',
           cnt_empty >= 4 and saw_empty_copy and saw_empty_eat_copy and empty_bounds_ok)

        # 6. Coach tour 3 bước & Coach Tài khoản -> Hướng dẫn sử dụng
        pg.evaluate("""d => {
            localStorage.clear();
            sessionStorage.clear();
            sessionStorage.setItem('dcoach_intro_shown', '1');
            localStorage.setItem('fakedb', JSON.stringify(d));
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'c1' } }));
        }""", RICH_DB)
        pg.goto(B + '#/coach')
        pg.reload()
        pg.wait_for_selector('#tourCard:not([hidden])', timeout=6000)
        while pg.locator('#tourNext').inner_text().strip() != 'Xong':
            pg.click('#tourNext')
            pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
        pg.click('#tourNext')
        pg.wait_for_selector('#tourOverlay', state='detached')
        pg.click('#btnAvatar')
        pg.wait_for_selector('#actCoachHelp', timeout=4000)
        pg.click('#actCoachHelp')
        pg.wait_for_selector('.tour-help-panel', timeout=4000)
        coach_tiles = pg.locator('.tour-help-tile').count()
        pg.click('#btnHelpOverlayClose')
        ok('6 Coach chạy coach_app_tour & menu Tài khoản mở sheet 3 chủ đề Coach', coach_tiles == 3)

        # 7. Chế độ Sáng (Light) trên 390x844 + chụp step 2 & help_sheet_light + Landscape 844x390
        ctx_light = new_ctx(width=390, height=844, light=True)
        pg_l = ctx_light.new_page()
        pg_l.on('pageerror', lambda e: errs.append(str(e)))
        pg_l.emulate_media(reduced_motion='reduce')
        pg_l.goto(B + '#/login')
        pg_l.wait_for_timeout(200)
        pg_l.evaluate("""d => {
            document.getElementById('introSplash')?.remove();
            localStorage.clear();
            localStorage.setItem('dcoach_theme_mode', 'light');
            sessionStorage.clear();
            sessionStorage.setItem('dcoach_intro_shown', '1');
            localStorage.setItem('fakedb', JSON.stringify(d));
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } }));
            location.hash = '#/client';
        }""", RICH_DB)
        pg_l.reload()
        pg_l.wait_for_selector('#tourCard:not([hidden])', timeout=6000)
        pg_l.click('#tourNext')
        pg_l.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
        pg_l.wait_for_timeout(150)
        lb = check_tooltip_bounds(pg_l)
        save_shot(pg_l, 'client_app_light_02.png')
        pg_l.click('#tourSkip')
        pg_l.wait_for_selector('#tourOverlay', state='detached')
        pg_l.goto(B + '#/client/profile')
        pg_l.wait_for_selector('#btnProfileHelp', timeout=5000)
        pg_l.click('#btnProfileHelp')
        pg_l.wait_for_selector('.tour-help-panel', timeout=4000)
        save_shot(pg_l, 'help_sheet_light.png')
        pg_l.set_viewport_size({'width': 844, 'height': 390})
        pg_l.wait_for_timeout(120)
        pg_l.click('#btnTourReplayAll')
        pg_l.wait_for_selector('#tourCard:not([hidden])', timeout=5000)
        pg_l.click('#tourNext')
        pg_l.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
        land_b = check_tooltip_bounds(pg_l)
        ctx_light.close()
        ok('7 Light mode + sheet Sáng + Landscape 844x390 hiển thị chuẩn', lb['ok'] and land_b['ok'])

        ok('8 không lỗi JS', not errs)
        if errs:
            print(f'[{engine_name}] JS_ERRS:', errs[:5])

        # 9. DINO-038: Kiểm mọi bước của 14 tour (11 khách + 3 coach) ở 360/375/390 x Neon/Pixel không che bất kỳ lỗ sáng nào + luôn trọn màn hình
        overlap_viols = []
        steps_audited = 0
        collapse_tested = False
        audit_db = dict(RICH_DB)
        audit_db['set_logs'] = list(RICH_DB['set_logs']) + [
            {'id': 'l2', 'client_id': 'a1', 'block_item_id': 'i2', 'set_no': 2, 'reps': 10, 'load_kg': 60, 'rpe': 8, 'done': True, 'logged_at': f"{(T - datetime.timedelta(days=T.weekday() + 7)).isoformat()}T10:00:00Z"},
        ]
        overlap_js = """() => {
          document.getElementById('achievementCelebrationModal')?.close?.();
          const card = document.getElementById('tourCard');
          if (!card || card.hidden) return { ok: false, reason: 'no_card' };
          const cr = card.getBoundingClientRect();
          const vw = window.innerWidth, vh = window.innerHeight;
          const outOfView = cr.left < -1 || cr.top < -1 || cr.right > vw + 1 || cr.bottom > vh + 1;
          const overlaps = [];
          for (const r of document.querySelectorAll('.tour-hole-ring')) {
            const hr = r.getBoundingClientRect();
            if (hr.width <= 0 || hr.height <= 0) continue;
            const ix = Math.min(cr.right, hr.right) - Math.max(cr.left, hr.left);
            const iy = Math.min(cr.bottom, hr.bottom) - Math.max(cr.top, hr.top);
            if (ix > 0 && iy > 0) overlaps.push({ pin: r.dataset.pinIdx, ix: Math.round(ix), iy: Math.round(iy) });
          }
          return { ok: !outOfView && overlaps.length === 0, outOfView, overlaps, stepId: card.dataset.stepId };
        }"""
        for vw, vh in [(360, 640), (375, 812), (390, 844)]:
            for sk in ('neon', 'pixel'):
                print(f'  [{engine_name}] Check9 {vw}x{vh}/{sk}...', flush=True)
                ctx_a = new_ctx(width=vw, height=vh)
                pg_a = ctx_a.new_page()
                pg_a.on('pageerror', lambda e: errs.append(str(e)))
                pg_a.emulate_media(reduced_motion='reduce')
                for role_a, uid_a, tour_ids in [
                    ('client', 'a1', ['client_app_tour', 'client_session', 'client_plan', 'client_eat', 'client_ai', 'client_progress', 'client_checkin', 'client_watch', 'client_share', 'client_library', 'client_settings']),
                    ('coach', 'c1', ['coach_app_tour', 'coach_client_manage', 'coach_library_food']),
                ]:
                    pg_a.goto(B + '#/login')
                    pg_a.evaluate("([d,u,sk])=>{document.getElementById('introSplash')?.remove();localStorage.clear();localStorage.setItem('fakedb',JSON.stringify(d));localStorage.setItem('dcoach_skin',sk);localStorage.setItem('dcoach_onboarded_v1','1');localStorage.setItem('dcoach_seen_version','v80');sessionStorage.setItem('dcoach_intro_shown','1');sessionStorage.setItem('dcoach_ach_checked_at',String(Date.now()));sessionStorage.setItem('fake_tab_auth',JSON.stringify({user:{id:u}}));}", [audit_db, uid_a, sk])
                    pg_a.goto(B + ('#/coach' if role_a == 'coach' else '#/client'))
                    pg_a.wait_for_selector('main', timeout=5000)
                    for tid in tour_ids:
                        pg_a.evaluate("async t=>{await import('/coach/js/lib/tourSteps.js');const {startTour}=await import('/coach/js/lib/tour.js');startTour(t,{noPersist:true});}", tid)
                        pg_a.wait_for_function("() => { const c = document.getElementById('tourCard'); return c && !c.hidden && !document.getElementById('tourNext')?.disabled; }", timeout=6000)
                        for _ in range(15):
                            pg_a.wait_for_function("() => !document.getElementById('tourOverlay') || (document.getElementById('tourNext') && !document.getElementById('tourNext').disabled)", timeout=5000)
                            if not pg_a.evaluate("() => Boolean(document.getElementById('tourOverlay'))"):
                                break
                            pg_a.wait_for_timeout(80)
                            res = pg_a.evaluate(overlap_js)
                            steps_audited += 1
                            if not res.get('ok'):
                                overlap_viols.append((f'{vw}x{vh}/{sk}', tid, res.get('stepId'), res.get('overlaps'), res.get('outOfView')))
                            if not collapse_tested and pg_a.locator('#tourCollapseBtn').is_visible():
                                before_col = pg_a.locator('#tourCard').evaluate("c => c.classList.contains('is-collapsed')")
                                pg_a.click('#tourCollapseBtn', timeout=4000)
                                pg_a.wait_for_timeout(60)
                                after_col = pg_a.locator('#tourCard').evaluate("c => c.classList.contains('is-collapsed')")
                                if before_col != after_col:
                                    collapse_tested = True
                                pg_a.click('#tourCollapseBtn', timeout=4000)
                                pg_a.wait_for_timeout(60)
                            txt = pg_a.locator('#tourNext').inner_text().strip()
                            pg_a.click('#tourNext', timeout=4000)
                            pg_a.wait_for_timeout(60)
                            if txt == 'Xong':
                                break
                        pg_a.wait_for_selector('#tourOverlay', state='detached', timeout=4000)
                ctx_a.close()
        ok(f'9 Toàn bộ {steps_audited} bước/14 tour ở 360/375/390 × Neon/Pixel không che vùng soi & trọn màn (vi phạm={len(overlap_viols)}, thu gọn={collapse_tested})',
           steps_audited >= 250 and len(overlap_viols) == 0 and collapse_tested and not errs)

        # 10. DINO-036 §7: Mọi tour khách ở trạng thái (a) trống hoàn toàn & (b) có giáo án chưa tập + chụp tour_empty_*.png
        three_state_viols = []
        three_state_steps = 0
        must_hole_tours = {'client_plan', 'client_eat', 'client_ai', 'client_progress', 'client_checkin', 'client_library', 'client_settings'}
        state_b = dict(STATE_B_DB)
        if not state_b['block_items'] and 'sessions' in RICH_DB:
            state_b['block_items'] = [{"id": "i1", "client_id": "a1", "block_id": "b1", "exercise_id": "ex1", "order_no": 1, "sets": 3, "reps": "8", "load_kg": 40, "rest_s": 90}]

        ctx_s = new_ctx(width=390, height=844)
        pg_s = ctx_s.new_page()
        pg_s.on('pageerror', lambda e: errs.append(str(e)))
        pg_s.emulate_media(reduced_motion='reduce')
        for state_label, db_payload in [('a_empty', EMPTY_DB), ('b_no_logs', state_b)]:
            pg_s.goto(B + '#/login')
            pg_s.wait_for_selector('#f, main', timeout=5000)
            pg_s.evaluate("([d])=>{document.getElementById('introSplash')?.remove();localStorage.clear();localStorage.setItem('fakedb',JSON.stringify(d));localStorage.setItem('dcoach_onboarded_v1','1');localStorage.setItem('dcoach_seen_version','v80');sessionStorage.setItem('dcoach_intro_shown','1');sessionStorage.setItem('dcoach_ach_checked_at',String(Date.now()));sessionStorage.setItem('fake_tab_auth',JSON.stringify({user:{id:'a1'}}));}", [db_payload])
            # Kiểm tra gợi ý màn Ăn mang nhãn empty ở trạng thái (a)
            if state_label == 'a_empty':
                pg_s.goto(B + '#/client/eat')
                pg_s.wait_for_selector('.tour-hint-card[data-hint-screen="eat"][data-hint-empty="1"]', timeout=5000)
                pg_s.evaluate("() => localStorage.removeItem('dcoach_tour_seen_screen_eat')")

            pg_s.goto(B + '#/client')
            pg_s.wait_for_selector('main', timeout=5000)
            for tid in ['client_app_tour', 'client_session', 'client_plan', 'client_eat', 'client_ai', 'client_progress', 'client_checkin', 'client_watch', 'client_share', 'client_library', 'client_settings']:
                pg_s.evaluate("async t=>{await import('/coach/js/lib/tourSteps.js');const {startTour}=await import('/coach/js/lib/tour.js');startTour(t,{noPersist:true});}", tid)
                pg_s.wait_for_function("() => { const c = document.getElementById('tourCard'); return c && !c.hidden && !document.getElementById('tourNext')?.disabled; }", timeout=8000)
                tour_holes = 0
                for _ in range(15):
                    pg_s.wait_for_function("() => !document.getElementById('tourOverlay') || (document.getElementById('tourNext') && !document.getElementById('tourNext').disabled)", timeout=5000)
                    if not pg_s.evaluate("() => Boolean(document.getElementById('tourOverlay'))"):
                        break
                    pg_s.wait_for_timeout(90)
                    res = pg_s.evaluate(overlap_js)
                    holes_cnt = pg_s.locator('.tour-hole-ring').count()
                    tour_holes += holes_cnt
                    three_state_steps += 1
                    if not res.get('ok'):
                        three_state_viols.append((state_label, tid, res.get('stepId'), res.get('overlaps'), res.get('outOfView')))
                    if capture_shots and state_label == 'a_empty':
                        sid = res.get('stepId') or ''
                        if (tid == 'client_plan' and sid == 'plan-overview') or (tid == 'client_eat' and sid == 'eat-macros') or (tid == 'client_progress' and sid == 'prog-ach'):
                            os.makedirs(SHOT_036_DIR, exist_ok=True)
                            shot_map = {'plan-overview': 'tour_empty_plan.png', 'eat-macros': 'tour_empty_eat.png', 'prog-ach': 'tour_empty_ach.png'}
                            pg_s.screenshot(path=os.path.join(SHOT_036_DIR, shot_map[sid]))
                    txt = pg_s.locator('#tourNext').inner_text().strip()
                    pg_s.click('#tourNext', timeout=4000)
                    pg_s.wait_for_timeout(60)
                    if txt == 'Xong':
                        break
                pg_s.wait_for_selector('#tourOverlay', state='detached', timeout=4000)
                if tid in must_hole_tours and tour_holes == 0:
                    three_state_viols.append((state_label, tid, 'zero_holes', [], False))
        ctx_s.close()
        ok(f'10 Mọi tour khách ở trạng thái (a) trống & (b) chưa tập đều soi đúng vùng ({three_state_steps} bước, vi phạm={len(three_state_viols)})',
           three_state_steps >= 55 and len(three_state_viols) == 0 and not errs)
        if three_state_viols:
            print(f'[{engine_name}] 3STATE_VIOLS:', three_state_viols)

        ctx.close()
        browser.close()

    if capture_shots and shots:
        stitch_overview(shots, os.path.join(SHOT_DIR, 'overview.png'))

    return R

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', default='chromium', choices=['chromium', 'webkit', 'all'])
    args = parser.parse_args()

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT, '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    all_res = []
    try:
        engines = ['chromium', 'webkit'] if args.browser == 'all' else [args.browser]
        for idx, eng in enumerate(engines):
            all_res.extend(run_suite(eng, capture_shots=(idx == 0)))
    finally:
        srv.terminate()

    print('\n' + '\n'.join(all_res))
    passed = sum(r.startswith('PASS') for r in all_res)
    print(f'{passed}/{len(all_res)} PASS')
    if passed != len(all_res):
        sys.exit(1)

if __name__ == '__main__':
    main()
