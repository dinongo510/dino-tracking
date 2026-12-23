# DINO-028 — E2E Tên bài tập tiếng Anh đồng nhất mọi nơi (chỉ picker giữ song ngữ để tìm)
# Chạy: py -3 tests/coach/e2e_names.py [--browser chromium|webkit|pixel7|all] [--shots]
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '028_shots')

# Thứ Năm 03/12/2026 13:00 VN
FIXED_UTC = '2026-12-03T06:00:00Z'

MOCK_DATE_JS = f"""
(() => {{
  const Fixed = Date.parse('{FIXED_UTC}');
  const Orig = window.Date;
  class MockDate extends Orig {{
    constructor(...args) {{
      if (!args.length) super(Fixed);
      else super(...args);
    }}
    static now() {{ return Fixed; }}
  }}
  MockDate.UTC = Orig.UTC;
  MockDate.parse = Orig.parse;
  window.Date = MockDate;
}})();
"""

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Nguyễn Văn Minh", "coach_id": "c1", "status": "active", "created_at": "2026-10-01"},
    ],
    "exercises": [
        {
            "id": "sq",
            "name_vi": "Squat tạ đòn",
            "name_en": "Barbell Squat",
            "category": "strength",
            "primary_muscles": ["quadriceps"],
            "tags": ["ohsa:forward_lean"],
            "corrective_step": "integrate",
            "instructions_vi": "Giữ lưng thẳng.",
            "image_urls": [],
        },
        {
            "id": "wu1",
            "name_vi": "Xoay khớp hông 90/90",
            "name_en": "90/90 Hip Switch",
            "category": "warmup",
            "primary_muscles": ["glutes"],
            "tags": [],
            "image_urls": [],
        },
    ],
    "programs": [{"id": "pr1", "client_id": "a1", "name": "Hybrid", "status": "published", "start_date": "2026-11-23"}],
    "phases": [{"id": "p1", "client_id": "a1", "program_id": "pr1", "order_no": 1, "name": "Giai đoạn 1", "weeks": 4, "start_date": "2026-11-23", "end_date": "2026-12-20", "status": "published"}],
    "sessions": [
        {"id": "s1", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 4, "scheduled_on": "2026-12-03", "title": "Lower Strength", "session_type": "strength"},
    ],
    "session_blocks": [
        {"id": "b1", "client_id": "a1", "session_id": "s1", "order_no": 1, "block_type": "straight", "title": "Chính"},
        {"id": "b2", "client_id": "a1", "session_id": "s1", "order_no": 2, "block_type": "circuit", "rounds": 2, "work_sec": 30, "rest_sec": 15, "title": "Khởi động"},
    ],
    "block_items": [
        {"id": "i1", "client_id": "a1", "block_id": "b1", "exercise_id": "sq", "order_no": 1, "sets": 3, "reps": "5"},
        {"id": "i2", "client_id": "a1", "block_id": "b2", "exercise_id": "wu1", "order_no": 1, "sets": 2, "reps": "30s"},
    ],
    "session_feedback": [
        {"id": "fb1", "client_id": "a1", "session_id": "s1", "completed": False, "readiness": {"sleep": 4, "soreness": 2, "stress": 2, "energy": 4, "score": 80, "level": "green", "pain": [], "warmup_done": False}},
    ],
    "set_logs": [
        {"id": "l1", "client_id": "a1", "block_item_id": "i1", "exercise_id": "sq", "set_no": 1, "reps": 5, "load_kg": 100, "done": True, "logged_at": "2026-12-02T10:00:00+07:00"},
    ],
    "tracked_lifts": [{"id": "t1", "client_id": "a1", "exercise_id": "sq", "order_no": 1}],
}


def login(pg, uid, h):
    pg.goto('http://localhost:8786/coach/manifest.json')
    pg.evaluate("""u => {
      sessionStorage.clear();
      sessionStorage.setItem('dcoach_intro_shown', '1');
      localStorage.setItem('dcoach_onboarded_v1', '1');
      localStorage.setItem('dcoach_sound', 'off');
      sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
    }""", uid)
    pg.goto('http://localhost:8786/coach/' + h)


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

    ctx.add_init_script(MOCK_DATE_JS)
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

    errs = []
    bad_res = []
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('response', lambda r: bad_res.append(f'{r.status} {r.url}') if r.status >= 400 and '/favicon.ico' not in r.url else None)

    try:
        pg.goto('http://localhost:8786/coach/')
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        # 1. Ghi buổi tập: tên bài chính & khởi động chỉ tiếng Anh
        login(pg, 'a1', '#/client/session/s1')
        pg.wait_for_selector('#app')
        pg.wait_for_selector('text=Barbell Squat')
        app_txt = pg.inner_text('#app')
        ok('1 Ghi buổi tập chỉ hiện tên tiếng Anh "Barbell Squat" (không kèm tiếng Việt)',
           'Barbell Squat' in app_txt and 'Squat tạ đòn' not in app_txt)

        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '05_session_english_dark.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '05_session_english_light.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")

        # 2. Timer toàn màn hình (bấm Toàn màn hình trên block intervals -> kiểm tra tên trạm tiếng Anh)
        fs_btn = pg.locator('[data-fs-timer]').first
        fs_btn.click()
        pg.wait_for_selector('.fs-timer [data-fs-cur-station]')
        fs_txt = pg.inner_text('.fs-timer')
        ok('2 Timer toàn màn hình hiện tên trạm tiếng Anh (90/90 Hip Switch)',
           '90/90 Hip Switch' in fs_txt and 'Xoay khớp hông 90/90' not in fs_txt)
        pg.click('[data-fs-close]')
        pg.wait_for_selector('.fs-timer', state='detached')

        # 3. Giáo án khách (#/client/plan)
        login(pg, 'a1', '#/client/plan')
        pg.wait_for_selector('#app:has-text("Lower Strength")')
        plan_txt = pg.inner_text('#app')
        ok('3 Giáo án khách không hiện tên phụ tiếng Việt', 'Squat tạ đòn' not in plan_txt)

        # 4. Tiến độ PR (#/client/dash)
        login(pg, 'a1', '#/client/dash')
        pg.wait_for_selector('#app:has-text("Barbell Squat")')
        prog_txt = pg.inner_text('#app')
        ok('4 Tiến độ PR chỉ hiện tên tiếng Anh "Barbell Squat"', 'Barbell Squat' in prog_txt and 'Squat tạ đòn' not in prog_txt)

        # 5. Chi tiết bài tập (#/exercise/sq): h1 là Barbell Squat, "Tên khác:" nhỏ trong card thông tin
        login(pg, 'a1', '#/exercise/sq')
        pg.wait_for_selector('#app:has-text("Tên khác:")')
        h1_txt = pg.inner_text('h1')
        detail_txt = pg.inner_text('#app')
        ok('5 Chi tiết bài tập H1 tiếng Anh + "Tên khác:" trong card chi tiết',
           h1_txt.strip() == 'Barbell Squat' and 'Tên khác:' in detail_txt and 'Squat tạ đòn' in detail_txt)

        # 6. Coach Library tìm song ngữ ("squat ta don" và "barbell squat")
        login(pg, 'c1', '#/coach/library')
        pg.wait_for_selector('#q')
        pg.fill('#q', 'squat ta don')
        pg.wait_for_timeout(120)
        ls_vi = pg.inner_text('#ls')
        found_vi = 'Barbell Squat' in ls_vi and 'Squat tạ đòn' in ls_vi
        pg.fill('#q', 'barbell squat')
        pg.wait_for_timeout(120)
        found_en = 'Barbell Squat' in pg.inner_text('#ls')
        ok('6 Thư viện Coach giữ tìm kiếm song ngữ "squat ta don" & "barbell squat"', found_vi and found_en)

        ok('7 Không có JS pageerror hay 404 asset', len(errs) == 0 and len(bad_res) == 0)
        if errs: print(f'PageErrors [{name}]:', errs)
        if bad_res: print(f'BadResponses [{name}]:', bad_res)
    finally:
        browser.close()
    return R


def main():
    mode = 'chromium'
    if '--browser' in sys.argv:
        mode = sys.argv[sys.argv.index('--browser') + 1]
    targets = ['chromium', 'webkit', 'pixel7'] if mode == 'all' else [mode]

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8786', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fake = open(FAKE, encoding='utf-8').read()
    all_r = []
    try:
        with sync_playwright() as p:
            for t in targets:
                all_r.extend(run_target(p, t, fake, save_shots=(t == 'chromium' and '--shots' in sys.argv)))
    finally:
        srv.terminate()

    for line in all_r:
        print(line)
    fails = sum(1 for r in all_r if r.startswith('FAIL'))
    print(f'\ne2e_names.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
