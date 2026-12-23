# DINO-077 — E2E giao diện Chrome: ghi hiệp bằng đồng xu, sửa số, đổi bài, nháp, Tiến độ 4 thẻ, đổi phong cách
# Chạy: py tests/coach/e2e_chrome.py
import json, os, socketserver, sys, threading, http.server, functools
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = open(os.path.join(HERE, 'fake_supabase.js'), encoding='utf-8').read()
DAY = '2026-12-22'


def ex(i, n, m):
    return {'id': i, 'name_en': n, 'name_vi': n, 'category': 'strength', 'primary_muscles': m, 'equipment': ['machine'], 'tags': [], 'image_urls': []}


def item(i, b, e, o, sets, r, kg, rest=0):
    return {'id': i, 'client_id': 'a1', 'block_id': b, 'exercise_id': e, 'order_no': o, 'sets': sets, 'reps_min': r, 'reps_max': r, 'load_kg': kg, 'rest_sec': rest, 'progression_rule': {'type': 'none'}}


DB = {
    'profiles': [{'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
                 {'id': 'a1', 'role': 'client', 'full_name': 'Khách Thử', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-11-01'}],
    'health_intakes': [{'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-20', 'parq': {}, 'lifestyle': {}, 'diet': {}}],
    'exercises': [ex('q1', 'Goblet Squat', ['quadriceps']), ex('q2', 'Leg Press', ['quadriceps']), ex('q3', 'Leg Extension', ['quadriceps']), ex('q4', 'Hack Squat', ['quadriceps'])],
    'programs': [{'id': 'pr1', 'client_id': 'a1', 'name': 'P', 'model': 'linear', 'status': 'published', 'start_date': '2026-12-14'}],
    'phases': [{'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'Nền', 'weeks': 4, 'start_date': '2026-12-14', 'end_date': '2027-01-10', 'status': 'published'}],
    'sessions': [{'id': 's1', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 2, 'day_no': 2, 'scheduled_on': DAY, 'title': 'Thân dưới', 'session_type': 'strength', 'mode': 'online'},
                 {'id': 's0', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': 2, 'scheduled_on': '2026-12-15', 'title': 'Thân dưới', 'session_type': 'strength', 'mode': 'online'}],
    'session_blocks': [{'id': 'b1', 'client_id': 'a1', 'session_id': 's1', 'order_no': 1, 'block_type': 'straight'}, {'id': 'b0', 'client_id': 'a1', 'session_id': 's0', 'order_no': 1, 'block_type': 'straight'}],
    'block_items': [item('i1', 'b1', 'q1', 1, 3, 12, 16), item('i2', 'b1', 'q2', 2, 3, 12, None, 60), item('o2', 'b0', 'q2', 1, 1, 12, 80), item('o4', 'b0', 'q4', 2, 1, 10, 55)],
    'set_logs': [{'id': 'l1', 'client_id': 'a1', 'block_item_id': 'o2', 'exercise_id': 'q2', 'set_no': 1, 'reps': 12, 'load_kg': 80, 'done': True, 'logged_at': '2026-12-15T08:00:00Z'},
                 {'id': 'l2', 'client_id': 'a1', 'block_item_id': 'o4', 'exercise_id': 'q4', 'set_no': 1, 'reps': 10, 'load_kg': 55, 'done': True, 'logged_at': '2026-12-15T08:20:00Z'}],
    'session_feedback': [],
}


class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def translate_path(self, path):
        p = path.split('?')[0].split('#')[0]
        if p in ('/coach', '/coach/'): p = '/coach/index.html'
        return os.path.join(ROOT, p.lstrip('/'))


def main():
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), H); srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_address[1]}/coach/'
    R, errs = [], []
    ok = lambda n, c: R.append(('PASS ' if c else 'FAIL ') + n)
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, service_workers='block')
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        ctx.add_init_script("(()=>{const F=Date.parse('%sT02:00:00Z'),O=Date;class M extends O{constructor(...a){a.length?super(...a):super(F)}static now(){return F}}window.Date=M;try{sessionStorage.setItem('dcoach_intro_shown','1');sessionStorage.setItem('dcoach_ach_checked_at',String(F+36e5))}catch(e){}})()" % DAY)
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        pg.goto(base + '#/login')
        pg.evaluate("d=>{localStorage.setItem('fakedb',JSON.stringify(d));localStorage.setItem('dcoach_auth',JSON.stringify({user:{id:'a1'}}));localStorage.setItem('dcoach_seen_version','v93');localStorage.setItem('dcoach_onboarded_v1','1')}", DB)
        go = lambda h, sel: (pg.evaluate("h=>{location.hash=h}", h), pg.wait_for_selector(sel, timeout=9000))
        pg.goto('about:blank'); pg.goto(base + '#/client'); pg.wait_for_selector('.cx-home', timeout=9000)
        ok('mặc định là Chrome, nền đen', pg.evaluate("document.documentElement.dataset.skin") == 'chrome' and pg.evaluate("getComputedStyle(document.documentElement).backgroundColor") == 'rgb(0, 0, 0)')
        ok('Hôm nay có tên buổi và một nút bắt đầu', 'Thân dưới' in pg.inner_text('.cx-home__t') and pg.locator('.cx-go').count() == 1)
        ok('thanh dưới còn 4 mục', pg.locator('#tabbar a').count() == 4)
        ok('không tràn ngang (Hôm nay)', pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))

        pg.click('.cx-go'); pg.wait_for_selector('[data-cx-coin]')
        kg = lambda i: pg.inner_text(f'[data-item={i}] .cx-kg b')
        coin = lambda i, n: pg.locator(f'[data-item={i}] [data-cx-coin="{n}"]')
        logs = lambda: [l for l in json.loads(pg.evaluate("localStorage.getItem('fakedb')"))['set_logs'] if l['block_item_id'] in ('i1', 'i2')]
        ok('tạ điền sẵn: mục tiêu của coach, chưa giao thì lấy lần trước', kg('i1') == '16' and kg('i2') == '80')
        coin('i1', 1).click(); pg.wait_for_timeout(400)
        ok('chạm đồng xu là lưu hiệp', coin('i1', 1).get_attribute('aria-pressed') == 'true' and [(l['set_no'], l['load_kg'], l['reps'], l['done']) for l in logs()] == [(1, 16, 12, True)])
        coin('i1', 1).click(); pg.wait_for_timeout(300)
        ok('chạm lại là bỏ', coin('i1', 1).get_attribute('aria-pressed') == 'false')
        coin('i1', 1).click()

        pg.click('[data-item=i2] [data-cx-edit]'); pg.wait_for_selector('#cxGrid')
        for k in ('8', '2', ',', '5'): pg.click(f'.cx-keys [data-key="{k}"]')
        ok('gõ 82,5 ở hiệp 1 thì hiệp 2, 3 tự theo', pg.inner_text('#cxBig') == '82,5' and [pg.inner_text(f'[data-cell="{i}:load_kg"]') for i in range(3)] == ['82,5'] * 3)
        pg.click('[data-cell="1:rpe"]'); pg.click('.cx-keys [data-key="8"]'); pg.click('#cxOk')
        ok('đóng bảng, số chính đổi', kg('i2') == '82,5' and pg.locator('#cxOverlay').count() == 0)
        coin('i2', 1).click(); coin('i2', 2).click(); pg.wait_for_timeout(500)
        two = {l['set_no']: l for l in logs() if l['block_item_id'] == 'i2'}
        ok('lưu đúng tạ và RPE từng hiệp', two[1]['load_kg'] == 82.5 and two[1].get('rpe') is None and two[2]['rpe'] == 8)
        ok('đồng hồ nghỉ tự chạy', pg.locator('#restbar').count() == 1)
        pg.click('[data-item=i2] [data-cx-edit]'); pg.click('[data-cell="0:load_kg"]')
        for k in ('8', '0'): pg.click(f'.cx-keys [data-key="{k}"]')
        pg.click('#cxOk'); pg.wait_for_timeout(500)
        two = {l['set_no']: l for l in logs() if l['block_item_id'] == 'i2'}
        ok('sửa hiệp đã xong thì lưu lại, không lan sang hiệp đã xong khác', two[1]['load_kg'] == 80 and two[2]['load_kg'] == 82.5)

        pg.reload(); pg.wait_for_selector('[data-cx-coin]')
        ok('mở lại app vẫn còn hiệp đã ghi', coin('i2', 2).get_attribute('aria-pressed') == 'true' and coin('i2', 3).get_attribute('aria-pressed') == 'false')

        pg.click('[data-item=i1] [data-swap]'); pg.wait_for_selector('.cx-pick'); pg.wait_for_timeout(500)
        t = pg.inner_text('#cxList')
        ok('đổi bài: không gợi ý bài đang có trong buổi, có tạ lần trước, không hỏi lý do', 'Leg Press' not in t and 'Goblet' not in t and '55' in t and pg.locator('[data-reason]').count() == 0)
        pg.click('[data-pick-ex=q4]'); pg.wait_for_timeout(700)
        ok('chọn một dòng là đổi xong, tạ điền theo bài mới', 'Hack Squat' in pg.inner_text('[data-item=i1]') and kg('i1') == '55' and coin('i1', 1).get_attribute('aria-pressed') == 'true')
        coin('i1', 2).click(); pg.wait_for_timeout(400)
        l = next(x for x in logs() if x['block_item_id'] == 'i1' and x['set_no'] == 2)
        ok('hiệp sau khi đổi ghi đúng bài mới', l['exercise_id'] == 'q4' and l['swapped_from'] == 'q1' and l['load_kg'] == 55)
        l = next(x for x in logs() if x['block_item_id'] == 'i1' and x['set_no'] == 1)
        ok('hiệp tập trước khi đổi vẫn thuộc bài cũ', l['exercise_id'] == 'q1' and l['load_kg'] == 16)
        ok('không tràn ngang (màn tập)', pg.evaluate("document.documentElement.scrollWidth<=innerWidth"))

        pg.evaluate("document.querySelectorAll('#restbar').forEach(e=>e.remove())")
        pg.click('#fin button.btn--primary, #fin > button'); pg.wait_for_timeout(1500)
        fb = json.loads(pg.evaluate("localStorage.getItem('fakedb')"))['session_feedback']
        ok('hoàn thành buổi', any(f['session_id'] == 's1' and f['completed'] for f in fb))
        pg.goto('about:blank'); pg.goto(base + '#/client/dash'); pg.wait_for_selector('.cx-tabs')
        vis = lambda s: pg.locator(s).first.is_visible()
        a = vis('#muscleHeatmapCard') and not vis('#weightSectionCard')
        pg.click('[data-cx-tabbtn=can]'); c = vis('#weightSectionCard') and not vis('#muscleHeatmapCard')
        pg.click('[data-cx-tabbtn=suc]'); s = vis('#singleE1rmCard')
        pg.click('[data-cx-tabbtn=moc]'); m = vis('#prCard') and not vis('#singleE1rmCard')
        ok('Tiến độ chia 4 thẻ', a and c and s and m)
        go('#/client/profile', '#skinPick'); pg.click('[data-skin-opt=neon]'); pg.wait_for_timeout(1500)
        ok('đổi về Cổ điển: đủ 5 mục, không còn khối Chrome', pg.evaluate("document.documentElement.dataset.skin") == 'neon' and pg.locator('#tabbar a').count() == 5)
        go('#/client/session/s1', '#log'); ok('Cổ điển đọc được hiệp ghi từ Chrome', pg.locator('tr.row-done').count() >= 3 and pg.locator('.cx-item').count() == 0)
        ok('không lỗi JavaScript', not errs)
        b.close()
    srv.shutdown()
    print('\n'.join(R)); print(errs)
    sys.exit(1 if any(x.startswith('FAIL') for x in R) else 0)


if __name__ == '__main__':
    main()
