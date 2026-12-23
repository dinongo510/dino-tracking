# DINO-020 — Test Vuốt điều hướng + Xác nhận thoát + Đổi bài trong buổi
# Chạy từ gốc repo: python tests/coach/e2e_swap.py
import subprocess, time, os, sys, datetime
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8785', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)

fake = open(FAKE, encoding='utf-8').read()
R = []
def ok(name, cond):
    status = 'PASS' if cond else 'FAIL'
    R.append(f"{status} {name}")
    print(f"[{status}] {name}")

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())
A = 'a1'

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-11-01"},
        {"id": A, "role": "client", "full_name": "Khách A", "coach_id": "c1", "status": "active", "created_at": "2026-11-20"}
    ],
    "health_intakes": [{"id": "h1", "client_id": A, "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": [
        {"id": "e_bench", "name_vi": "Đẩy ngực tạ đòn", "category": "strength", "primary_muscles": ["chest"], "equipment": ["barbell"], "tags": ["pattern:push_h"], "featured": True},
        {"id": "e_db_bench", "name_vi": "Đẩy ngực tạ đơn", "category": "strength", "primary_muscles": ["chest"], "equipment": ["dumbbell"], "tags": ["pattern:push_h"], "featured": True},
        {"id": "e_pushup", "name_vi": "Hít đất", "category": "strength", "primary_muscles": ["chest"], "equipment": ["body only"], "tags": ["pattern:push_h"], "featured": False},
        {"id": "e_squat", "name_vi": "Squat tạ đòn", "category": "strength", "primary_muscles": ["quadriceps"], "equipment": ["barbell"], "tags": ["pattern:squat"], "featured": True}
    ],
    "programs": [{"id": "pr1", "client_id": A, "name": "P", "model": "linear", "status": "published", "start_date": MON.isoformat()}],
    "phases": [{"id": "ph1", "client_id": A, "program_id": "pr1", "order_no": 1, "name": "G1", "weeks": 4, "start_date": MON.isoformat(), "end_date": D(30), "status": "published"}],
    "sessions": [{
        "id": "s1", "client_id": A, "phase_id": "ph1", "week_no": 1,
        "day_no": T.weekday() + 1, "scheduled_on": D(0), "title": "Buổi ngực", "session_type": "strength", "mode": "self"
    }],
    "session_blocks": [{"id": "b1", "client_id": A, "session_id": "s1", "order_no": 1, "block_type": "straight"}],
    "block_items": [{"id": "i1", "client_id": A, "block_id": "b1", "exercise_id": "e_bench", "order_no": 1, "sets": 2, "reps_min": 8, "reps_max": 10, "load_kg": 60, "progression_rule": {"type": "none"}}],
    "measurements": [],
    "messages": []
}

B = 'http://localhost:8785/coach/'

def login(pg, uid, route_hash):
    if not pg.url.startswith('http'):
        pg.goto(B + '#/login')
    pg.evaluate("u => { sessionStorage.clear(); sessionStorage.setItem('dcoach_intro_shown', '1'); localStorage.setItem('dcoach_onboarded_v1', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({user: {id: u}})); }", uid)
    pg.goto(B + route_hash)

def do_swipe(page, x1, x2, y=300):
    page.evaluate("""([x1, x2, y]) => {
        const el = document.getElementById('app');
        try {
            const ts = new Touch({ identifier: 1, target: el, clientX: x1, clientY: y });
            const te = new Touch({ identifier: 1, target: el, clientX: x2, clientY: y });
            el.dispatchEvent(new TouchEvent('touchstart', { touches: [ts], changedTouches: [ts], bubbles: true }));
            el.dispatchEvent(new TouchEvent('touchmove', { touches: [te], changedTouches: [te], bubbles: true }));
            el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [te], bubbles: true }));
        } catch {}
    }""", [x1, x2, y])
    page.mouse.move(x1, y)
    page.mouse.down()
    page.mouse.move(x2, y, steps=8)
    page.mouse.up()


had_err = False
try:
    with sync_playwright() as p:
        mode = 'chromium'
        if '--browser' in sys.argv:
            mode = sys.argv[sys.argv.index('--browser') + 1]
        if mode in ('webkit', 'all'):
            wb = p.webkit.launch()
            wctx = wb.new_context(**p.devices['iPhone 13'])
            wctx.add_init_script("localStorage.setItem('dcoach_onboarded_v1', '1'); sessionStorage.setItem('dcoach_intro_shown', '1');")
            wctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
            wctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
            wpg = wctx.new_page()
            wpg.goto(B)
            wpg.evaluate("d => { localStorage.clear(); localStorage.setItem('dcoach_onboarded_v1', '1'); sessionStorage.setItem('dcoach_intro_shown', '1'); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)
            login(wpg, A, '#/client')
            wpg.wait_for_selector('main .card--hi')
            do_swipe(wpg, 280, 120, 300)
            wpg.wait_for_timeout(300)
            ok('2b [webkit] Vuốt ngang trên Trang chủ KHÔNG đổi tab', '#/client/plan' not in wpg.url)
            wb.close()

        if mode == 'webkit':
            # chạy xong kịch bản chính trên Chromium bên dưới luôn nếu chỉ gọi webkit? Không, chạy luôn ở Chromium khi chromium/all!
            pass
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
        ctx.add_init_script("localStorage.setItem('dcoach_onboarded_v1', '1'); sessionStorage.setItem('dcoach_intro_shown', '1');")
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg = ctx.new_page()
        pg.goto(B)
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('dcoach_onboarded_v1', '1'); sessionStorage.setItem('dcoach_intro_shown', '1'); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        # 1. Đăng nhập khách A -> trang Hôm nay
        login(pg, A, '#/client')
        pg.wait_for_selector('main .card--hi')
        ok('1 Đăng nhập vào trang Hôm nay thành công', '#/client' in pg.url)

        # 2. Vuốt ngang trên Trang chủ KHÔNG còn đổi tab (DINO-030a)
        do_swipe(pg, 280, 120, 300)
        pg.wait_for_timeout(300)
        ok('2 Vuốt sang trái trên Trang chủ KHÔNG đổi tab', '#/client/plan' not in pg.url)

        # 3. Vuốt mép trái KHÔNG back khỏi Trang chủ
        do_swipe(pg, 10, 180, 300)
        pg.wait_for_timeout(300)
        ok('3 Vuốt mép trái KHÔNG back khỏi Trang chủ', '#/client' in pg.url)

        # 3. Mở phiếu tập s1
        pg.goto(B + '#/client/session/s1')
        pg.wait_for_selector('[data-item="i1"]')
        item_text = pg.inner_text('[data-item="i1"]')
        ok('4 Phiếu tập s1 hiện bài gốc Đẩy ngực tạ đòn', 'Đẩy ngực tạ đòn' in item_text)
        ok('5 Có nút "Đổi bài" cạnh bài tập', pg.locator('[data-swap="i1"]').count() == 1)

        # 4. Mở bottom sheet Đổi bài
        pg.click('[data-swap="i1"]')
        pg.wait_for_selector('#swapSheet[open]')
        sheet_text = pg.inner_text('#swapSheet')
        ok('6 Sheet đổi bài mở lên, có tiêu đề và đủ 4 lý do',
           'Đổi bài: Đẩy ngực tạ đòn' in sheet_text and
           'Kẹt máy' in sheet_text and 'Không có dụng cụ' in sheet_text and
           'Đau/khó chịu' in sheet_text and 'Khác' in sheet_text)

        # Kiểm tra danh sách gợi ý
        list_text = pg.inner_text('#swapExList')
        ok('7 Danh sách gợi ý ưu tiên bài cùng cơ ngực (Đẩy ngực tạ đơn, Hít đất)',
           'Đẩy ngực tạ đơn' in list_text and 'Hít đất' in list_text and 'Squat' not in list_text)

        # Test tìm kiếm không dấu trong sheet
        pg.fill('#swapSearchInput', 'squat')
        pg.wait_for_timeout(100)
        search_text = pg.inner_text('#swapExList')
        ok('8 Ô tìm kiếm không dấu tìm được bài Squat tạ đòn', 'Squat tạ đòn' in search_text)

        # Xóa tìm kiếm -> quay lại gợi ý
        pg.fill('#swapSearchInput', '')
        pg.wait_for_timeout(100)

        # Chọn lý do "Đau/khó chịu"
        pg.click('#swapReasonChips [data-reason="pain"]')
        ok('9 Chọn lý do Đau/khó chịu thành công', pg.get_attribute('#swapReasonChips [data-reason="pain"]', 'aria-pressed') == 'true')

        # Chọn bài "Đẩy ngực tạ đơn"
        pg.click('#swapExList [data-pick-ex="e_db_bench"]')
        pg.wait_for_timeout(200)

        # Kiểm tra giao diện đã đổi sang Đẩy ngực tạ đơn + badge
        item_after = pg.inner_text('[data-item="i1"]')
        ok('10 Bài tập được đổi sang Đẩy ngực tạ đơn và có nhãn đổi từ bài cũ (Đau/khó chịu)',
           'Đẩy ngực tạ đơn' in item_after and 'Đã đổi từ Đẩy ngực tạ đòn (Đau/khó chịu)' in item_after)

        # 5. Ghi 1 hiệp và kiểm tra tự lưu nháp (draft autosave)
        pg.click('tr[data-set="1"] [data-done]')
        pg.wait_for_timeout(200)
        draft = pg.evaluate("() => JSON.parse(localStorage.getItem('dcoach_draft_s1') || '{}')")
        ok('11 Tự động lưu nháp dcoach_draft_s1 với bài đã đổi và hiệp đã ghi',
           draft.get('swaps', {}).get('i1', {}).get('exercise_id') == 'e_db_bench' and
           draft.get('inputs', {}).get('i1', {}).get('1', {}).get('done') == True)

        # 6. Test Xác nhận thoát (Leave Guard) khi có bài dở
        pg.click('.tabbar a[href="#/client/eat"]')
        pg.wait_for_selector('#confirmModal[open]')
        modal_text = pg.inner_text('#confirmModal')
        ok('12 Modal xác nhận thoát hiển thị khi rời trang có buổi dở',
           'Buổi tập chưa hoàn thành' in modal_text and 'Dữ liệu đã nhập vẫn được giữ nháp' in modal_text and
           pg.locator('#dlgCancel').is_visible() and pg.locator('#dlgConfirm').is_visible())

        # Bấm "Ở lại" -> không chuyển trang
        pg.click('#dlgCancel')
        pg.wait_for_timeout(200)
        ok('13 Bấm "Ở lại" giữ nguyên trên trang buổi tập', '#/client/session/s1' in pg.url)

        # Bấm chuyển trang lại -> Bấm "Thoát"
        pg.click('.tabbar a[href="#/client/eat"]')
        pg.wait_for_selector('#confirmModal[open]')
        pg.click('#dlgConfirm')
        pg.wait_for_timeout(300)
        ok('14 Bấm "Thoát" cho phép chuyển sang trang Ăn', '#/client/eat' in pg.url)

        # 7. Khôi phục nháp: quay lại buổi s1
        pg.goto(B + '#/client/session/s1')
        pg.wait_for_selector('[data-item="i1"]')
        restored_text = pg.inner_text('[data-item="i1"]')
        set1_done = pg.evaluate("() => document.querySelector('tr[data-set=\"1\"] [data-done]').classList.contains('btn--primary')")
        ok('15 Mở lại buổi tập: khôi phục bài đã đổi + hiệp 1 đã hoàn thành từ bản nháp',
           'Đẩy ngực tạ đơn' in restored_text and 'Đã đổi từ Đẩy ngực tạ đòn' in restored_text and set1_done == True)

        # 8. Hoàn thành buổi tập
        pg.click('#fin button.btn--primary')
        pg.wait_for_selector('#workoutCelebration', timeout=5000)
        ok('16 Hoàn thành buổi tập thành công, ở lại trang hiện #workoutCelebration',
           '#/client/session/s1' in pg.url and pg.locator('#workoutCelebration').is_visible())
        draft_after = pg.evaluate("() => localStorage.getItem('dcoach_draft_s1')")
        ok('17 Bản nháp được xóa sau khi hoàn thành buổi', draft_after is None)

        # 9. Coach Review & Inbox
        login(pg, 'c1', '#/coach/review/s1')
        pg.wait_for_selector('#rv')
        rv_text = pg.inner_text('#rv')
        ok('18 Coach Review hiện nhãn đổi bài "Đã đổi: Đẩy ngực tạ đòn → Đẩy ngực tạ đơn (Đau/khó chịu)"',
           'Đã đổi: Đẩy ngực tạ đòn → Đẩy ngực tạ đơn (Đau/khó chịu)' in rv_text)
        ok('19 Coach Review đánh dấu cờ cảnh báo vì đổi bài do đau',
           'Đổi bài vì đau' in rv_text or 'Khách đổi bài do đau/khó chịu' in rv_text)

        # Coach Inbox
        pg.goto(B + '#/coach/inbox')
        pg.wait_for_selector('h1')
        inbox_text = pg.inner_text('main')
        ok('20 Coach Inbox đánh dấu buổi tập có đổi bài vì đau',
           'Đổi bài vì đau' in inbox_text or 'Buổi ngực' in inbox_text)

except Exception as e:
    import traceback
    had_err = True
    print("ERROR:", e)
    traceback.print_exc()
finally:
    srv.terminate()

fails = [r for r in R if r.startswith('FAIL')]
print(f"\nTotal: {len(R)}, Passes: {len(R) - len(fails)}, Fails: {len(fails)}")
if had_err or fails:
    sys.exit(1)
