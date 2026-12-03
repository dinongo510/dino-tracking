# DINO-029 — E2E Thẻ chia sẻ 3 kiểu (Chi tiết, Sticker PNG trong suốt, Ảnh của bạn) trên 3 trình duyệt
# Chạy: py -3 tests/coach/e2e_share3.py [--browser chromium|webkit|pixel7|all] [--shots]
import subprocess, time, os, sys, struct, zlib, tempfile
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '029_shots')

# CN 06/12/2026 19:00 UTC+7 -> hiện Wrapped & Share
FIXED_UTC = '2026-12-06T12:00:00Z'

ex = [
    {"id": "sq", "name_vi": "Squat", "name_en": "Barbell Squat", "category": "strength", "primary_muscles": ["quadriceps"], "tags": [], "image_urls": []},
    {"id": "bp", "name_vi": "Đẩy ngực", "name_en": "Barbell Bench Press", "category": "strength", "primary_muscles": ["chest"], "tags": [], "image_urls": []},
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
        {"id": "s1", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 1, "scheduled_on": "2026-12-02", "title": "Upper & Lower Power", "session_type": "strength"},
        {"id": "s2", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 3, "scheduled_on": "2026-12-04", "title": "Easy Run", "session_type": "run"},
    ],
    "session_blocks": [{"id": "b1", "client_id": "a1", "session_id": "s1", "order_no": 1, "block_type": "straight", "title": "Chính"}],
    "block_items": [
        {"id": "i1", "client_id": "a1", "block_id": "b1", "exercise_id": "sq", "order_no": 1, "sets": 3, "reps": "5"},
        {"id": "i2", "client_id": "a1", "block_id": "b1", "exercise_id": "bp", "order_no": 2, "sets": 3, "reps": "8"},
    ],
    "session_feedback": [
        {"id": "f1", "client_id": "a1", "session_id": "s1", "completed": True, "duration_min": 52},
        {"id": "f2", "client_id": "a1", "session_id": "s2", "completed": True, "duration_min": 35},
    ],
    "set_logs": [
        {"id": "l1", "client_id": "a1", "block_item_id": "i1", "exercise_id": "sq", "set_no": 1, "reps": 5, "load_kg": 120, "done": True, "logged_at": "2026-12-02T10:00:00+07:00"},
        {"id": "l2", "client_id": "a1", "block_item_id": "i2", "exercise_id": "bp", "set_no": 1, "reps": 8, "load_kg": 75, "done": True, "logged_at": "2026-12-02T10:15:00+07:00"},
    ],
    "run_imports": [
        {
            "id": "ri1", "client_id": "a1", "session_id": "s2", "source": "intervals",
            "external_id": "i99001", "name": "Evening Easy 5K",
            "started_at": "2026-12-04T10:30:00Z", "distance_m": 5000,
            "moving_s": 1500, "elapsed_s": 1545, "avg_hr": 148, "max_hr": 162, "elev_gain_m": 24,
        },
    ],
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

def make_sample_photo_png(path, w=240, h=360):
    """Tạo file PNG hợp lệ mô phỏng ảnh tập của người dùng (gradient ấm)."""
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        for x in range(w):
            r = int(45 + 160 * (y / h))
            g = int(70 + 80 * (x / w))
            b = int(110 + 90 * ((x + y) / (w + h)))
            raw.extend((r & 255, g & 255, b & 255, 255))
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), 6)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b''))

def login(pg, uid, h):
    if not pg.url.startswith('http'): pg.goto('http://localhost:8785/coach/#/login')
    pg.evaluate("""u => {
      document.getElementById('introSplash')?.remove();
      sessionStorage.clear();
      sessionStorage.setItem('dcoach_intro_shown', '1');
      localStorage.setItem('dcoach_onboarded_v1', '1');
      localStorage.setItem('dcoach_sound', 'off');
      sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
    }""", uid)
    pg.goto('http://localhost:8785/coach/' + h)

def run_target(p, name, fake, sample_photo, save_shots=False):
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
        pg.goto('http://localhost:8785/coach/')
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        # 1. Mở từ Wrapped Home
        login(pg, 'a1', '#/client')
        pg.wait_for_selector('#btnOpenWrapped')
        pg.click('#btnOpenWrapped')
        pg.wait_for_selector('#btnWrappedShare')
        pg.click('#btnWrappedShare')
        pg.wait_for_selector('#sharePreviewOverlay')
        pg.wait_for_timeout(180)

        # Style 1: Chi tiết (1080×1920)
        with pg.expect_download() as dl1:
            pg.click('#btnDoSave')
        p1 = dl1.value.path()
        w1, h1 = png_dims(p1)
        ok('1 Style Chi tiết xuất PNG 1080x1920', w1 == 1080 and h1 == 1920)
        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            dl1.value.save_as(os.path.join(SHOT_DIR, 'sample_detailed.png'))
            pg.screenshot(path=os.path.join(SHOT_DIR, '01_share_3styles_dark.png'))

        # Toggle tên ẩn
        p_shown = pg.evaluate("window.__lastSharePayload")
        pg.check('#chkHideShareName')
        pg.wait_for_timeout(100)
        p_hidden = pg.evaluate("window.__lastSharePayload")
        ok('2 Toggle Ẩn tên xóa tên & không lộ họ tên',
           p_shown and p_shown.get('firstName') == 'Minh' and p_hidden and p_hidden.get('firstName') == '')

        # Style 2: Sticker (1080×1080 trong suốt alpha == 0 ở góc)
        pg.click('[data-share-style="sticker"]')
        pg.wait_for_timeout(180)
        stage_cls = pg.get_attribute('#shareStage', 'class') or ''
        with pg.expect_download() as dl2:
            pg.click('#btnDoSave')
        p2 = dl2.value.path()
        w2, h2 = png_dims(p2)
        corner_alpha = pg.evaluate("""async () => {
          const img = document.getElementById('sharePreviewImg');
          const c = document.createElement('canvas'); c.width = 1080; c.height = 1080;
          const x = c.getContext('2d'); x.drawImage(img, 0, 0);
          return x.getImageData(4, 4, 1, 1).data[3];
        }""")
        ok('3 Style Sticker xuất 1080x1080 PNG nền trong suốt (alpha=0)',
           w2 == 1080 and h2 == 1080 and 'is-square' in stage_cls and 'is-transparent' in stage_cls and corner_alpha == 0)
        if save_shots:
            dl2.value.save_as(os.path.join(SHOT_DIR, 'sample_sticker.png'))

        # Kiểm tra nút nền tối cho Sticker
        pg.check('#chkStickerDark')
        pg.wait_for_timeout(120)
        ok('4 Sticker nền tối bỏ lớp trong suốt', 'is-transparent' not in (pg.get_attribute('#shareStage', 'class') or ''))

        # Style 3: Ảnh của bạn (upload PNG + kéo + zoom + 3 bố cục + khung an toàn)
        pg.click('[data-share-style="photo"]')
        pg.wait_for_timeout(120)
        pg.set_input_files('#inpSharePhoto', sample_photo)
        pg.wait_for_timeout(250)
        pg.click('[data-photo-layout="center"]')
        pg.wait_for_timeout(100)
        pg.evaluate("(() => { const r = document.getElementById('rngPhotoZoom'); r.value = '1.6'; r.dispatchEvent(new Event('input', { bubbles: true })); })()")
        pg.wait_for_timeout(120)
        # Kéo ảnh trên stage (dùng PointerEvent để tương thích WebKit has_touch)
        box = pg.locator('#shareStage').bounding_box()
        if box:
            cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
            pg.evaluate("""([x, y]) => {
              const st = document.getElementById('shareStage');
              st.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: 1 }));
              window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x + 25, clientY: y - 20, pointerId: 1 }));
              window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x + 25, clientY: y - 20, pointerId: 1 }));
            }""", [cx, cy])
        pg.wait_for_function("!document.getElementById('btnDoSave')?.disabled")
        # Bật khung vùng an toàn xem trước (không xuất ra PNG)
        pg.check('#chkSafeGuide')
        pg.wait_for_function("!document.getElementById('btnDoSave')?.disabled")
        guide_hidden = pg.evaluate("document.getElementById('shareSafeGuide')?.hidden")
        with pg.expect_download() as dl3:
            pg.click('#btnDoSave')
        p3 = dl3.value.path()
        w3, h3 = png_dims(p3)
        ok('5 Style Ảnh của bạn upload/pan/zoom/layout & khung vùng an toàn preview -> PNG 1080x1920',
           w3 == 1080 and h3 == 1920 and guide_hidden is False)
        if save_shots:
            dl3.value.save_as(os.path.join(SHOT_DIR, 'sample_photo.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.wait_for_timeout(120)
            pg.screenshot(path=os.path.join(SHOT_DIR, '01_share_3styles_light.png'))

        pg.click('#btnShareClose')
        if pg.locator('#btnWrappedClose').count():
            pg.click('#btnWrappedClose')
        if save_shots:
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")

        # 6. Entry từ trang buổi tập đã hoàn thành (#/client/session/s1 -> #btnShareSession)
        login(pg, 'a1', '#/client/session/s1')
        pg.wait_for_selector('#btnShareSession')
        pg.click('#btnShareSession')
        pg.wait_for_selector('#sharePreviewOverlay')
        pg.wait_for_timeout(160)
        sp = pg.evaluate("window.__lastSharePayload")
        ok('6 Nút Chia sẻ từ buổi tập mở thẻ Chi tiết với tên bài tiếng Anh',
           sp and sp.get('mode') == 'session' and any('Barbell' in it.get('name', '') for it in sp.get('items', [])))
        pg.click('#btnShareClose')

        # 7. Buổi có run_import nguồn Intervals.icu (schema 0022) hiện đúng km / pace / HR ở buổi & Tiến độ
        login(pg, 'a1', '#/client/session/s2')
        pg.wait_for_selector('#runImportCard')
        ri_txt = pg.inner_text('#runImportCard')
        login(pg, 'a1', '#/client/dash')
        pg.wait_for_selector('#runImportCard')
        dash_ri = pg.inner_text('#runImportCard')
        ok('7 Buổi có run_import nguồn Intervals.icu hiện thẻ đúng km/pace/HR (không splits)',
           'Intervals.icu' in ri_txt and 'Evening Easy 5K' in ri_txt and '5,00 km' in ri_txt and '5:00/km' in ri_txt and '148 / 162 bpm' in ri_txt
           and 'Intervals.icu' in dash_ri and pg.locator('#btnImportRunHome').count() == 0)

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

    sample_photo = os.path.join(tempfile.gettempdir(), 'sample_photo_tmp.png')
    make_sample_photo_png(sample_photo)

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8785', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fake = open(FAKE, encoding='utf-8').read()
    all_r = []
    try:
        with sync_playwright() as p:
            for t in targets:
                all_r.extend(run_target(p, t, fake, sample_photo, save_shots=(t == 'chromium' and '--shots' in sys.argv)))
    finally:
        srv.terminate()
        if os.path.exists(sample_photo):
            os.remove(sample_photo)

    for line in all_r: print(line)
    fails = sum(1 for r in all_r if r.startswith('FAIL'))
    print(f'\ne2e_share3.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
