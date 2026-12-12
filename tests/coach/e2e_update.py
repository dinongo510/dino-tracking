# DINO-041 — E2E Cập nhật bản mới + Nút Làm mới + Bảng "Có gì mới"
# Chạy: python tests/coach/e2e_update.py [--browser chromium|webkit|all]
import datetime
import json
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

TODAY = datetime.date.today()
MON = TODAY - datetime.timedelta(days=TODAY.weekday())

DB = {
    'profiles': [
        {'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
        {'id': 'a1', 'role': 'client', 'full_name': 'Khách A', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-11-01'},
    ],
    'health_intakes': [
        {'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-20', 'parq': {}, 'lifestyle': {}, 'diet': {}},
    ],
    'exercises': [{'id': 'sq', 'name_vi': 'Squat', 'category': 'strength', 'tags': [], 'image_urls': []}],
    'programs': [{'id': 'pr1', 'client_id': 'a1', 'name': 'P', 'model': 'linear', 'status': 'published', 'start_date': MON.isoformat()}],
    'phases': [{'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'G1', 'weeks': 4, 'start_date': MON.isoformat(), 'end_date': (TODAY + datetime.timedelta(days=28)).isoformat(), 'status': 'published'}],
    'sessions': [],
    'notifications': [],
    'coach_broadcasts': [],
}


def run_target(p, name, fake_base, port):
    R = []
    ok = lambda label, cond: R.append(('PASS' if cond else 'FAIL') + f' [{name}] ' + label)
    if name == 'webkit':
        browser = p.webkit.launch()
        dev_opts = {k: v for k, v in p.devices['iPhone 13'].items() if k != 'default_browser_type'}
        ctx = browser.new_context(**dev_opts)
    else:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})

    version_state = {'ver': 'v88', 'sw': 'dcoach-v88', 'app': '0.56'}

    def handle_version(route):
        body = json.dumps({
            'version': version_state['ver'],
            'swVersion': version_state['sw'],
            'appVersion': version_state['app'],
            'date': '2026-12-10',
            'notes_id': version_state['ver'],
        })
        route.fulfill(status=200, content_type='application/json', body=body)

    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_base))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    ctx.route('**/coach/version.json*', handle_version)

    base = f'http://127.0.0.1:{port}/coach/'
    errs = []
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script("""
      (() => {
        try { sessionStorage.setItem('dcoach_intro_shown', '1'); } catch {}
        window.__skipWaitingSent = false;
        const listeners = {};
        const mockWaiting = {
          postMessage(msg) {
            if (msg && msg.type === 'SKIP_WAITING') {
              try { sessionStorage.setItem('dcoach_test_skip_waiting', '1'); } catch {}
              window.__skipWaitingSent = true;
              setTimeout(() => {
                (listeners['controllerchange'] || []).forEach((fn) => { try { fn(); } catch {} });
              }, 30);
            }
          }
        };
        const mockReg = {
          waiting: mockWaiting,
          async update() {},
          addEventListener() {},
        };
        try {
          Object.defineProperty(navigator, 'serviceWorker', {
            configurable: true,
            value: {
              controller: { postMessage() {} },
              ready: Promise.resolve(mockReg),
              async getRegistration() { return sessionStorage.getItem('dcoach_test_waiting') === '1' ? mockReg : { waiting: null, async update() {}, addEventListener() {} }; },
              async register() { return mockReg; },
              addEventListener(ev, fn) { (listeners[ev] ||= []).push(fn); },
              removeEventListener(ev, fn) { if (listeners[ev]) listeners[ev] = listeners[ev].filter((x) => x !== fn); },
            }
          });
        } catch {}
      })();
    """)

    try:
        # 1. Khách nâng cấp từ v85 -> mở app thấy "Có gì mới ở bản v88" đúng 1 lần -> bấm Đã hiểu -> reload không hiện nữa
        pg.goto(base + '#/login')
        pg.evaluate("""d => {
          localStorage.clear();
          sessionStorage.clear();
          localStorage.setItem('fakedb', JSON.stringify(d));
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } }));
          localStorage.setItem('dcoach_seen_version', 'v85');
          localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-11');
          localStorage.setItem('dcoach_install_guide_seen', '1');
          sessionStorage.setItem('dcoach_intro_shown', '1');
        }""", DB)
        pg.goto(base + '#/client')
        pg.wait_for_selector('#whatsNewOverlay', timeout=6000)
        wn_title = pg.locator('#whatsNewOverlay').text_content()
        ok('1 Khách lên bản mới thấy bảng "Có gì mới ở bản v88"', 'Có gì mới ở bản v88' in wn_title and 'Sửa lỗi app tải lại liên tục' in wn_title)
        pg.click('#btnWhatsNewDone')
        pg.wait_for_function("() => !document.getElementById('whatsNewOverlay')", timeout=3000)
        seen_saved = pg.evaluate("localStorage.getItem('dcoach_seen_version')")
        pg.reload()
        pg.wait_for_selector('main', timeout=5000)
        pg.wait_for_timeout(800)
        wn_reappear = pg.locator('#whatsNewOverlay').count() > 0
        ok('2 Bấm "Đã hiểu" lưu dcoach_seen_version=v88, tải lại không hiện lại', seen_saved == 'v88' and not wn_reappear)

        # 3. Khách mới tinh (storage sạch, không có lịch sử dùng trước) -> KHÔNG hiện "Có gì mới", chỉ ghi nhận version
        pg.evaluate("""d => {
          localStorage.clear();
          sessionStorage.clear();
          localStorage.setItem('fakedb', JSON.stringify(d));
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } }));
          sessionStorage.setItem('dcoach_intro_shown', '1');
        }""", DB)
        # Khi vào app không có key prior usage nào (chỉ dcoach_auth) -> maybeAutoShowWhatsNew ghi nhận v88 im lặng
        pg.reload()
        pg.wait_for_selector('main', timeout=5000)
        pg.wait_for_function("() => localStorage.getItem('dcoach_seen_version') === 'v88'", timeout=4000)
        new_user_no_popup = pg.locator('#whatsNewOverlay').count() == 0
        new_user_recorded = pg.evaluate("localStorage.getItem('dcoach_seen_version')") == 'v88'
        ok('3 Khách mới tinh không bị hiện "Có gì mới", chỉ ghi nhận version', new_user_no_popup and new_user_recorded)

        # 4. Xem lại "Có gì mới" trong Hồ sơ -> liệt kê cả bản trước (v84) + footer hiện phiên bản thật
        pg.evaluate("localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-11'); document.getElementById('tourSkip')?.click();")
        pg.goto(base + '#/client/profile')
        pg.wait_for_selector('#btnProfileWhatsNew', timeout=5000)
        foot_txt = pg.locator('#profileVersionFoot').text_content()
        pg.click('#btnProfileWhatsNew')
        pg.wait_for_selector('#whatsNewOverlay', timeout=4000)
        hist_txt = pg.locator('#whatsNewOverlay').text_content()
        ok('4 Hồ sơ -> Có gì mới liệt kê cả bản trước (v84) & footer hiện dcoach-v88',
           'v88' in hist_txt and 'v84' in hist_txt and 'dcoach-v88' in foot_txt)
        pg.click('#btnWhatsNewDone')

        # 5. Bấm "Làm mới app" khi đang ở bản mới nhất -> toast "Bạn đang dùng bản mới nhất (v88)"
        pg.click('#btnProfileRefreshApp')
        pg.wait_for_function("() => !document.getElementById('toast').hidden", timeout=4000)
        toast_txt = pg.locator('#toast').text_content()
        ok('5 Làm mới app khi không có bản mới -> toast đúng bản mới nhất (v88)', 'Bạn đang dùng bản mới nhất (v88)' in toast_txt)

        # 6. Giả lập có bản mới (version.json = v89 + SW waiting) + đang có buổi tập dở (dcoach_active_session)
        version_state['ver'] = 'v89'
        version_state['sw'] = 'dcoach-v89'
        version_state['app'] = '0.57'
        pg.evaluate("""() => {
          localStorage.setItem('dcoach_hue', '175');
          localStorage.setItem('dcoach_skin', 'pixel');
          localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-09');
          localStorage.setItem('dcoach_active_session', JSON.stringify({
            sessionId: 'sess_live_1',
            route: '#/client/session/sess_live_1',
            exName: 'Back Squat',
            setNo: 2,
            setTotal: 4,
            lastLoad: 80,
            updatedAt: Date.now(),
          }));
          sessionStorage.removeItem('dcoach_test_skip_waiting');
          sessionStorage.setItem('dcoach_test_waiting', '1');
        }""")
        pg.reload()
        pg.wait_for_selector('#updateBanner:not([hidden])', timeout=5000)
        banner_txt = pg.locator('#updateBanner').text_content()
        ok('6 Phát hiện bản mới -> hiện thanh "Có bản cập nhật mới · Làm mới"',
           'Có bản cập nhật mới' in banner_txt and 'Làm mới' in banner_txt)

        # Bấm "Làm mới" -> gửi SKIP_WAITING, tải lại trang, KHÔNG đăng xuất, giữ cài đặt & giữ activeSession!
        # Sau reload server trả về bản khớp hoặc chờ giữ nguyên session
        pg.click('#btnBannerUpdate')
        pg.wait_for_function("() => sessionStorage.getItem('dcoach_test_skip_waiting') === '1'", timeout=4000)
        pg.wait_for_timeout(500)
        pg.wait_for_selector('main', timeout=5000)
        pg.evaluate("sessionStorage.removeItem('dcoach_test_waiting')")
        after_state = pg.evaluate("""() => ({
          skipSent: sessionStorage.getItem('dcoach_test_skip_waiting'),
          auth: localStorage.getItem('dcoach_auth'),
          hue: localStorage.getItem('dcoach_hue'),
          skin: localStorage.getItem('dcoach_skin'),
          active: JSON.parse(localStorage.getItem('dcoach_active_session') || 'null'),
        })""")
        ok('7 Bấm Làm mới -> gửi SKIP_WAITING, tải lại KHÔNG đăng xuất, giữ cài đặt & buổi tập dở còn nguyên',
           after_state['skipSent'] == '1'
           and after_state['auth'] is not None
           and after_state['hue'] == '175'
           and after_state['skin'] == 'pixel'
           and after_state['active'] is not None
           and after_state['active']['sessionId'] == 'sess_live_1')

        # Coach xem "Có gì mới" dành riêng cho coach
        version_state['ver'] = 'v88'
        version_state['sw'] = 'dcoach-v88'
        version_state['app'] = '0.56'
        pg.evaluate("""() => {
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'c1' } }));
          localStorage.setItem('dcoach_seen_version', 'v87');
          localStorage.setItem('dcoach_tour_done_coach_app_tour', '2026-12-11');
        }""")
        pg.goto(base + '#/coach')
        pg.reload()
        pg.wait_for_selector('#whatsNewOverlay', timeout=6000)
        coach_wn = pg.locator('#whatsNewOverlay').text_content()
        ok('8 Coach thấy mục "Có gì mới" của v88', 'Có gì mới ở bản v88' in coach_wn)
        pg.click('#btnWhatsNewDone')

        ok('9 Không có lỗi JS phát sinh', len(errs) == 0)
        if errs:
            print('JS ERRORS:', errs)
    finally:
        ctx.close()
        browser.close()
    return R


def main():
    mode = 'all'
    if '--browser' in sys.argv:
        mode = sys.argv[sys.argv.index('--browser') + 1].lower()
    targets = ['chromium', 'webkit'] if mode == 'all' else [mode]

    port = 8796
    srv = subprocess.Popen(
        [sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '-d', ROOT],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(1)
    fake_base = open(FAKE, encoding='utf-8').read()
    results = []
    try:
        with sync_playwright() as p:
            for t in targets:
                results.extend(run_target(p, t, fake_base, port))
    finally:
        srv.terminate()

    for r in results:
        print(r)
    fails = [r for r in results if r.startswith('FAIL')]
    print(f'\nTONG: {len(results) - len(fails)}/{len(results)} PASS')
    if fails:
        sys.exit(1)


if __name__ == '__main__':
    main()
