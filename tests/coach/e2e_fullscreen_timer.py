# DINO-026 / DINO-030b — Test E2E Đồng hồ circuit toàn màn hình (stub Audio: tick, bíp 3-2-1, nhạc, giọng thu sẵn, 3 nút bật/tắt, WebKit & Chromium)
import subprocess, time, os, sys, datetime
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
        {"id": "b_hy", "client_id": A, "session_id": "s_hy", "order_no": 1, "label": "A", "block_type": "hyrox", "rounds": 2, "work_sec": 6, "rest_sec": 25},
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
  window.__audioPlays = [];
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
    load() {}
    cloneNode() {
      const c = new MockAudio(this._src);
      c.loop = this.loop;
      c.volume = this.volume;
      return c;
    }
    play() {
      this.paused = false;
      if (!this.muted && this.volume > 0 && this._src) {
        window.__audioPlays.push({ src: this._src, volume: this.volume, t: Date.now() });
      }
      return Promise.resolve();
    }
    pause() { this.paused = true; }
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
        cur_st = pg.inner_text('[data-fs-cur-station]')
        nxt_st = pg.inner_text('[data-fs-next-station]')
        has_3_toggles = (pg.locator('[data-fs-tick]').count() == 1 and pg.locator('[data-fs-music]').count() == 1 and pg.locator('[data-fs-voice]').count() == 1)
        ok('2 overlay hiện trạm & đủ 3 nút Tíc tắc / Nhạc / Giọng', 'SkiErg' in cur_st and 'Sled Push' in nxt_st and has_3_toggles)

        pg.click('[data-fs-go]')
        pg.wait_for_timeout(500)
        plays1 = pg.evaluate("window.__audioPlays.map(x => x.src)")
        music_playing = pg.evaluate("window.__audioInstances.some(a => a.src.includes('/coach/sfx/music/') && !a.paused && a.loop)")
        ok('3 bấm Bắt đầu phát còi + giọng "bat-dau" + nhạc nền lặp',
           any('timer-whistle.mp3' in s for s in plays1) and any('voice/bat-dau.mp3' in s for s in plays1) and music_playing)

        # Chờ ~4.8s trên chặng work_sec=6s để đi qua t=1,2 (tick) và 3s-2s-1s cuối (beep)
        pg.wait_for_timeout(4800)
        plays2 = pg.evaluate("window.__audioPlays")
        ticks = [x for x in plays2 if 'timer-tick.mp3' in x['src']]
        beeps = [x for x in plays2 if 'timer-beep.mp3' in x['src']]
        ok('4 khi đang chạy phát timer-tick (vol<=0.4) và bíp đếm ngược 3-2-1',
           len(ticks) >= 3 and all(x['volume'] <= 0.4 for x in ticks) and len(beeps) >= 2)

        # Chờ thêm 1.6s qua giây 0 -> beep-hi + chuông nghỉ + giọng Nghỉ
        pg.wait_for_timeout(1600)
        plays3 = [x['src'] for x in pg.evaluate("window.__audioPlays")]
        ok('5 hết chặng làm phát bíp cao 0s + chuông dịu + giọng "nghi"',
           any('timer-beep-hi.mp3' in s for s in plays3) and any('timer-bell.mp3' in s for s in plays3) and any('voice/nghi.mp3' in s for s in plays3))

        # Đổi trạm -> chữ Sled Push + đọc "doi-tram.mp3"
        pg.click('[data-fs-next]')
        pg.wait_for_timeout(150)
        cur_st2 = pg.inner_text('[data-fs-cur-station]')
        plays_next = [x['src'] for x in pg.evaluate("window.__audioPlays")]
        ok('6 bấm Trạm tiếp đổi sang Sled Push + đọc clip "doi-tram.mp3"',
           'Sled Push' in cur_st2 and any('voice/doi-tram.mp3' in s for s in plays_next))

        # Tạm dừng -> nhạc dừng; Bật lại -> nhạc phát lại; Đóng -> nhạc dừng nhưng đồng hồ vẫn đếm
        pg.click('[data-fs-go]')
        music_paused = pg.evaluate("window.__audioInstances.every(a => !a.src.includes('/coach/sfx/music/') || a.paused)")
        pg.click('[data-fs-go]')
        music_resumed = pg.evaluate("window.__audioInstances.some(a => a.src.includes('/coach/sfx/music/') && !a.paused)")
        c1 = pg.inner_text('[data-fs-clock]')
        pg.click('[data-fs-close]')
        pg.wait_for_selector('#fsTimerOverlay', state='detached')
        music_closed = pg.evaluate("window.__audioInstances.every(a => !a.src.includes('/coach/sfx/music/') || a.paused)")
        pg.wait_for_timeout(1200)
        pg.click('[data-fs-timer="0"]')
        pg.wait_for_selector('#fsTimerOverlay')
        c2 = pg.inner_text('[data-fs-clock]')
        go_label = pg.inner_text('[data-fs-go]')
        ok('7 tạm dừng/đóng ngắt nhạc, đồng hồ vẫn đếm & mở lại giữ trạng thái',
           music_paused and music_resumed and music_closed and c1 != c2 and go_label == 'Tạm dừng')

        # 3 nút bật/tắt: lưu localStorage dcoach_fs_tick / dcoach_fs_music / dcoach_fs_voice
        pg.click('[data-fs-tick]')
        pg.click('[data-fs-music]')
        pg.click('[data-fs-voice]')
        st_off = pg.evaluate("[localStorage.getItem('dcoach_fs_tick'), localStorage.getItem('dcoach_fs_music'), localStorage.getItem('dcoach_fs_voice'), window.__audioInstances.every(a => !a.src.includes('/coach/sfx/music/') || a.paused)]")
        pg.click('[data-fs-tick]')
        pg.click('[data-fs-music]')
        pg.click('[data-fs-voice]')
        st_on = pg.evaluate("[localStorage.getItem('dcoach_fs_tick'), localStorage.getItem('dcoach_fs_music'), localStorage.getItem('dcoach_fs_voice'), window.__audioInstances.some(a => a.src.includes('/coach/sfx/music/') && !a.paused)]")
        ok('8 3 nút Tíc tắc / Nhạc / Giọng lưu dcoach_fs_* và điều khiển nhạc tức thì',
           st_off == ['off', 'off', 'off', True] and st_on == ['on', 'on', 'on', True])

        pg.click('[data-fs-finish]')
        pg.wait_for_selector('#fsTimerOverlay', state='detached')
        pg.wait_for_timeout(450)
        plays_end = [x['src'] for x in pg.evaluate("window.__audioPlays")]
        music_end = pg.evaluate("window.__audioInstances.every(a => !a.src.includes('/coach/sfx/music/') || a.paused)")
        ok('9 bấm Xong khối tắt nhạc, đóng overlay & phát clip "hoan-thanh.mp3"',
           music_end and any('voice/hoan-thanh.mp3' in s for s in plays_end))

        ok('10 không lỗi JS hay asset 404', not errs and not not_found)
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
