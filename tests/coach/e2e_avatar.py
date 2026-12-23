# DINO-021 — Test Theme Sáng/Tối/Theo giờ + Avatar + Quy đổi tổng tạ
# Chạy từ gốc repo: python tests/coach/e2e_avatar.py
import subprocess, time, os, sys, datetime, base64
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8786', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)

fake = open(FAKE, encoding='utf-8').read()
R = []
def ok(name, cond):
    status = 'PASS' if cond else 'FAIL'
    R.append(f"{status} {name}")
    print(f"[{status}] {name}", flush=True)

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())
A = 'a1'

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-11-01", "avatar_path": None},
        {"id": A, "role": "client", "full_name": "Khách A", "phone": "0901234567", "coach_id": "c1", "status": "active", "created_at": "2026-11-20", "avatar_path": None}
    ],
    "health_intakes": [{"id": "h1", "client_id": A, "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": [
        {"id": "e_bench", "name_vi": "Đẩy ngực tạ đòn", "category": "strength", "primary_muscles": ["chest"], "equipment": ["barbell"], "tags": ["pattern:push_h"], "featured": True},
        {"id": "e_squat", "name_vi": "Squat tạ đòn", "category": "strength", "primary_muscles": ["quadriceps"], "equipment": ["barbell"], "tags": ["pattern:squat"], "featured": True}
    ],
    "programs": [{"id": "pr1", "client_id": A, "name": "P", "model": "linear", "status": "published", "start_date": MON.isoformat()}],
    "phases": [{"id": "ph1", "client_id": A, "program_id": "pr1", "order_no": 1, "name": "G1", "weeks": 4, "start_date": MON.isoformat(), "end_date": D(30), "status": "published"}],
    "sessions": [{
        "id": "s1", "client_id": A, "phase_id": "ph1", "week_no": 1,
        "day_no": T.weekday() + 1, "scheduled_on": D(0), "title": "Buổi ngực", "session_type": "strength", "mode": "self"
    }],
    "session_blocks": [{"id": "b1", "client_id": A, "session_id": "s1", "order_no": 1, "block_type": "straight"}],
    "block_items": [{"id": "i1", "client_id": A, "block_id": "b1", "exercise_id": "e_bench", "order_no": 1, "sets": 2, "reps_min": 10, "reps_max": 10, "load_kg": 60, "progression_rule": {"type": "none"}}],
    "set_logs": [],
    "session_feedback": [],
    "measurements": [],
    "messages": []
}

B = 'http://localhost:8786/coach/'

def login(pg, uid, route_hash):
    if not pg.url.startswith('http'):
        pg.goto(B + '#/login')
    pg.evaluate("u => { document.getElementById('introSplash')?.remove(); sessionStorage.clear(); sessionStorage.setItem('dcoach_intro_shown', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({user: {id: u}})); }", uid)
    pg.goto(B + '#/')
    pg.goto(B + route_hash)

# Tạo 1 file ảnh PNG 64x64 pixel mẫu
PNG_PIXEL = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAmSURBVHgB7cEBDAMAAAgDydc/zW5hh7YAAPBgqA8AAAAAAAAAABsJ2mAAEb6wLgAAAABJRU5ErkJggg==")
TMP_AVATAR_PATH = os.path.join(HERE, 'test_avatar.png')
with open(TMP_AVATAR_PATH, 'wb') as f:
    f.write(PNG_PIXEL)

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 390, "height": 844})
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg = ctx.new_page()
        pg.goto(B)
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); localStorage.setItem('dcoach_theme_mode', 'dark'); }", db)

        # 1. Đăng nhập học viên Khách A
        login(pg, A, '#/client')
        pg.wait_for_selector('h1')
        ok('1 Đăng nhập vào trang Hôm nay thành công', 'Hôm nay' in pg.inner_text('h1') or 'Khách A' in pg.inner_text('main'))

        # 2. Mở Account Sheet và kiểm tra Theme Picker
        pg.click('#btnAvatar')
        pg.wait_for_selector('#accountSheet[open]')
        ok('2 Account Sheet mở lên, có bộ chọn Theme Mode', pg.locator('#themeModeSeg').is_visible())

        # 3. Chọn Theme Sáng (Light)
        pg.click('#themeModeSeg [data-theme-mode="light"]')
        pg.wait_for_timeout(200)
        theme_attr = pg.evaluate("() => document.documentElement.getAttribute('data-theme')")
        theme_color = pg.evaluate("() => document.querySelector('meta[name=\"theme-color\"]').getAttribute('content')")
        saved_mode = pg.evaluate("() => localStorage.getItem('dcoach_theme_mode')")
        ok('3 Chọn Sáng: data-theme="light", meta theme-color=#F6F1EC, lưu dcoach_theme_mode="light"',
           theme_attr == 'light' and theme_color == '#F6F1EC' and saved_mode == 'light')

        # 4. Chọn Theme Tối (Dark)
        pg.click('#themeModeSeg [data-theme-mode="dark"]')
        pg.wait_for_timeout(200)
        theme_attr = pg.evaluate("() => document.documentElement.getAttribute('data-theme')")
        theme_color = pg.evaluate("() => document.querySelector('meta[name=\"theme-color\"]').getAttribute('content')")
        saved_mode = pg.evaluate("() => localStorage.getItem('dcoach_theme_mode')")
        ok('4 Chọn Tối: data-theme="dark", meta theme-color=#08080b, lưu dcoach_theme_mode="dark"',
           theme_attr == 'dark' and theme_color == '#08080b' and saved_mode == 'dark')

        # 5. Chọn Theme Theo giờ (Time) và Hệ thống (System)
        pg.click('#themeModeSeg [data-theme-mode="time"]')
        ok('5 Chọn Theo giờ: lưu dcoach_theme_mode="time"', pg.evaluate("() => localStorage.getItem('dcoach_theme_mode')") == 'time')
        pg.click('#themeModeSeg [data-theme-mode="system"]')
        ok('6 Chọn Hệ thống: lưu dcoach_theme_mode="system"', pg.evaluate("() => localStorage.getItem('dcoach_theme_mode')") == 'system')

        # Đóng sheet
        pg.click('#actCloseSheet')
        pg.wait_for_timeout(200)

        # 6. Vào trang Hồ sơ cá nhân
        pg.goto(B + '#/client/profile')
        pg.wait_for_selector('#profileAvatarCard')
        ok('7 Trang Hồ sơ hiển thị thẻ Avatar và nút Đổi ảnh đại diện',
           pg.locator('#profileAvatarCard').is_visible() and pg.locator('#btnChangeAvatar').is_visible())

        # 7. Tải ảnh đại diện lên -> mở Crop Modal
        pg.set_input_files('#avatarFileInput', TMP_AVATAR_PATH)
        pg.wait_for_selector('#avatarCropDlg[open]')
        ok('8 Chọn file ảnh mở modal cắt ảnh đại diện tròn #avatarCropDlg',
           pg.locator('#avatarCropDlg[open]').is_visible() and pg.locator('#cropCanvas').is_visible() and pg.locator('#cropApply').is_visible())

        # 8. Bấm Áp dụng & Lưu ảnh trong modal cắt
        pg.click('#cropApply')
        pg.wait_for_timeout(1000)
        ok('9 Modal cắt ảnh đóng lại và hiển thị ảnh đại diện mới trong thẻ hồ sơ',
           pg.locator('#avatarPreviewBox img').is_visible())

        # Kiểm tra Topbar cũng cập nhật ảnh đại diện
        ok('10 Nút avatar trên Topbar hiển thị hình ảnh đại diện mới',
           pg.locator('#btnAvatar img').is_visible())

        # 9. Kiểm tra Coach nhìn thấy avatar của khách
        login(pg, 'c1', '#/coach')
        pg.wait_for_selector('#group')
        client_row = pg.locator('li[data-client="a1"]')
        ok('11 Coach Home hiển thị avatar của khách trong danh sách nhóm',
           client_row.locator('.avatar-btn img').is_visible())

        # 10. Kiểm tra Quy đổi tổng tạ cuối buổi tập (Part C)
        login(pg, A, '#/client/session/s1')
        pg.wait_for_selector('#log')

        # Ghi hiệp 1 & 2: 10 rep x 60 kg = 1200 kg tổng tạ
        pg.click('tr[data-set="1"] [data-done]')
        pg.wait_for_timeout(100)
        pg.click('tr[data-set="2"] [data-done]')
        pg.wait_for_timeout(100)

        # Bấm hoàn thành buổi (DINO-022c: giữ nguyên ở trang buổi tập & hiện thẻ vinh danh)
        pg.click('#fin button.btn--primary')
        pg.wait_for_selector('#workoutCelebration', timeout=5000)
        ok('12 Hoàn thành buổi tập ở lại trang buổi và hiện #workoutCelebration', '#/client/session/s1' in pg.url and pg.locator('#workoutCelebration').is_visible())

        # Mở lại buổi tập đã hoàn thành s1 để xem màn kết thúc buổi
        pg.goto(B + '#/client/session/s1')
        pg.wait_for_selector('#workoutCelebration')
        pg.wait_for_timeout(1000)
        celeb_text = pg.inner_text('#workoutCelebration')
        ok('13 Màn kết thúc buổi hiện thẻ vinh danh #workoutCelebration với tổng tạ',
           'buổi tập đã hoàn thành!' in celeb_text.lower() and ('1.200' in celeb_text or '1200' in celeb_text or '1,200' in celeb_text or '1 200' in celeb_text))
        ok('14 Quy đổi tổng tạ vui chất Việt Nam hiển thị đúng mốc tương đương',
           'xe ba gác' in celeb_text or 'Honda Wave' in celeb_text or 'con trâu' in celeb_text)

except Exception as e:
    import traceback
    print("ERROR:", e)
    traceback.print_exc()
finally:
    if os.path.exists(TMP_AVATAR_PATH):
        try: os.remove(TMP_AVATAR_PATH)
        except: pass
    srv.terminate()

fails = [r for r in R if r.startswith('FAIL')]
print(f"\nTotal: {len(R)}, Passes: {len(R) - len(fails)}, Fails: {len(fails)}")
if fails:
    sys.exit(1)
