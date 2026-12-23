# DINO-029b — E2E "Kết nối đồng hồ" (Intervals.icu) trong Account Sheet (Chromium & WebKit iPhone 13)
# Chạy: py -3 tests/coach/e2e_watchlink.py [--browser chromium|webkit|all]
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Nguyễn Văn Minh", "coach_id": "c1", "status": "active", "phone": "0900", "created_at": "2026-10-01"},
    ],
    "health_intakes": [{"id": "h1", "client_id": "a1", "updated_at": "2026-11-01", "parq": {}, "lifestyle": {}, "diet": {}}],
    "run_imports": [
        {"id": "r1", "client_id": "a1", "source": "intervals", "external_id": "e1", "distance_m": 5000, "started_at": "2026-12-01T00:00:00Z"},
        {"id": "r2", "client_id": "a1", "source": "intervals", "external_id": "e2", "distance_m": 3000, "started_at": "2026-12-02T00:00:00Z"},
    ],
    "intervals_links": [],
}

def login(pg, uid, h):
    if not pg.url.startswith('http'): pg.goto('http://localhost:8788/coach/#/login')
    pg.evaluate("""u => {
      document.getElementById('introSplash')?.remove();
      sessionStorage.clear();
      sessionStorage.setItem('dcoach_intro_shown', '1');
      localStorage.setItem('dcoach_onboarded_v1', '1');
      localStorage.setItem('dcoach_seen_version', 'v75');
      localStorage.setItem('dcoach_sound', 'off');
      sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
    }""", uid)
    pg.goto('http://localhost:8788/coach/' + h)

def run_target(p, name, fake):
    R = []
    ok = lambda label, cond: R.append(('PASS' if cond else 'FAIL') + f' [{name}] ' + label)
    if name == 'webkit':
        browser = p.webkit.launch()
        ctx = browser.new_context(**p.devices['iPhone 13'])
    else:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})

    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

    errs = []
    bad_res = []
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('response', lambda r: bad_res.append(f'{r.status} {r.url}') if r.status >= 400 and '/favicon.ico' not in r.url else None)

    try:
        pg.goto('http://localhost:8788/coach/')
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        # 1. Coach không thấy mục Đồng hồ thể thao
        login(pg, 'c1', '#/coach')
        pg.wait_for_selector('#btnAvatar')
        pg.click('#btnAvatar')
        pg.wait_for_selector('#accountSheet[open]')
        ok('1 Coach không thấy mục Đồng hồ thể thao', pg.locator('#watchBox').count() == 0)
        pg.click('#actCloseSheet')

        # 2. Khách thấy trạng thái "Chưa kết nối" -> mở sheet hướng dẫn 3 bước
        login(pg, 'a1', '#/client')
        pg.wait_for_selector('#btnAvatar')
        pg.click('#btnAvatar')
        pg.wait_for_selector('#btnWatchConnect')
        st0 = pg.inner_text('#watchStatusText')
        pg.click('#btnWatchConnect')
        pg.wait_for_selector('#watchLinkOverlay')
        ov_txt = pg.inner_text('#watchLinkOverlay')
        ok('2 Chưa kết nối -> mở sheet 3 bước có intervals.icu & ghi chú Strava',
           st0 == 'Chưa kết nối' and 'intervals.icu' in ov_txt and 'Strava' in ov_txt)

        # Kiểm tra toggle hiện/ẩn API Key
        pg.click('#btnWatchToggleKey')
        t_show = pg.get_attribute('#inpWatchKey', 'type')
        pg.click('#btnWatchToggleKey')
        t_hide = pg.get_attribute('#inpWatchKey', 'type')
        ok('3 Nút hiện/ẩn đổi type giữa text và password', t_show == 'text' and t_hide == 'password')

        # 3. Nhập sai Athlete ID -> báo lỗi tiếng Việt
        pg.fill('#inpWatchAthlete', 'bad_id!')
        pg.fill('#inpWatchKey', 'valid_secret_key_123')
        pg.click('#btnWatchSubmit')
        pg.wait_for_selector('#watchErr:not([hidden])')
        err1 = pg.inner_text('#watchErr')
        ok('4 Nhập sai Athlete ID báo đúng tiếng Việt & xóa ô nhập',
           'Athlete ID không đúng' in err1 and pg.input_value('#inpWatchAthlete') == '' and pg.input_value('#inpWatchKey') == '')

        # 4. Key bị Intervals.icu từ chối -> báo lỗi từ chối
        pg.fill('#inpWatchAthlete', 'i123456')
        pg.fill('#inpWatchKey', 'reject_me_key')
        pg.click('#btnWatchSubmit')
        pg.wait_for_function("document.getElementById('watchErr')?.textContent.includes('từ chối')")
        err2 = pg.inner_text('#watchErr')
        ok('5 Intervals.icu từ chối báo đúng tiếng Việt', 'từ chối' in err2)

        # 5. Nhập đúng -> kết nối thành công, hiện trạng thái, không lưu API key ở storage
        pg.fill('#inpWatchAthlete', 'i123456')
        pg.fill('#inpWatchKey', 'valid_watch_api_key_999')
        pg.click('#btnWatchSubmit')
        pg.wait_for_selector('#watchInfoLine')
        info_txt = pg.inner_text('#watchInfoLine')
        leaked = pg.evaluate("""() => {
          const all = Object.entries(localStorage).filter(([k]) => k !== 'fakedb').map(([,v]) => v).join(' ')
            + Object.values(sessionStorage).join(' ');
          return all.includes('valid_watch_api_key_999');
        }""")
        ok('6 Kết nối đúng hiện trạng thái che ID + số buổi đã nhập & không lưu key vào storage',
           'i1…456' in info_txt and '2 buổi chạy' in info_txt and not leaked)

        # 6. Ngắt kết nối qua confirmModal -> quay lại Chưa kết nối
        pg.click('#btnWatchUnlink')
        pg.wait_for_selector('#confirmModal[open]')
        pg.click('#dlgConfirm')
        pg.wait_for_selector('#btnWatchConnect')
        ok('7 Ngắt kết nối quay về Chưa kết nối', pg.inner_text('#watchStatusText') == 'Chưa kết nối')
        pg.click('#actCloseSheet')

        # 7. Sheet "Kết nối đồng hồ" 5 bước mở từ Hồ sơ & Trợ giúp & thông tin
        login(pg, 'a1', '#/client/profile')
        pg.wait_for_selector('#btnProfileWatch')
        pg.click('#btnProfileWatch')
        pg.wait_for_selector('#watchGuideOverlay')
        g_txt = pg.inner_text('#watchGuideOverlay')
        g_steps = pg.locator('#watchGuideOverlay [data-watch-step]').count()
        g_svgs = pg.locator('#watchGuideOverlay [data-watch-step] svg').count()
        g_rel = pg.get_attribute('#btnOpenIntervals', 'rel') or ''
        ok('9 Sheet Kết nối đồng hồ từ Hồ sơ đủ 5 bước, SVG, link intervals.icu, Apple Watch, Zepp OS 5 & bảo mật API key',
           g_steps == 5 and g_svgs == 5 and 'noopener' in g_rel and 'Apple Watch' in g_txt and 'OS' in g_txt and 'Athlete ID' in g_txt and 'API Key' in g_txt and 'chỉ đọc' in g_txt)
        pg.click('#btnWatchGuideConnect')
        pg.wait_for_selector('#watchLinkOverlay')
        pg.click('#btnWatchClose')
        pg.wait_for_selector('#btnProfileWatchGuide')
        pg.click('#btnProfileWatchGuide')
        pg.wait_for_selector('#watchGuideOverlay')
        pg.click('#btnWatchGuideClose')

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
    targets = ['chromium', 'webkit'] if mode == 'all' else [mode]

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8788', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fake = open(FAKE, encoding='utf-8').read()
    all_r = []
    try:
        with sync_playwright() as p:
            for t in targets:
                all_r.extend(run_target(p, t, fake))
    finally:
        srv.terminate()

    for line in all_r: print(line)
    fails = sum(1 for r in all_r if r.startswith('FAIL'))
    print(f'\ne2e_watchlink.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
