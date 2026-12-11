# DINO-025a / DINO-046 / DINO-047 — Test E2E Màn mở đầu DINOMET (intro.js)
# Chạy từ gốc repo: python tests/coach/e2e_intro.py
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

PORT = '8791'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT, '--bind', '127.0.0.1', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)

fake = open(FAKE, encoding='utf-8').read()
R = []
def ok(name, cond):
    status = 'PASS' if cond else 'FAIL'
    R.append(f"{status} {name}")
    print(f"[{status}] {name}", flush=True)

A = 'a1'
db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Dino", "coach_id": None, "status": "active", "created_at": "2026-11-01"},
        {"id": A, "role": "client", "full_name": "Khách A", "coach_id": "c1", "status": "active", "created_at": "2026-11-20"},
    ],
    "health_intakes": [{"id": "h1", "client_id": A, "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}}],
}
B = f'http://127.0.0.1:{PORT}/coach/'
BROWSER = os.environ.get('DCOACH_BROWSER', 'chromium').lower()
errs = []

try:
    with sync_playwright() as p:
        if BROWSER == 'webkit':
            b = p.webkit.launch(headless=True)
            dev_opts = dict(p.devices['iPhone 13'])
        else:
            b = p.chromium.launch(headless=True)
            dev_opts = {'viewport': {'width': 390, 'height': 844}}
        ctx = b.new_context(**dev_opts)
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

        # 1. Chưa đăng nhập + âm thanh BẬT → tap_gate hiện poster đầy đủ (không SVG vẽ dở), xóa dcoach_intro_day cũ
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.add_init_script("""
            localStorage.setItem('dcoach_intro_day', '2026-12-01');
            localStorage.setItem('dcoach_sound', 'on');
        """)
        pg.goto(B + '#/login')
        pg.wait_for_selector('#introSplash.intro-gate', timeout=4000)
        has_poster = pg.locator('#introSplash .intro-poster-img[src*="dinomet-intro-poster.jpg"]').count() == 1
        no_svg_draw = pg.locator('#introSplash .intro-mark-m').count() == 0
        ok('1 Chưa đăng nhập + âm thanh bật: tap_gate hiện poster đầy đủ, không còn SVG vẽ dở', has_poster and no_svg_draw)
        pg.click('#introSplash')
        pg.wait_for_selector('#introSplash.intro-running #introVideo', timeout=4000)
        pg.wait_for_selector('#introSplash', state='detached', timeout=10000)
        shown = pg.evaluate("sessionStorage.getItem('dcoach_intro_shown')")
        old_day = pg.evaluate("localStorage.getItem('dcoach_intro_day')")
        ok('2 Chạm vào → video chạy và vào app, đặt dcoach_intro_shown=1 và xóa dcoach_intro_day cũ', shown == '1' and old_day is None)
        pg.close()

        # 1b. Chưa đăng nhập + âm thanh TẮT → silent tự chạy video muted, không cần chạm
        pg1b = ctx.new_page()
        pg1b.on('pageerror', lambda e: errs.append(str(e)))
        pg1b.add_init_script("localStorage.setItem('dcoach_sound', 'off');")
        pg1b.goto(B + '#/login', wait_until='networkidle')
        pg1b.wait_for_selector('#introSplash.intro-running #introVideo', timeout=4000)
        is_muted = pg1b.evaluate("document.getElementById('introVideo')?.muted === true")
        ok('2b Chưa đăng nhập + âm thanh tắt: chạy video muted silent, không màn chờ chạm',
           pg1b.locator('#introSplash.intro-gate').count() == 0 and is_muted)
        pg1b.close()

        # 2. Reload trong cùng tab: KHÔNG hiện lại intro
        pg2 = ctx.new_page()
        pg2.on('pageerror', lambda e: errs.append(str(e)))
        pg2.add_init_script("sessionStorage.setItem('dcoach_intro_shown', '1');")
        pg2.goto(B + '#/login', wait_until='networkidle')
        pg2.reload(wait_until='networkidle')
        pg2.wait_for_selector('#f', timeout=6000)
        ok('3 Reload cùng tab: không hiện lại intro', pg2.locator('#introSplash').count() == 0)
        pg2.close()

        # 3. Đã đăng nhập + âm thanh BẬT + theme Sáng → màn chào LUÔN TỐI (#0B0B0E), poster đầy đủ + nút Bỏ qua
        pg3 = ctx.new_page()
        pg3.on('pageerror', lambda e: errs.append(str(e)))
        pg3.add_init_script(f"""
            if (!localStorage.getItem('fakedb')) localStorage.setItem('fakedb', {repr(__import__('json').dumps(db))});
            localStorage.setItem('dcoach_sound', 'on');
            localStorage.setItem('dcoach_theme_mode', 'light');
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({{user: {{id: '{A}'}}}}));
        """)
        pg3.goto(B + '#/client')
        pg3.wait_for_selector('#introSplash.intro-gate', timeout=4000)
        gate_text = pg3.inner_text('#introSplash')
        bg_col = pg3.evaluate("getComputedStyle(document.getElementById('introSplash')).backgroundColor")
        has_fixed_poster = pg3.locator('#introSplash .intro-poster-img[data-art-fixed]').count() == 1
        app_underneath = pg3.locator('main').inner_html()
        ok('4 Đã đăng nhập + âm thanh bật (light theme): màn chờ luôn tối (#040405, DINO-052) + poster đầy đủ',
           'chạm để vào' in gate_text.lower() and 'bỏ qua' in gate_text.lower() and has_fixed_poster and ('4, 4, 5' in bg_col) and len(app_underneath) > 0)
        pg3.click('#introSplash')
        pg3.wait_for_selector('#introSplash.intro-running #introVideo', timeout=4000)
        ok('5 Chạm màn chờ → chạy video intro', pg3.locator('#introSplash #introVideo').count() == 1)
        pg3.wait_for_selector('#introSplash', state='detached', timeout=10000)
        pg3.close()

        # 4. Nút "Bỏ qua" vào thẳng app ngay lập tức
        pg4 = ctx.new_page()
        pg4.on('pageerror', lambda e: errs.append(str(e)))
        pg4.add_init_script(f"""
            localStorage.setItem('dcoach_sound', 'on');
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({{user: {{id: '{A}'}}}}));
        """)
        pg4.goto(B + '#/client')
        pg4.wait_for_selector('#introSkip', timeout=4000)
        pg4.click('#introSkip')
        pg4.wait_for_selector('#introSplash', state='detached', timeout=2500)
        ok('6 Bấm "Bỏ qua": vào thẳng app ngay lập tức', pg4.locator('#introSplash').count() == 0)
        pg4.close()

        # 5. Đã đăng nhập + âm thanh TẮT → không màn chờ, chạy video không tiếng
        pg5 = ctx.new_page()
        pg5.on('pageerror', lambda e: errs.append(str(e)))
        pg5.add_init_script(f"""
            localStorage.setItem('dcoach_sound', 'off');
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({{user: {{id: '{A}'}}}}));
        """)
        pg5.goto(B + '#/client', wait_until='networkidle')
        pg5.wait_for_selector('#introSplash.intro-running #introVideo', timeout=4000)
        ok('7 Đã đăng nhập + âm thanh tắt: không màn chờ chạm', pg5.locator('#introSplash.intro-gate').count() == 0)
        pg5.close()

        # 6. prefers-reduced-motion → bỏ qua hoàn toàn
        ctx_rm = b.new_context(**dev_opts, reduced_motion='reduce')
        ctx_rm.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx_rm.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg6 = ctx_rm.new_page()
        pg6.on('pageerror', lambda e: errs.append(str(e)))
        pg6.goto(B + '#/login', wait_until='networkidle')
        pg6.wait_for_selector('#f', timeout=8000)
        ok('8 prefers-reduced-motion: không hiện intro', pg6.locator('#introSplash').count() == 0)
        ctx_rm.close()

        # 7. Mô phỏng video lỗi (404) → hiện poster fallback 1,2s rồi vẫn vào app bình thường
        ctx_err = b.new_context(**dev_opts)
        ctx_err.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx_err.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        ctx_err.route('**/coach/media/*.mp4', lambda r: r.fulfill(status=404, body='not found'))
        pg_err = ctx_err.new_page()
        pg_err.on('pageerror', lambda e: errs.append(str(e)))
        extra_err_js = "HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('NotSupportedError'));" if BROWSER == 'webkit' else ""
        pg_err.add_init_script("localStorage.setItem('dcoach_sound', 'off'); localStorage.setItem('dcoach_skin', 'neon');" + extra_err_js)
        pg_err.goto(B + '#/login')
        pg_err.wait_for_selector('#introSplash', state='detached', timeout=9000)
        pg_err.wait_for_selector('#f', timeout=4000)
        ok('11 Video lỗi 404 → fallback poster rồi vào app, không bị kẹt', pg_err.locator('#f').count() == 1 and pg_err.locator('#introSplash').count() == 0)
        ctx_err.close()

        # 8. Skin Pixel giữ nguyên intro pixel 8-bit, không dùng <video>
        pg_px = ctx.new_page()
        pg_px.on('pageerror', lambda e: errs.append(str(e)))
        pg_px.add_init_script("localStorage.setItem('dcoach_sound', 'off'); localStorage.setItem('dcoach_skin', 'pixel');")
        pg_px.goto(B + '#/login')
        pg_px.wait_for_selector('#introSplash.intro-running .intro-px-svg', timeout=4000)
        has_px = pg_px.locator('#introSplash .intro-px-svg').count() == 1 and pg_px.locator('#introSplash video').count() == 0
        ok('12 Skin Pixel: giữ intro pixel (lưới 34x32 DINO-052), không dùng video', has_px)
        pg_px.wait_for_selector('#introSplash', state='detached', timeout=5000)
        pg_px.close()

        ok('9 Không có lỗi JS runtime', len(errs) == 0)

        # 9. ?debug=1 hiện hộp lỗi góc dưới khi có lỗi runtime, ?debug=0 tắt đi
        pg7 = ctx.new_page()
        pg7.add_init_script("sessionStorage.setItem('dcoach_intro_shown', '1');")
        pg7.goto(B + '?debug=1#/login', wait_until='networkidle')
        pg7.wait_for_selector('#f', timeout=8000)
        pg7.evaluate("setTimeout(() => { throw new Error('test_debug_err'); }, 20)")
        pg7.wait_for_selector('#dinoDebugBox', timeout=3000)
        dbg_txt = pg7.inner_text('#dinoDebugBox')
        pg7.click('#dinoDebugClose')
        dbg_saved = pg7.evaluate("localStorage.getItem('dcoach_debug')")
        pg7.goto(B + '?debug=0#/login', wait_until='networkidle')
        pg7.wait_for_selector('#f', timeout=8000)
        dbg_cleared = pg7.evaluate("localStorage.getItem('dcoach_debug')")
        ok('10 ?debug=1 hiện hộp lỗi góc dưới, Đóng ẩn hộp và ?debug=0 tắt debug',
           'test_debug_err' in dbg_txt and dbg_saved == '1' and pg7.locator('#dinoDebugBox').count() == 0 and dbg_cleared is None)

        b.close()
finally:
    srv.terminate()

print('\n'.join(R))
if errs:
    print('ERRORS:', errs)
sys.exit(0 if all(r.startswith('PASS') for r in R) else 1)
