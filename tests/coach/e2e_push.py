# DINO-025b — Test E2E Web Push DINOMET (Chromium & WebKit iPhone 13)
# Chạy từ gốc repo: python tests/coach/e2e_push.py
import subprocess, time, os, sys, json, datetime
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

PORT = '8793'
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
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-11-01"},
        {"id": A, "role": "client", "full_name": "Khách A", "coach_id": "c1", "status": "active", "created_at": "2026-11-20"},
    ],
    "health_intakes": [{"id": "h1", "client_id": A, "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": [{"id": "sq", "name_vi": "Squat tạ đòn", "category": "strength", "primary_muscles": ["quadriceps"], "tags": [], "image_urls": []}],
    "programs": [{"id": "pr1", "client_id": A, "name": "Giáo án Sức mạnh", "model": "linear", "status": "draft", "start_date": MON.isoformat()}],
    "phases": [
        {"id": "ph1", "client_id": A, "program_id": "pr1", "order_no": 1, "name": "Nền tảng", "weeks": 4, "start_date": MON.isoformat(), "end_date": D(30), "status": "published"},
        {"id": "ph2", "client_id": A, "program_id": "pr1", "order_no": 2, "name": "Phát triển", "weeks": 4, "start_date": D(31), "end_date": D(60), "status": "draft"},
    ],
    "sessions": [
        {"id": "s1", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": T.weekday() + 1, "scheduled_on": D(0), "title": "Buổi Squat", "session_type": "strength"},
        {"id": "s2", "client_id": A, "phase_id": "ph2", "week_no": 1, "day_no": T.weekday() + 1, "scheduled_on": D(31), "title": "Buổi Bench", "session_type": "strength"},
    ],
    "session_blocks": [{"id": "b1", "client_id": A, "session_id": "s1", "order_no": 1, "label": "A", "block_type": "straight"}],
    "block_items": [{"id": "i1", "client_id": A, "block_id": "b1", "exercise_id": "sq", "order_no": 1, "sets": 2, "reps_min": 8, "reps_max": 10, "load_kg": 60, "progression_rule": {"type": "none"}}],
}

MOCK_PUSH_INIT = """
(() => {
  window.__mockSub = null;
  window.__subscribeArgs = null;
  const mockReg = {
    pushManager: {
      async getSubscription() { return window.__mockSub; },
      async subscribe(opts) {
        window.__subscribeArgs = opts;
        window.__mockSub = {
          endpoint: 'https://push.mock.dinomet/sub-1',
          async unsubscribe() { window.__mockSub = null; return true; },
          toJSON() {
            return {
              endpoint: 'https://push.mock.dinomet/sub-1',
              keys: { p256dh: 'mock-p256dh-key', auth: 'mock-auth-key' }
            };
          }
        };
        return window.__mockSub;
      }
    }
  };
  try {
    Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true });
  } catch (e) {}
  try {
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        controller: null,
        ready: Promise.resolve(mockReg),
        register: async () => mockReg,
        addEventListener() {},
        removeEventListener() {}
      }
    });
  } catch (e) {}
  window.PushManager = function() {};
  window.__permState = 'default';
  window.Notification = {
    get permission() { return window.__permState; },
    async requestPermission() {
      window.__permState = 'granted';
      return 'granted';
    }
  };
})();
"""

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

        # 1. Context bình thường (giả lập PushManager/Notification hỗ trợ)
        ctx = b.new_context(**dev_opts)
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.add_init_script(f"""
            if (!localStorage.getItem('fakedb')) localStorage.setItem('fakedb', {repr(json.dumps(db))});
            localStorage.setItem('dcoach_onboarded_v1', '1');
            sessionStorage.setItem('dcoach_intro_shown', '1');
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({{user: {{id: '{A}'}}}}));
        """)
        pg.add_init_script(MOCK_PUSH_INIT)

        # Vào Home kiểm tra Account Sheet -> Bật & Tắt thông báo
        pg.goto(B + '#/client')
        pg.wait_for_selector('#btnAvatar', timeout=5000)
        pg.click('#btnAvatar')
        pg.wait_for_selector('#accountSheet[open] #btnPushToggle', timeout=4000)
        ok('1 Bảng Tài khoản hiển thị nút Bật thông báo (đang tắt)', 'Bật thông báo' in pg.inner_text('#btnPushToggle'))

        pg.click('#btnPushToggle')
        pg.wait_for_selector('#pushPrefsWrap [data-push-pref="coach_msg"]', timeout=4000)
        sub_db = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).push_subscriptions || []")
        app_key_len = pg.evaluate("window.__subscribeArgs?.applicationServerKey?.length || 0")
        ok('2 Bấm Bật → gọi pushManager.subscribe với applicationServerKey 65 bytes & lưu push_subscriptions',
           len(sub_db) == 1 and sub_db[0]['endpoint'] == 'https://push.mock.dinomet/sub-1' and app_key_len == 65)

        pg.wait_for_selector('#btnPushTest', timeout=3000)
        pg.click('#btnPushTest')
        pg.wait_for_timeout(250)
        test_calls = [c for c in (pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).push_calls || []")) if c.get('kind') == 'test_push']
        ok('2b Bấm Gửi thông báo thử → gọi push-notify(test_push)', len(test_calls) == 1)

        pg.uncheck('[data-push-pref="workout_reminder"]')
        pg.wait_for_timeout(250)
        prefs_db = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).push_prefs || []")
        ok('3 Tắt công tắc nhắc buổi sáng → lưu push_prefs',
           len(prefs_db) >= 1 and prefs_db[0]['workout_reminder'] is False and prefs_db[0]['coach_msg'] is True)

        pg.click('#btnPushToggle')
        pg.wait_for_function("() => document.getElementById('pushStatusText')?.textContent === 'Đang tắt'")
        sub_after_off = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).push_subscriptions || []")
        ok('4 Bấm Tắt thông báo → unsubscribe & xóa bản ghi push_subscriptions', len(sub_after_off) == 0)
        pg.click('#actCloseSheet')

        # 2. Khách hoàn thành buổi đầu → gọi notifyEvent('session_done') đúng 1 lần + hiện card gợi ý bật thông báo
        pg.evaluate("localStorage.removeItem('dcoach_push_prompted'); location.hash = '#/client/session/s1'")
        pg.wait_for_selector('[data-item=i1] tr[data-set="1"] [data-done]', timeout=4000)
        pg.click('[data-item=i1] tr[data-set="1"] [data-done]')
        pg.click('#fin .btn--primary')
        pg.wait_for_selector('#workoutCelebration', timeout=5000)
        pg.wait_for_selector('#pushPromptCard', timeout=4000)
        calls = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).push_calls || []")
        sd_calls = [c for c in calls if c.get('kind') == 'session_done']
        ok('5 Hoàn thành buổi → gọi push-notify(session_done) đúng 1 lần + hiện card gợi ý bật thông báo',
           len(sd_calls) == 1 and 'Bật thông báo' in pg.inner_text('#pushPromptCard'))

        pg.click('#btnPushPromptClose')
        pg.wait_for_selector('#pushPromptCard', state='detached', timeout=2000)
        prompted = pg.evaluate("localStorage.getItem('dcoach_push_prompted')")
        ok('6 Đóng card gợi ý → ẩn card & lưu localStorage dcoach_push_prompted=1', prompted == '1')

        # 3. Khách gửi tin nhắn trong buổi → notifyEvent('client_msg')
        pg.fill('#mf textarea[name=body]', 'Hôm nay tập rất sung ạ')
        pg.evaluate("""() => {
          document.getElementById('btnCloseCelebration')?.click?.();
          document.getElementById('mf')?.requestSubmit?.();
        }""")
        pg.wait_for_selector('#msgs >> text=Hôm nay tập rất sung', timeout=4000)
        pg.wait_for_timeout(200)
        calls2 = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).push_calls || []")
        ok('7 Khách gửi tin → gọi push-notify(client_msg)', any(c.get('kind') == 'client_msg' for c in calls2))

        # 4. Coach publish giáo án & nhắn khách → notifyEvent('new_plan') + ('coach_msg')
        co = ctx.new_page()
        co.on('pageerror', lambda e: errs.append('coach: ' + str(e)))
        co.add_init_script("""
            sessionStorage.setItem('dcoach_intro_shown', '1');
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({user: {id: 'c1'}}));
        """)
        co.goto(B + '#/coach/client/a1/plan')
        co.wait_for_selector('#pub', timeout=5000)
        co.click('#pub')
        co.wait_for_timeout(400)
        calls3 = co.evaluate("JSON.parse(localStorage.getItem('fakedb')).push_calls || []")
        ok('8 Coach phát hành giáo án → gọi push-notify(new_plan)', any(c.get('kind') == 'new_plan' and c.get('ref_id') == 'pr1' for c in calls3))

        # 5. iOS Safari chưa thêm vào màn hình chính → hiện hướng dẫn thay vì bật
        ios_opts = {k: v for k, v in p.devices['iPhone 13'].items() if k != 'default_browser_type'}
        ctx_ios = b.new_context(**ios_opts)
        ctx_ios.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx_ios.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg_ios = ctx_ios.new_page()
        pg_ios.on('pageerror', lambda e: errs.append('ios: ' + str(e)))
        pg_ios.add_init_script(f"""
            if (!localStorage.getItem('fakedb')) localStorage.setItem('fakedb', {repr(json.dumps(db))});
            localStorage.setItem('dcoach_onboarded_v1', '1');
            sessionStorage.setItem('dcoach_intro_shown', '1');
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({{user: {{id: '{A}'}}}}));
            try {{ Object.defineProperty(navigator, 'standalone', {{ configurable: true, get: () => false }}); }} catch {{}}
        """)
        pg_ios.goto(B + '#/client')
        pg_ios.wait_for_selector('#btnAvatar', timeout=5000)
        pg_ios.click('#btnAvatar')
        pg_ios.wait_for_selector('#accountSheet[open] #pushBox', timeout=4000)
        pg_ios.wait_for_timeout(200)
        ios_txt = pg_ios.inner_text('#pushBox')
        ok('9 iPhone chưa cài ra MH chính → hiện hướng dẫn Safari → Thêm vào MH chính',
           'Thêm vào MH chính' in ios_txt and pg_ios.locator('#btnPushToggle').count() == 0)

        ok('10 Không có lỗi JS runtime', len(errs) == 0)
        b.close()
finally:
    srv.terminate()

print('\n'.join(R))
if errs:
    print('ERRORS:', errs)
sys.exit(0 if all(r.startswith('PASS') for r in R) else 1)
