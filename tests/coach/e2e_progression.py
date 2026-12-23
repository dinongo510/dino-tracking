# DINO-026 — Test E2E Gợi ý tăng tạ (Progression) + Coach PT + Không tràn 375/390px
import subprocess, time, json, os, sys, datetime
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

PORT = '8795'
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
A = 'a1'

ex = [
    {"id": "sq", "name_vi": "Squat tạ đòn", "name_en": "Barbell Back Squat", "category": "strength", "equipment": ["barbell"], "primary_muscles": ["quadriceps"], "tags": [], "image_urls": []},
    {"id": "bp", "name_vi": "Đẩy ngực tạ đòn", "name_en": "Barbell Bench Press", "category": "strength", "equipment": ["barbell"], "primary_muscles": ["chest"], "tags": [], "image_urls": []},
    {"id": "db_row", "name_vi": "Chèo tạ đơn", "name_en": "Dumbbell Row", "category": "strength", "equipment": ["dumbbell"], "primary_muscles": ["back"], "tags": [], "image_urls": []},
    {"id": "pu", "name_vi": "Hít xà", "name_en": "Pull-Up", "category": "strength", "equipment": ["body only"], "primary_muscles": ["back"], "tags": [], "image_urls": []},
    {"id": "new_ex", "name_vi": "Bài mới", "name_en": "Romanian Deadlift", "category": "strength", "equipment": ["barbell"], "primary_muscles": ["hamstrings"], "tags": [], "image_urls": []},
]

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Dino", "coach_id": None, "status": "active", "created_at": "2026-11-01"},
        {"id": A, "role": "client", "full_name": "Khách A", "coach_id": "c1", "status": "active", "created_at": "2026-11-20"},
    ],
    "health_intakes": [{"id": "h1", "client_id": A, "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": ex,
    "programs": [{"id": "pr1", "client_id": A, "name": "P", "model": "linear", "status": "published", "start_date": D(-20)}],
    "phases": [{"id": "ph1", "client_id": A, "program_id": "pr1", "order_no": 1, "name": "Block 1", "weeks": 4, "start_date": D(-20), "end_date": D(30), "status": "published"}],
    "sessions": [
        {"id": "old2", "client_id": A, "phase_id": "ph1", "week_no": 1, "day_no": 1, "scheduled_on": D(-10), "title": "Buổi cũ 2", "session_type": "strength"},
        {"id": "old1", "client_id": A, "phase_id": "ph1", "week_no": 2, "day_no": 1, "scheduled_on": D(-3), "title": "Buổi cũ 1", "session_type": "strength"},
        {"id": "s1", "client_id": A, "phase_id": "ph1", "week_no": 3, "day_no": T.weekday() + 1, "scheduled_on": D(0), "title": "Buổi hôm nay", "session_type": "strength"},
        {"id": "s_pt", "client_id": A, "phase_id": "ph1", "week_no": 3, "day_no": T.weekday() + 1, "scheduled_on": D(0), "title": "Buổi PT", "session_type": "strength", "mode": "pt"},
    ],
    "session_blocks": [
        {"id": "b_old2", "client_id": A, "session_id": "old2", "order_no": 1, "label": "A", "block_type": "straight"},
        {"id": "b_old1", "client_id": A, "session_id": "old1", "order_no": 1, "label": "A", "block_type": "straight"},
        {"id": "b_today", "client_id": A, "session_id": "s1", "order_no": 1, "label": "A", "block_type": "straight"},
        {"id": "b_pt", "client_id": A, "session_id": "s_pt", "order_no": 1, "label": "A", "block_type": "straight"},
    ],
    "block_items": [
        # old2 items
        {"id": "o2_db", "client_id": A, "block_id": "b_old2", "exercise_id": "db_row", "order_no": 1, "sets": 2, "reps_min": 8, "reps_max": 10},
        # old1 items
        {"id": "o1_sq", "client_id": A, "block_id": "b_old1", "exercise_id": "sq", "order_no": 1, "sets": 3, "reps_min": 6, "reps_max": 8},
        {"id": "o1_bp", "client_id": A, "block_id": "b_old1", "exercise_id": "bp", "order_no": 2, "sets": 2, "reps_min": 8, "reps_max": 10},
        {"id": "o1_db", "client_id": A, "block_id": "b_old1", "exercise_id": "db_row", "order_no": 3, "sets": 2, "reps_min": 8, "reps_max": 10},
        {"id": "o1_pu", "client_id": A, "block_id": "b_old1", "exercise_id": "pu", "order_no": 4, "sets": 2, "reps_min": 8, "reps_max": 12},
        # today items
        {"id": "i_sq", "client_id": A, "block_id": "b_today", "exercise_id": "sq", "order_no": 1, "sets": 3, "reps_min": 6, "reps_max": 8},
        {"id": "i_bp", "client_id": A, "block_id": "b_today", "exercise_id": "bp", "order_no": 2, "sets": 2, "reps_min": 8, "reps_max": 10, "load_kg": 50},
        {"id": "i_db", "client_id": A, "block_id": "b_today", "exercise_id": "db_row", "order_no": 3, "sets": 2, "reps_min": 8, "reps_max": 10},
        {"id": "i_pu", "client_id": A, "block_id": "b_today", "exercise_id": "pu", "order_no": 4, "sets": 2, "reps_min": 8, "reps_max": 12},
        {"id": "i_new", "client_id": A, "block_id": "b_today", "exercise_id": "new_ex", "order_no": 5, "sets": 2, "reps_min": 8, "reps_max": 10},
        # PT item
        {"id": "pt_sq", "client_id": A, "block_id": "b_pt", "exercise_id": "sq", "order_no": 1, "sets": 3, "reps_min": 6, "reps_max": 8},
    ],
    "set_logs": [
        # old1 squat -> all 8 rep @ 60 kg RPE 8 => suggest 62,5 kg
        {"id": "l1", "client_id": A, "block_item_id": "o1_sq", "set_no": 1, "reps": 8, "load_kg": 60, "rpe": 8, "done": True},
        {"id": "l2", "client_id": A, "block_item_id": "o1_sq", "set_no": 2, "reps": 8, "load_kg": 60, "rpe": 8, "done": True},
        {"id": "l3", "client_id": A, "block_item_id": "o1_sq", "set_no": 3, "reps": 8, "load_kg": 60, "rpe": 8.5, "done": True},
        # old1 bench -> 10 @ 45 kg (coach prescribed 50 kg in today)
        {"id": "l4", "client_id": A, "block_item_id": "o1_bp", "set_no": 1, "reps": 10, "load_kg": 45, "rpe": 7, "done": True},
        # old2 & old1 db_row -> both missed reps_min (8) @ 30 kg -> deload 28 kg
        {"id": "l5", "client_id": A, "block_item_id": "o2_db", "set_no": 1, "reps": 6, "load_kg": 30, "rpe": 9, "done": True},
        {"id": "l6", "client_id": A, "block_item_id": "o1_db", "set_no": 1, "reps": 5, "load_kg": 30, "rpe": 9, "done": True},
        # old1 pull-up bodyweight -> 10, 9 -> +1 rep over min = 10 rep
        {"id": "l7", "client_id": A, "block_item_id": "o1_pu", "set_no": 1, "reps": 10, "done": True},
        {"id": "l8", "client_id": A, "block_item_id": "o1_pu", "set_no": 2, "reps": 9, "done": True},
    ],
}

B = f'http://127.0.0.1:{PORT}/coach/'

def login(pg, uid, h):
    if not pg.url.startswith('http'):
        pg.goto(B + '#/login')
    pg.evaluate("""([u, h]) => {
        document.getElementById('introSplash')?.remove();
        sessionStorage.setItem('dcoach_intro_shown', '1');
        localStorage.setItem('dcoach_onboarded_v1', '1');
        sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
        location.hash = h;
    }""", [uid, h])

try:
    with sync_playwright() as p:
        br = os.environ.get('DCOACH_BROWSER', 'chromium').lower()
        if br == 'webkit':
            b = p.webkit.launch(headless=True)
            ctx = b.new_context(**p.devices['iPhone 13'])
        elif br == 'android':
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(**p.devices['Pixel 7'])
        else:
            b = p.chromium.launch(headless=True)
            ctx = b.new_context(viewport={'width': 375, 'height': 812})

        errs = []
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        cl = ctx.new_page()
        cl.on('pageerror', lambda e: errs.append(str(e)))
        cl.goto(B)
        cl.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        login(cl, A, '#/client/session/s1')
        cl.wait_for_selector('[data-item="i_sq"] [data-apply-sug="i_sq"]', timeout=6000)

        sq_box = cl.locator('[data-item="i_sq"]').inner_text()
        bp_box = cl.locator('[data-item="i_bp"]').inner_text()
        db_box = cl.locator('[data-item="i_db"]').inner_text()
        pu_box = cl.locator('[data-item="i_pu"]').inner_text()

        ok('1 squat gợi ý 62,5 kg × 6 + dòng Lần trước', 'Gợi ý: 62,5 kg × 6' in sq_box and 'Lần trước: 60 × 8, 8, 8' in sq_box)
        ok('2 coach kê 50 kg giữ nguyên, không gợi ý đè', 'Coach kê: 50 kg' in bp_box and 'Gợi ý:' not in bp_box)
        ok('3 trượt 2 buổi dumbbell 30 kg -> deload 28 kg', 'Gợi ý: 28 kg × 8' in db_box)
        ok('4 bodyweight gợi ý +1 rep + Lần trước 10, 9 rep', 'Gợi ý: 10 rep' in pu_box and 'Lần trước: 10, 9 rep' in pu_box)
        ok('5 bài chưa có lịch sử không hiện chip gợi ý', cl.locator('[data-item="i_new"] .prog-chip').count() == 0)

        # Toggle (i) explanation
        cl.click('[data-sug-info="i_sq"]')
        reason_vis = cl.locator('[data-sug-reason="i_sq"]').is_visible()
        ok('6 bấm (i) mở dòng giải thích lý do', reason_vis and 'tăng 2,5 kg' in cl.locator('[data-sug-reason="i_sq"]').inner_text())

        # Type manual value into set 2 kg, leave set 1 and 3 kg empty -> tap chip fills empty sets only
        cl.fill('[data-item="i_sq"] tr[data-set="2"] [data-k="load_kg"]', '55')
        cl.click('[data-apply-sug="i_sq"]')
        s1_kg = cl.input_value('[data-item="i_sq"] tr[data-set="1"] [data-k="load_kg"]')
        s2_kg = cl.input_value('[data-item="i_sq"] tr[data-set="2"] [data-k="load_kg"]')
        s3_kg = cl.input_value('[data-item="i_sq"] tr[data-set="3"] [data-k="load_kg"]')
        ok('7 chạm chip chỉ điền ô trống, không ghi đè ô đã gõ (55 kg)', s1_kg == '62.5' and s2_kg == '55' and s3_kg == '62.5')

        # Zero overflow & tap target >= 40px check
        ovf = cl.evaluate("() => document.documentElement.scrollWidth <= document.documentElement.clientWidth")
        btn_sizes = cl.evaluate("""() => {
            const btns = [...document.querySelectorAll('.kg-step-btn, .set-done-btn, .set-copy-btn')].filter((el) => el.offsetParent).slice(0, 6);
            return btns.every(el => {
                const r = el.getBoundingClientRect();
                return r.height >= 40 && (el.classList.contains('set-copy-btn') || r.width >= 40);
            });
        }""")
        ok('8 không tràn ngang (<= clientWidth) và nút nhập nhanh >= 40px', ovf and btn_sizes)

        # Coach PT mode also renders progression chip
        co = ctx.new_page()
        co.on('pageerror', lambda e: errs.append('coach: ' + str(e)))
        co.goto(B)
        login(co, 'c1', '#/client/session/s_pt')
        co.wait_for_selector('[data-item="pt_sq"] [data-apply-sug="pt_sq"]', timeout=6000)
        ok('9 chế độ Coach PT cũng hiển thị chip gợi ý', 'Gợi ý: 62,5 kg × 6' in co.locator('[data-item="pt_sq"]').inner_text())

        ok('10 không lỗi JS', not errs)
        if errs:
            print('JS_ERRS:', errs[:5])
        b.close()
except Exception as e:
    print('EXC', str(e)[:400])
finally:
    srv.terminate()

print('\n'.join(R))
print(f"{sum(r.startswith('PASS') for r in R)}/{len(R)} PASS")
if not all(r.startswith('PASS') for r in R):
    sys.exit(1)
