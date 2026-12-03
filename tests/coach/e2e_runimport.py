# DINO-029 — E2E Nhập buổi chạy từ đồng hồ (.gpx / .tcx / .fit) trên 3 trình duyệt
# Chạy: py -3 tests/coach/e2e_runimport.py [--browser chromium|webkit|pixel7|all] [--shots]
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
FIXTURES = os.path.join(HERE, 'fixtures')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '029_shots')

# 03/12/2026 17:00 VN (trùng ngày sample_run.gpx)
FIXED_UTC = '2026-12-03T10:00:00Z'

ex = [
    {"id": "z2", "name_vi": "Chạy nhịp nhẹ", "name_en": "Easy Run", "category": "run", "primary_muscles": [], "tags": [], "image_urls": []},
]
db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Nguyễn Văn Minh", "coach_id": "c1", "status": "active", "phone": "0900", "created_at": "2026-10-01"},
    ],
    "health_intakes": [{"id": "h1", "client_id": "a1", "updated_at": "2026-11-01", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": ex,
    "programs": [{"id": "pr1", "client_id": "a1", "name": "Hybrid", "model": "linear", "status": "published", "start_date": "2026-11-23"}],
    "phases": [{"id": "p1", "client_id": "a1", "program_id": "pr1", "order_no": 1, "name": "Giai đoạn 1", "weeks": 4, "start_date": "2026-11-23", "end_date": "2026-12-20", "status": "published"}],
    "sessions": [
        {"id": "s_run_today", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 4, "scheduled_on": "2026-12-03", "title": "Buổi chạy Z2 hôm nay", "session_type": "run"},
    ],
    "session_blocks": [
        {"id": "b_run1", "client_id": "a1", "session_id": "s_run_today", "order_no": 1, "block_type": "run", "title": "Chạy chính"},
    ],
    "block_items": [
        {"id": "bi_run1", "client_id": "a1", "block_id": "b_run1", "exercise_id": "z2", "order_no": 1, "sets": 1},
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
    if not pg.url.startswith('http'): pg.goto('http://localhost:8787/coach/#/login')
    pg.evaluate("""u => {
      document.getElementById('introSplash')?.remove();
      sessionStorage.clear();
      sessionStorage.setItem('dcoach_intro_shown', '1');
      localStorage.setItem('dcoach_onboarded_v1', '1');
      localStorage.setItem('dcoach_sound', 'off');
      sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
    }""", uid)
    pg.goto('http://localhost:8787/coach/' + h)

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
        pg.goto('http://localhost:8787/coach/')
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        # 1. Mở từ Home -> kiểm tra hướng dẫn & file hỏng
        login(pg, 'a1', '#/client')
        pg.wait_for_selector('#btnImportRunHome')
        pg.click('#btnImportRunHome')
        pg.wait_for_selector('#runImportOverlay')

        pg.click('#runHelpBox summary')
        ok('1 Hướng dẫn Cách lấy file từ đồng hồ hiển thị Zepp/Strava/Garmin',
           pg.evaluate("document.getElementById('runHelpBox')?.open === true") and 'Zepp' in pg.inner_text('#runHelpBox'))

        pg.set_input_files('#inpRunFile', os.path.join(FIXTURES, 'broken.gpx'))
        pg.wait_for_timeout(300)
        err_txt = pg.inner_text('#runParseStatus')
        ok('2 File GPX hỏng báo lỗi tiếng Việt rõ ràng', len(err_txt) > 5 and ('lỗi' in err_txt.lower() or 'gpx' in err_txt.lower()))

        # 2. Nhập GPX trùng ngày buổi s_run_today -> preview + gắn vào buổi + lưu
        pg.set_input_files('#inpRunFile', os.path.join(FIXTURES, 'sample_run.gpx'))
        pg.wait_for_selector('#btnSaveRunImport')
        prev_txt = pg.inner_text('#runImportPreview')
        attach_chk = pg.locator('input[name="runTarget"][value="attach"]')
        ok('3 Preview GPX đủ chỉ số, SVG splits & tự chọn gắn vào buổi hôm nay',
           '1,5' in prev_txt and pg.locator('.run-splits-svg').count() == 1 and attach_chk.is_checked())

        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            pg.screenshot(path=os.path.join(SHOT_DIR, '03_run_import_preview_dark.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.wait_for_timeout(100)
            pg.screenshot(path=os.path.join(SHOT_DIR, '03_run_import_preview_light.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")

        pg.click('#btnSaveRunImport')
        pg.wait_for_selector('#runImportOverlay', state='detached')
        fdb1 = pg.evaluate("JSON.parse(localStorage.getItem('fakedb'))")
        imps1 = fdb1.get('run_imports', [])
        logs1 = [l for l in fdb1.get('set_logs', []) if l.get('block_item_id') == 'bi_run1']
        ok('4 Lưu GPX ghi run_imports (không tọa độ GPS) & upsert set_logs done=true',
           len(imps1) == 1 and imps1[0]['source'] == 'gpx' and imps1[0]['session_id'] == 's_run_today'
           and 'points' not in imps1[0] and len(logs1) == 1 and logs1[0]['done'] is True and logs1[0]['distance_m'] >= 1450)

        # 3. Xem lại trong log buổi & Coach Review
        login(pg, 'a1', '#/client/session/s_run_today')
        pg.wait_for_selector('#runImportCard')
        ok('5 Trang buổi tập hiện thẻ "Chạy bộ (nhập từ GPX)" & bảng split',
           'Chạy bộ (nhập từ GPX)' in pg.inner_text('#runImportCard'))

        login(pg, 'c1', '#/coach/review/s_run_today')
        pg.wait_for_selector('#runImportCard')
        ok('6 Coach Review thấy thẻ "Chạy bộ (nhập từ GPX)"',
           'Chạy bộ (nhập từ GPX)' in pg.inner_text('#runImportCard'))

        # 4. Nhập TCX + FIT tạo buổi tự do hoàn thành mới & phát hiện trùng lặp
        login(pg, 'a1', '#/client/adhoc/new')
        pg.wait_for_selector('#btnImportRunAdhoc')
        pg.click('#btnImportRunAdhoc')
        pg.set_input_files('#inpRunFile', os.path.join(FIXTURES, 'sample_run.tcx'))
        pg.wait_for_selector('#btnSaveRunImport')
        pg.click('#btnSaveRunImport')
        pg.wait_for_timeout(200)

        login(pg, 'a1', '#/client')
        pg.wait_for_selector('#btnImportRunHome')
        pg.click('#btnImportRunHome')
        pg.set_input_files('#inpRunFile', os.path.join(FIXTURES, 'sample_run.fit'))
        pg.wait_for_selector('#btnSaveRunImport')
        pg.click('#btnSaveRunImport')
        pg.wait_for_selector('#runImportOverlay', state='detached')

        fdb2 = pg.evaluate("JSON.parse(localStorage.getItem('fakedb'))")
        imps2 = fdb2.get('run_imports', [])
        adhoc_s = [s for s in fdb2.get('sessions', []) if s.get('adhoc')]
        ok('7 Nhập TCX & FIT tạo buổi chạy tự do hoàn thành mới',
           len(imps2) == 3 and {i['source'] for i in imps2} == {'gpx', 'tcx', 'fit'} and len(adhoc_s) >= 2)

        # Kiểm tra cảnh báo trùng lặp khi nhập lại sample_run.gpx
        pg.click('#btnImportRunHome')
        pg.set_input_files('#inpRunFile', os.path.join(FIXTURES, 'sample_run.gpx'))
        pg.wait_for_selector('#runDupWarn')
        ok('8 Nhập trùng buổi chạy báo cảnh báo rõ ràng',
           not pg.evaluate("document.getElementById('runDupWarn')?.hidden"))
        pg.click('#btnRunImportClose')

        # 5. Tiến độ (Progress #/client/dash) hiển thị km chạy & chi tiết splits
        login(pg, 'a1', '#/client/dash')
        pg.wait_for_selector('#runImportCard')
        dash_txt = pg.inner_text('#app')
        ok('9 Trang Tiến độ mục Chạy hiển thị km từ file đồng hồ & chi tiết split',
           'Chạy bộ (nhập từ' in dash_txt and 'km' in dash_txt.lower())

        ok('10 Không có JS pageerror hay asset 404', len(errs) == 0 and len(bad_res) == 0)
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

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8787', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
    print(f'\ne2e_runimport.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
