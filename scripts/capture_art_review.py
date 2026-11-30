# DINO-022b — Chụp ảnh duyệt hình ảnh cho art_review.png
# Viewport 390px, chụp 7 màn ở cả chế độ Tối và Sáng, ghép thành 1 ảnh có nhãn.

import subprocess, time, os, sys, datetime, json
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))
FAKE = os.path.join(ROOT, 'tests', 'coach', 'fake_supabase.js')

PORT = '8799'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT, '--bind', '127.0.0.1', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.2)

fake_js = open(FAKE, encoding='utf-8').read()

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())
A = 'a1'

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-11-01", "avatar_path": None},
        {"id": A, "role": "client", "full_name": "Trần Văn Dino", "phone": "0901234567", "coach_id": "c1", "status": "active", "created_at": "2026-11-20", "avatar_path": None}
    ],
    "health_intakes": [{"id": "h1", "client_id": A, "updated_at": "2026-11-25", "weight": 75, "initial_weight": 80, "parq": {}, "lifestyle": {}, "diet": {}, "goal": "recomp"}],
    "exercises": [
        {"id": "e_bench", "name_vi": "Đẩy ngực tạ đòn", "category": "strength", "primary_muscles": ["chest"], "equipment": ["barbell"], "tags": ["pattern:push_h"], "featured": True},
        {"id": "e_squat", "name_vi": "Squat tạ đòn", "category": "strength", "primary_muscles": ["quadriceps"], "equipment": ["barbell"], "tags": ["pattern:squat"], "featured": True}
    ],
    "programs": [{"id": "pr1", "client_id": A, "name": "Gói Nền Tảng", "model": "linear", "status": "published", "start_date": MON.isoformat()}],
    "phases": [{"id": "ph1", "client_id": A, "program_id": "pr1", "order_no": 1, "name": "Giai đoạn 1", "weeks": 4, "start_date": MON.isoformat(), "end_date": D(30), "status": "published"}],
    "sessions": [
        {"id": "s0", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": 1, "scheduled_on": D(0), "title": "Sức mạnh thân trên", "session_type": "strength", "status": "completed", "completed_at": D(0) + "T10:00:00Z",
         "blocks": [{"id": "b0", "block_type": "main", "order_no": 1, "title": "Chính", "items": [
             {"id": "it0", "exercise_id": "e_bench", "order_no": 1, "sets": 3, "reps_min": 10, "reps_max": 10, "load_kg": 60, "rest_sec": 90}
         ]}]},
        {"id": "s2", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": 3, "scheduled_on": D(2), "title": "Sức mạnh thân dưới", "session_type": "strength", "status": "pending",
         "blocks": [{"id": "b2", "block_type": "main", "order_no": 1, "title": "Chính", "items": [
             {"id": "it2", "exercise_id": "e_squat", "order_no": 1, "sets": 3, "reps_min": 8, "reps_max": 8, "load_kg": 80, "rest_sec": 120}
         ]}]},
    ],
    "set_logs": [
        {"id": "sl1", "client_id": A, "block_item_id": "it0", "set_no": 1, "reps": 10, "load_kg": 60, "done": True, "created_at": D(0) + "T09:30:00Z"},
        {"id": "sl2", "client_id": A, "block_item_id": "it0", "set_no": 2, "reps": 10, "load_kg": 60, "done": True, "created_at": D(0) + "T09:35:00Z"},
        {"id": "sl3", "client_id": A, "block_item_id": "it0", "set_no": 3, "reps": 10, "load_kg": 60, "done": True, "created_at": D(0) + "T09:40:00Z"}
    ],
    "session_feedback": [
        {"id": "fb1", "session_id": "s0", "client_id": A, "completed": True, "session_rpe": 8, "note": "Tập rất tốt!", "created_at": D(0) + "T10:00:00Z"}
    ],
    "meal_checks": [
        {"id": "mc1", "client_id": A, "check_date": D(-3), "level": 1},
        {"id": "mc2", "client_id": A, "check_date": D(-2), "level": 2},
        {"id": "mc3", "client_id": A, "check_date": D(-1), "level": 1}
    ],
    "measurements": [
        {"id": "m1", "client_id": A, "measured_on": D(-14), "weight_kg": 80, "muscle_mass_kg": 30},
        {"id": "m2", "client_id": A, "measured_on": D(-1), "weight_kg": 75, "muscle_mass_kg": 32}
    ],
    "checkins": [
        {"id": "ci1", "client_id": A, "week_start": D(-14)},
        {"id": "ci2", "client_id": A, "week_start": D(-7)}
    ],
    "achievements": [
        {"client_id": A, "code": "workout_1", "earned_at": D(-7) + "T10:00:00Z", "value": 1},
        {"client_id": A, "code": "workout_3", "earned_at": D(-5) + "T10:00:00Z", "value": 3},
        {"client_id": A, "code": "streak_3", "earned_at": D(-3) + "T10:00:00Z", "value": 3},
        {"client_id": A, "code": "pr_first", "earned_at": D(-2) + "T10:00:00Z", "value": 1}
    ],
    "daily_steps": [
        {"id": "ds1", "client_id": A, "day": D(0), "steps": 8500, "created_at": D(0) + "T20:00:00Z"}
    ],
    "messages": []
}

B = f'http://127.0.0.1:{PORT}/coach/'

def login(pg, uid, route_hash):
    pg.evaluate("u => { sessionStorage.setItem('fake_tab_auth', JSON.stringify({user: {id: u}})); }", uid)
    pg.goto(B + route_hash)
    pg.wait_for_timeout(800)

def close_modals(pg):
    """Đóng mọi modal/dialog đang mở."""
    for sel in ['#btnCloseCelebration', '#achievementCelebrationModal button']:
        btn = pg.query_selector(sel)
        if btn and btn.is_visible():
            btn.click()
            pg.wait_for_timeout(300)

temp_dir = os.path.join(ROOT, 'docs', 'dino-coach', 'review_shots')
os.makedirs(temp_dir, exist_ok=True)

SCREENS = [
    ("01_hom_nay",    "1. Hôm nay"),
    ("02_lich_tap",   "2. Lịch tập"),
    ("03_cong_cu",    "3. Công cụ"),
    ("04_thanh_tuu",  "4. Thành tựu"),
    ("05_hoan_thanh", "5. Hoàn thành buổi"),
    ("06_modal_huy_hieu", "6. Modal huy hiệu"),
    ("07_man_trong",  "7. Màn trống (Chat)"),
]

shots = {}  # (tid, mode) -> path

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_js))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

        pg = ctx.new_page()
        pg.goto(B)
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        for mode in ['dark', 'light']:
            # Đặt theme vào localStorage trước
            pg.evaluate(f"() => localStorage.setItem('dcoach_theme', '{mode}')")

            # === 1. Hôm nay ===
            login(pg, A, '#/client')
            pg.evaluate(f"t => {{ document.documentElement.setAttribute('data-theme', t); }}", mode)
            pg.wait_for_timeout(600)
            close_modals(pg)
            path = os.path.join(temp_dir, f"01_hom_nay_{mode}.png")
            pg.screenshot(path=path)
            shots[("01_hom_nay", mode)] = path
            print(f"[OK] 01_hom_nay_{mode}", flush=True)

            # === 2. Lịch tập ===
            login(pg, A, '#/client/plan')
            pg.evaluate(f"t => {{ document.documentElement.setAttribute('data-theme', t); }}", mode)
            pg.wait_for_timeout(600)
            path = os.path.join(temp_dir, f"02_lich_tap_{mode}.png")
            pg.screenshot(path=path)
            shots[("02_lich_tap", mode)] = path
            print(f"[OK] 02_lich_tap_{mode}", flush=True)

            # === 3. Công cụ ===
            login(pg, A, '#/tools')
            pg.evaluate(f"t => {{ document.documentElement.setAttribute('data-theme', t); }}", mode)
            pg.wait_for_timeout(600)
            path = os.path.join(temp_dir, f"03_cong_cu_{mode}.png")
            pg.screenshot(path=path)
            shots[("03_cong_cu", mode)] = path
            print(f"[OK] 03_cong_cu_{mode}", flush=True)

            # === 4. Thành tựu ===
            login(pg, A, '#/client/achievements')
            pg.evaluate(f"t => {{ document.documentElement.setAttribute('data-theme', t); }}", mode)
            pg.wait_for_timeout(600)
            close_modals(pg)
            path = os.path.join(temp_dir, f"04_thanh_tuu_{mode}.png")
            pg.screenshot(path=path)
            shots[("04_thanh_tuu", mode)] = path
            print(f"[OK] 04_thanh_tuu_{mode}", flush=True)

            # === 5. Màn hoàn thành buổi (s0 đã completed + feedback) ===
            login(pg, A, '#/client/session/s0')
            pg.evaluate(f"t => {{ document.documentElement.setAttribute('data-theme', t); }}", mode)
            pg.wait_for_selector('#workoutCelebration', timeout=5000)
            pg.wait_for_timeout(600)
            cel = pg.query_selector('#workoutCelebration')
            if cel:
                cel.scroll_into_view_if_needed()
                pg.wait_for_timeout(400)
            path = os.path.join(temp_dir, f"05_hoan_thanh_{mode}.png")
            pg.screenshot(path=path)
            shots[("05_hoan_thanh", mode)] = path
            print(f"[OK] 05_hoan_thanh_{mode} (celebration visible: {bool(cel)})", flush=True)

            # === 6. Modal mở khóa huy hiệu ===
            login(pg, A, '#/client/achievements')
            pg.evaluate(f"t => {{ document.documentElement.setAttribute('data-theme', t); }}", mode)
            pg.wait_for_timeout(600)
            close_modals(pg)
            pg.evaluate("""async () => {
                const { showAchievementModal, BADGES } = await import('./js/lib/achievements.js');
                const b = BADGES.find(x => x.code === 'streak_3') || BADGES[0];
                showAchievementModal([b]);
            }""")
            pg.wait_for_selector('#achievementCelebrationModal[open]', timeout=5000)
            pg.wait_for_timeout(800)
            modal = pg.query_selector('#achievementCelebrationModal')
            path = os.path.join(temp_dir, f"06_modal_huy_hieu_{mode}.png")
            pg.screenshot(path=path)
            shots[("06_modal_huy_hieu", mode)] = path
            print(f"[OK] 06_modal_huy_hieu_{mode} (modal visible: {bool(modal and modal.is_visible())})", flush=True)

            # Đóng và xóa sạch modal khỏi DOM trước khi chuyển sang màn khác
            pg.evaluate("""() => {
                const dlg = document.getElementById('achievementCelebrationModal');
                if (dlg) {
                    try { dlg.close(); } catch(e) {}
                    dlg.remove();
                }
            }""")
            pg.wait_for_timeout(400)

            # === 7. Màn trống: Chat chưa có tin nhắn ===
            # Đóng modal + reload trang trước khi chụp ô 7:
            pg.goto(B + '#/client/session/s0')
            pg.reload()
            pg.wait_for_timeout(800)
            pg.evaluate(f"t => {{ document.documentElement.setAttribute('data-theme', t); localStorage.setItem('dcoach_theme', t); }}", mode)
            pg.wait_for_selector('.empty', timeout=5000)

            # Đảm bảo không còn modal nào sót lại
            pg.evaluate("""() => {
                const dlg = document.getElementById('achievementCelebrationModal');
                if (dlg) dlg.remove();
                const empty = document.querySelector('.empty');
                if (empty) empty.scrollIntoView({ behavior: 'instant', block: 'center' });
            }""")
            pg.wait_for_timeout(600)
            path = os.path.join(temp_dir, f"07_man_trong_{mode}.png")
            pg.screenshot(path=path)
            shots[("07_man_trong", mode)] = path
            empty_el = pg.query_selector('.empty')
            modal_leftover = pg.query_selector('#achievementCelebrationModal')
            print(f"[OK] 07_man_trong_{mode} (empty visible: {bool(empty_el and empty_el.is_visible())}, modal leftover: {bool(modal_leftover)})", flush=True)

        browser.close()
finally:
    srv.terminate()

# === Ghép ảnh ===
# 2 cột: Tối | Sáng, 7 hàng. Mỗi ô header 50px.
header_h = 100  # pixel (device_scale_factor=2 → 50 CSS px)
img_w = 390 * 2  # 780
img_h = 844 * 2  # 1688
gap = 20
total_w = img_w * 2 + gap * 3
total_h = (img_h + header_h) * len(SCREENS) + gap * (len(SCREENS) + 1)

canvas = Image.new('RGB', (total_w, total_h), color=(20, 20, 24))
draw = ImageDraw.Draw(canvas)
try:
    font = ImageFont.truetype("arial.ttf", 36)
except:
    font = ImageFont.load_default()

for row, (tid, label) in enumerate(SCREENS):
    y = gap + row * (img_h + header_h + gap)

    for col, mode in enumerate(['dark', 'light']):
        x = gap + col * (img_w + gap)

        # Header
        mode_label = "TỐI" if mode == 'dark' else "SÁNG"
        hdr = f"{label} · {mode_label}"
        hdr_bg = (30, 30, 38) if mode == 'dark' else (60, 55, 50)
        draw.rectangle([x, y, x + img_w, y + header_h], fill=hdr_bg)
        draw.text((x + 16, y + 28), hdr, fill=(255, 255, 255), font=font)

        # Screenshot
        key = (tid, mode)
        if key in shots and os.path.exists(shots[key]):
            img = Image.open(shots[key])
            # Resize lên nếu cần (đã chụp ở 2x → 780x1688)
            if img.width != img_w or img.height != img_h:
                img = img.resize((img_w, img_h), Image.Resampling.LANCZOS)
            canvas.paste(img, (x, y + header_h))
        else:
            draw.rectangle([x, y + header_h, x + img_w, y + header_h + img_h], fill=(40, 10, 10))
            draw.text((x + 16, y + header_h + 60), "MISSING", fill=(255, 60, 60), font=font)

out_path = os.path.join(ROOT, 'docs', 'dino-coach', 'art_review.png')
canvas.save(out_path, format='PNG', optimize=True)
print(f"\nDone! art_review.png saved ({total_w}x{total_h})")

# === Ghép ảnh riêng 2 ô 6 và 7: art_review_fix.png ===
FIX_SCREENS = [
    ("06_modal_huy_hieu", "6. Modal huy hiệu"),
    ("07_man_trong",      "7. Màn trống (Chat)")
]
fix_total_h = (img_h + header_h) * len(FIX_SCREENS) + gap * (len(FIX_SCREENS) + 1)
canvas_fix = Image.new('RGB', (total_w, fix_total_h), color=(20, 20, 24))
draw_fix = ImageDraw.Draw(canvas_fix)

for row, (tid, label) in enumerate(FIX_SCREENS):
    y = gap + row * (img_h + header_h + gap)

    for col, mode in enumerate(['dark', 'light']):
        x = gap + col * (img_w + gap)

        mode_label = "TỐI" if mode == 'dark' else "SÁNG"
        hdr = f"{label} · {mode_label}"
        hdr_bg = (30, 30, 38) if mode == 'dark' else (60, 55, 50)
        draw_fix.rectangle([x, y, x + img_w, y + header_h], fill=hdr_bg)
        draw_fix.text((x + 16, y + 28), hdr, fill=(255, 255, 255), font=font)

        key = (tid, mode)
        if key in shots and os.path.exists(shots[key]):
            img = Image.open(shots[key])
            if img.width != img_w or img.height != img_h:
                img = img.resize((img_w, img_h), Image.Resampling.LANCZOS)
            canvas_fix.paste(img, (x, y + header_h))
        else:
            draw_fix.rectangle([x, y + header_h, x + img_w, y + header_h + img_h], fill=(40, 10, 10))
            draw_fix.text((x + 16, y + header_h + 60), "MISSING", fill=(255, 60, 60), font=font)

fix_out_path = os.path.join(ROOT, 'docs', 'dino-coach', 'art_review_fix.png')
canvas_fix.save(fix_out_path, format='PNG', optimize=True)
print(f"Done! art_review_fix.png saved ({total_w}x{fix_total_h})")

# Dọn dẹp
import shutil
shutil.rmtree(temp_dir, ignore_errors=True)
