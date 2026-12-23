# DINO-030b fix — Test E2E Đồng hồ toàn màn hình (pre-roll 3-2-1 start/resume, ổn định nhạc khi bấm nút khác, không còn tick, Chromium + WebKit)
import subprocess, time, os, sys, datetime
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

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
        {"id": "b_hy", "client_id": A, "session_id": "s_hy", "order_no": 1, "label": "A", "block_type": "hyrox", "rounds": 2, "work_sec": 7, "rest_sec": 45},
        {"id": "b_str", "client_id": A, "session_id": "s_hy", "order_no": 2, "label": "B", "block_type": "straight"},
    ],
    "block_items": [
        {"id": "i_ski", "client_id": A, "block_id": "b_hy", "exercise_id": "ski", "order_no": 1, "sets": 2, "reps_min": 100, "reps_max": 100},
        {"id": "i_sled", "client_id": A, "block_id": "b_hy", "exercise_id": "sled", "order_no": 2, "sets": 2, "reps_min": 50, "reps_max": 50},
        {"id": "i_str", "client_id": A, "block_id": "b_str", "exercise_id": "ski", "order_no": 1, "sets": 2, "reps_min": 10, "reps_max": 10},
    ],
}

B = f'http://127.0.0.1:{PORT}/coach/'

AUDIO_STUB = """
(() => {
  window.__audioEvents = [];
  window.__audioInstances = [];
  class MockAudio {
    constructor(src = '') {
      this._src = src || '';
      this.loop = false;
      this.muted = false;
      this.volume = 1;
      this.currentTime = 0;
      this.paused = true;
      this.preload = 'auto';
      window.__audioInstances.push(this);
    }
    get src() { return this._src; }
    set src(v) { this._src = v || ''; }
    load() {
      window.__audioEvents.push({ type: 'load', src: this._src, muted: this.muted, t: Date.now() });
      this.paused = true;
    }
    cloneNode() {
      const c = new MockAudio(this._src);
      c.loop = this.loop;
      c.volume = this.volume;
      return c;
    }
    play() {
      this.paused = false;
      if (!this.muted && this.volume > 0 && this._src) {
        window.__audioEvents.push({ type: 'play', src: this._src, volume: this.volume, t: Date.now() });
      }
      return Promise.resolve();
    }
    pause() {
      if (!this.paused) {
        window.__audioEvents.push({ type: 'pause', src: this._src, t: Date.now() });
      }
      this.paused = true;
    }
  }
  window.Audio = MockAudio;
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
        not_found = []
        ctx.add_init_script(AUDIO_STUB)
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('response', lambda r: not_found.append(r.url) if r.status >= 400 and '/coach/sfx/' in r.url else None)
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
        has_3_toggles = (pg.locator('[data-fs-count]').count() == 1 and pg.locator('[data-fs-music]').count() == 1 and pg.locator('[data-fs-voice]').count() == 1 and pg.locator('[data-fs-tick]').count() == 0)
        ok('2 overlay có 3 nút Đếm ngược / Nhạc / Giọng (đã bỏ Tíc tắc)', has_3_toggles and 'Đếm ngược' in pg.inner_text('[data-fs-count]'))

        # (a1) Hủy pre-roll giữa chừng khi bấm Tạm dừng -> không chạy & không phát còi
        pg.click('[data-fs-go]')
        pg.wait_for_timeout(150)
        pr_cancel_vis = pg.locator('[data-fs-preroll]').is_visible()
        pg.click('[data-fs-go]')
        pg.wait_for_timeout(200)
        ev_cancel = [e for e in pg.evaluate("window.__audioEvents") if e['type'] == 'play']
        ok('2b bấm Tạm dừng giữa pre-roll hủy đếm 3-2-1 và không phát còi',
           pr_cancel_vis and not pg.locator('[data-fs-preroll]').is_visible() and pg.inner_text('[data-fs-clock]') == '0:07' and not any('timer-whistle.mp3' in e['src'] for e in ev_cancel))

        # (a2) Bấm Bắt đầu -> pre-roll 3-2-1 + 3 tiếng đếm + còi + "bat-dau" + nhạc nền lặp
        pg.click('[data-fs-go]')
        pg.wait_for_timeout(150)
        pr_visible_1 = pg.locator('[data-fs-preroll]').is_visible()
        pr_val_1 = pg.inner_text('[data-fs-preroll]').strip()
        pg.wait_for_function("window.__audioEvents.some(e => e.type === 'play' && e.src.includes('voice/bat-dau.mp3'))", timeout=6000)
        ev_start = [e for e in pg.evaluate("window.__audioEvents") if e['type'] == 'play']
        beeps_start = [e for e in ev_start if 'timer-beep.mp3' in e['src']]
        whistle_start = any('timer-whistle.mp3' in e['src'] for e in ev_start)
        music_playing = pg.evaluate("window.__audioInstances.some(a => a.src.includes('/coach/sfx/music/') && !a.paused && a.loop)")
        ok('3 bấm Bắt đầu chạy pre-roll 3-2-1 + 3 bíp + còi + "bat-dau" + nhạc nền',
           pr_visible_1 and pr_val_1 == '3' and len(beeps_start) >= 3 and whistle_start and music_playing)

        # (c1) Chờ hết chặng làm 7s -> 3-2-1 cuối + bíp cao 0s + chuông dịu + giọng "nghi"
        pg.wait_for_function("window.__audioEvents.some(e => e.type === 'play' && e.src.includes('voice/nghi.mp3'))", timeout=10000)
        ev_seg = [e for e in pg.evaluate("window.__audioEvents") if e['type'] == 'play']
        ok('4 cuối chặng 7s phát bíp đếm 3-2-1 + bíp cao 0s + chuông dịu + giọng "nghi"',
           len([e for e in ev_seg if 'timer-beep.mp3' in e['src']]) >= 6 and any('timer-beep-hi.mp3' in e['src'] for e in ev_seg) and any('timer-bell.mp3' in e['src'] for e in ev_seg))

        # (d) Đang có nhạc trong chặng nghỉ 45s -> bấm Đếm ngược & Giọng nhiều lần KHÔNG tắt/load nhạc!
        pause_before = len([e for e in pg.evaluate("window.__audioEvents") if e['type'] in ('pause', 'load') and '/coach/sfx/music/' in e['src']])
        for _ in range(4):
            pg.click('[data-fs-count]')
            pg.click('[data-fs-voice]')
        pg.wait_for_timeout(100)
        pause_after = len([e for e in pg.evaluate("window.__audioEvents") if e['type'] in ('pause', 'load') and '/coach/sfx/music/' in e['src']])
        pg.click('[data-fs-count]')
        pg.click('[data-fs-voice]')
        keys_off = pg.evaluate("[localStorage.getItem('dcoach_fs_count'), localStorage.getItem('dcoach_fs_voice')]")
        pg.click('[data-fs-count]')
        pg.click('[data-fs-voice]')
        pause_after_2 = len([e for e in pg.evaluate("window.__audioEvents") if e['type'] in ('pause', 'load') and '/coach/sfx/music/' in e['src']])
        music_still_on = pg.evaluate("window.__audioInstances.some(a => a.src.includes('/coach/sfx/music/') && !a.paused)")
        ok('5 đang có nhạc, bấm Đếm ngược & Giọng nhiều lần KHÔNG tắt/load nhạc (0 pause)',
           pause_after == pause_before and pause_after_2 == pause_before and music_still_on and keys_off == ['off', 'off'])

        # (b) Tạm dừng -> Tiếp tục có pre-roll 3-2-1 & giọng "tiep-tuc" (KHÔNG còi)
        pg.click('[data-fs-go]')
        paused_music = pg.evaluate("window.__audioInstances.every(a => !a.src.includes('/coach/sfx/music/') || a.paused)")
        cnt_before_res = pg.evaluate("window.__audioEvents.length")
        pg.click('[data-fs-go]')
        pg.wait_for_timeout(150)
        res_pr_vis = pg.locator('[data-fs-preroll]').is_visible()
        pg.wait_for_function(f"window.__audioEvents.slice({cnt_before_res}).some(e => e.type === 'play' && e.src.includes('voice/tiep-tuc.mp3'))", timeout=6000)
        ev_res = [e for e in pg.evaluate(f"window.__audioEvents.slice({cnt_before_res})") if e['type'] == 'play']
        has_resume_beeps = len([e for e in ev_res if 'timer-beep.mp3' in e['src']]) >= 3
        no_whistle_res = not any('timer-whistle.mp3' in e['src'] for e in ev_res)
        music_resumed = pg.evaluate("window.__audioInstances.some(a => a.src.includes('/coach/sfx/music/') && !a.paused)")
        ok('6 Tạm dừng ngắt nhạc; Tiếp tục đếm ngược 3-2-1 + giọng "tiep-tuc" (không còi) + phát lại nhạc',
           paused_music and res_pr_vis and has_resume_beeps and no_whistle_res and music_resumed)

        # Kiểm tra nút Nhạc bật/tắt khi đang chạy + Đổi trạm + Xong khối
        pg.click('[data-fs-music]')
        m_off = pg.evaluate("[localStorage.getItem('dcoach_fs_music'), window.__audioInstances.every(a => !a.src.includes('/coach/sfx/music/') || a.paused)]")
        pg.click('[data-fs-music]')
        m_on = pg.evaluate("[localStorage.getItem('dcoach_fs_music'), window.__audioInstances.some(a => a.src.includes('/coach/sfx/music/') && !a.paused)]")
        pg.click('[data-fs-next]')
        pg.wait_for_timeout(150)
        pg.click('[data-fs-finish]')
        pg.wait_for_selector('#fsTimerOverlay', state='detached')
        pg.wait_for_timeout(450)
        all_ev = pg.evaluate("window.__audioEvents")
        no_ticks = not any('timer-tick' in (e.get('src') or '') for e in all_ev)
        ok('7 nút Nhạc lưu dcoach_fs_music, Xong khối tắt nhạc + "hoan-thanh" & KHÔNG có tick nào',
           m_off == ['off', True] and m_on == ['on', True] and no_ticks and any('voice/hoan-thanh.mp3' in e['src'] for e in all_ev if e['type'] == 'play'))

        ok('8 không lỗi JS hay asset 404', not errs and not not_found)
        if errs or not_found:
            print('ERRS:', errs[:5], '404:', not_found[:5])
        b.close()
except Exception as e:
    print('EXC', str(e)[:400])
finally:
    srv.terminate()

print('\n'.join(R))
print(f"{sum(r.startswith('PASS') for r in R)}/{len(R)} PASS")
if not all(r.startswith('PASS') for r in R):
    sys.exit(1)
