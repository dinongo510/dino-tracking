# DINO-035 — E2E toàn diện cho Guided Tour (Chromium + WebKit iPhone 13) + chụp ảnh bước
import argparse
import datetime
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

try:
    from PIL import Image, ImageDraw
except ImportError:
    Image = None

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '035_shots')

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
        {"id": "c1", "role": "coach", "full_name": "Coach Dino", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Khách Mới", "coach_id": "c1", "status": "active", "created_at": "2026-11-20"},
    ],
    "health_intakes": [{"id": "h1", "client_id": "a1", "updated_at": "2026-11-20", "goal": "health", "parq": {}, "lifestyle": {}, "diet": {}}],
}

def check_tooltip_bounds(pg):
    return pg.evaluate("""() => {
        const card = document.getElementById('tourCard');
        const hole = document.getElementById('tourSpotlight');
        if (!card) return { ok: false, reason: 'missing card' };
        const cr = card.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const inView = cr.left >= 0 && cr.top >= 0 && cr.right <= vw + 1 && cr.bottom <= vh + 1 && cr.width > 100;
        let overlaps = false;
        if (hole && !hole.hidden) {
            const hr = hole.getBoundingClientRect();
            const hOverlap = !(cr.right <= hr.left + 2 || cr.left >= hr.right - 2);
            const vOverlap = !(cr.bottom <= hr.top + 2 || cr.top >= hr.bottom - 2);
            // Chỉ coi là lỗi đè khi vùng mục tiêu nhỏ hơn 65% chiều cao màn hình
            if (hr.height < vh * 0.65 && hOverlap && vOverlap) overlaps = true;
        }
        return {
            ok: inView && !overlaps,
            inView,
            overlaps,
            badge: document.getElementById('tourStepBadge')?.textContent || '',
            title: document.getElementById('tourTitle')?.textContent || '',
        };
    }""")

def stitch_overview(shot_paths, out_path):
    if not Image or not shot_paths:
        return
    imgs = [Image.open(p).convert('RGB') for p in shot_paths if os.path.exists(p)]
    if not imgs:
        return
    cols = 4
    w, h = 270, int(270 * imgs[0].height / imgs[0].width)
    rows = (len(imgs) + cols - 1) // cols
    pad = 12
    canvas = Image.new('RGB', (cols * w + (cols + 1) * pad, rows * h + (rows + 1) * pad), (16, 17, 22))
    draw = ImageDraw.Draw(canvas)
    for idx, im in enumerate(imgs):
        r, c = divmod(idx, cols)
        x = pad + c * (w + pad)
        y = pad + r * (h + pad)
        resized = im.resize((w, h), Image.Resampling.LANCZOS)
        canvas.paste(resized, (x, y))
        name = os.path.basename(shot_paths[idx])
        draw.rectangle([x, y, x + w, y + 22], fill=(0, 0, 0))
        draw.text((x + 8, y + 4), name, fill=(255, 190, 90))
    canvas.save(out_path, optimize=True)

def run_suite(engine_name, capture_shots=False):
    R = []
    errs = []
    shots = []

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

        # 1. Khách mới: auto tour đủ bước từ đầu tới Xong + chụp ảnh từng bước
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
        step_idx = 0
        while True:
            step_idx += 1
            pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
            pg.wait_for_timeout(140)
            b = check_tooltip_bounds(pg)
            if not b['ok']:
                step_bounds_ok = False
                print('  BOUND FAIL:', b)
            if capture_shots:
                os.makedirs(SHOT_DIR, exist_ok=True)
                sp = os.path.join(SHOT_DIR, f'client_app_{step_idx:02d}.png')
                pg.screenshot(path=sp)
                shots.append(sp)
            if pg.locator('#tourNext').inner_text().strip() == 'Xong' or step_idx >= 25:
                break
            prev_step = pg.locator('#tourCard').get_attribute('data-step-id')
            pg.click('#tourNext')
            pg.wait_for_function("p => !document.getElementById('tourCard') || document.getElementById('tourCard').getAttribute('data-step-id') !== p", arg=prev_step, timeout=4000)

        pg.click('#tourNext')
        pg.wait_for_selector('#tourOverlay', state='detached')
        ok('1 khách mới auto-run client_app_tour đủ bước tới Xong, tooltip gọn trong màn hình', step_idx >= 10 and step_bounds_ok)

        # 2. Skip giữa chừng -> reload không tự bật lại
        pg.evaluate("() => { localStorage.removeItem('dcoach_tour_done_client_app_tour'); localStorage.removeItem('dcoach_onboarded_v1'); }")
        pg.reload()
        pg.wait_for_selector('#tourOverlay', timeout=6000)
        pg.click('#tourNext')
        pg.wait_for_timeout(120)
        pg.click('#tourSkip')
        pg.wait_for_selector('#tourOverlay', state='detached')
        pg.reload()
        pg.wait_for_selector('#btnNewAdhoc', timeout=5000)
        pg.wait_for_timeout(300)
        ok('2 bấm Bỏ qua giữa chừng -> tải lại không tự chạy lại', pg.locator('#tourOverlay').count() == 0)

        # 3. Hồ sơ -> Hướng dẫn sử dụng mở từng tour (app, session, eat, ai, share)
        pg.goto(B + '#/client/profile')
        pg.wait_for_selector('[data-tour="profile-help"]', timeout=5000)
        help_txt = pg.inner_text('[data-tour="profile-help"]')
        ok('3 Hồ sơ có Hướng dẫn sử dụng và huy hiệu Đã xem', 'Hướng dẫn sử dụng' in help_txt and 'Đã xem' in help_txt)

        launches_ok = True
        for tid in ['client_session', 'client_eat', 'client_ai', 'client_share']:
            pg.goto(B + '#/client/profile')
            pg.wait_for_selector(f'[data-launch-tour="{tid}"]', timeout=5000)
            pg.click(f'[data-launch-tour="{tid}"]')
            pg.wait_for_selector('#tourCard:not([hidden])', timeout=6000)
            pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
            pg.wait_for_timeout(140)
            b = check_tooltip_bounds(pg)
            if not b['ok']:
                launches_ok = False
                print('  LAUNCH FAIL:', tid, b)
            pg.click('#tourSkip')
            pg.wait_for_selector('#tourOverlay', state='detached')
        ok('4 mở được từng tour (buổi tập, ăn, AI, chia sẻ) từ Hồ sơ', launches_ok)

        # 5. Gợi ý theo màn (Ăn hiện 1 lần, bấm Không ẩn; Buổi tập có đồng hồ nghỉ -> KHÔNG hiện)
        pg.evaluate("() => { localStorage.removeItem('dcoach_tour_done_client_eat'); localStorage.removeItem('dcoach_tour_seen_screen_eat'); }")
        pg.goto(B + '#/client/eat')
        pg.wait_for_selector('.tour-hint-card[data-hint-screen="eat"]', timeout=5000)
        pg.click('[data-hint-dismiss]')
        pg.wait_for_selector('.tour-hint-card[data-hint-screen="eat"]', state='detached')
        pg.reload()
        pg.wait_for_selector('#ev', timeout=5000)
        pg.wait_for_timeout(200)
        eat_hint_stay_hidden = pg.locator('.tour-hint-card[data-hint-screen="eat"]').count() == 0

        pg.evaluate("() => { localStorage.removeItem('dcoach_tour_done_client_session'); localStorage.removeItem('dcoach_tour_seen_screen_session'); }")
        pg.goto(B + '#/client/session/s1')
        pg.wait_for_selector('[data-tour="log-set-done"]', timeout=5000)
        # Xóa hint vừa vẽ (lần đầu) để thử tình huống đồng hồ đang chạy trước khi vào màn
        pg.evaluate("""() => {
            document.querySelectorAll('.tour-hint-card').forEach(x => x.remove());
            localStorage.removeItem('dcoach_tour_seen_screen_session');
            const rb = document.createElement('div');
            rb.id = 'restbar';
            rb.className = 'restbar';
            document.body.appendChild(rb);
        }""")
        # Kích hoạt click xong hiệp tạo restbar thật rồi load lại check hasRunningTimer guard via direct module
        timer_blocked = pg.evaluate("""async () => {
            const { maybeRenderScreenHint } = await import('/coach/js/lib/tour.js');
            return maybeRenderScreenHint(document.getElementById('log'), { screen: 'session', tourId: 'client_session' });
        }""")
        pg.evaluate("() => document.getElementById('restbar')?.remove()")
        ok('5 gợi ý theo màn hiện 1 lần trên Ăn & không chen vào khi đồng hồ đang chạy', eat_hint_stay_hidden and timer_blocked is False)

        # 6. Khách cũ dcoach_onboarded_v1 -> không tự tour, thấy thẻ "Có hướng dẫn sử dụng mới" 1 lần
        pg.evaluate("""d => {
            localStorage.clear();
            sessionStorage.clear();
            sessionStorage.setItem('dcoach_intro_shown', '1');
            localStorage.setItem('dcoach_onboarded_v1', '1');
            localStorage.setItem('fakedb', JSON.stringify(d));
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } }));
        }""", RICH_DB)
        pg.goto(B + '#/client')
        pg.reload()
        pg.wait_for_selector('#tourLegacyCard', timeout=5000)
        legacy_no_modal = pg.locator('#tourOverlay').count() == 0
        pg.click('#btnLegacyTourLater')
        pg.wait_for_selector('#tourLegacyCard', state='detached')
        pg.reload()
        pg.wait_for_selector('#btnNewAdhoc', timeout=5000)
        pg.wait_for_timeout(200)
        legacy_dismissed = pg.locator('#tourLegacyCard').count() == 0
        ok('6 khách cũ dcoach_onboarded_v1 không bị pop tour tự động & thấy thẻ hướng dẫn mới 1 lần', legacy_no_modal and legacy_dismissed)

        # 7. Khách chưa có dữ liệu (0 buổi, 0 bữa, 0 AI) chạy tour KHÔNG crash
        pg.evaluate("""d => {
            localStorage.clear();
            sessionStorage.clear();
            sessionStorage.setItem('dcoach_intro_shown', '1');
            localStorage.setItem('fakedb', JSON.stringify(d));
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } }));
        }""", EMPTY_DB)
        pg.goto(B + '#/client')
        pg.reload()
        pg.wait_for_selector('#tourCard:not([hidden])', timeout=6000)
        empty_steps = 0
        while pg.locator('#tourNext').count() and empty_steps < 16:
            pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
            txt = pg.locator('#tourNext').inner_text().strip()
            pg.click('#tourNext')
            pg.wait_for_timeout(100)
            empty_steps += 1
            if txt == 'Xong':
                break
        pg.wait_for_selector('#tourOverlay', state='detached')
        ok('7 tài khoản trống chạy hết client_app_tour mượt mà (optional tự bỏ qua)', empty_steps >= 4)

        # 8. Coach lần đầu đăng nhập chạy coach_app_tour + chụp 5 bước tiêu biểu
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
        c_step = 0
        c_bounds_ok = True
        while True:
            c_step += 1
            pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
            pg.wait_for_timeout(140)
            b = check_tooltip_bounds(pg)
            if not b['ok']:
                c_bounds_ok = False
            if capture_shots and c_step <= 5:
                os.makedirs(SHOT_DIR, exist_ok=True)
                sp = os.path.join(SHOT_DIR, f'coach_app_{c_step:02d}.png')
                pg.screenshot(path=sp)
                shots.append(sp)
            if pg.locator('#tourNext').inner_text().strip() == 'Xong' or c_step >= 12:
                break
            prev_step = pg.locator('#tourCard').get_attribute('data-step-id')
            pg.click('#tourNext')
            pg.wait_for_function("p => !document.getElementById('tourCard') || document.getElementById('tourCard').getAttribute('data-step-id') !== p", arg=prev_step, timeout=4000)
        pg.click('#tourNext')
        pg.wait_for_selector('#tourOverlay', state='detached')
        ok('8 Coach lần đầu chạy coach_app_tour đủ bước & gọn trong viewport', c_step >= 5 and c_bounds_ok)

        # 9. Chế độ Sáng (Light) + Xoay ngang Landscape 844x390 không tràn / vỡ
        ctx_light = new_ctx(width=844, height=390, light=True)
        pg_l = ctx_light.new_page()
        pg_l.on('pageerror', lambda e: errs.append(str(e)))
        pg_l.emulate_media(reduced_motion='reduce')
        pg_l.goto(B + '#/client')
        pg_l.evaluate("""d => {
            localStorage.clear();
            localStorage.setItem('dcoach_theme_mode', 'light');
            sessionStorage.clear();
            sessionStorage.setItem('dcoach_intro_shown', '1');
            localStorage.setItem('fakedb', JSON.stringify(d));
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } }));
        }""", RICH_DB)
        pg_l.reload()
        pg_l.wait_for_selector('#tourOverlay', timeout=6000)
        pg_l.click('#tourNext')
        pg_l.wait_for_timeout(180)
        lb = check_tooltip_bounds(pg_l)
        is_light = pg_l.evaluate("() => document.documentElement.getAttribute('data-theme') === 'light'")
        ok('9 chế độ Sáng + xoay ngang landscape 844x390 tooltip nằm gọn không tràn', is_light and lb['ok'])
        ctx_light.close()

        ok('10 không lỗi JS', not errs)
        if errs:
            print(f'[{engine_name}] JS_ERRS:', errs[:5])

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
