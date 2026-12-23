# DINO-029 — E2E Xuất lịch (.ics) & Đồng bộ lịch trực tiếp (webcal/token hash) trên 3 trình duyệt
# Chạy: py -3 tests/coach/e2e_calendar.py [--browser chromium|webkit|pixel7|all] [--shots]
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '029_shots')

# Thứ Năm 03/12/2026 11:00 VN
FIXED_UTC = '2026-12-03T04:00:00Z'

ex = [
    {"id": "sq", "name_vi": "Squat tạ đòn", "name_en": "Barbell Back Squat", "category": "strength", "primary_muscles": ["quadriceps"], "tags": [], "image_urls": []},
    {"id": "z2", "name_vi": "Chạy nhịp nhẹ", "name_en": "Easy Run", "category": "run", "primary_muscles": [], "tags": [], "image_urls": []},
]
db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Nguyễn Văn Minh", "coach_id": "c1", "status": "active", "phone": "0900", "created_at": "2026-10-01"},
    ],
    "health_intakes": [{"id": "h1", "client_id": "a1", "updated_at": "2026-11-01", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": ex,
    "programs": [{"id": "pr1", "client_id": "a1", "name": "Hybrid", "model": "linear", "status": "published", "start_date": "2026-12-01"}],
    "phases": [{"id": "p1", "client_id": "a1", "program_id": "pr1", "order_no": 1, "name": "Giai đoạn 1", "weeks": 12, "start_date": "2026-12-01", "end_date": "2027-02-28", "status": "published"}],
    "sessions": [
        {"id": "s_cal_1", "client_id": "a1", "phase_id": "p1", "week_no": 1, "day_no": 5, "scheduled_on": "2026-12-04", "title": "Lower Power", "session_type": "strength"},
        {"id": "s_cal_2", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 1, "scheduled_on": "2026-12-07", "title": "Easy Run 5K", "session_type": "run"},
        {"id": "s_cal_far", "client_id": "a1", "phase_id": "p1", "week_no": 10, "day_no": 1, "scheduled_on": "2027-02-15", "title": "Buổi quá xa", "session_type": "strength"},
    ],
    "session_blocks": [
        {"id": "b1", "client_id": "a1", "session_id": "s_cal_1", "order_no": 1, "block_type": "straight", "title": "Chính"},
        {"id": "b2", "client_id": "a1", "session_id": "s_cal_2", "order_no": 1, "block_type": "run", "title": "Chạy"},
    ],
    "block_items": [
        {"id": "i1", "client_id": "a1", "block_id": "b1", "exercise_id": "sq", "order_no": 1, "sets": 3, "reps": "5"},
        {"id": "i2", "client_id": "a1", "block_id": "b2", "exercise_id": "z2", "order_no": 1},
    ],
}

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

def login(pg, uid, h):
    if not pg.url.startswith('http'): pg.goto('http://localhost:8786/coach/#/login')
    pg.evaluate("""u => {
      document.getElementById('introSplash')?.remove();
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
        ctx = browser.new_context(**p.devices['iPhone 13'], accept_downloads=True)
    elif name == 'pixel7':
        browser = p.chromium.launch()
        ctx = browser.new_context(**p.devices['Pixel 7'], accept_downloads=True)
    else:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)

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

        # 1. Mở sheet lịch từ Lịch tập
        login(pg, 'a1', '#/client/plan')
        pg.wait_for_selector('#btnOpenCalendar')
        pg.click('#btnOpenCalendar')
        pg.wait_for_selector('#calSheetOverlay')

        pg.fill('#calTrainTime', '18:30')
        pg.select_option('#calDuration', '75')
        pg.select_option('#calAlarm', '15')

        # 2. Tải file .ics
        with pg.expect_download() as dl:
            pg.click('#btnDownloadIcs')
        ics_path = dl.value.path()
        raw_ics = open(ics_path, encoding='utf-8').read()
        unfolded = raw_ics.replace('\r\n ', '')
        ok('1 Xuất .ics có TZID VN, 2 buổi trong 4 tuần, tên bài EN & không PII',
           'BEGIN:VCALENDAR' in unfolded
           and 'TZID:Asia/Ho_Chi_Minh' in unfolded
           and 'UID:s_cal_1@dinomet' in unfolded
           and 'UID:s_cal_2@dinomet' in unfolded
           and 's_cal_far' not in unfolded
           and 'DTSTART;TZID=Asia/Ho_Chi_Minh:20261204T183000' in unfolded
           and 'TRIGGER:-PT15M' in unfolded
           and 'Barbell Back Squat' in unfolded
           and 'Nguyễn Văn Minh' not in unfolded)

        # 3. Bật đồng bộ lịch trực tiếp -> chỉ lưu token_hash & hiện link 1 lần
        pg.click('#btnCalEnable')
        pg.wait_for_selector('#calTokenBox')
        feed_url = pg.input_value('#calFeedUrlInput')
        webcal_href = pg.get_attribute('#btnCalWebcal', 'href') or ''
        feeds_db = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).calendar_feeds || []")
        raw_tok = feed_url.split('t=')[-1] if 't=' in feed_url else ''
        ok('2 Bật đồng bộ tạo token 1 lần, link webcal:// & chỉ lưu token_hash trong DB',
           len(feeds_db) == 1
           and len(feeds_db[0].get('token_hash', '')) == 64
           and raw_tok and raw_tok not in str(feeds_db[0])
           and 'calendar-feed?t=' in feed_url
           and webcal_href.startswith('webcal://'))

        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            pg.screenshot(path=os.path.join(SHOT_DIR, '02_calendar_sheet_dark.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.wait_for_timeout(100)
            pg.screenshot(path=os.path.join(SHOT_DIR, '02_calendar_sheet_light.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")

        # 4. Reload không bao giờ hiện lại token cũ
        pg.reload()
        pg.wait_for_selector('#btnOpenCalendar')
        pg.click('#btnOpenCalendar')
        pg.wait_for_selector('#btnCalRotate')
        ok('3 Sau khi reload không lộ token thô cũ', pg.locator('#calTokenBox').count() == 0)

        # 5. Đổi link mới (rotate)
        old_hash = feeds_db[0]['token_hash']
        pg.click('#btnCalRotate')
        pg.wait_for_selector('#calTokenBox')
        feeds_rot = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).calendar_feeds || []")
        ok('4 Tạo link mới đổi token_hash & hiện token mới 1 lần',
           len(feeds_rot) == 1 and feeds_rot[0]['token_hash'] != old_hash)

        # 6. Tắt đồng bộ
        pg.click('#btnCalDisable')
        pg.wait_for_selector('#btnCalEnable')
        feeds_off = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).calendar_feeds || []")
        ok('5 Tắt đồng bộ xóa dòng calendar_feeds', len(feeds_off) == 0)

        pg.click('#btnCalClose')
        ok('6 Không có JS pageerror hay asset 404', len(errs) == 0 and len(bad_res) == 0)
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

    for line in all_r: print(line)
    fails = sum(1 for r in all_r if r.startswith('FAIL'))
    print(f'\ne2e_calendar.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
