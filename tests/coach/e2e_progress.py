# DINO-027 — E2E Trang Tiến độ mới (Chromium, WebKit iPhone 13, Pixel 7)
# Chạy: python tests/coach/e2e_progress.py [--browser chromium|webkit|pixel7|all] [--shots]
import subprocess, time, os, sys, datetime
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '027_shots')

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())

ex = [
    {"id": "sq", "name_vi": "Squat", "name_en": "Barbell Squat", "category": "strength", "primary_muscles": ["quadriceps"], "tags": []},
    {"id": "bp", "name_vi": "Đẩy ngực", "name_en": "Bench Press", "category": "strength", "primary_muscles": ["chest"], "tags": []},
]
db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Nguyễn Văn Minh", "coach_id": "c1", "status": "active", "created_at": "2026-10-01"},
    ],
    "health_intakes": [{"id": "h1", "client_id": "a1", "updated_at": "2026-11-01", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": ex,
    "programs": [{"id": "pr1", "client_id": "a1", "name": "P", "model": "linear", "status": "published", "start_date": D(-60)}],
    "phases": [{"id": "p1", "client_id": "a1", "program_id": "pr1", "order_no": 1, "name": "Giai đoạn 1", "weeks": 12, "start_date": D(-60), "end_date": D(30), "status": "published"}],
    "sessions": [{"id": "s1", "client_id": "a1", "phase_id": "p1", "week_no": 1, "day_no": 1, "scheduled_on": MON.isoformat(), "title": "Chân"}],
    "session_feedback": [{"id": "f1", "client_id": "a1", "session_id": "s1", "completed": True}],
    "block_items": [
        {"id": "isq", "client_id": "a1", "block_id": "b1", "exercise_id": "sq", "order_no": 1},
        {"id": "ibp", "client_id": "a1", "block_id": "b1", "exercise_id": "bp", "order_no": 2},
    ],
    "set_logs": [
        {"id": "lsq1", "client_id": "a1", "block_item_id": "isq", "exercise_id": "sq", "set_no": 1, "reps": 5, "load_kg": 100, "done": True, "logged_at": D(-45) + "T10:00:00"},
        {"id": "lsq2", "client_id": "a1", "block_item_id": "isq", "exercise_id": "sq", "set_no": 1, "reps": 5, "load_kg": 115, "done": True, "logged_at": MON.isoformat() + "T10:00:00"},
        {"id": "lsq3", "client_id": "a1", "block_item_id": "isq", "exercise_id": "sq", "set_no": 2, "reps": 5, "load_kg": 115, "done": True, "logged_at": MON.isoformat() + "T10:05:00"},
        {"id": "lbp1", "client_id": "a1", "block_item_id": "ibp", "exercise_id": "bp", "set_no": 1, "reps": 8, "load_kg": 60, "done": True, "logged_at": D(-20) + "T10:00:00"},
        {"id": "lbp2", "client_id": "a1", "block_item_id": "ibp", "exercise_id": "bp", "set_no": 1, "reps": 8, "load_kg": 67.5, "done": True, "logged_at": MON.isoformat() + "T10:15:00"},
    ],
    "tracked_lifts": [{"id": "t1", "client_id": "a1", "exercise_id": "sq", "order_no": 1}],
    "measurements": [
        {"id": f"m{i}", "client_id": "a1", "measured_on": D(-i), "weight_kg": round(71.2 + 0.12 * i + (0.45 if i % 2 == 0 else -0.45), 1)}
        for i in range(0, 30)
    ],
    "inbody_scans": [{"id": "ib1", "client_id": "a1", "scanned_on": D(-10), "weight_kg": 72.1, "smm_kg": 32.0, "pbf_pct": 18.5, "ffm_kg": 58.8}],
    "meal_slots": [{"id": "ms1", "client_id": "a1", "order_no": 1, "name": "Trưa", "kcal_pct": 100}],
    "meal_checks": [{"id": "mc1", "client_id": "a1", "slot_id": "ms1", "check_date": D(0), "level": "on"}],
}

def login(pg, uid, h):
    if not pg.url.startswith('http'): pg.goto('http://localhost:8782/coach/#/login')
    pg.evaluate("""u => {
      document.getElementById('introSplash')?.remove();
      sessionStorage.clear();
      sessionStorage.setItem('dcoach_intro_shown', '1');
      localStorage.setItem('dcoach_onboarded_v1', '1');
      localStorage.setItem('dcoach_sound', 'off');
      sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
    }""", uid)
    pg.goto('http://localhost:8782/coach/' + h)

def run_target(p, name, fake, save_shots=False):
    R = []
    ok = lambda label, cond: R.append(('PASS' if cond else 'FAIL') + f' [{name}] ' + label)
    if name == 'webkit':
        browser = p.webkit.launch()
        ctx = browser.new_context(**p.devices['iPhone 13'])
    elif name == 'pixel7':
        browser = p.chromium.launch()
        ctx = browser.new_context(**p.devices['Pixel 7'])
    else:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})

    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

    errs = []
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))

    try:
        pg.goto('http://localhost:8782/coach/')
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        login(pg, 'a1', '#/client/dash')
        pg.wait_for_selector('#pastWeeksCard')
        pg.wait_for_selector('#singleE1rmCard')
        pg.wait_for_selector('#weightSectionCard')

        # 1. Thứ tự 4 khối mới từ trên xuống
        tops = pg.evaluate("""() => ['#pastWeeksCard', '#muscleHeatmapCard', '#singleE1rmCard', '#weightSectionCard', '#prCard']
          .map(s => document.querySelector(s)?.getBoundingClientRect().top || 0)""")
        ok('1 Thứ tự section đúng (Wrapped → Nhóm cơ → 1RM → Cân nặng → PR)', tops[0] < tops[1] < tops[2] < tops[3] < tops[4])

        # 2. Tổng kết 8 tuần
        wk_chips = pg.locator('[data-wrap-week]').count()
        ok('2 Có đủ 8 tuần gần nhất', wk_chips == 8)

        # 3. Nhóm cơ tuần này: chạm cơ hiện danh sách bài + số set
        quad = pg.locator('.muscle-poly[data-muscle-raw="quadriceps"]').first
        quad.click()
        lbl = pg.inner_text('#activeMuscleLabel')
        det = pg.inner_text('#activeMuscleExercises')
        ok('3 Chạm nhóm cơ hiện đúng hiệp tuần này & bài tập', '2 hiệp' in lbl and 'Squat' in det)

        # 4. 1RM từng bài: đổi bài sang Đẩy ngực, đổi khoảng 4t/26t, bật Xem dạng bảng, không còn biểu đồ Epley trùng
        pg.select_option('#singleE1rmEx', 'bp')
        ok('4 Đổi bài sang Bench Press cập nhật biểu đồ 1RM & bỏ biểu đồ trùng',
           'Bench Press' in pg.get_attribute('[data-chart="e1rm"] svg', 'aria-label')
           and '1RM ước tính (Epley) cao nhất mỗi tuần' not in pg.inner_text('main'))
        pg.click('[data-e1rm-weeks="26"]')
        ok('5 Chọn khoảng 26 tuần hoạt động', pg.get_attribute('[data-e1rm-weeks="26"]', 'aria-pressed') == 'true')
        pg.click('#btnTableE1rm')
        ok('6 Bấm Xem dạng bảng 1RM hiện <table>', pg.locator('#singleE1rmCard .chart-table').is_visible())
        pg.click('#btnTableE1rm')

        # 5. Cân nặng: có thông điệp bình tĩnh + bật Xem dạng bảng
        w_txt = pg.inner_text('#weightSectionCard')
        ok('7 Cân nặng có thông điệp TB 7 ngày', 'Cân dao động từng ngày là bình thường' in w_txt)
        pg.click('#btnTableWeight')
        ok('8 Bấm Xem dạng bảng Cân nặng hiện <table>', pg.locator('#weightSectionCard .chart-table').is_visible())
        pg.click('#btnTableWeight')

        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            pg.screenshot(path=os.path.join(SHOT_DIR, '04_progress_new_dark.png'), full_page=True)
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.wait_for_timeout(150)
            pg.screenshot(path=os.path.join(SHOT_DIR, '04_progress_new_light.png'), full_page=True)

        ok('9 Không có JS pageerror', len(errs) == 0)
    finally:
        browser.close()
    return R

def main():
    mode = 'chromium'
    if '--browser' in sys.argv:
        mode = sys.argv[sys.argv.index('--browser') + 1]
    targets = ['chromium', 'webkit', 'pixel7'] if mode == 'all' else [mode]

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8782', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fake = open(FAKE, encoding='utf-8').read()
    all_r = []
    try:
        with sync_playwright() as p:
            for t in targets:
                all_r.extend(run_target(p, t, fake, save_shots=(t == 'chromium' and '--shots' in sys.argv)))
    finally:
        srv.terminate()

    for line in all_r: print(line)
    fails = sum(1 for r in all_r if r.startswith('FAIL'))
    print(f'\ne2e_progress.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
