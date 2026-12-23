# DINO-025a — Test E2E Mini-bar buổi tập & Công cụ trong buổi
# Chạy từ gốc repo: python tests/coach/e2e_minibar.py
import subprocess, time, os, sys, json, datetime
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

PORT = '8792'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT, '--bind', '127.0.0.1', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)

fake = open(FAKE, encoding='utf-8').read()
R = []
def ok(name, cond):
    status = 'PASS' if cond else 'FAIL'
    R.append(f"{status} {name}")
    print(f"[{status}] {name}", flush=True)

T = datetime.date.today()
MON = T - datetime.timedelta(days=T.weekday())
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
A = 'a1'
db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Dino", "coach_id": None, "status": "active", "created_at": "2026-11-01"},
        {"id": A, "role": "client", "full_name": "Khách A", "coach_id": "c1", "status": "active", "created_at": "2026-11-20"},
    ],
    "health_intakes": [{"id": "h1", "client_id": A, "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": [
        {"id": "sq", "name_vi": "Squat tạ đòn", "category": "strength", "primary_muscles": ["quadriceps"], "tags": [], "image_urls": []},
    ],
    "programs": [{"id": "pr1", "client_id": A, "name": "P", "model": "linear", "status": "published", "start_date": MON.isoformat()}],
    "phases": [{"id": "ph1", "client_id": A, "program_id": "pr1", "order_no": 1, "name": "Nền tảng", "weeks": 4, "start_date": MON.isoformat(), "end_date": D(30), "status": "published"}],
    "sessions": [{"id": "s1", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": T.weekday() + 1, "scheduled_on": D(0), "title": "Buổi chân", "session_type": "strength"}],
    "session_blocks": [{"id": "b_a", "client_id": A, "session_id": "s1", "order_no": 1, "label": "A", "block_type": "straight"}],
    "block_items": [{"id": "i_sq", "client_id": A, "block_id": "b_a", "exercise_id": "sq", "order_no": 1, "sets": 4, "reps_min": 6, "reps_max": 8, "load_kg": 100, "rest_sec": 90, "progression_rule": {"type": "none"}}],
}
B = f'http://127.0.0.1:{PORT}/coach/'
errs = []

def go_hash(pg, h):
    pg.evaluate("h => { location.hash = h; }", h)
    try:
        pg.wait_for_selector('#confirmModal[open] #dlgConfirm', timeout=500)
        pg.click('#confirmModal #dlgConfirm')
    except Exception:
        pass

try:
    with sync_playwright() as p:
        if os.environ.get('DCOACH_BROWSER', 'chromium').lower() == 'webkit':
            b = p.webkit.launch(headless=True)
            ctx = b.new_context(**p.devices['iPhone 13'])
        else:
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(viewport={'width': 390, 'height': 844})
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.add_init_script(f"""
            if (!localStorage.getItem('fakedb')) localStorage.setItem('fakedb', {repr(json.dumps(db))});
            localStorage.setItem('dcoach_onboarded_v1', '1');
            localStorage.setItem('dcoach_seen_version', 'v80');
            sessionStorage.setItem('dcoach_intro_shown', '1');
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({{user: {{id: '{A}'}}}}));
        """)

        # 1. Mở buổi tập & tick hiệp 1 -> lưu active session + hiện #restbar, KHÔNG hiện mini-bar trong trang tập
        pg.goto(B + '#/client/session/s1')
        pg.wait_for_selector('[data-item=i_sq] tr[data-set="1"] [data-done]', timeout=5000)
        pg.click('[data-item=i_sq] tr[data-set="1"] [data-done]')
        pg.wait_for_selector('#restbar', timeout=3000)
        active = pg.evaluate("JSON.parse(localStorage.getItem('dcoach_active_session') || 'null')")
        ok('1 Lưu dcoach_active_session khi tick hiệp + đồng hồ nghỉ',
           active and active['sessionId'] == 's1' and active['exName'] == 'Squat tạ đòn' and active['lastLoad'] == 100 and active['restEndsAt'] > 0 and pg.locator('#activeMiniBar').count() == 0)

        # 2. Mở sheet Công cụ ngay khi đang đếm nghỉ -> điền sẵn 100kg, không hiện WOD, đồng hồ vẫn chạy
        r_before = pg.inner_text('#rleft')
        pg.click('#btnLogTools')
        pg.wait_for_selector('#toolsSheet[open]', timeout=3000)
        pl_val = pg.input_value('#toolsSheet #pl_target')
        has_wod = pg.locator('#toolsSheet #doWod').count() > 0
        pg.wait_for_timeout(1200)
        pg.click('#toolsSheetClose')
        pg.wait_for_selector('#toolsSheet[open]', state='detached', timeout=2000)
        r_after = pg.inner_text('#rleft')
        ok('2 Sheet Công cụ trong buổi: điền sẵn 100 kg, không có WOD, đồng hồ nghỉ vẫn chạy',
           pl_val == '100' and not has_wod and pg.locator('#restbar').is_visible() and r_after != r_before)

        # 3. Rời sang tab Trang chủ (#/client) -> xác nhận rời nháp → ẩn #restbar, hiện #activeMiniBar phía trên tabbar, đếm ngược mm:ss
        go_hash(pg, '#/client')
        pg.wait_for_selector('#activeMiniBar', timeout=4000)
        has_class = pg.evaluate("document.body.classList.contains('has-minibar')")
        t1 = pg.inner_text('#minibarClock')
        pg.wait_for_timeout(1200)
        t2 = pg.inner_text('#minibarClock')
        mb_box = pg.locator('#activeMiniBar').bounding_box()
        tb_box = pg.locator('#tabbar').bounding_box()
        ok('3 Sang tab khác: ẩn #restbar, hiện #activeMiniBar phía trên tabbar và đếm ngược',
           pg.locator('#restbar').count() == 0 and has_class and t1 != t2 and mb_box['y'] + mb_box['height'] <= tb_box['y'])

        # 4. Bấm vào mini-bar -> quay lại đúng #/client/session/s1 và khôi phục #restbar
        pg.click('#activeMiniBar .minibar__info')
        pg.wait_for_selector('#log', timeout=4000)
        pg.wait_for_selector('#restbar', timeout=3000)
        ok('4 Chạm mini-bar: quay về buổi tập + giữ nguyên đồng hồ nghỉ', '#/client/session/s1' in pg.url and pg.locator('#activeMiniBar').count() == 0)

        # 5. Đẩy restEndsAt còn 1800ms trên tab Ăn -> hết giờ nhấp nháy .minibar--flash + "Hết nghỉ!"
        pg.evaluate("""
            const d = JSON.parse(localStorage.getItem('dcoach_active_session'));
            d.restEndsAt = Date.now() + 1800;
            localStorage.setItem('dcoach_active_session', JSON.stringify(d));
        """)
        go_hash(pg, '#/client/eat')
        pg.wait_for_selector('#activeMiniBar.minibar--flash', timeout=5000)
        ok('5 Hết giờ nghỉ ở tab ngoài: nháy cam .minibar--flash + Hết nghỉ!', 'Hết nghỉ!' in pg.inner_text('#minibarClock'))

        # 6. Bấm nút ẩn trên mini-bar -> ẩn hết phiên tab
        pg.click('#minibarClose')
        pg.wait_for_timeout(200)
        go_hash(pg, '#/client')
        pg.wait_for_timeout(250)
        ok('6 Bấm ẩn trên mini-bar: ẩn trong suốt phiên tab', pg.locator('#activeMiniBar').count() == 0)

        # 7. Hoàn thành buổi -> xóa dcoach_active_session -> không hiện mini-bar nữa
        go_hash(pg, '#/client/session/s1')
        pg.wait_for_selector('#fin .btn--primary', timeout=4000)
        pg.click('#fin .btn--primary')
        pg.wait_for_selector('#workoutCelebration', timeout=5000)
        cleared = pg.evaluate("localStorage.getItem('dcoach_active_session')")
        pg.evaluate("location.hash = '#/client'")
        pg.wait_for_timeout(300)
        ok('7 Hoàn thành buổi: xóa dcoach_active_session và không hiện mini-bar', cleared is None and pg.locator('#activeMiniBar').count() == 0)

        ok('8 Không có lỗi JS runtime', len(errs) == 0)
        b.close()
finally:
    srv.terminate()

print('\n'.join(R))
if errs:
    print('ERRORS:', errs)
sys.exit(0 if all(r.startswith('PASS') for r in R) else 1)
