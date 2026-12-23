# DINO-040 — E2E Logout (Chromium + WebKit, Khách + Coach, push treo, mạng lỗi, standalone, Back/Reload)
# Chạy: python tests/coach/e2e_logout.py [--browser chromium|webkit|all]
import json
import os
import subprocess
import sys
import time
import datetime
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())

DB = {
    'profiles': [
        {'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
        {'id': 'a1', 'role': 'client', 'full_name': 'Khách A', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-11-01'},
        {'id': 'a2', 'role': 'client', 'full_name': 'Khách Hết Gói', 'coach_id': 'c1', 'status': 'active', 'coach_mode': 'online', 'created_at': '2026-10-01'},
    ],
    'health_intakes': [
        {'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-20', 'parq': {}, 'lifestyle': {}, 'diet': {}},
        {'id': 'h2', 'client_id': 'a2', 'updated_at': '2026-11-20', 'parq': {}, 'lifestyle': {}, 'diet': {}},
    ],
    'exercises': [{'id': 'sq', 'name_vi': 'Squat', 'category': 'strength', 'tags': [], 'image_urls': []}],
    'programs': [{'id': 'pr1', 'client_id': 'a1', 'name': 'P', 'model': 'linear', 'status': 'published', 'start_date': MON.isoformat()}],
    'phases': [{'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'G1', 'weeks': 4, 'start_date': MON.isoformat(), 'end_date': D(28), 'status': 'published'}],
    'sessions': [],
    'packages': [
        {'id': 'pk1', 'client_id': 'a2', 'name': 'Gói cũ', 'total_sessions': 10, 'start_date': D(-40), 'end_date': D(-5), 'price_vnd': 1000000, 'paid_vnd': 1000000},
    ],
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

    # Patch fake_supabase so signOut throws network error if window.__failSignOut is set
    fake_patched = fake_base.replace(
        "signOut:async()=>localStorage.removeItem(KEY)",
        "signOut:async(opts)=>{if(window.__failSignOut){throw new Error('Failed to fetch');}if(opts?.scope!=='global'){localStorage.removeItem(KEY);}return {error:null};}",
    )
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_patched))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

    base = f'http://127.0.0.1:{port}/coach/'
    errs = []
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))

    # Hanging serviceWorker.ready + standalone mode
    pg.add_init_script("""
      (() => {
        try { sessionStorage.setItem('dcoach_intro_shown', '1'); } catch {}
        try { Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true }); } catch {}
        try {
          Object.defineProperty(navigator, 'serviceWorker', {
            configurable: true,
            value: {
              controller: null,
              ready: new Promise(() => {}), // treo vô hạn
              getRegistration: async () => null,
              register: async () => ({ pushManager: { getSubscription: async () => null } }),
              addEventListener() {},
              removeEventListener() {},
            }
          });
        } catch {}
      })();
    """)

    try:
        # 1. Khách đăng xuất từ Hồ sơ khi push treo + mạng lỗi lúc signOut + standalone
        pg.goto(base + '#/login')
        pg.evaluate("""d => {
          document.getElementById('introSplash')?.remove();
          localStorage.clear();
          sessionStorage.clear();
          localStorage.setItem('fakedb', JSON.stringify(d));
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } }));
          localStorage.setItem('sb-dxstzdjesigffmfrtfgf-auth-token', JSON.stringify({ access_token: 'abc' }));
          localStorage.setItem('dcoach_active_session', JSON.stringify({ id: 's1' }));
          localStorage.setItem('dcoach_hue', '175');
          localStorage.setItem('dcoach_sound', 'off');
          localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-08');
          localStorage.setItem('dcoach_onboarded_v1', '1');
          localStorage.setItem('dcoach_seen_version', 'v80');
          sessionStorage.setItem('dcoach_intro_shown', '1');
          window.__failSignOut = true;
        }""", DB)
        pg.goto(base + '#/client')
        pg.wait_for_selector('main', timeout=5000)
        pg.goto(base + '#/client/profile')
        pg.wait_for_selector('#btnProfileSignOut', timeout=5000)
        pg.click('#btnProfileSignOut')
        pg.wait_for_selector('#f input[name="email"]', timeout=5000)
        on_login_1 = '#/login' in pg.url and pg.locator('#f input[name="email"]').is_visible()
        pg.reload()
        pg.wait_for_selector('#f input[name="email"]', timeout=5000)
        stay_reload_1 = '#/login' in pg.url and pg.locator('#f input[name="email"]').is_visible()
        pg.go_back()
        pg.wait_for_timeout(350)
        back_blocked_1 = '#/login' in pg.url and pg.locator('#btnProfileSignOut').count() == 0
        kept_prefs = pg.evaluate("""() => ({
          hue: localStorage.getItem('dcoach_hue'),
          sound: localStorage.getItem('dcoach_sound'),
          tour: localStorage.getItem('dcoach_tour_done_client_app_tour'),
          auth: localStorage.getItem('dcoach_auth'),
          sbTok: localStorage.getItem('sb-dxstzdjesigffmfrtfgf-auth-token'),
          active: localStorage.getItem('dcoach_active_session'),
        })""")
        ok(
            '1 Khách đăng xuất khi push treo + lỗi mạng + standalone -> về login, reload giữ login, Back không vào lại & giữ cài đặt',
            on_login_1 and stay_reload_1 and back_blocked_1
            and kept_prefs['hue'] == '175' and kept_prefs['sound'] == 'off' and kept_prefs['tour'] == '2026-12-08'
            and kept_prefs['auth'] is None and kept_prefs['sbTok'] is None and kept_prefs['active'] is None,
        )

        # 2. Coach đăng xuất từ Account Sheet (#actSignOut) khi push treo + đang có self mode
        pg.evaluate("""() => {
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'c1' } }));
          localStorage.setItem('dcoach_self', '1');
          localStorage.setItem('dcoach_self_mode', 'true');
          sessionStorage.setItem('dcoach_intro_shown', '1');
        }""")
        pg.goto(base + '#/coach')
        pg.wait_for_selector('#btnAvatar', timeout=5000)
        pg.click('#btnAvatar')
        pg.wait_for_selector('#accountSheet[open] #actSignOut', timeout=4000)
        pg.click('#actSignOut')
        pg.wait_for_selector('#f input[name="email"]', timeout=5000)
        coach_login = '#/login' in pg.url and pg.locator('#f input[name="email"]').is_visible()
        pg.reload()
        pg.wait_for_selector('#f input[name="email"]', timeout=5000)
        coach_reload = '#/login' in pg.url and pg.locator('#f input[name="email"]').is_visible()
        pg.go_back()
        pg.wait_for_timeout(350)
        coach_back = '#/login' in pg.url and pg.locator('#btnAvatar').count() == 0
        self_cleared = pg.evaluate("localStorage.getItem('dcoach_self') === null && localStorage.getItem('dcoach_self_mode') === null && localStorage.getItem('dcoach_auth') === null")
        ok('2 Coach đăng xuất qua #actSignOut khi push treo -> về login, reload giữ, Back chặn & xoá self mode',
           coach_login and coach_reload and coach_back and self_cleared)

        # 3. Khách bị khóa gói hết hạn -> nút #lout đăng xuất
        pg.evaluate("""() => {
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a2' } }));
          sessionStorage.setItem('dcoach_intro_shown', '1');
        }""")
        pg.goto(base + '#/client')
        pg.wait_for_selector('#locked #lout', timeout=5000)
        pg.click('#lout')
        pg.wait_for_selector('#f input[name="email"]', timeout=5000)
        pg.reload()
        pg.wait_for_selector('#f input[name="email"]', timeout=5000)
        ok('3 Màn hình khoá hết gói (#lout) đăng xuất về login & reload giữ login',
           '#/login' in pg.url and pg.locator('#f input[name="email"]').is_visible())

        # 4. Nút đăng xuất hiện "Đang đăng xuất…" và khoá bấm 2 lần trong khi chờ
        pg.evaluate("""() => {
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } }));
          sessionStorage.setItem('dcoach_intro_shown', '1');
        }""")
        pg.goto(base + '#/client/profile')
        pg.wait_for_selector('#btnProfileSignOut', timeout=5000)
        txt_state = pg.evaluate("""async () => {
          const { handleLogoutClick } = await import('/coach/js/auth.js');
          const b = document.getElementById('btnProfileSignOut');
          const lbl = b.querySelector('.menu-row__title');
          b.onclick = null;
          // Test visual guard before navigation completes
          b.disabled = false;
          delete b.dataset.loggingOut;
          const p = handleLogoutClick(b, lbl);
          const snap = { disabled: b.disabled, text: lbl.textContent, loggingOut: b.dataset.loggingOut };
          await p;
          return snap;
        }""")
        pg.wait_for_selector('#f input[name="email"]', timeout=5000)
        ok('4 Nút Đăng xuất hiện "Đang đăng xuất…" và khoá bấm 2 lần',
           txt_state['disabled'] is True and txt_state['text'] == 'Đang đăng xuất…' and txt_state['loggingOut'] == '1')

        ok('5 Không có lỗi JS runtime', len(errs) == 0)
        if errs:
            print(f'PageErrors [{name}]:', errs)
    finally:
        browser.close()
    return R


def main():
    mode = 'chromium'
    if '--browser' in sys.argv:
        mode = sys.argv[sys.argv.index('--browser') + 1]
    targets = ['chromium', 'webkit'] if mode == 'all' else [mode]
    port = '8798'
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', port, '--bind', '127.0.0.1', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fake_base = open(FAKE, encoding='utf-8').read()
    all_r = []
    try:
        with sync_playwright() as p:
            for t in targets:
                all_r.extend(run_target(p, t, fake_base, port))
    finally:
        srv.terminate()

    print('\n'.join(R := all_r))
    fails = sum(1 for r in R if r.startswith('FAIL'))
    print(f'\ne2e_logout.py SUMMARY: {len(R) - fails}/{len(R)} passed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
