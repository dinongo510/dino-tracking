# DINO-054 — E2E giao diện máy tính + chốt chặn giao diện điện thoại
# Chạy: python tests/coach/e2e_desktop.py [--browser chromium|webkit|all]
import datetime
import json
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
VER = json.load(open(os.path.join(ROOT, 'coach', 'version.json'), encoding='utf-8'))['version']

TODAY = datetime.date.today()
MON = TODAY - datetime.timedelta(days=TODAY.weekday())
DB = {
    'profiles': [
        {'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
        {'id': 'a1', 'role': 'client', 'full_name': 'Khách A', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-11-01'},
    ],
    'health_intakes': [{'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-20', 'parq': {}, 'lifestyle': {}, 'diet': {}}],
    'exercises': [{'id': 'sq', 'name_vi': 'Squat', 'category': 'strength', 'tags': [], 'image_urls': []}],
    'programs': [{'id': 'pr1', 'client_id': 'a1', 'name': 'P', 'model': 'linear', 'status': 'published', 'start_date': MON.isoformat()}],
    'phases': [{'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'G1', 'weeks': 4, 'start_date': MON.isoformat(), 'end_date': (TODAY + datetime.timedelta(days=28)).isoformat(), 'status': 'published'}],
    'sessions': [
        {'id': 's_yest', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': ((TODAY - datetime.timedelta(days=1)).weekday() + 1), 'scheduled_on': (TODAY - datetime.timedelta(days=1)).isoformat(), 'title': 'Upper Yesterday', 'session_type': 'strength'},
        {'id': 's_tom', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': ((TODAY + datetime.timedelta(days=1)).weekday() + 1), 'scheduled_on': (TODAY + datetime.timedelta(days=1)).isoformat(), 'title': 'Lower Tomorrow', 'session_type': 'strength'},
    ],
    'notifications': [],
    'coach_broadcasts': [],
}

# Dữ liệu cho coach: 1 buổi vừa xong có vấn đề (RPE 9) để Hộp việc máy tính mở tự động
DB_COACH = json.loads(json.dumps(DB))
DB_COACH['sessions'] = [{'id': 's1', 'client_id': 'a1', 'phase_id': 'ph1', 'title': 'Full body A', 'day_no': 1, 'week_no': 1, 'scheduled_on': (TODAY - datetime.timedelta(days=1)).isoformat(), 'adhoc': False}]
DB_COACH['session_feedback'] = [{'session_id': 's1', 'client_id': 'a1', 'completed': True, 'session_rpe': 9, 'pain': [], 'coach_reviewed': False, 'created_at': (TODAY - datetime.timedelta(days=1)).isoformat() + 'T10:00:00Z'}]

SEED = """d => {
  localStorage.clear(); sessionStorage.clear();
  localStorage.setItem('fakedb', JSON.stringify(d.db));
  localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: d.uid } }));
  localStorage.setItem('dcoach_seen_version', d.ver);
  localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-11');
  localStorage.setItem('dcoach_tour_done_coach_app_tour', '2026-12-11');
  localStorage.setItem('dcoach_install_guide_seen', '1');
  sessionStorage.setItem('dcoach_intro_shown', '1');
}"""


def run_target(p, name, fake_base, port):
    R = []
    ok = lambda label, cond: R.append(('PASS' if cond else 'FAIL') + f' [{name}] ' + label)
    base = f'http://127.0.0.1:{port}/coach/'
    browser = p.webkit.launch() if name == 'webkit' else p.chromium.launch()
    errs = []

    def new_ctx(**kw):
        ctx = browser.new_context(**kw)
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_base))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        ctx.route('**/fonts.gstatic.com/**', lambda r: r.abort())
        ctx.add_init_script("try { sessionStorage.setItem('dcoach_intro_shown', '1'); } catch (e) {}")
        return ctx

    def open_as(ctx, uid, hash_):
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(base + '#/login')
        pg.wait_for_load_state('networkidle')
        pg.evaluate(SEED, {'db': DB_COACH if uid == 'c1' else DB, 'uid': uid, 'ver': VER})
        pg.goto(base + hash_)
        pg.reload()
        pg.wait_for_load_state('networkidle')
        pg.wait_for_selector('#tabbar:not([hidden]) a', timeout=8000)
        pg.wait_for_timeout(700)
        return pg

    tab_box = "() => { const r = document.getElementById('tabbar').getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }"
    try:
        # ---- Máy tính 1440x900 ----
        ctx = new_ctx(viewport={'width': 1440, 'height': 900})
        pg = open_as(ctx, 'a1', '#/client')
        b = pg.evaluate(tab_box)
        ok(f'1 máy tính: thanh tab thành thanh bên trái {b}', b['x'] == 0 and b['y'] == 0 and b['w'] == 236 and b['h'] >= 880)
        ok('2 máy tính: html.is-desktop + tab có số phím tắt', pg.evaluate("document.documentElement.classList.contains('is-desktop') && document.querySelector('#tabbar a[data-dk-key=\"2\"]') !== null"))
        ok('3 máy tính: chữ DINOMET ở thanh trên ẩn (đã có ở thanh bên)', pg.evaluate("getComputedStyle(document.querySelector('.topbar-brand')).display") == 'none')
        cols = pg.evaluate("getComputedStyle(document.querySelector('main')).columnCount")
        ok(f'4 máy tính ≥1200: trang chủ khách 2 cột (column-count={cols})', str(cols) == '2')
        pg.keyboard.press('2')
        pg.wait_for_timeout(600)
        ok('5 phím 2 → Lịch tập', pg.evaluate('location.hash').startswith('#/client/plan'))
        pg.keyboard.press('1')
        pg.wait_for_timeout(600)
        ok('6 phím 1 → Hôm nay', pg.evaluate('location.hash') == '#/client')
        pg.evaluate("location.hash = '#/client/library'")
        pg.wait_for_timeout(900)
        has_search = pg.evaluate("!!document.querySelector('#app input[type=\"search\"], #app input[placeholder*=\"Tìm\"], #app input[placeholder*=\"tìm\"]')")
        if has_search:
            pg.keyboard.press('/')
            pg.wait_for_timeout(200)
            ok('7 phím / → ô tìm kiếm', pg.evaluate("document.activeElement && document.activeElement.tagName === 'INPUT'"))
            pg.keyboard.type('3')
            pg.wait_for_timeout(400)
            ok('8 đang gõ trong ô tìm: phím 3 không đổi tab', pg.evaluate('location.hash').startswith('#/client/library'))
        else:
            ok('7 thư viện có ô tìm kiếm', False)
        pg.evaluate("location.hash = '#/client'")
        pg.wait_for_timeout(800)
        pg.click('#dkSideAccount')
        pg.wait_for_timeout(500)
        top = pg.evaluate("(() => { const d = document.getElementById('accountSheet'); return d && d.open ? Math.round(d.getBoundingClientRect().top) : -1; })()")
        ok(f'9 hộp tài khoản ở giữa màn (top={top})', top > 40)
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(300)
        pg.keyboard.press('3')
        pg.wait_for_timeout(600)
        ok('10 đóng hộp xong phím 3 → Ăn', pg.evaluate('location.hash').startswith('#/client/eat'))
        pg.keyboard.press('Control+k')
        pg.wait_for_selector('#dkCmdkOverlay #dkCmdkInput', timeout=4000)
        has_today_cmd = 'Buổi hôm nay' in pg.inner_text('#dkCmdkList')
        pg.fill('#dkCmdkInput', 'buoi hom nay')
        pg.wait_for_timeout(150)
        pg.keyboard.press('Enter')
        pg.wait_for_timeout(700)
        ok('30 khách máy tính: Ctrl+K có "Buổi hôm nay" & Enter mở #/client/session/today',
           has_today_cmd and pg.evaluate('location.hash') == '#/client/session/today')
        pg.close()
        pg = open_as(ctx, 'c1', '#/coach')
        b = pg.evaluate(tab_box)
        ok(f'11 coach máy tính: thanh bên trái {b}', b['x'] == 0 and b['w'] == 236)
        ok('24 máy tính: có .dk-sidefoot (Làm mới + tài khoản) và #btnAvatar ẩn', pg.locator('#tabbar .dk-sidefoot').count() == 1 and pg.locator('#dkRefreshBtn').count() == 1 and pg.locator('#dkSideAccount').count() == 1 and pg.evaluate("getComputedStyle(document.getElementById('btnAvatar')).display") == 'none')
        pg.wait_for_selector('#deskHome', timeout=6000)
        ok('18 coach máy tính: 4 ô số liệu + khung phải mặc định "Tổng quan hôm nay"',
           pg.locator('#dkMetrics .dk-metric').count() == 4
           and pg.locator('#dkPanel .dk-ov').count() == 1
           and pg.locator('#dkPanel .dk-p-name').count() == 0
           and 'Tổng quan hôm nay' in pg.inner_text('#dkPanel'))
        yest_iso = (TODAY - datetime.timedelta(days=1)).isoformat()
        if pg.locator(f'#dkWeekStrip [data-dk-day="{yest_iso}"]').count() == 0:
            pg.click('#dkWeekStrip [data-dk-wk="prev"]')
            pg.wait_for_timeout(150)
        pg.click(f'#dkWeekStrip [data-dk-day="{yest_iso}"]')
        pg.wait_for_timeout(250)
        ok('26 bấm ngày hôm qua ở dải tuần → lọc bảng + hiện cột Buổi',
           not pg.evaluate("document.querySelector('#dkHeadRow .dk-c-sess').hidden")
           and pg.locator('#dkBody td.dk-c-sess a').count() >= 1)
        pg.click(f'#dkWeekStrip [data-dk-day="{yest_iso}"]')
        pg.wait_for_timeout(250)
        ok('27 bấm lại ngày hôm qua → bỏ lọc ngày',
           pg.evaluate("document.querySelector('#dkHeadRow .dk-c-sess').hidden"))
        pg.click('[data-dk-view="all"]')
        pg.wait_for_timeout(200)
        pg.click('#dkBody [data-dk-id] >> nth=0')
        pg.wait_for_timeout(200)
        ok('28 bấm 1 dòng → hiện hồ sơ nhanh; Esc → về Tổng quan hôm nay',
           pg.locator('#dkPanel .dk-p-name').count() == 1)
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(200)
        ok('29 bấm Esc → quay lại Tổng quan hôm nay', pg.locator('#dkPanel .dk-ov').count() == 1 and pg.locator('#dkPanel .dk-p-name').count() == 0)
        pg.keyboard.press('j')
        pg.wait_for_timeout(200)
        pg.keyboard.press('e')
        pg.wait_for_timeout(300)
        ok('19 phím J + E: khách chuyển sang nhóm "Đã xem tuần này"', pg.locator('#dkBody .dk-group').count() == 1 and pg.locator('#dkBody .dk-row.is-seen').count() == 1)
        pg.keyboard.press('e')
        pg.wait_for_timeout(200)
        pg.evaluate("location.hash = '#/coach/inbox'")
        pg.wait_for_function("location.hash.startsWith('#/coach/review/')", timeout=8000)
        pg.wait_for_selector('#deskInboxAside .dki-item', timeout=8000)
        ok('20 Hộp việc máy tính: tự mở việc đầu tiên + cột danh sách bên trái', pg.evaluate("document.body.classList.contains('dk-inbox') && !!document.querySelector('#deskInboxAside .dki-item.is-sel')"))
        pg.evaluate("location.hash = '#/coach'")
        pg.wait_for_selector('#deskHome', timeout=6000)
        ok('21 rời Hộp việc: gỡ cột danh sách', pg.evaluate("!document.getElementById('deskInboxAside') && !document.body.classList.contains('dk-inbox')"))
        pg.keyboard.press('Control+k')
        pg.wait_for_selector('#dkCmdkOverlay #dkCmdkInput', timeout=4000)
        pg.fill('#dkCmdkInput', 'khach a')
        pg.wait_for_function("(() => { const el = document.querySelector('#dkCmdkList .dk-cmdk-item .dk-cmdk-title'); return el && el.textContent.includes('Mở hồ sơ Khách A'); })()", timeout=4000)
        first_cmd = pg.inner_text('#dkCmdkList .dk-cmdk-item >> nth=0')
        ok('31 coach Ctrl+K: gõ "khach a" -> dòng đầu "Mở hồ sơ Khách A"', 'Mở hồ sơ Khách A' in first_cmd)
        pg.keyboard.press('Enter')
        pg.wait_for_timeout(700)
        ok('32 Enter ở Ctrl+K mở #/coach/client/a1', pg.evaluate('location.hash').startswith('#/coach/client/a1'))
        pg.keyboard.press('Control+k')
        pg.wait_for_selector('#dkCmdkOverlay #dkCmdkList', timeout=4000)
        recent_txt = pg.inner_text('#dkCmdkList')
        ok('33 Ctrl+K lại: nhóm "Gần đây" có Khách A', 'Gần đây' in recent_txt and 'Khách A' in recent_txt)
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(150)
        ok('34 Esc đóng bảng lệnh Ctrl+K', pg.locator('#dkCmdkOverlay').count() == 0)
        pg.keyboard.press('?')
        pg.wait_for_selector('#dkHelpOverlay', timeout=4000)
        ok('35 phím "?" mở bảng phím tắt & Esc đóng', pg.locator('#dkHelpOverlay').count() == 1 and 'Bàn làm việc coach' in pg.inner_text('#dkHelpOverlay'))
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(150)
        ok('36 Esc đóng bảng phím tắt', pg.locator('#dkHelpOverlay').count() == 0)
        pg.keyboard.press('g')
        pg.wait_for_timeout(100)
        pg.keyboard.press('i')
        pg.wait_for_timeout(900)
        ok('37 chuỗi phím G rồi I → Hộp việc', pg.evaluate('location.hash').startswith('#/coach/inbox') or pg.evaluate('location.hash').startswith('#/coach/review/'))
        pg.click('#dkCmdkBtn')
        pg.wait_for_selector('#dkCmdkOverlay', timeout=4000)
        ok('38 bấm ô "Tìm nhanh" ở menu trái mở bảng lệnh', pg.locator('#dkCmdkOverlay').count() == 1)
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(150)
        pg.click('#dkSideAccount')
        pg.wait_for_timeout(300)
        ok('25 bấm thẻ tài khoản đáy menu → mở #accountSheet', pg.evaluate("!!document.getElementById('accountSheet')?.open"))
        pg.keyboard.press('Escape')
        pg.wait_for_timeout(200)
        ctx.close()

        # ---- Máy tính hẹp 1100: vẫn thanh bên nhưng 1 cột ----
        ctx = new_ctx(viewport={'width': 1100, 'height': 800})
        pg = open_as(ctx, 'a1', '#/client')
        cols = pg.evaluate("getComputedStyle(document.querySelector('main')).columnCount")
        ok(f'12 máy tính 1100: thanh bên + 1 cột (column-count={cols})', pg.evaluate(tab_box)['w'] == 236 and str(cols) == 'auto')
        ctx.close()

        # ---- Máy tính màn cảm ứng 1280 (Legion Go / Surface): vẫn giao diện máy tính ----
        ctx = new_ctx(viewport={'width': 1280, 'height': 800}, has_touch=True)
        pg = open_as(ctx, 'a1', '#/client')
        b = pg.evaluate(tab_box)
        ok(f'12b máy tính cảm ứng 1280: vẫn thanh bên trái {b}', b['x'] == 0 and b['w'] == 236)
        ctx.close()

        # ---- Điện thoại / máy tính bảng: KHÔNG đổi ----
        for label, kw in [('điện thoại 390', {'viewport': {'width': 390, 'height': 844}, 'has_touch': True}),
                          ('máy tính bảng 768', {'viewport': {'width': 768, 'height': 1024}, 'has_touch': True})]:
            ctx = new_ctx(**kw)
            pg = open_as(ctx, 'a1', '#/client')
            b = pg.evaluate(tab_box)
            vw = kw['viewport']['width']
            ok(f'13 {label}: thanh tab vẫn nổi ở đáy {b}', b['y'] > kw['viewport']['height'] - 100 and b['w'] < vw)
            ok(f'14 {label}: desktop.css không áp dụng', pg.evaluate("[...document.styleSheets].filter(s => (s.href||'').includes('desktop.css')).every(s => !matchMedia(s.media.mediaText).matches)"))
            ok(f'15 {label}: không có is-desktop, không số phím tắt, không .dk-sidefoot, không #dkCmdkBtn, #btnAvatar hiện',
               pg.evaluate("!document.documentElement.classList.contains('is-desktop') && !document.querySelector('#tabbar a[data-dk-key]') && !document.querySelector('#tabbar .dk-sidefoot') && !document.getElementById('dkCmdkBtn') && getComputedStyle(document.getElementById('btnAvatar')).display !== 'none'"))
            pg.keyboard.press('Control+k')
            pg.keyboard.press('?')
            pg.wait_for_timeout(200)
            ok(f'39 {label}: Ctrl+K và "?" không mở gì', pg.locator('#dkCmdkOverlay').count() == 0 and pg.locator('#dkHelpOverlay').count() == 0)
            pg.keyboard.press('2')
            pg.wait_for_timeout(500)
            ok(f'16 {label}: phím 2 không đổi tab', pg.evaluate('location.hash') == '#/client')
            pg.close()
            pg = open_as(ctx, 'c1', '#/coach')
            pg.wait_for_selector('#group', timeout=6000)
            ok(f'22 {label}: coach vẫn danh sách thẻ, không có bàn làm việc', pg.locator('#deskHome').count() == 0)
            pg.evaluate("location.hash = '#/coach/inbox'")
            pg.wait_for_timeout(1500)
            ok(f'23 {label}: Hộp việc vẫn dạng danh sách, không chia đôi', pg.evaluate("location.hash") == '#/coach/inbox' and not pg.evaluate("!!document.getElementById('deskInboxAside')"))
            ctx.close()
        ok('17 0 lỗi JS: ' + str(errs[:3]), not errs)
    finally:
        browser.close()
    return R


def main():
    mode = 'all'
    if '--browser' in sys.argv:
        mode = sys.argv[sys.argv.index('--browser') + 1].lower()
    targets = ['chromium', 'webkit'] if mode == 'all' else [mode]
    port = 8797
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '-d', ROOT],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fake_base = open(FAKE, encoding='utf-8').read()
    results = []
    try:
        with sync_playwright() as p:
            for t in targets:
                results.extend(run_target(p, t, fake_base, port))
    finally:
        srv.terminate()
    for r in results:
        print(r)
    fails = [r for r in results if r.startswith('FAIL')]
    print(f'\nTONG: {len(results) - len(fails)}/{len(results)} PASS')
    if fails:
        sys.exit(1)


if __name__ == '__main__':
    main()
