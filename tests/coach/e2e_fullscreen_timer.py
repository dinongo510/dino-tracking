# DINO-026 — Test E2E Đồng hồ toàn màn hình + HYROX + Giọng đọc tiếng Việt + Đóng không dừng
import subprocess, time, json, os, sys, datetime
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

PORT = '8796'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT, '--bind', '127.0.0.1', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)

fake = open(FAKE, encoding='utf-8').read()
R = []
def ok(name, cond):
    s = 'PASS' if cond else 'FAIL'
    R.append(f'{s} {name}')
    print(f'[{s}] {name}', flush=True)

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
A = 'a1'

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Dino", "coach_id": None, "status": "active", "created_at": "2026-11-01"},
        {"id": A, "role": "client", "full_name": "Khách A", "coach_id": "c1", "status": "active", "created_at": "2026-11-20"},
    ],
    "health_intakes": [{"id": "h1", "client_id": A, "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": [
        {"id": "ski", "name_vi": "Kéo SkiErg", "name_en": "SkiErg", "category": "hyrox", "primary_muscles": [], "tags": [], "image_urls": []},
        {"id": "sled", "name_vi": "Đẩy xe tạ", "name_en": "Sled Push", "category": "hyrox", "primary_muscles": [], "tags": [], "image_urls": []},
    ],
    "programs": [{"id": "pr1", "client_id": A, "name": "H", "model": "linear", "status": "published", "start_date": D(-5)}],
    "phases": [{"id": "ph1", "client_id": A, "program_id": "pr1", "order_no": 1, "name": "HYROX", "weeks": 4, "start_date": D(-5), "end_date": D(30), "status": "published"}],
    "sessions": [{"id": "s_hy", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": T.weekday() + 1, "scheduled_on": D(0), "title": "HYROX Race Prep", "session_type": "hyrox"}],
    "session_blocks": [
        {"id": "b_hy", "client_id": A, "session_id": "s_hy", "order_no": 1, "label": "A", "block_type": "hyrox", "rounds": 2, "work_sec": 30, "rest_sec": 15},
        {"id": "b_str", "client_id": A, "session_id": "s_hy", "order_no": 2, "label": "B", "block_type": "straight"},
    ],
    "block_items": [
        {"id": "i_ski", "client_id": A, "block_id": "b_hy", "exercise_id": "ski", "order_no": 1, "sets": 2, "reps_min": 100, "reps_max": 100},
        {"id": "i_sled", "client_id": A, "block_id": "b_hy", "exercise_id": "sled", "order_no": 2, "sets": 2, "reps_min": 50, "reps_max": 50},
        {"id": "i_str", "client_id": A, "block_id": "b_str", "exercise_id": "ski", "order_no": 1, "sets": 2, "reps_min": 10, "reps_max": 10},
    ],
}

B = f'http://127.0.0.1:{PORT}/coach/'

SPEECH_MOCK = """
(() => {
  window.__spoken = [];
  window.SpeechSynthesisUtterance = function(text) {
    this.text = text || '';
    this.lang = '';
    this.voice = null;
    this.volume = 1;
    this.rate = 1;
  };
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: {
      getVoices: () => [{ lang: 'vi-VN', name: 'Mock Vi' }],
      speak: (u) => { if (u && u.text) window.__spoken.push(u.text); },
      cancel: () => {},
    }
  });
})();
"""

try:
    with sync_playwright() as p:
        br = os.environ.get('DCOACH_BROWSER', 'chromium').lower()
        if br == 'webkit':
            b = p.webkit.launch(headless=True)
            ctx = b.new_context(**p.devices['iPhone 13'])
        elif br == 'android':
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(**p.devices['Pixel 7'])
        else:
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(viewport={'width': 390, 'height': 844})

        errs = []
        ctx.add_init_script(SPEECH_MOCK)
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(B)
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)
        pg.evaluate("""() => {
            document.getElementById('introSplash')?.remove();
            sessionStorage.setItem('dcoach_intro_shown', '1');
            localStorage.setItem('dcoach_onboarded_v1', '1');
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } }));
            location.hash = '#/client/session/s_hy';
        }""")

        pg.wait_for_selector('[data-blk="0"] [data-fs-timer="0"]', timeout=6000)
        ok('1 khối HYROX có nút Toàn màn hình, khối straight không có', pg.locator('[data-blk="0"] [data-fs-timer="0"]').count() == 1 and pg.locator('[data-blk="1"] [data-fs-timer]').count() == 0)

        pg.click('[data-fs-timer="0"]')
        pg.wait_for_selector('#fsTimerOverlay')
        cur_st = pg.inner_text('[data-fs-cur-station]')
        nxt_st = pg.inner_text('[data-fs-next-station]')
        ok('2 overlay toàn màn hình hiện trạm hiện tại (SkiErg) & kế tiếp (Sled Push)', 'SkiErg' in cur_st and 'Sled Push' in nxt_st)

        pg.click('[data-fs-go]')
        spoken1 = pg.evaluate("window.__spoken")
        ok('3 bấm Bắt đầu phát giọng đọc tiếng Việt "Bắt đầu"', 'Bắt đầu' in spoken1)

        pg.click('[data-fs-next]')
        cur_st2 = pg.inner_text('[data-fs-cur-station]')
        spoken2 = pg.evaluate("window.__spoken")
        ok('4 bấm Trạm tiếp đổi sang Sled Push + đọc cue Đổi trạm', 'Sled Push' in cur_st2 and any('Đổi trạm: Sled Push' in s for s in spoken2))

        # Close overlay while running -> timer must keep running!
        c1 = pg.inner_text('[data-fs-clock]')
        pg.click('[data-fs-close]')
        pg.wait_for_selector('#fsTimerOverlay', state='detached')
        pg.wait_for_timeout(1200)
        pg.click('[data-fs-timer="0"]')
        pg.wait_for_selector('#fsTimerOverlay')
        c2 = pg.inner_text('[data-fs-clock]')
        go_label = pg.inner_text('[data-fs-go]')
        ok('5 đóng overlay đồng hồ vẫn chạy (mở lại thấy giây tiếp tục giảm & vẫn đang chạy)', c1 != c2 and go_label == 'Tạm dừng')

        # Voice toggle persists to dcoach_voice
        pg.click('[data-fs-voice]')
        v_off = pg.evaluate("localStorage.getItem('dcoach_voice')")
        len_before = len(pg.evaluate("window.__spoken"))
        pg.click('[data-fs-next]')
        len_after = len(pg.evaluate("window.__spoken"))
        pg.click('[data-fs-voice]')
        v_on = pg.evaluate("localStorage.getItem('dcoach_voice')")
        ok('6 công tắc Giọng tắt dừng đọc & lưu dcoach_voice', v_off == 'off' and len_after == len_before and v_on == 'on')

        pg.click('[data-fs-finish]')
        pg.wait_for_selector('#fsTimerOverlay', state='detached')
        spoken_end = pg.evaluate("window.__spoken")
        ok('7 bấm Xong khối đóng overlay và đọc "Hoàn thành"', 'Hoàn thành' in spoken_end)

        ok('8 không lỗi JS', not errs)
        if errs:
            print('JS_ERRS:', errs[:5])
        b.close()
except Exception as e:
    print('EXC', str(e)[:400])
finally:
    srv.terminate()

print('\n'.join(R))
print(f"{sum(r.startswith('PASS') for r in R)}/{len(R)} PASS")
if not all(r.startswith('PASS') for r in R):
    sys.exit(1)
