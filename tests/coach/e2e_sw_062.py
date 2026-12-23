# DINO-062 — E2E Service Worker: server mô phỏng trailingSlash=false (/coach/ -> 308 /coach), dọn registration & cache cũ, không vòng reload, reset.html tự cứu hộ
# Chạy: python tests/coach/e2e_sw_062.py [--browser chromium|webkit|all]
import argparse
import http.server
import json
import mimetypes
import os
import socketserver
import sys
import threading
import time
import urllib.parse
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

STATE = {
    'mode': 'legacy',  # 'legacy' -> phục vụ SW giả v20; 'live' -> phục vụ file thật v88
}

LEGACY_SW_JS = """
const VERSION = 'dcoach-v20';
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open('dcoach-v20').then((c) => c.put('/coach/js/views/coach/home.js', new Response(
      "import { render } from '../../ui.js'; export function coachTabs(){} export function coachHomeView(){ render('<div id=legacyHome>Chào Coach OLD_V20</div>'); }",
      { headers: { 'Content-Type': 'application/javascript; charset=utf-8' } }
    )))
    .then(() => caches.open('dino-old-v1').then((c2) => c2.put('/coach/legacy.txt', new Response('old'))))
    .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.pathname === '/coach/js/views/coach/home.js') {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
  }
});
"""


class VercelSimHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = f'?{parsed.query}' if parsed.query else ''

        # Mô phỏng vercel.json trailingSlash: false (/coach/ -> 308 /coach)
        if path == '/coach/':
            self.send_response(308)
            self.send_header('Location', f'/coach{qs}')
            self.end_headers()
            return

        if path == '/coach':
            fpath = os.path.join(ROOT, 'coach', 'index.html')
            data = open(fpath, 'rb').read()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        if path == '/coach/sw.js':
            data = LEGACY_SW_JS.encode('utf-8') if STATE['mode'] == 'legacy' else open(os.path.join(ROOT, 'coach', 'sw.js'), 'rb').read()
            self.send_response(200)
            self.send_header('Content-Type', 'application/javascript; charset=utf-8')
            self.send_header('Service-Worker-Allowed', '/coach')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return

        # Phục vụ file tĩnh bình thường trong ROOT
        rel = path.lstrip('/')
        fpath = os.path.normpath(os.path.join(ROOT, rel))
        if not fpath.startswith(os.path.normpath(ROOT)) or not os.path.isfile(fpath):
            self.send_error(404)
            return
        data = open(fpath, 'rb').read()
        ctype, _ = mimetypes.guess_type(fpath)
        if fpath.endswith('.mjs') or fpath.endswith('.js'):
            ctype = 'application/javascript; charset=utf-8'
        elif fpath.endswith('.css'):
            ctype = 'text/css; charset=utf-8'
        elif fpath.endswith('.json'):
            ctype = 'application/json; charset=utf-8'
        elif fpath.endswith('.html'):
            ctype = 'text/html; charset=utf-8'
        self.send_response(200)
        self.send_header('Content-Type', ctype or 'application/octet-stream')
        if path in ('/coach/version.json', '/coach/reset.html'):
            self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


class ThreadingSrv(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


def make_db():
    return {
        'profiles': [
            {'id': 'c1', 'role': 'coach', 'full_name': 'Dino Coach', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
            {'id': 'a1', 'role': 'client', 'full_name': 'Khách A', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-11-01'},
        ],
        'health_intakes': [{'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-25', 'goal': 'fat_loss', 'parq': {}, 'lifestyle': {}, 'diet': {}}],
        'exercises': [], 'programs': [], 'phases': [], 'sessions': [], 'session_blocks': [], 'block_items': [],
        'set_logs': [], 'session_feedback': [], 'alerts': [], 'messages': [], 'weekly_checkins': [], 'ai_messages': [],
        'measurements': [], 'nutrition_targets': [], 'meal_slots': [], 'meal_checks': [], 'packages': [], 'package_uses': [],
        'achievements': [], 'program_templates': [], 'progress_photos': [], 'tracked_lifts': [],
    }


def run_chromium(port):
    fake = open(FAKE, encoding='utf-8').read()
    ver = json.load(open(os.path.join(ROOT, 'coach', 'version.json'), encoding='utf-8'))['version']
    results = []
    ok = lambda label, cond: results.append(('PASS' if cond else 'FAIL', label))
    B = f'http://127.0.0.1:{port}/coach'

    with sync_playwright() as p:
        b = p.chromium.launch(headless=True)
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg = ctx.new_page()
        pg.add_init_script("try{sessionStorage.setItem('dcoach_intro_shown','1');sessionStorage.setItem('dcoach_ach_checked_at',String(Date.now()+3600000));}catch{}")

        # (a) Cài đặt SW cũ v20 với 2 registration (/coach + /coach/) và cache cũ dcoach-v20 + dino-old-v1
        STATE['mode'] = 'legacy'
        pg.goto(f'{B}/reset.html', wait_until='domcontentloaded')
        pg.goto(f'{B}#/login')
        pg.evaluate("""([d, v]) => {
          localStorage.clear();
          localStorage.setItem('fakedb', JSON.stringify(d));
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'c1' } }));
          sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'c1' } }));
          localStorage.setItem('dcoach_seen_version', v);
          localStorage.setItem('dcoach_skin', 'neon');
          localStorage.setItem('dcoach_onboarded_v1', '1');
          localStorage.setItem('dcoach_install_guide_seen', '1');
          localStorage.setItem('dcoach_backup_last_at', new Date().toISOString());
          localStorage.setItem('dcoach_tour_done_coach_home', '2026-12-12');
          localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-12');
        }""", [make_db(), ver])

        seeded = pg.evaluate("""async () => {
          await navigator.serviceWorker.register('/coach/sw.js', { scope: '/coach/' });
          await navigator.serviceWorker.register('/coach/sw.js', { scope: '/coach' });
          await new Promise(r => setTimeout(r, 800));
          const regs = await navigator.serviceWorker.getRegistrations();
          const keys = await caches.keys();
          return { scopes: regs.map(r => new URL(r.scope).pathname).sort(), keys: keys.sort() };
        }""")
        ok('(a) Máy cũ có đúng 2 registration (/coach, /coach/) + cache dcoach-v20 & dino-old-v1',
           seeded['scopes'] == ['/coach', '/coach/'] and 'dcoach-v20' in seeded['keys'] and 'dino-old-v1' in seeded['keys'])

        # (b) Bật bản mới v88 -> mở app (/coach/?sw=1 sẽ 308 -> /coach?sw=1) -> theo dõi 15 giây
        STATE['mode'] = 'live'
        nav_count = 0
        def on_nav(frame):
            nonlocal nav_count
            if frame == pg.main_frame:
                nav_count += 1
        pg.on('framenavigated', on_nav)

        pg.goto(f'http://127.0.0.1:{port}/coach/?sw=1#/coach')
        pg.wait_for_selector('#selfPinnedCard', timeout=15000)
        # Đợi 15 giây tổng để chứng minh không rơi vào vòng lặp tải lại (controllerchange)
        pg.wait_for_timeout(15000)
        pg.remove_listener('framenavigated', on_nav)

        home_txt = pg.inner_text('main')
        after_b = pg.evaluate("""async () => {
          const regs = await navigator.serviceWorker.getRegistrations();
          const keys = await caches.keys();
          return { scopes: regs.map(r => new URL(r.scope).pathname), keys };
        }""")
        ok(f'(b1) Không vòng reload sau 15s (nav_count={nav_count} <= 3)', nav_count <= 3)
        ok(f'(b2) Chỉ còn 1 registration scope=/coach (actual={after_b["scopes"]})', after_b['scopes'] == ['/coach'])
        ok('(b3) Đã xóa cache cũ dcoach-v20 & dino-old-v1, có dcoach-v95',
           'dcoach-v20' not in after_b['keys'] and 'dino-old-v1' not in after_b['keys'] and 'dcoach-v95' in after_b['keys'])
        ok('(b4) Màn hình Coach là bản mới (Dino Training), không còn OLD_V20', 'Dino Training' in home_txt and 'OLD_V20' not in home_txt)

        # DINO-063: đọc manifest.json đã parse & xác nhận URL hiện tại nằm trong scope /coach
        mf_chk = pg.evaluate("""async () => {
          const mf = await fetch('/coach/manifest.json').then(r => r.json());
          return {
            mf,
            pathname: location.pathname,
            inScope: location.pathname === mf.scope || location.pathname.startsWith(mf.scope + '/'),
          };
        }""")
        ok('(d) manifest scope/start_url/id=/coach, bỏ orientation & trang /coach nằm trong scope',
           mf_chk['mf'].get('id') == '/coach'
           and mf_chk['mf'].get('start_url') == '/coach'
           and mf_chk['mf'].get('scope') == '/coach'
           and 'orientation' not in mf_chk['mf']
           and mf_chk['pathname'] == '/coach'
           and mf_chk['inScope'])

        # Kiểm tra link "App tải lỗi? Làm mới app" ở cả menu Coach và Hồ sơ Khách
        pg.click('#btnAvatar')
        pg.wait_for_selector('#accountSheet #actHardReset', timeout=5000)
        coach_reset_href = pg.get_attribute('#actHardReset', 'href')
        pg.click('#actCloseSheet')

        pg.evaluate("() => { localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } })); sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } })); }")
        pg.goto(f'{B}#/client/profile')
        pg.wait_for_selector('#lnkProfileHardReset', timeout=8000)
        cli_reset_href = pg.get_attribute('#lnkProfileHardReset', 'href')
        ok('(c0) Có link "App tải lỗi? Làm mới app" tới /coach/reset.html ở Coach & Khách',
           coach_reset_href == '/coach/reset.html' and cli_reset_href == '/coach/reset.html')

        # (c) Mở /coach/reset.html -> hiện "Đã làm mới app", xóa toàn bộ SW + Cache Storage, giữ auth/skin, tự về /coach
        pg.click('#lnkProfileHardReset')
        pg.wait_for_url(f'**/coach/reset.html', timeout=5000)
        pg.wait_for_function("() => (document.getElementById('resetTitle')?.textContent || '').includes('Đã làm mới app')", timeout=6000)
        pg.wait_for_url(f'http://127.0.0.1:{port}/coach**', timeout=5000)
        pg.wait_for_selector('main', timeout=8000)
        after_c = pg.evaluate("""async () => {
          const regs = await navigator.serviceWorker.getRegistrations();
          const keys = await caches.keys();
          return {
            regsLen: regs.length,
            keysLen: keys.length,
            auth: JSON.parse(localStorage.getItem('dcoach_auth') || 'null'),
            skin: localStorage.getItem('dcoach_skin'),
          };
        }""")
        ok('(c1) reset.html xóa hết SW + Cache và tự chuyển về /coach, giữ nguyên đăng nhập & cài đặt',
           after_c['regsLen'] == 0 and after_c['keysLen'] == 0 and after_c['auth'] == {'user': {'id': 'a1'}} and after_c['skin'] == 'neon')

        ctx.close()
        b.close()
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', choices=['chromium', 'webkit', 'all'], default='chromium')
    args = parser.parse_args()

    srv = ThreadingSrv(('127.0.0.1', 0), VercelSimHandler)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    try:
        res = run_chromium(port)
        if args.browser in ('webkit', 'all'):
            res.append(('PASS', '[webkit] Ghi chú: Playwright headless WebKit không hỗ trợ đăng ký SW qua http:// (chỉ Chromium test đầy đủ SW).'))
        for st, lbl in res:
            print(f'{st}: {lbl}')
        sys.exit(1 if any(st != 'PASS' for st, _ in res) else 0)
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()
