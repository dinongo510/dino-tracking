# Script chụp ảnh duyệt hình ảnh cho DINO-022b (art_review.png)
# Viewport 390px, chụp đủ 7 màn ở cả chế độ Tối và Sáng, ghép thành 1 ảnh có nhãn.

import subprocess, time, os, sys, datetime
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
    "health_intakes": [{"id": "h1", "client_id": A, "updated_at": "2026-11-25", "weight": 75, "initial_weight": 80, "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": [
        {"id": "e_bench", "name_vi": "Đẩy ngực tạ đòn", "category": "strength", "primary_muscles": ["chest"], "equipment": ["barbell"], "tags": ["pattern:push_h"], "featured": True},
        {"id": "e_squat", "name_vi": "Squat tạ đòn", "category": "strength", "primary_muscles": ["quadriceps"], "equipment": ["barbell"], "tags": ["pattern:squat"], "featured": True}
    ],
    "programs": [{"id": "pr1", "client_id": A, "name": "Gói Nền Tảng", "model": "linear", "status": "published", "start_date": MON.isoformat()}],
    "phases": [{"id": "ph1", "client_id": A, "program_id": "pr1", "order_no": 1, "name": "Giai đoạn 1: Sức mạnh", "weeks": 4, "start_date": MON.isoformat(), "end_date": D(30), "status": "published"}],
    "sessions": [
        {"id": "s1", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": 1, "scheduled_on": D(0), "title": "Sức mạnh thân trên", "session_type": "strength", "status": "completed", "completed_at": D(0) + "T10:00:00Z"},
        {"id": "s2", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": 3, "scheduled_on": D(2), "title": "Sức mạnh thân dưới", "session_type": "strength", "status": "pending"},
        {"id": "s3", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": 5, "scheduled_on": D(4), "title": "Cardio & Thể lực", "session_type": "conditioning", "status": "pending"}
    ],
    "session_blocks": [
        {"id": "b1", "session_id": "s1", "block_type": "main", "order_no": 1, "title": "Chính"}
    ],
    "block_items": [
        {"id": "it1", "session_block_id": "b1", "exercise_id": "e_bench", "order_no": 1, "reps": "8", "load_pct": 75, "target_rpe": 8}
    ],
    "workout_logs": [
        {"id": "wl1", "client_id": A, "session_id": "s1", "block_item_id": "it1", "set_num": 1, "reps": 10, "load_kg": 60, "completed": True, "entered_at": D(0) + "T09:30:00Z"},
        {"id": "wl2", "client_id": A, "session_id": "s1", "block_item_id": "it1", "set_num": 2, "reps": 10, "load_kg": 60, "completed": True, "entered_at": D(0) + "T09:35:00Z"},
        {"id": "wl3", "client_id": A, "session_id": "s1", "block_item_id": "it1", "set_num": 3, "reps": 10, "load_kg": 60, "completed": True, "entered_at": D(0) + "T09:40:00Z"}
    ],
    "feedbacks": [
        {"id": "fb1", "session_id": "s1", "client_id": A, "completed": True, "rpe": 8, "notes": "Tập rất tốt", "created_at": D(0) + "T10:00:00Z"}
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

screens_captured = []
temp_dir = os.path.join(ROOT, 'docs', 'dino-coach', 'review_shots')
os.makedirs(temp_dir, exist_ok=True)

B = f'http://127.0.0.1:{PORT}/coach/'

def login(pg, uid, route_hash):
    pg.evaluate("u => { sessionStorage.setItem('fake_tab_auth', JSON.stringify({user: {id: u}})); }", uid)
    pg.goto(B + route_hash)
    pg.wait_for_timeout(600)

targets = [
    ("01_hom_nay", "#/client", "1. Hôm nay (Trang chủ)"),
    ("02_lich_tap", "#/client/plan", "2. Lịch tập (Tuần)"),
    ("03_cong_cu", "#/tools", "3. Công cụ hỗ trợ"),
    ("04_thanh_tuu", "#/client/achievements", "4. Cấp bậc & Huy hiệu"),
    ("05_hoan_thanh", "#/client/session/s1", "5. Màn hoàn thành buổi"),
    ("06_modal_badge", "#/client/achievements", "6. Modal mở khóa huy hiệu"),
    ("07_man_trong", "#/client/session/s1", "7. Màn trống (Chưa có tin)")
]

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(
            viewport={'width': 390, 'height': 844},
            device_scale_factor=2
        )
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_js))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        
        pg = ctx.new_page()
        pg.goto(B)
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        for mode in ['dark', 'light']:
            theme_attr = 'dark' if mode == 'dark' else 'light'

            for tid, hash_url, label in targets:
                pg.evaluate(f"""t => {{
                    localStorage.setItem('dcoach_theme', t);
                    document.documentElement.setAttribute('data-theme', t);
                }}""", theme_attr)

                login(pg, A, hash_url)
                pg.evaluate(f"""t => {{
                    localStorage.setItem('dcoach_theme', t);
                    document.documentElement.setAttribute('data-theme', t);
                }}""", theme_attr)
                pg.wait_for_timeout(800)

                # Đóng modal tự động nếu có
                close_btn = pg.query_selector('#btnCloseCelebration')
                if close_btn and close_btn.is_visible() and tid != "06_modal_badge":
                    close_btn.click()
                    pg.wait_for_timeout(300)

                if tid == "06_modal_badge":
                    # Kích hoạt modal mở khóa
                    pg.evaluate("""async () => {
                        const { showAchievementModal, BADGES } = await import('./js/lib/achievements.js');
                        const b = BADGES.find(x => x.code === 'streak_3') || BADGES[0];
                        showAchievementModal(b);
                    }""")
                    pg.wait_for_timeout(600)
                elif tid == "07_man_trong":
                    # Kéo xuống phần chat của buổi tập (chưa có tin nhắn -> hiện màn trống)
                    pg.evaluate("""() => {
                        const chatBox = document.querySelector('#sessionChat');
                        if (chatBox) chatBox.scrollIntoView({ behavior: 'instant', block: 'center' });
                    }""")
                    pg.wait_for_timeout(400)

                shot_path = os.path.join(temp_dir, f"{tid}_{mode}.png")
                pg.screenshot(path=shot_path)

                screens_captured.append({
                    "id": tid,
                    "mode": mode,
                    "label": f"{label} ({'Tối' if mode == 'dark' else 'Sáng'})",
                    "path": shot_path
                })
                print(f"Captured: {tid}_{mode}", flush=True)

        browser.close()
finally:
    srv.terminate()

# Ghép toàn bộ ảnh thành docs/dino-coach/art_review.png
# Lưới 2 cột: Cột trái = Dark, Cột phải = Light; mỗi hàng 1 màn (7 hàng).
rows = 7
cols = 2
cell_w = 390 * 2  # device_scale_factor=2 -> 780px
cell_h = 844 * 2  # 1688px
header_h = 60 * 2

total_w = cell_w * cols + 40
total_h = (cell_h + header_h) * rows + 60

canvas = Image.new('RGB', (total_w, total_h), color=(20, 20, 24))
draw = ImageDraw.Draw(canvas)

# Dùng default font hoặc truetype nếu có
try:
    font = ImageFont.truetype("arial.ttf", 32)
    title_font = ImageFont.truetype("arial.ttf", 40)
except:
    font = ImageFont.load_default()
    title_font = font

for idx, target in enumerate(targets):
    tid = target[0]
    base_label = target[2]
    y_top = idx * (cell_h + header_h) + 20

    for c_idx, mode in enumerate(['dark', 'light']):
        x_left = c_idx * cell_w + (c_idx + 1) * 15
        shot_item = next((s for s in screens_captured if s['id'] == tid and s['mode'] == mode), None)

        # Vẽ tiêu đề ô
        mode_text = "CHẾ ĐỘ TỐI (DARK)" if mode == 'dark' else "CHẾ ĐỘ SÁNG (LIGHT)"
        hdr_text = f"{base_label} · {mode_text}"
        draw.rectangle([x_left, y_top, x_left + cell_w, y_top + header_h - 10], fill=(32, 32, 40) if mode == 'dark' else (50, 50, 60))
        draw.text((x_left + 20, y_top + 25), hdr_text, fill=(255, 255, 255), font=font)

        if shot_item and os.path.exists(shot_item['path']):
            img = Image.open(shot_item['path'])
            # Resize fit cell_w x cell_h nếu cần
            if img.size != (cell_w, cell_h):
                img = img.resize((cell_w, cell_h), Image.Resampling.LANCZOS)
            canvas.paste(img, (x_left, y_top + header_h))

out_path = os.path.join(ROOT, 'docs', 'dino-coach', 'art_review.png')
canvas.save(out_path, format='PNG', optimize=True)
print(f"Done! Saved combined review screenshot to: {out_path} ({total_w}x{total_h})")
