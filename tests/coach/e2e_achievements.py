# DINO-022 — Test E2E Thành tựu & Huy hiệu DINOMET
# Chạy từ gốc repo: python tests/coach/e2e_achievements.py
import subprocess, time, os, sys, datetime, json
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

PORT = '8787'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT, '--bind', '127.0.0.1', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
    "health_intakes": [{"id": "h1", "client_id": A, "updated_at": "2026-11-25", "weight": 75, "initial_weight": 78, "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": [
        {"id": "e_bench", "name_vi": "Đẩy ngực tạ đòn", "category": "strength", "primary_muscles": ["chest"], "equipment": ["barbell"], "tags": ["pattern:push_h"], "featured": True},
        {"id": "e_squat", "name_vi": "Squat tạ đòn", "category": "strength", "primary_muscles": ["quadriceps"], "equipment": ["barbell"], "tags": ["pattern:squat"], "featured": True}
    ],
    "programs": [{"id": "pr1", "client_id": A, "name": "P", "model": "linear", "status": "published", "start_date": MON.isoformat()}],
    "phases": [{"id": "ph1", "client_id": A, "program_id": "pr1", "order_no": 1, "name": "G1", "weeks": 4, "start_date": MON.isoformat(), "end_date": D(30), "status": "published"}],
    "sessions": [
        {"id": "s1", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": 1, "scheduled_on": D(-7), "title": "Buổi 1", "session_type": "strength", "adhoc": False},
        {"id": "s2", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": 3, "scheduled_on": D(-5), "title": "Buổi 2", "session_type": "strength", "adhoc": False},
        {"id": "s3", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": 5, "scheduled_on": D(-3), "title": "Buổi 3", "session_type": "strength", "adhoc": False}
    ],
    "session_feedback": [
        {"id": "f1", "client_id": A, "session_id": "s1", "completed": True},
        {"id": "f2", "client_id": A, "session_id": "s2", "completed": True},
        {"id": "f3", "client_id": A, "session_id": "s3", "completed": True}
    ],
    "meal_checks": [
        {"id": "mc1", "client_id": A, "check_date": D(-3), "level": 1},
        {"id": "mc2", "client_id": A, "check_date": D(-2), "level": 2},
        {"id": "mc3", "client_id": A, "check_date": D(-1), "level": 1}
    ],
    "measurements": [
        {"id": "m1", "client_id": A, "measured_on": D(-14), "weight_kg": 78},
        {"id": "m2", "client_id": A, "measured_on": D(-1), "weight_kg": 75}
    ],
    "weekly_checkins": [
        {"id": "ci1", "client_id": A, "week_start": D(-14)},
        {"id": "ci2", "client_id": A, "week_start": D(-7)}
    ],
    "achievements": [
        {"client_id": A, "code": "workout_1", "earned_at": D(-7) + "T10:00:00Z", "value": 1}
    ],
    "daily_steps": [
        {"id": "ds1", "client_id": A, "day": D(-1), "steps": 6000, "created_at": D(-1) + "T20:00:00Z"}
    ],
    "progress_photos": [],
    "inbody_scans": [
        {"id": "ib1", "client_id": A, "scanned_on": D(-14), "weight_kg": 78, "smm_kg": 30},
        {"id": "ib2", "client_id": A, "scanned_on": D(-1), "weight_kg": 75, "smm_kg": 31}
    ],
    "assessments": [],
    "coach_notes": [],
    "set_logs": [],
    "block_items": [],
    "session_blocks": []
}

B = f'http://127.0.0.1:{PORT}/coach/'

def login(pg, uid, route_hash):
    if not pg.url.startswith('http'):
        pg.goto(B + '#/login')
    pg.evaluate("u => { document.getElementById('introSplash')?.remove(); sessionStorage.clear(); sessionStorage.setItem('dcoach_intro_shown', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({user: {id: u}})); }", uid)
    pg.goto(B + '#/')
    pg.wait_for_timeout(200)
    pg.goto(B + route_hash)

try:
    with sync_playwright() as p:
        bname = os.environ.get('DCOACH_BROWSER', 'chromium').lower()
        browser = (p.webkit if bname == 'webkit' else p.chromium).launch(headless=True)
        ctx = browser.new_context(**(p.devices['iPhone 13'] if bname == 'webkit' else {'viewport': {'width': 390, 'height': 844}}))
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg = ctx.new_page()
        pg.goto(B)
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        # 1. Đăng nhập học viên A vào trang Tiến độ (#/client/body)
        login(pg, A, '#/client/body')
        pg.wait_for_selector('h1', timeout=5000)
        ach_btn = pg.wait_for_selector('#btnClientAchievements', timeout=5000)
        ok("1 Trang Tiến độ hiển thị nút Thành tựu 🏆", bool(ach_btn))

        # 2. Bấm vào nút Thành tựu dẫn tới #/client/achievements
        ach_btn.click()
        pg.wait_for_selector('#userTierCard', timeout=5000)
        ok("2 Chuyển sang màn hình Thành tựu #/client/achievements thành công", '#/client/achievements' in pg.url)

        # Kiểm tra nếu modal chúc mừng thành tựu tự động bật lên (hỗ trợ hàng đợi nhiều huy hiệu)
        pg.wait_for_timeout(400)
        for _ in range(10):
            if not pg.evaluate("() => { const b = document.querySelector('#achievementCelebrationModal[open] #btnCloseCelebration'); if (!b) return false; b.click(); return true; }"):
                break
            pg.wait_for_timeout(150)

        # 3. Thẻ Cấp bậc (#userTierCard) hiển thị thông tin cấp bậc hiện tại
        tier_title = pg.text_content('#userTierCard')
        ok("3 Thẻ Cấp bậc hiển thị cấp bậc (Ổ bánh mì) và thanh tiến độ", 'CẤP BẬC' in tier_title and ('Ổ bánh mì' in tier_title or 'Ly cà phê sữa đá' in tier_title))

        # 4. Nút bật/tắt âm báo thành tựu (#btnToggleSound)
        sound_btn = pg.wait_for_selector('#btnToggleSound')
        init_sound_txt = sound_btn.text_content()
        sound_btn.click()
        pg.wait_for_timeout(300)
        toggled_sound_txt = pg.wait_for_selector('#btnToggleSound').text_content()
        ok("4 Nút bật/tắt âm báo hoạt động và chuyển đổi trạng thái", init_sound_txt != toggled_sound_txt)

        # 5. Thẻ nhập bước chân (#stepEntryCard) hiển thị đầy đủ
        step_card = pg.query_selector('#stepEntryCard')
        steps_input = pg.query_selector('#stepsInput')
        save_step_btn = pg.query_selector('#btnSaveSteps')
        ok("5 Thẻ nhập bước chân (#stepEntryCard) có ô nhập và nút Lưu bước", bool(step_card and steps_input and save_step_btn))

        # 6. Bấm chip +5.000 tăng giá trị ô nhập
        chip_5k = pg.query_selector('button[data-add="5000"]')
        chip_5k.click()
        input_val_after_chip = pg.evaluate("el => el.value", steps_input)
        ok("6 Bấm chip +5.000 cập nhật giá trị ô nhập bước chân", input_val_after_chip == '5000')

        # 7. Nhập 8.500 và bấm Lưu bước
        steps_input.fill('8500')
        save_step_btn.click()
        pg.wait_for_timeout(600)
        total_steps_txt = pg.text_content('#stepEntryCard')
        ok("7 Lưu bước chân thành công và cập nhật tổng bước chân tích lũy", '14.500' in total_steps_txt or '8.500' in total_steps_txt)

        # Đóng modal chúc mừng nếu mở khóa mốc bước chân mới
        for _ in range(10):
            close_cel_2 = pg.query_selector('#achievementCelebrationModal[open] #btnCloseCelebration')
            if not close_cel_2 or not close_cel_2.is_visible():
                break
            close_cel_2.click()
            pg.wait_for_timeout(150)

        # 8. Lưới huy hiệu (#badgesGrid) hiển thị 48 thẻ huy hiệu với 48 hình cấp riêng biệt
        badge_srcs = pg.evaluate("() => [...document.querySelectorAll('#badgesGrid .badge-card .badge-art img')].map(i => i.getAttribute('src'))")
        ok("8 Lưới huy hiệu #badgesGrid hiển thị đúng 48 thẻ thành tựu với 48 hình riêng biệt",
           len(badge_srcs) == 48 and len(set(badge_srcs)) == 48)

        # 9. Huy hiệu đã mở khóa hiển thị nhãn ✓ Đã đạt
        unlocked_card = pg.query_selector('.badge-card--unlocked')
        ok("9 Huy hiệu đã mở khóa hiển thị trạng thái đã đạt", bool(unlocked_card) and 'Đã đạt' in unlocked_card.text_content())

        # 10. Huy hiệu chưa mở khóa hiển thị mờ và có nhãn còn lại
        locked_card = pg.query_selector('.badge-card--locked')
        locked_text = locked_card.text_content() if locked_card else ''
        ok("10 Huy hiệu chưa mở khóa hiển thị nhãn 'còn ... nữa'", bool(locked_card) and 'còn ' in locked_text and ' nữa' in locked_text)

        # 11. Bấm chip lọc nhóm Buổi tập
        chip_workouts = pg.query_selector('button[data-group="workouts"]')
        chip_workouts.click()
        pg.wait_for_timeout(300)
        workout_cards = pg.query_selector_all('#badgesGrid .badge-card')
        ok("11 Lọc theo nhóm 'Buổi tập' chỉ hiển thị 6 huy hiệu của nhóm", len(workout_cards) == 6)

        # 12. Bấm chip lọc nhóm Nồi cơm nhà
        chip_meals = pg.query_selector('button[data-group="meal_streak"]')
        chip_meals.click()
        pg.wait_for_timeout(300)
        meal_cards = pg.query_selector_all('#badgesGrid .badge-card')
        ok("12 Lọc theo nhóm 'Nồi cơm nhà' hiển thị đúng 6 huy hiệu của nhóm", len(meal_cards) == 6)

        # 12b. DINO-029d: bấm huy hiệu đã đạt → phát lại tiếng của nó
        pg.evaluate("""() => { localStorage.setItem('dcoach_sound', 'on'); window.__played = [];
            const Orig = window.Audio; window.Audio = function (src) { const a = new Orig(); a.play = () => { window.__played.push(src || a.src); return Promise.resolve(); }; return a; }; }""")
        un = pg.query_selector('#badgesGrid .badge-card--unlocked')
        if un:
            un.click()
            pg.wait_for_timeout(200)
        played = pg.evaluate("window.__played")
        ok("12b Bấm huy hiệu đã đạt phát lại tiếng thành tựu", bool(un) and any('/coach/sfx/' in (x or '') for x in played))

        # 12c. DINO-034: Nhóm Chạy bộ hiển thị 6 hình khác nhau (running_km-1..6) và các cấp chưa đạt vẫn mờ xám
        pg.click('button[data-group="running_km"]')
        pg.wait_for_timeout(350)
        run_info = pg.evaluate("""() => [...document.querySelectorAll('#badgesGrid .badge-card')].map((c) => {
            const img = c.querySelector('.badge-art img');
            return {
                code: c.dataset.code,
                src: img?.getAttribute('src') || '',
                locked: c.classList.contains('badge-card--locked'),
                filter: img ? getComputedStyle(img).filter : '',
            };
        })""")
        run_srcs = [x['src'] for x in run_info]
        expected_run = [f'/coach/img/art/ach/running_km-{i}.webp' for i in range(1, 7)]
        locked_grey = all(('grayscale' in x['filter'] or float(x.get('op', 1)) < 1) for x in run_info if x['locked'])
        ok("12c Nhóm Chạy bộ hiển thị đủ 6 hình running_km-1..6 và cấp chưa đạt vẫn mờ xám",
           len(run_info) == 6 and run_srcs == expected_run and all(x['locked'] for x in run_info[1:]) and locked_grey)

        # 12d. DINO-034: Modal chúc mừng huy hiệu chạy 5 km dùng running_km-1.webp
        pg.evaluate("""() => {
            import('/coach/js/lib/achievements.js').then(({ showAchievementModal }) => {
                showAchievementModal([{ code: 'run_5', group: 'running_km', threshold: 5, name: 'Chạy dạo phố 5 km', desc: 'Hoàn thành 5 km chạy đầu tiên' }]);
            });
        }""")
        pg.wait_for_selector('#achievementCelebrationModal[open]', timeout=5000)
        run_modal_src = pg.get_attribute('#achievementCelebrationModal .art-eq-celebrate', 'src') or ''
        ok("12d Modal chúc mừng run_5 dùng running_km-1.webp", 'running_km-1.webp' in run_modal_src)
        pg.evaluate("document.getElementById('btnCloseCelebration')?.click()")
        pg.wait_for_timeout(200)

        # 13. Coach xem thành tựu của khách (#/coach/client/a1/achievements)
        login(pg, 'c1', '#/coach/client/a1/achievements')
        pg.wait_for_selector('#userTierCard')
        coach_view_h1 = pg.text_content('h1')
        coach_step_entry = pg.query_selector('#stepEntryCard')
        ok("13 Coach xem được thành tựu của khách A và không hiển thị ô nhập bước chân", 'Thành tựu' in coach_view_h1 and coach_step_entry is None)

        # 14. Kiểm tra modal chúc mừng thành tựu bùng nổ + hàng đợi nhiều huy hiệu (#achievementCelebrationModal)
        pg.evaluate("""() => {
            import('/coach/js/lib/achievements.js').then(({ showAchievementModal }) => {
                showAchievementModal([
                    { code: 'workout_10', group: 'workouts', threshold: 10, name: 'Vào guồng', desc: 'Chạm mốc 10 buổi tập đều đặn' },
                    { code: 'streak_7', group: 'streak', threshold: 7, name: 'Một tuần lửa', desc: 'Chuỗi 7 ngày liên tiếp' }
                ]);
            });
        }""")
        pg.wait_for_selector('#achievementCelebrationModal[open]', timeout=5000)
        modal_txt = pg.text_content('#achievementCelebrationModal')
        has_fx = (
            pg.locator('#achievementCelebrationModal .ach-slam').count() == 1
            and pg.locator('#achievementCelebrationModal .ach-rays').count() == 1
            and pg.locator('#achievementCelebrationModal .ach-ring').count() >= 1
            and pg.locator('#achievementCelebrationModal .ach-particle').count() >= 24
        )
        btn_txt_1 = pg.inner_text('#btnCloseCelebration').strip()
        ok("14 Modal chúc mừng bùng nổ: có .ach-slam, .ach-rays, .ach-ring, >=24 hạt confetti và nút Tiếp theo",
           'THÀNH TỰU MỚI MỞ KHÓA' in modal_txt and 'Vào guồng' in modal_txt and '1 / 2' in modal_txt and has_fx and btn_txt_1 == 'Tiếp theo')
        pg.evaluate("document.getElementById('btnCloseCelebration')?.click()")
        pg.wait_for_timeout(200)
        modal_txt_2 = pg.text_content('#achievementCelebrationModal')
        btn_txt_2 = pg.inner_text('#btnCloseCelebration').strip()
        pg.evaluate("document.getElementById('btnCloseCelebration')?.click()")
        pg.wait_for_timeout(200)
        leftover_particles = pg.locator('#achievementCelebrationModal .ach-particle').count()
        ok("15 Hàng đợi huy hiệu chuyển sang huy hiệu 2 và tự dọn sạch hạt confetti sau khi đóng",
           'Một tuần lửa' in modal_txt_2 and '2 / 2' in modal_txt_2 and btn_txt_2 == 'Tuyệt vời!' and leftover_particles == 0)

        browser.close()
finally:
    srv.terminate()

total = len(R)
passes = len([r for r in R if r.startswith('PASS')])
fails = total - passes
print(f"\nTotal: {total}, Passes: {passes}, Fails: {fails}")
if fails > 0:
    sys.exit(1)
