# DINO-078 — Chrome: màn Ăn một chạm, lịch 7 ngày, cơ thể, không tràn ngang ở mọi màn khách + coach
import os, sys, json, threading, http.server, socketserver, functools
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..')); sys.path.insert(0, HERE)
import e2e_wrap_audit as W
from playwright.sync_api import sync_playwright
db = W.make_db(); FAKE = open(os.path.join(HERE, 'fake_supabase.js'), encoding='utf-8').read()
db['meal_slots'] = [{'id': 'ms1', 'client_id': 'a1', 'name': 'Bữa sáng', 'order_no': 1, 'kcal_pct': 50}, {'id': 'ms2', 'client_id': 'a1', 'name': 'Bữa trưa', 'order_no': 2, 'kcal_pct': 50}]
db['foods'] = [{'id': 'f1', 'name_vi': 'Phở bò', 'serving': '1 tô', 'kcal': 400, 'protein_g': 28, 'carb_g': 58, 'fat_g': 9}]
db['meal_options'] = [{'id': f'o{i}', 'client_id': 'a1', 'slot_id': f'ms{i}', 'label': 'Phở', 'items': [{'food_id': 'f1', 'qty': 1}]} for i in (1, 2)]
db['meal_checks'] = []
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def translate_path(self, p):
        p = p.split('?')[0].split('#')[0]
        return ROOT + ('/coach/index.html' if p in ('/coach', '/coach/') else p)
class S(socketserver.ThreadingTCPServer): daemon_threads = True; allow_reuse_address = True
srv = S(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{srv.server_address[1]}/coach/'; bad = []; errs = []
def ok(n, c):
    print(('PASS' if c else 'FAIL'), n)
    if not c: bad.append(n)
VER = json.load(open(os.path.join(ROOT, 'coach/version.json')))['version']
def login(b, uid, w):
    c = b.new_context(viewport={'width': w, 'height': 800}, service_workers='block', has_touch=True)
    c.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
    c.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    c.add_init_script("try{sessionStorage.setItem('dcoach_intro_shown','1');sessionStorage.setItem('dcoach_ach_checked_at',String(Date.now()));localStorage.setItem('dcoach_skin','chrome')}catch(e){}")
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:160])); pg.goto(base + '#/login'); pg.wait_for_timeout(400)
    pg.evaluate("([d,u,v])=>{localStorage.setItem('fakedb',JSON.stringify(d));localStorage.setItem('dcoach_auth',JSON.stringify({user:{id:u}}));localStorage.setItem('dcoach_seen_version',v);localStorage.setItem('dcoach_onboarded_v1','1');localStorage.setItem('dcoach_tour_legacy_seen_v1','1')}", [db, uid, VER])
    return pg
def go(pg, r): pg.goto('about:blank'); pg.goto(base + r); pg.wait_for_timeout(1300)
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = login(b, 'a1', 390); go(pg, '#/client/eat')
    ok('1 Hai bữa, chưa bữa nào ghi sẵn', pg.locator('.cx-meal').count() == 2 and pg.locator('.cx-meal .is-done').count() == 0)
    pg.click('[data-mealcoin="ms1"]'); pg.wait_for_selector('[data-meal="ms1"][data-lvl="on"]', timeout=4000)
    rows = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).meal_checks")
    ok('2 Chạm đồng xu lưu đúng 1 dòng "on"', len(rows) == 1 and rows[0]['level'] == 'on' and rows[0]['option_id'] == 'o1')
    ok('3 Tổng kcal cộng ngay', pg.get_attribute('[data-macro="kcal"] .gx-n', 'aria-label') == '400')
    pg.click('[data-mealcoin="ms1"]'); pg.wait_for_timeout(200)
    ok('4 Chạm lại mở bảng sửa, không xóa', pg.locator('[data-mealov="ms1"]').is_visible())
    pg.click('[data-mealov="ms1"] [data-level="near"]'); pg.wait_for_selector('[data-meal="ms1"][data-lvl="near"]', timeout=4000)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    ok('5 Đổi Gần đúng, Esc đóng, cuộn lại được', pg.locator('[data-mealov="ms1"]').is_hidden() and pg.evaluate("document.body.style.overflow") == '')
    pg.click('[data-mealopen="ms2"]'); pg.click('[data-mealov="ms2"] [data-add-extra]'); pg.wait_for_timeout(900)
    ok('6 Thêm món từ bảng: bảng bữa đóng, bảng món mở', pg.locator('[data-mealov="ms2"]').is_hidden() and (pg.locator('.tools-overlay').count() + pg.locator('dialog[open]').count()) > 0)
    go(pg, '#/client/plan')
    ok('7 Dải 7 ngày, có đúng một hôm nay', pg.locator('.cx-week > *').count() == 7 and pg.locator('.cx-week [data-today]').count() == 1)
    go(pg, '#/client/body'); pg.click('#addM')
    ok('8 Thêm số đo: chỉ hiện cân và eo, còn lại gập', pg.locator('#dm [name=weight_kg]').is_visible() and pg.locator('#dm [name=hip_cm]').is_hidden())
    pg.context.close()
    for uid, routes in (('a1', ['', '/plan', '/eat', '/body', '/achievements', '/checkin', '/ai', '/library', '/adhoc/new', '/profile', '/reports', '/assessment', '/dash', '/session/today']), ('c1', ['', '/inbox', '/client/a1', '/client/a1/plan', '/session/today', '/library', '/client/a1/nutrition', '/foods', '/client/a1/report', '/client/a1?tab=progress'])):
        for w in (360, 1440):
            pg = login(b, uid, w); over = []
            for r in routes:
                go(pg, ('#/client' if uid == 'a1' else '#/coach') + r)
                if pg.evaluate('document.documentElement.scrollWidth-innerWidth') > 0: over.append(r)
            ok(f'9 {uid} {w}px không tràn ngang {over}', not over); pg.context.close()
    b.close()
ok(f'10 Không lỗi JS {errs[:2]}', not errs)
print('FAILED' if bad else 'ALL PASS', len(bad)); sys.exit(1 if bad else 0)
