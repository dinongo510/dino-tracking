# DINO-028 — E2E Mẫu tin nhắn nhanh cho Coach (8 mẫu mặc định, điền biến không tự gửi, CRUD + sắp xếp)
# Chạy: py -3 tests/coach/e2e_templates.py [--browser chromium|webkit|pixel7|all] [--shots]
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '028_shots')

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Nguyễn Văn Minh", "coach_id": "c1", "status": "active", "created_at": "2026-10-01"},
    ],
    "packages": [
        {"id": "pk1", "client_id": "a1", "title": "Gói 10 buổi", "start_date": "2026-11-01", "end_date": "2026-12-30", "total_sessions": 10, "status": "active"},
    ],
    "package_uses": [{"id": f"pu{i}", "package_id": "pk1", "client_id": "a1", "used_at": f"2026-11-0{i}T10:00:00+07:00"} for i in range(1, 9)],
    "message_templates": [],
    "messages": [],
}


def login(pg, uid, h):
    if not pg.url.startswith('http'):
        pg.goto('http://localhost:8785/coach/#/login')
    pg.evaluate("""u => {
      document.getElementById('introSplash')?.remove();
      sessionStorage.setItem('dcoach_intro_shown', '1');
      localStorage.setItem('dcoach_onboarded_v1', '1');
      localStorage.setItem('dcoach_sound', 'off');
      sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
    }""", uid)
    pg.goto('http://localhost:8785/coach/' + h)


def run_target(p, name, fake, save_shots=False):
    R = []
    ok = lambda label, cond: R.append(('PASS' if cond else 'FAIL') + f' [{name}] ' + label)
    if name == 'webkit':
        browser = p.webkit.launch()
        ctx = browser.new_context(**p.devices['iPhone 13'])
    elif name == 'pixel7':
        browser = p.chromium.launch()
        ctx = browser.new_context(**p.devices['Pixel 7'])
    else:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})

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

        # 1. Mở nhanh Nhắn tin trên trang khách -> thấy nút Mẫu -> mở #tplSheet (8 mẫu mặc định)
        login(pg, 'c1', '#/coach/client/a1')
        pg.wait_for_selector('#btnQuickChat')
        pg.click('#btnQuickChat')
        pg.wait_for_selector('#coachChatSheet #btnChatTemplates')
        pg.click('#btnChatTemplates')
        pg.wait_for_selector('#tplSheet #tplPickList [data-tpl-pick]')
        pick_count = pg.locator('#tplPickList [data-tpl-pick]').count()
        ok('1 Bấm "Mẫu" mở bảng chọn đủ 8 mẫu tiếng Việt mặc định', pick_count == 8)

        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '04_templates_sheet_dark.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '04_templates_sheet_light.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")

        # 2. Chọn mẫu "Nhắc gia hạn gói" (chứa {ten}, {conlai}) -> điền vào textarea, giãn vừa chữ, con trỏ cuối, nút Gửi trong viewport
        msg_before = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).messages.length")
        pg.click('#tplPickList [data-tpl-pick]:has-text("Nhắc gia hạn gói")')
        pg.wait_for_selector('#tplSheet', state='detached')
        ta = pg.locator('#coachChatSheet #mf textarea[name="body"]')
        val = ta.input_value()
        msg_after = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).messages.length")
        ta_fit = ta.evaluate("el => el.clientHeight >= el.scrollHeight - 2 && el.clientHeight >= 80")
        send_box = pg.locator('#coachChatSheet #mf button[type="submit"]').bounding_box()
        tpl_box = pg.locator('#coachChatSheet #btnChatTemplates').bounding_box()
        vp = pg.viewport_size
        in_vp = bool(send_box and tpl_box and send_box['height'] >= 43 and tpl_box['height'] >= 43 and send_box['x'] > tpl_box['x'] and send_box['y'] >= 0 and (send_box['y'] + send_box['height']) <= vp['height'])
        ok('2 Chọn mẫu điền {ten}/{conlai}, textarea không cắt chữ, Mẫu/Gửi 44px trong viewport, KHÔNG tự gửi',
           'Minh' in val and '2 buổi' in val and '{' not in val and msg_before == msg_after and ta_fit and in_vp)

        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '04_chat_composer_dark_fix.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '04_chat_composer_light_fix.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")

        # 3. Quản lý mẫu: Thêm -> Sửa -> Đổi thứ tự -> Xóa
        pg.click('#btnChatTemplates')
        pg.wait_for_selector('#btnTplManage')
        pg.click('#btnTplManage')
        pg.wait_for_selector('#btnTplAdd')
        pg.click('#btnTplAdd')
        pg.fill('#tplForm input[name="title"]', 'Mẫu tự tạo 01')
        pg.fill('#tplForm textarea[name="body"]', 'Chào {ten}, cố lên!')
        pg.click('#tplForm button[type="submit"]')
        pg.wait_for_selector('#tplManageList:has-text("Mẫu tự tạo 01")')
        ok('3 Thêm mẫu mới thành công', 'Mẫu tự tạo 01' in pg.inner_text('#tplManageList'))

        # Reorder item cuối lên 1 bậc
        last_up = pg.locator('#tplManageList [data-tpl-mv$=":-1"]').last
        last_up.click()
        pg.wait_for_timeout(120)
        titles_after_mv = pg.evaluate("[...document.querySelectorAll('#tplManageList strong')].map(e => e.textContent)")
        ok('4 Đổi thứ tự mẫu (Lên/Xuống) cập nhật ngay', titles_after_mv[-2] == 'Mẫu tự tạo 01')

        # Edit mẫu tự tạo
        pg.click('#tplManageList li:has-text("Mẫu tự tạo 01") [data-tpl-edit]')
        pg.fill('#tplForm input[name="title"]', 'Mẫu đã sửa 01')
        pg.click('#tplForm button[type="submit"]')
        pg.wait_for_selector('#tplManageList:has-text("Mẫu đã sửa 01")')
        ok('5 Sửa tiêu đề mẫu thành công', 'Mẫu đã sửa 01' in pg.inner_text('#tplManageList'))

        # Delete mẫu tự tạo
        pg.click('#tplManageList li:has-text("Mẫu đã sửa 01") [data-tpl-del]')
        pg.wait_for_timeout(120)
        ok('6 Xóa mẫu thành công', 'Mẫu đã sửa 01' not in pg.inner_text('#tplManageList') and pg.locator('#tplManageList li').count() == 8)

        pg.click('#btnTplClose')
        pg.click('#btnChatSheetClose')
        ok('7 Không có JS pageerror hay 404 asset', len(errs) == 0 and len(bad_res) == 0)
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

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8785', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fake = open(FAKE, encoding='utf-8').read()
    all_r = []
    try:
        with sync_playwright() as p:
            for t in targets:
                all_r.extend(run_target(p, t, fake, save_shots=(t == 'chromium' and '--shots' in sys.argv)))
    finally:
        srv.terminate()

    for line in all_r:
        print(line)
    fails = sum(1 for r in all_r if r.startswith('FAIL'))
    print(f'\ne2e_templates.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
