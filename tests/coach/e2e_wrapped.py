# DINO-027 — E2E Tổng kết tuần Wrapped + Thẻ chia sẻ PNG (Chromium, WebKit iPhone 13, Pixel 7)
# Chạy: python tests/coach/e2e_wrapped.py [--browser chromium|webkit|pixel7|all]
import subprocess, time, os, sys, struct
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '027_shots')

# Chủ nhật 06/12/2026 19:00 UTC+7 (12:00Z) -> đúng cửa sổ Wrapped tuần 30/11-06/12
FIXED_UTC = '2026-12-06T12:00:00Z'

ex = [
    {"id": "sq", "name_vi": "Squat", "name_en": "Barbell Squat", "category": "strength", "primary_muscles": ["quadriceps"], "tags": [], "image_urls": []},
    {"id": "z2", "name_vi": "Chạy Z2", "name_en": "Easy Run", "category": "run", "primary_muscles": [], "tags": [], "image_urls": []},
]
db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Nguyễn Văn Minh", "coach_id": "c1", "status": "active", "phone": "0900", "created_at": "2026-10-01"},
    ],
    "health_intakes": [{"id": "h1", "client_id": "a1", "updated_at": "2026-11-01", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": ex,
    "programs": [{"id": "pr1", "client_id": "a1", "name": "Hybrid", "model": "linear", "status": "published", "start_date": "2026-11-23"}],
    "phases": [{"id": "p1", "client_id": "a1", "program_id": "pr1", "order_no": 1, "name": "Giai đoạn 1", "weeks": 4, "start_date": "2026-11-23", "end_date": "2026-12-20", "status": "published"}],
    "sessions": [
        {"id": "s_old", "client_id": "a1", "phase_id": "p1", "week_no": 1, "day_no": 1, "scheduled_on": "2026-11-25", "title": "Buổi cũ", "session_type": "strength"},
        {"id": "s1", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 1, "scheduled_on": "2026-12-02", "title": "Sức mạnh chân", "session_type": "strength"},
        {"id": "s2", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 3, "scheduled_on": "2026-12-04", "title": "Chạy nhịp nhẹ", "session_type": "run"},
        {"id": "s3", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 7, "scheduled_on": "2026-12-06", "title": "Buổi Chủ nhật", "session_type": "strength"},
    ],
    "blocks": [{"id": "b1", "session_id": "s1", "order_no": 1, "block_type": "straight", "title": "Chính"}],
    "block_items": [
        {"id": "i1", "client_id": "a1", "block_id": "b1", "exercise_id": "sq", "order_no": 1, "sets": 3, "reps": "5"},
        {"id": "i2", "client_id": "a1", "block_id": "b1", "exercise_id": "z2", "order_no": 2},
    ],
    "session_feedback": [
        {"id": "f0", "client_id": "a1", "session_id": "s_old", "completed": True},
        {"id": "f1", "client_id": "a1", "session_id": "s1", "completed": True},
        {"id": "f2", "client_id": "a1", "session_id": "s2", "completed": True},
    ],
    "set_logs": [
        {"id": "l0", "client_id": "a1", "block_item_id": "i1", "exercise_id": "sq", "set_no": 1, "reps": 5, "load_kg": 100, "done": True, "logged_at": "2026-11-25T10:00:00+07:00"},
        {"id": "l1", "client_id": "a1", "block_item_id": "i1", "exercise_id": "sq", "set_no": 1, "reps": 5, "load_kg": 120, "done": True, "logged_at": "2026-12-02T10:00:00+07:00"},
        {"id": "l2", "client_id": "a1", "block_item_id": "i1", "exercise_id": "sq", "set_no": 2, "reps": 5, "load_kg": 120, "done": True, "logged_at": "2026-12-02T10:05:00+07:00"},
        {"id": "l3", "client_id": "a1", "block_item_id": "i2", "exercise_id": "z2", "set_no": 1, "distance_m": 6500, "duration_sec": 2100, "done": True, "logged_at": "2026-12-04T07:00:00+07:00"},
    ],
    "tracked_lifts": [{"id": "t1", "client_id": "a1", "exercise_id": "sq", "order_no": 1}],
    "achievements": [{"client_id": "a1", "code": "workouts_1", "earned_at": "2026-12-02T10:15:00+07:00"}],
    "daily_steps": [{"id": "ds1", "client_id": "a1", "day": "2026-12-03", "steps": 9800}],
    "meal_slots": [{"id": "ms1", "client_id": "a1", "order_no": 1, "name": "Trưa", "kcal_pct": 100}],
    "meal_checks": [{"id": "mc1", "client_id": "a1", "slot_id": "ms1", "check_date": "2026-12-02", "level": "on"}],
    "nutrition_targets": [{"id": "nt1", "client_id": "a1", "effective_from": "2026-11-01", "status": "approved", "kcal": 2200, "protein_g": 150}],
}

MOCK_DATE_JS = f"""
(() => {{
  const Fixed = Date.parse('{FIXED_UTC}');
  const Orig = window.Date;
  class MockDate extends Orig {{
    constructor(...args) {{
      if (!args.length) super(Fixed);
      else super(...args);
    }}
    static now() {{ return Fixed; }}
  }}
  MockDate.UTC = Orig.UTC;
  MockDate.parse = Orig.parse;
  window.Date = MockDate;
}})();
"""

def png_dims(path):
    with open(path, 'rb') as f:
        sig = f.read(8)
        if sig != b'\x89PNG\r\n\x1a\n': return (0, 0)
        f.read(4); f.read(4)
        return struct.unpack('>II', f.read(8))

def login(pg, uid, h):
    if not pg.url.startswith('http'): pg.goto('http://localhost:8781/coach/#/login')
    pg.evaluate("""u => {
      document.getElementById('introSplash')?.remove();
      sessionStorage.clear();
      sessionStorage.setItem('dcoach_intro_shown', '1');
      localStorage.setItem('dcoach_onboarded_v1', '1');
      localStorage.setItem('dcoach_seen_version', 'v75');
      localStorage.setItem('dcoach_sound', 'off');
      sessionStorage.setItem('dcoach_ach_checked_at', String(Date.now()));
      sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
    }""", uid)
    pg.goto('http://localhost:8781/coach/' + h)

def run_target(p, name, fake, save_shots=False):
    R = []
    ok = lambda label, cond: R.append(('PASS' if cond else 'FAIL') + f' [{name}] ' + label)
    if name == 'webkit':
        browser = p.webkit.launch()
        ctx = browser.new_context(**p.devices['iPhone 13'], accept_downloads=True)
    elif name == 'pixel7':
        browser = p.chromium.launch()
        ctx = browser.new_context(**p.devices['Pixel 7'], accept_downloads=True)
    else:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, accept_downloads=True)

    ctx.add_init_script(MOCK_DATE_JS)
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

    errs = []
    bad_res = []
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('response', lambda r: bad_res.append(f'{r.status} {r.url}') if r.status >= 400 and '/favicon.ico' not in r.url else None)

    try:
        pg.goto('http://localhost:8781/coach/')
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        # 1. Home client (CN 19:00 VN): thấy card Tổng kết tuần
        login(pg, 'a1', '#/client')
        pg.wait_for_selector('#wrappedCard')
        card_txt = pg.inner_text('#wrappedCard')
        ok('1 Home hiện card Tổng kết tuần 30/11–06/12 (2/3 buổi · 1.200 kg · 6,50 km)',
           'TỔNG KẾT TUẦN' in card_txt.upper() and '30/11' in card_txt and '2/3' in card_txt and '1.200 kg' in card_txt and '6,50 km' in card_txt)

        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            pg.screenshot(path=os.path.join(SHOT_DIR, '01_wrapped_home_dark.png'))

        # 2. Mở Wrapped story & chuyển qua các slide (chờ count-up kết thúc để đối chiếu chéo số liệu)
        pg.click('#btnOpenWrapped')
        pg.wait_for_selector('#wrappedOverlay .wrapped-slide.is-active')
        pg.wait_for_timeout(420)
        s1_txt = pg.inner_text('#wrappedOverlay .wrapped-slide.is-active')
        ok('2 Slide 1 hiện đúng 2/3 buổi tập hoàn thành', '2/3' in s1_txt and 'buổi tập hoàn thành' in s1_txt)
        if save_shots:
            pg.screenshot(path=os.path.join(SHOT_DIR, '02_story_1_dark.png'))

        # Chạm nửa phải để qua slide 2, 3, 4, 5
        box = pg.locator('.wrapped-stage').bounding_box()
        pg.mouse.click(box['x'] + box['width'] * 0.8, box['y'] + box['height'] * 0.5)
        pg.wait_for_timeout(750)
        s2_txt = pg.inner_text('#wrappedOverlay .wrapped-slide.is-active')
        ok('2b Slide 2 hiện khớp 1.200 kg và 6,50 km', '1.200 kg' in s2_txt and '6,50 km' in s2_txt)
        if save_shots:
            pg.screenshot(path=os.path.join(SHOT_DIR, '02_story_2_dark.png'))

        pg.mouse.click(box['x'] + box['width'] * 0.8, box['y'] + box['height'] * 0.5)
        pg.wait_for_timeout(420)

        pg.mouse.click(box['x'] + box['width'] * 0.8, box['y'] + box['height'] * 0.5)
        pg.wait_for_timeout(420)
        s4_txt = pg.inner_text('#wrappedOverlay .wrapped-slide.is-active')
        ok('2c Slide 4 nhóm cơ Đùi trước đồng nhất 3 hiệp', '3 hiệp' in s4_txt and 'Đùi trước' in s4_txt)
        if save_shots:
            pg.screenshot(path=os.path.join(SHOT_DIR, '02_story_4_dark.png'))

        pg.mouse.click(box['x'] + box['width'] * 0.8, box['y'] + box['height'] * 0.5)
        pg.wait_for_timeout(320)

        s5_txt = pg.inner_text('#wrappedOverlay .wrapped-slide.is-active')
        ok('3 Slide cuối khớp 2/3 · 1.200 kg · 6,50 km + có nút Chia sẻ',
           'Chia sẻ tuần này' in s5_txt and '2/3' in s5_txt and '1.200 kg' in s5_txt and '6,50 km' in s5_txt and pg.locator('#btnWrappedShare').is_visible())

        # 3. Mở preview thẻ chia sẻ & đối chiếu payload canvas + Ẩn tên + tải PNG 1080x1920
        pg.click('#btnWrappedShare')
        pg.wait_for_selector('#sharePreviewImg')
        payload = pg.evaluate("window.__lastSharePayload")
        p_vals = [st['value'] for st in (payload or {}).get('stats', [])]
        ok('3b Payload thẻ chia sẻ khớp 2/3 · 1.200 kg · 6,50 km', '2/3' in p_vals and '1.200 kg' in p_vals and '6,50 km' in p_vals)
        src_with_name = pg.get_attribute('#sharePreviewImg', 'src')
        if save_shots:
            pg.screenshot(path=os.path.join(SHOT_DIR, '03_share_preview_dark.png'))

        pg.click('#chkHideShareName')
        pg.wait_for_function("(oldSrc) => { const im = document.getElementById('sharePreviewImg'); return im && im.src !== oldSrc; }", arg=src_with_name)
        ok('4 Checkbox Ẩn tên vẽ lại ảnh preview mới', True)

        with pg.expect_download() as dl_info:
            pg.click('#btnDoShare')
        dl = dl_info.value
        tmp_png = os.path.join(SHOT_DIR if save_shots else HERE, '_tmp_share_card.png' if not save_shots else 'share_card_sample.png')
        os.makedirs(os.path.dirname(tmp_png), exist_ok=True)
        dl.save_as(tmp_png)
        dims = png_dims(tmp_png)
        ok(f'5 Tải ảnh PNG hợp lệ {dims[0]}x{dims[1]}', dims == (1080, 1920))
        if not save_shots and os.path.exists(tmp_png): os.remove(tmp_png)

        pg.click('#btnShareClose')
        pg.click('#btnWrappedClose')
        pg.wait_for_selector('#wrappedOverlay', state='detached')

        # 4. Chia sẻ từ màn hình chúc mừng hoàn thành buổi (#/client/session/s1)
        login(pg, 'a1', '#/client/session/s1')
        pg.wait_for_selector('#workoutCelebration #btnShareSession')
        pg.click('#btnShareSession')
        pg.wait_for_selector('#sharePreviewImg')
        ok('6 Hoàn thành buổi có nút Chia sẻ buổi này mở preview PNG', pg.locator('#sharePreviewImg').is_visible())
        pg.click('#btnShareClose')

        # 5. Coach xem Tổng kết tuần của học viên (chỉ xem, KHÔNG có nút chia sẻ)
        login(pg, 'c1', '#/coach/client/a1')
        pg.wait_for_selector('#btnCoachWrapped')
        pg.click('#btnCoachWrapped')
        pg.wait_for_selector('#wrappedOverlay .wrapped-slide.is-active')
        cbox = pg.locator('.wrapped-stage').bounding_box()
        for _ in range(4):
            pg.mouse.click(cbox['x'] + cbox['width'] * 0.8, cbox['y'] + cbox['height'] * 0.5)
            pg.wait_for_timeout(80)
        csum = pg.evaluate("window.__lastWrappedSummary")
        ok('7 Coach mở Tổng kết tuần chế độ chỉ xem & khớp 2/3 · 1200 kg · 6.5 km',
           pg.locator('#btnWrappedShare').count() == 0 and 'chỉ xem' in pg.inner_text('#wrappedOverlay')
           and csum and csum['completedCount'] == 2 and csum['totalVolumeKg'] == 1200 and csum['totalKm'] == 6.5)
        pg.click('#btnWrappedClose')

        # Light theme verification pass when save_shots
        if save_shots:
            login(pg, 'a1', '#/client')
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.wait_for_selector('#wrappedCard')
            pg.screenshot(path=os.path.join(SHOT_DIR, '01_wrapped_home_light.png'))

        ok('8 Không có JS pageerror hay asset 404', len(errs) == 0 and len(bad_res) == 0)
        if errs: print(f'PageErrors [{name}]:', errs)
        if bad_res: print(f'BadResponses [{name}]:', bad_res)
    finally:
        browser.close()
    return R

def main():
    mode = 'chromium'
    if '--browser' in sys.argv:
        mode = sys.argv[sys.argv.index('--browser') + 1]
    targets = ['chromium', 'webkit', 'pixel7'] if mode == 'all' else [mode]

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8781', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fake = open(FAKE, encoding='utf-8').read()
    all_r = []
    try:
        with sync_playwright() as p:
            for t in targets:
                all_r.extend(run_target(p, t, fake, save_shots=(t == 'chromium' and '--shots' in sys.argv)))
    finally:
        srv.terminate()

    for line in all_r: print(line)
    fails = sum(1 for r in all_r if r.startswith('FAIL'))
    print(f'\ne2e_wrapped.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
