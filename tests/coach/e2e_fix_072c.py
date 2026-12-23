# DINO-072c — E2E: Mặc định Cạnh nhau, chuyển Kéo so sánh (nhớ localStorage), kéo trực tiếp mouse + touch trên ảnh, Đã căn cả 2 chế độ & chụp ảnh 390 + 1440
# Chạy: py tests/coach/e2e_fix_072c.py [--browser chromium|webkit|all] [--shots]
import argparse
import base64
import datetime
import io
import json
import os
import re
import subprocess
import sys
import time
from PIL import Image
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
VER = json.load(open(os.path.join(ROOT, 'coach', 'version.json'), encoding='utf-8'))['version']
SHOTS_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '072c_shots')

TODAY = datetime.date.today()
D = lambda n: (TODAY + datetime.timedelta(days=n)).isoformat()


def make_png_dataurl(w=300, h=400, bg=(58, 72, 92), stripe=(210, 140, 80)):
    img = Image.new('RGB', (w, h), bg)
    for x in range(w // 3, (2 * w) // 3):
        for y in range(h // 6, (5 * h) // 6):
            img.putpixel((x, y), stripe)
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')


def make_db():
    lm_a = {'shoulderY': 0.28, 'hipY': 0.57, 'ankleY': 0.87, 'centerX': 0.46, 'leftShoulderY': 0.28, 'rightShoulderY': 0.28, 'leftHipY': 0.57, 'rightHipY': 0.57, 'shoulderWidth': 0.17}
    lm_b = {'shoulderY': 0.25, 'hipY': 0.56, 'ankleY': 0.88, 'centerX': 0.51, 'leftShoulderY': 0.25, 'rightShoulderY': 0.25, 'leftHipY': 0.56, 'rightHipY': 0.56, 'shoulderWidth': 0.21}
    d1, d2 = D(-28), D(-1)
    return {
        'db': {
            'profiles': [
                {'id': 'c1', 'role': 'coach', 'full_name': 'Dino Coach', 'coach_id': None, 'status': 'active', 'created_at': D(-90)},
                {'id': 'a1', 'role': 'client', 'full_name': 'Nguyễn Minh An', 'coach_id': 'c1', 'status': 'active', 'created_at': D(-60)},
            ],
            'health_intakes': [{'id': 'h1', 'client_id': 'a1', 'updated_at': D(-50), 'goal': 'recomp', 'parq': {}, 'lifestyle': {}, 'diet': {}}],
            'exercises': [], 'programs': [], 'phases': [], 'sessions': [], 'session_blocks': [], 'block_items': [],
            'set_logs': [], 'session_feedback': [], 'alerts': [], 'messages': [], 'weekly_checkins': [],
            'measurements': [], 'inbody_scans': [], 'assessments': [], 'posture_submissions': [], 'posture_ai_results': [],
            'monthly_reports': [], 'meal_slots': [], 'meal_checks': [], 'nutrition_targets': [],
            'packages': [], 'package_uses': [], 'achievements': [], 'program_templates': [],
            'progress_photos': [
                {'id': 'ph1', 'client_id': 'a1', 'angle': 'front', 'taken_on': d1, 'storage_path': 'a1/p1.webp', 'pose_landmarks': lm_a, 'created_at': d1 + 'T07:00:00Z'},
                {'id': 'ph2', 'client_id': 'a1', 'angle': 'front', 'taken_on': d2, 'storage_path': 'a1/p2.webp', 'pose_landmarks': lm_b, 'created_at': d2 + 'T07:00:00Z'},
            ],
            'tracked_lifts': [], 'coach_notes': [], 'ai_messages': [],
        },
        'fakestore': {
            'a1/p1.webp': {'type': 'image/png', 'size': 1500, 'data': make_png_dataurl(300, 400, (55, 65, 85), (225, 165, 95))},
            'a1/p2.webp': {'type': 'image/png', 'size': 1500, 'data': make_png_dataurl(300, 400, (42, 85, 88), (110, 220, 190))},
        },
    }


def login(pg, base, uid, route):
    pg.evaluate("""([u, v]) => {
        localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: u } }));
        sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
        localStorage.setItem('dcoach_seen_version', v);
        localStorage.setItem('dcoach_onboarded_v1', '1');
        localStorage.setItem('dcoach_install_guide_seen', '1');
        localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-12');
        localStorage.setItem('dcoach_tour_done_coach_app_tour', '2026-12-12');
        localStorage.setItem('dcoach_photo_guide_seen', '1');
        sessionStorage.setItem('dcoach_intro_shown', '1');
        document.getElementById('introSplash')?.remove();
    }""", [uid, VER])
    pg.goto('about:blank')
    pg.goto(base + route)


def clip_pct(val):
    # clip-path: inset(0% 50% 0% 0%) hoặc inset(0 20% 0 0) -> trả về % ảnh bên trái (100 - right)
    nums = re.findall(r'([\d.]+)%', val or '')
    if not nums:
        return None
    right = float(nums[1]) if len(nums) >= 2 else float(nums[0])
    return round(100.0 - right, 1)


def run_browser(p, name, save_shots=False):
    R = []
    def ok(label, cond, detail=''):
        R.append(('PASS' if cond else 'FAIL') + f' [{name}] {label}' + (f' ({detail})' if detail else ''))

    srv = subprocess.Popen(
        [sys.executable, '-m', 'http.server', '8795', '--bind', '127.0.0.1', '-d', ROOT],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    time.sleep(0.8)
    base = 'http://127.0.0.1:8795/coach/'
    fake = open(FAKE, encoding='utf-8').read()

    try:
        browser = getattr(p, name).launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.add_init_script("try{sessionStorage.setItem('dcoach_intro_shown','1');}catch{}")
        pg.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg.route('**/fonts.gstatic.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

        pg.goto(base + '#/login')
        bundle = make_db()
        pg.evaluate("([db, fs]) => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(db)); localStorage.setItem('fakestore', JSON.stringify(fs)); }", [bundle['db'], bundle['fakestore']])

        # 1. Coach mobile (390x844): mặc định Cạnh nhau (2 cột bằng nhau + nhãn ngày dưới mỗi ảnh)
        login(pg, base, 'c1', '#/coach/client/a1?tab=profile')
        pg.wait_for_selector('#cmpModeSeg [data-cmp-mode="side"].active', timeout=8000)
        side_info = pg.evaluate("""() => {
          const cols = [...document.querySelectorAll('#cmp .photo-cmp-side-grid .photo-cmp-side-col')];
          const boxes = cols.map(c => c.firstElementChild?.getBoundingClientRect()).filter(Boolean);
          const dates = [...document.querySelectorAll('#cmp .photo-cmp-side-date')].map(e => e.textContent.trim());
          const imgs = [...document.querySelectorAll('#cmp img')].map(e => e.getAttribute('style') || '');
          return {
            cols: cols.length,
            sliders: document.querySelectorAll('#cmp .photo-cmp-slider').length,
            dates,
            sameSize: boxes.length >= 2 && Math.abs(boxes[0].width - boxes[1].width) <= 2 && Math.abs(boxes[0].height - boxes[1].height) <= 2,
            hasAlign: imgs.some(st => st.includes('transform:')),
          };
        }""")
        ok('072c mặc định là Cạnh nhau (2 cột đều nhau trên 390px, có nhãn ngày, Đã căn bật)',
           side_info['cols'] >= 2 and side_info['sliders'] == 0 and len(side_info['dates']) >= 2 and side_info['sameSize'] and side_info['hasAlign'],
           str(side_info))

        if save_shots and name == 'chromium':
            pg.locator('#cmpModeSeg').scroll_into_view_if_needed()
            pg.wait_for_timeout(150)
            pg.screenshot(path=os.path.join(SHOTS_DIR, 'coach_cmp_side_390.png'))

        # Kiểm tra nút Đã căn / Ảnh gốc ở chế độ Cạnh nhau
        pg.click('#btnCmpAlign')
        side_orig = pg.evaluate("() => [...document.querySelectorAll('#cmp img')].every(e => !(e.getAttribute('style') || '').includes('transform:'))")
        pg.click('#btnCmpAlign')
        side_realign = pg.evaluate("() => [...document.querySelectorAll('#cmp img')].some(e => (e.getAttribute('style') || '').includes('transform:'))")
        ok('072c nút Đã căn / Ảnh gốc đổi style ở chế độ Cạnh nhau', side_orig and side_realign)

        # 2. Chuyển sang Kéo so sánh -> kiểm tra handle >= 32px, touch-action: pan-y, kéo chuột trực tiếp trên ảnh
        pg.click('#cmpModeSeg [data-cmp-mode="slider"]')
        pg.wait_for_selector('#cmp .photo-cmp-slider', timeout=6000)
        slider_meta = pg.evaluate("""() => {
          const box = document.querySelector('#cmp .photo-cmp-slider');
          const handle = box.querySelector('.photo-cmp-handle');
          const hr = handle.getBoundingClientRect();
          const cs = getComputedStyle(box);
          return {
            w: Math.round(hr.width),
            h: Math.round(hr.height),
            touchAction: cs.touchAction,
            rect: box.getBoundingClientRect().toJSON(),
            clip0: box.querySelector('.photo-cmp-top').style.clipPath,
          };
        }""")
        ok('072c Kéo so sánh có tay nắm tròn >= 32px và touch-action: pan-y',
           slider_meta['w'] >= 32 and slider_meta['h'] >= 32 and 'pan-y' in slider_meta['touchAction'],
           str(slider_meta))

        # Kéo dọc (cuộn trang) KHÔNG làm đổi slider, kéo ngang bằng touch làm đổi về ~24%
        touch_res = pg.evaluate("""() => {
          const box = document.querySelector('#cmp .photo-cmp-slider');
          const rect = box.getBoundingClientRect();
          const yMid = rect.top + rect.height * 0.5;
          const xStart = rect.left + rect.width * 0.80;
          const fire = (type, x, y, id = 7) => box.dispatchEvent(new PointerEvent(type, {
            bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', clientX: x, clientY: y,
          }));
          // Thử vuốt dọc (dy=45, dx=2) -> không được đổi clipPath
          const beforeVert = box.querySelector('.photo-cmp-top').style.clipPath;
          fire('pointerdown', xStart, yMid, 6);
          fire('pointermove', xStart + 2, yMid + 45, 6);
          fire('pointerup', xStart + 2, yMid + 45, 6);
          const afterVert = box.querySelector('.photo-cmp-top').style.clipPath;
          // Kéo ngang bằng touch (50% -> 24% -> 78%)
          fire('pointerdown', rect.left + rect.width * 0.50, yMid, 7);
          fire('pointermove', rect.left + rect.width * 0.24, yMid + 2, 7);
          const midHoriz = box.querySelector('.photo-cmp-top').style.clipPath;
          fire('pointermove', rect.left + rect.width * 0.78, yMid + 1, 7);
          fire('pointerup', rect.left + rect.width * 0.78, yMid + 1, 7);
          return { beforeVert, afterVert, midHoriz, afterHoriz: box.querySelector('.photo-cmp-top').style.clipPath };
        }""")
        touch_mid_pct = clip_pct(touch_res['midHoriz'])
        touch_end_pct = clip_pct(touch_res['afterHoriz'])
        ok('072c kéo ngang touch đổi clip-path, vuốt dọc không kéo nhầm slider',
           touch_res['beforeVert'] == touch_res['afterVert']
           and touch_mid_pct is not None and touch_mid_pct < 35
           and touch_end_pct is not None and touch_end_pct > 70,
           str(touch_res))

        # Kiểm tra nút Đã căn / Ảnh gốc ở chế độ Kéo so sánh
        pg.click('#btnCmpAlign')
        sl_orig = pg.evaluate("() => [...document.querySelectorAll('#cmp .photo-cmp-slider img')].every(e => !(e.getAttribute('style') || '').includes('transform:'))")
        pg.click('#btnCmpAlign')
        sl_realign = pg.evaluate("() => [...document.querySelectorAll('#cmp .photo-cmp-slider img')].some(e => (e.getAttribute('style') || '').includes('transform:'))")
        ok('072c nút Đã căn / Ảnh gốc hoạt động ở chế độ Kéo so sánh', sl_orig and sl_realign)

        if save_shots and name == 'chromium':
            pg.locator('#cmpModeSeg').scroll_into_view_if_needed()
            pg.wait_for_timeout(150)
            pg.screenshot(path=os.path.join(SHOTS_DIR, 'coach_cmp_slider_390.png'))

        # 3. Reload trang -> nhớ lựa chọn 'slider' từ localStorage
        pg.reload()
        pg.wait_for_selector('#cmp .photo-cmp-slider', timeout=8000)
        persisted = pg.evaluate("() => ({ key: localStorage.getItem('dcoach_photo_cmp_mode'), on: document.querySelector('#cmpModeSeg [data-cmp-mode=\"slider\"]')?.classList.contains('active') })")
        ok('072c lựa chọn Kéo so sánh được nhớ sau reload (dcoach_photo_cmp_mode)',
           persisted['key'] == 'slider' and persisted['on'] is True, str(persisted))

        # 4. Phía khách (#/client/body): mặc định Cạnh nhau sau reset & hỗ trợ chuyển Kéo so sánh + Báo cáo tháng luôn cạnh nhau
        pg.evaluate("localStorage.removeItem('dcoach_photo_cmp_mode')")
        login(pg, base, 'a1', '#/client/body')
        pg.wait_for_selector('#cmpModeSeg [data-cmp-mode="side"].active', timeout=8000)
        cli_side = pg.locator('#cmp .photo-cmp-side-grid').count() >= 1 and pg.locator('#cmp .photo-cmp-slider').count() == 0
        pg.click('#cmpModeSeg [data-cmp-mode="slider"]')
        pg.wait_for_selector('#cmp .photo-cmp-slider', timeout=6000)
        ok('072c phía khách (Cơ thể) có đủ nút Cạnh nhau / Kéo so sánh và Đã căn', cli_side and pg.locator('#cmp .photo-cmp-slider').count() >= 1 and pg.locator('#btnCmpAlign').count() == 1)

        # Báo cáo tháng luôn dùng Cạnh nhau (kể cả khi dcoach_photo_cmp_mode === 'slider')
        login(pg, base, 'c1', f'#/coach/client/a1/report?month={TODAY.isoformat()[:7]}')
        pg.wait_for_selector('#monthlyReportSheet .mr-photo-pair', timeout=8000)
        ok('072c báo cáo tháng luôn hiển thị Cạnh nhau (không slider)',
           pg.locator('#monthlyReportSheet .mr-photo-pair').count() >= 1 and pg.locator('#monthlyReportSheet .photo-cmp-slider').count() == 0)

        # 5. Desktop (1440x900) chụp 2 chế độ + kiểm tra hoạt động bình thường
        ctxd = browser.new_context(viewport={'width': 1440, 'height': 900})
        pgd = ctxd.new_page()
        pgd.on('pageerror', lambda e: errs.append('desk:' + str(e)))
        pgd.add_init_script("try{sessionStorage.setItem('dcoach_intro_shown','1');}catch{}")
        pgd.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        pgd.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pgd.route('**/fonts.gstatic.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pgd.goto(base + '#/login')
        pgd.evaluate("([db, fs]) => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(db)); localStorage.setItem('fakestore', JSON.stringify(fs)); }", [bundle['db'], bundle['fakestore']])
        login(pgd, base, 'c1', '#/coach/client/a1?tab=profile')
        pgd.wait_for_selector('#cmpModeSeg [data-cmp-mode="side"].active', timeout=8000)
        if save_shots and name == 'chromium':
            pgd.locator('#cmpModeSeg').scroll_into_view_if_needed()
            pgd.wait_for_timeout(150)
            pgd.screenshot(path=os.path.join(SHOTS_DIR, 'coach_cmp_side_1440.png'))
        pgd.click('#cmpModeSeg [data-cmp-mode="slider"]')
        pgd.wait_for_selector('#cmp .photo-cmp-slider', timeout=6000)
        pgd.locator('#cmp .photo-cmp-slider').first.scroll_into_view_if_needed()
        pgd.wait_for_timeout(150)
        dr = pgd.locator('#cmp .photo-cmp-slider').first.bounding_box()
        pgd.mouse.move(dr['x'] + dr['width'] * 0.5, dr['y'] + dr['height'] * 0.45)
        pgd.mouse.down()
        pgd.mouse.move(dr['x'] + dr['width'] * 0.82, dr['y'] + dr['height'] * 0.45, steps=8)
        pgd.mouse.up()
        pgd.wait_for_timeout(120)
        after_mouse_clip = pgd.evaluate("() => document.querySelector('#cmp .photo-cmp-top').style.clipPath")
        mouse_pct = clip_pct(after_mouse_clip)
        ok('072c kéo chuột trực tiếp trên ảnh (Desktop 1440px) làm đổi clip-path', mouse_pct is not None and mouse_pct > 70, f'{after_mouse_clip} -> {mouse_pct}%')
        if save_shots and name == 'chromium':
            pgd.locator('#cmpModeSeg').scroll_into_view_if_needed()
            pgd.wait_for_timeout(150)
            pgd.screenshot(path=os.path.join(SHOTS_DIR, 'coach_cmp_slider_1440.png'))
        ok('072c Desktop 1440x900 hỗ trợ cả 2 chế độ Cạnh nhau & Kéo so sánh', pgd.locator('#cmp .photo-cmp-slider').count() >= 1)

        ok('Không lỗi JS (pageerror = 0)', len(errs) == 0, str(errs[:2]) if errs else '')
        ctxd.close()
        ctx.close()
        browser.close()
    finally:
        srv.terminate()
    return R


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--browser', default='all', choices=['chromium', 'webkit', 'all'])
    ap.add_argument('--shots', action='store_true')
    args = ap.parse_args()
    if args.shots:
        os.makedirs(SHOTS_DIR, exist_ok=True)
    targets = ['chromium', 'webkit'] if args.browser == 'all' else [args.browser]
    all_res = []
    with sync_playwright() as p:
        for t in targets:
            all_res.extend(run_browser(p, t, save_shots=args.shots))
    print('\n'.join(all_res))
    if any(r.startswith('FAIL') for r in all_res):
        sys.exit(1)


if __name__ == '__main__':
    main()
