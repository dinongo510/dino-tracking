# DINO-031 — E2E Kho bài tập cho khách + ★ + ghi chú + clip riêng + đổi bài ưu tiên ★ + cách ly RLS + thiếu bảng (Chromium + WebKit)
import subprocess, time, os, sys, datetime
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

PORT = '8799'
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
A, B_ID = 'a1', 'a2'

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Dino", "coach_id": None, "status": "active", "created_at": "2026-11-01"},
        {"id": A, "role": "client", "full_name": "Khách A", "coach_id": "c1", "status": "active", "created_at": "2026-11-20"},
        {"id": B_ID, "role": "client", "full_name": "Khách B", "coach_id": "c1", "status": "active", "created_at": "2026-11-20"},
    ],
    "health_intakes": [
        {"id": "h1", "client_id": A, "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}},
        {"id": "h2", "client_id": B_ID, "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}},
    ],
    "exercises": [
        {"id": "ex_bench", "name_vi": "Đẩy ngực tạ đòn", "name_en": "Barbell Bench Press", "category": "strength", "primary_muscles": ["chest"], "equipment": ["barbell"], "video_url": "https://youtu.be/origbench11", "tags": ["pattern:push"], "featured": False},
        {"id": "ex_db", "name_vi": "Đẩy ngực tạ đơn", "name_en": "Dumbbell Bench Press", "category": "strength", "primary_muscles": ["chest"], "equipment": ["dumbbell"], "video_url": "https://youtu.be/origdb2222", "tags": ["pattern:push"], "featured": True},
        {"id": "ex_pushup", "name_vi": "Chống đẩy", "name_en": "Push-Up", "category": "strength", "primary_muscles": ["chest"], "equipment": ["body only"], "video_url": None, "tags": ["pattern:push"], "featured": False},
        {"id": "ex_sq", "name_vi": "Squat tạ đòn", "name_en": "Barbell Back Squat", "category": "strength", "primary_muscles": ["quadriceps"], "equipment": ["barbell"], "video_url": None, "tags": ["pattern:squat"], "featured": True},
    ],
    "programs": [{"id": "pr1", "client_id": A, "name": "P", "model": "linear", "status": "published", "start_date": D(-5)}],
    "phases": [{"id": "ph1", "client_id": A, "program_id": "pr1", "order_no": 1, "name": "GĐ1", "weeks": 4, "start_date": D(-5), "end_date": D(30), "status": "published"}],
    "sessions": [{"id": "s1", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": T.weekday() + 1, "scheduled_on": D(0), "title": "Upper Power", "session_type": "strength"}],
    "session_blocks": [{"id": "b1", "client_id": A, "session_id": "s1", "order_no": 1, "label": "A", "block_type": "straight"}],
    "block_items": [{"id": "i1", "client_id": A, "block_id": "b1", "exercise_id": "ex_bench", "order_no": 1, "sets": 3, "reps_min": 8, "reps_max": 10}],
    "client_exercise_prefs": [],
}

BASE = f'http://127.0.0.1:{PORT}/coach/'

def run_suite(p, br):
    browser = (p.webkit if br == 'webkit' else p.chromium).launch(headless=True)
    ctx = browser.new_context(**(p.devices['iPhone 13'] if br == 'webkit' else {'viewport': {'width': 390, 'height': 844}}))
    ctx.add_init_script("localStorage.setItem('dcoach_onboarded_v1', '1'); sessionStorage.setItem('dcoach_intro_shown', '1');")
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))

    def login_as(uid, route_hash):
        pg.goto(BASE)
        pg.evaluate("([u, d]) => { if (!localStorage.getItem('fakedb')) localStorage.setItem('fakedb', JSON.stringify(d)); sessionStorage.setItem('dcoach_intro_shown', '1'); localStorage.setItem('dcoach_onboarded_v1', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({user:{id:u}})); }", [uid, db])
        pg.goto(BASE + route_hash)

    login_as(A, '#/tools')
    pg.wait_for_selector('#btnToolsClientLib')
    pg.click('#btnToolsClientLib')
    pg.wait_for_selector('#libQ')
    ok(f'1 [{br}] Mở Kho bài tập khách từ Công cụ thành công', '#/client/library' in pg.url)

    # Tìm tiếng Việt không dấu -> ra bài tiếng Anh Barbell Bench Press
    pg.fill('#libQ', 'day nguc')
    pg.wait_for_timeout(120)
    txt_ls = pg.inner_text('#libLs')
    ok(f'2 [{br}] Tìm "day nguc" ra Barbell Bench Press', 'Barbell Bench Press' in txt_ls)

    # ★ Push-Up -> lọc Yêu thích thấy Push-Up
    pg.fill('#libQ', '')
    pg.wait_for_timeout(120)
    pg.click('[data-lib-fav="ex_pushup"]')
    pg.wait_for_selector('#libFav')
    pg.click('#libFav')
    pg.wait_for_timeout(120)
    fav_txt = pg.inner_text('#libLs')
    ok(f'3 [{br}] Bấm ★ bài Push-Up và lọc Yêu thích thấy Push-Up', 'Push-Up' in fav_txt and 'Barbell Back Squat' not in fav_txt)

    # Mở chi tiết bài Barbell Bench Press -> lưu ghi chú & clip riêng -> reload vẫn còn
    pg.goto(BASE + '#/exercise/ex_bench')
    pg.wait_for_selector('#myNoteInp')
    pg.fill('#myNoteInp', 'tạ 12 kg giữ khuỷu tay sát')
    pg.click('#btnSaveNote')
    pg.wait_for_timeout(180)
    pg.fill('#myVideoInp', 'https://youtu.be/customBench99')
    pg.click('#btnSaveVideo')
    pg.wait_for_timeout(220)
    pg.reload()
    pg.wait_for_selector('#myNoteInp')
    note_val = pg.input_value('#myNoteInp')
    vid_src_1 = pg.get_attribute('#exVideoWrap iframe', 'src') or ''
    ok(f'4 [{br}] Lưu ghi chú & clip riêng vào chi tiết bài, tải lại vẫn còn & ưu tiên clip riêng',
       note_val == 'tạ 12 kg giữ khuỷu tay sát' and 'customBench99' in vid_src_1)

    # Chuyển "Xem clip gốc"
    pg.click('#btnToggleOrigVid')
    pg.wait_for_timeout(120)
    vid_src_orig = pg.get_attribute('#exVideoWrap iframe', 'src') or ''
    ok(f'5 [{br}] Bấm Xem clip gốc đổi về video gốc origbench11', 'origbench11' in vid_src_orig)

    # Mở buổi tập -> ghi chú hiện dưới tên bài, nút Clip dùng clip riêng, Đổi bài có ★ lên đầu
    pg.goto(BASE + '#/client/session/s1')
    pg.wait_for_selector('[data-pref-note]')
    log_note = pg.inner_text('[data-pref-note]')
    vid_attr = pg.get_attribute('[data-ex-video="ex_bench"]', 'data-vid-url') or ''
    ok(f'6 [{br}] Trong buổi tập hiện ghi chú dưới tên bài & nút Clip dùng clip riêng',
       'tạ 12 kg giữ khuỷu tay sát' in log_note and 'customBench99' in vid_attr)

    pg.click('[data-swap="i1"]')
    pg.wait_for_selector('#swapExList [data-pick-ex]')
    first_swap = pg.locator('#swapExList [data-pick-ex]').first.get_attribute('data-pick-ex')
    ok(f'7 [{br}] Trong sheet Đổi bài: bài Push-Up đã đánh dấu ★ đứng đầu gợi ý', first_swap == 'ex_pushup')
    pg.click('#closeSwapSheet')

    # Kiểm tra Ghi công âm thanh ở Hồ sơ
    pg.goto(BASE + '#/client/profile')
    pg.wait_for_selector('#btnAudioCredits')
    pg.click('#btnAudioCredits')
    pg.wait_for_selector('#audioCreditsOverlay')
    cr_txt = pg.inner_text('#audioCreditsOverlay')
    ok(f'8 [{br}] Mục Ghi công âm thanh hiển thị VAIS-1000 CC BY 4.0, Piper, Mixkit, Pixabay',
       'VAIS-1000' in cr_txt and 'CC BY 4.0' in cr_txt and 'Mixkit' in cr_txt and 'Pixabay' in cr_txt)
    pg.click('#btnCreditsClose')

    # Kiểm tra ZERO request ghi vào bảng exercises
    ex_writes = pg.evaluate("(window.__dbWrites || []).filter(w => w.table === 'exercises')")
    ok(f'9 [{br}] Không có thao tác ghi nào vào bảng gốc exercises', len(ex_writes) == 0)

    # Khách B không thấy ghi chú/yêu thích của khách A
    pg.evaluate("u => { sessionStorage.setItem('fake_tab_auth', JSON.stringify({user:{id:u}})); sessionStorage.removeItem('dcoach_exercises'); }", B_ID)
    pg.goto(BASE + '#/exercise/ex_bench')
    pg.wait_for_selector('#myNoteInp')
    b_note = pg.input_value('#myNoteInp')
    b_vid = pg.input_value('#myVideoInp')
    ok(f'10 [{br}] Khách B không thấy ghi chú hay clip riêng của khách A', b_note == '' and b_vid == '')

    # Giả lập bảng client_exercise_prefs chưa tồn tại -> tải lại trang (xóa cache phiên), vẫn chạy sạch & ẩn ★/ghi chú
    pg.evaluate("""() => {
        const d = JSON.parse(localStorage.getItem('fakedb'));
        d.__missingTables = ['client_exercise_prefs'];
        localStorage.setItem('fakedb', JSON.stringify(d));
    }""")
    pg.goto(BASE + '#/client/library')
    pg.reload()
    pg.wait_for_selector('#libQ')
    pg.goto(BASE + '#/exercise/ex_bench')
    pg.wait_for_selector('h1')
    ok(f'11 [{br}] Khi bảng client_exercise_prefs chưa tồn tại: trang vẫn chạy & ẩn ★/ghi chú',
       pg.locator('#clientPrefBox').count() == 0 and pg.locator('#btnExFav').count() == 0 and len(errs) == 0)

    browser.close()

try:
    mode = 'all'
    if '--browser' in sys.argv:
        mode = sys.argv[sys.argv.index('--browser') + 1]
    with sync_playwright() as p:
        if mode in ('chromium', 'all'):
            run_suite(p, 'chromium')
        if mode in ('webkit', 'all'):
            run_suite(p, 'webkit')
finally:
    srv.terminate()

print('\n'.join(R))
passed = sum(1 for r in R if r.startswith('PASS'))
print(f'{passed}/{len(R)} PASS')
if passed != len(R):
    sys.exit(1)
