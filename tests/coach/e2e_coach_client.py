# DINO-028 — E2E Trang khách mới của Coach (Header, 6 Tabs, AI Tóm tắt tuần, Batch Home)
# Chạy: py -3 tests/coach/e2e_coach_client.py [--browser chromium|webkit|pixel7|all] [--shots]
import subprocess, time, os, sys, json
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '028_shots')

# Thứ Năm 03/12/2026 13:00 VN
FIXED_UTC = '2026-12-03T06:00:00Z'

MOCK_DATE_JS = f"""
(() => {{
  const Fixed = Date.parse('{FIXED_UTC}');
  const Orig = window.Date;
  class MockDate extends Orig {{
    constructor(...args) {{
      if (!args.length) super(Fixed);
      else super(...args);
    }}
    static now() {{ return Fixed; }}
  }}
  MockDate.UTC = Orig.UTC;
  MockDate.parse = Orig.parse;
  window.Date = MockDate;
}})();
"""

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Nguyễn Văn Minh", "coach_id": "c1", "status": "active", "phone": "0901234567", "created_at": "2026-10-01"},
        {"id": "a2", "role": "client", "full_name": "Trần Thu Hà", "coach_id": "c1", "status": "active", "phone": "0902223344", "created_at": "2026-10-05"},
    ],
    "health_intakes": [
        {"id": "h1", "client_id": "a1", "goal": "muscle_gain", "updated_at": "2026-11-01", "parq": {}, "lifestyle": {"sleep_h": 7}, "diet": {}},
        {"id": "h2", "client_id": "a2", "goal": "fat_loss", "updated_at": "2026-11-01", "parq": {}, "lifestyle": {"sleep_h": 8}, "diet": {}},
    ],
    "packages": [
        {"id": "pk1", "client_id": "a1", "title": "Gói 10 buổi PT", "start_date": "2026-11-01", "end_date": "2026-12-30", "total_sessions": 10, "price_vnd": 6000000, "paid_vnd": 6000000, "status": "active", "mode": "offline"},
    ],
    "package_uses": [{"id": f"pu{i}", "package_id": "pk1", "client_id": "a1", "used_at": f"2026-11-0{min(i,9)}T10:00:00+07:00"} for i in range(1, 9)],
    "exercises": [
        {"id": "sq", "name_vi": "Squat tạ đòn", "name_en": "Barbell Squat", "category": "strength", "primary_muscles": ["quadriceps"], "tags": ["ohsa:forward_lean"], "corrective_step": "integrate", "image_urls": []},
    ],
    "programs": [{"id": "pr1", "client_id": "a1", "name": "Hybrid", "model": "linear", "status": "published", "start_date": "2026-11-23"}],
    "phases": [{"id": "p1", "client_id": "a1", "program_id": "pr1", "order_no": 1, "name": "Giai đoạn 1", "weeks": 4, "start_date": "2026-11-23", "end_date": "2026-12-20", "status": "published"}],
    "sessions": [
        {"id": "s1", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 4, "scheduled_on": "2026-12-03", "title": "Upper + Core", "session_type": "strength"},
        {"id": "s2", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 6, "scheduled_on": "2026-12-05", "title": "Lower Power", "session_type": "strength"},
    ],
    "session_blocks": [{"id": "b1", "session_id": "s1", "order_no": 1, "block_type": "straight", "title": "Chính"}],
    "block_items": [{"id": "i1", "client_id": "a1", "block_id": "b1", "exercise_id": "sq", "order_no": 1, "sets": 3, "reps": "5"}],
    "set_logs": [
        {"id": "l1", "client_id": "a1", "block_item_id": "i1", "exercise_id": "sq", "set_no": 1, "reps": 5, "load_kg": 100, "done": True, "logged_at": "2026-12-02T10:00:00+07:00"},
    ],
    "meal_slots": [{"id": "ms1", "client_id": "a1", "order_no": 1, "name": "Bữa trưa", "kcal_pct": 100}],
    "meal_checks": [{"id": "mc1", "client_id": "a1", "slot_id": "ms1", "check_date": "2026-12-02", "level": "on"}],
    "nutrition_targets": [{"id": "nt1", "client_id": "a1", "effective_from": "2026-11-01", "status": "approved", "kcal": 2400, "protein_g": 160}],
    "weekly_checkins": [{"id": "ci1", "client_id": "a1", "week_start": "2026-11-30", "energy_score": 4, "sleep_score": 4, "created_at": "2026-12-02T09:00:00+07:00"}],
    "measurements": [{"id": "m1", "client_id": "a1", "measured_on": "2026-12-02", "weight_kg": 72.4}],
}


def login(pg, uid, h):
    if not pg.url.startswith('http'):
        pg.goto('http://localhost:8783/coach/#/login')
    pg.evaluate("""u => {
      document.getElementById('introSplash')?.remove();
      sessionStorage.setItem('dcoach_intro_shown', '1');
      localStorage.setItem('dcoach_onboarded_v1', '1');
      localStorage.setItem('dcoach_sound', 'off');
      sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
    }""", uid)
    pg.goto('http://localhost:8783/coach/' + h)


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

    ctx.add_init_script(MOCK_DATE_JS)
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

    errs = []
    bad_res = []
    pg = ctx.new_page()
    pg.add_init_script("try { localStorage.setItem('dcoach_seen_version', 'v94') } catch (e) {}")
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('response', lambda r: bad_res.append(f'{r.status} {r.url}') if r.status >= 400 and '/favicon.ico' not in r.url else None)

    try:
        pg.goto('http://localhost:8783/coach/')
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        # 1. Header & 5 Status Chips + danger on Gói còn 2 buổi
        login(pg, 'c1', '#/coach/client/a1')
        pg.wait_for_selector('#clientHubHead')
        pg.wait_for_selector('#aiSummaryCard')
        pkg_chip = pg.locator('[data-status-chip="pkg"]')
        chips_count = pg.locator('#clientStatusChips .chip').count()
        has_danger = pkg_chip.evaluate("el => el.classList.contains('chip--danger')")
        head_txt = pg.inner_text('#clientHubHead')
        ok('1 Header dính + 5 chip trạng thái + cảnh báo đỏ Gói còn 2 buổi',
           chips_count == 5 and 'Gói còn 2 buổi' in head_txt and has_danger and 'Check-in: đã gửi' in head_txt)

        # 2. Uniform 2x2 Quick Actions
        btn_boxes = pg.evaluate("""() => [...document.querySelectorAll('#quickActionsGrid .quick-btn')].map(el => {
            const r = el.getBoundingClientRect(); return { w: r.width, h: r.height };
        })""")
        heights = [b['h'] for b in btn_boxes]
        ok('2 Lưới 4 nút thao tác nhanh 2x2 đồng đều chiều cao', len(btn_boxes) == 4 and max(heights) - min(heights) <= 4)

        # 3. AI Weekly Summary: Tạo tóm tắt -> hiển thị 4 dòng -> Làm mới
        pg.wait_for_selector('#btnAiSummaryGen')
        pg.click('#btnAiSummaryGen')
        pg.wait_for_selector('#btnAiSummaryForce')
        sum_txt = pg.inner_text('#aiSummaryBody')
        ok('3 Tạo AI tóm tắt tuần hiện đủ 4 mục + disclaimer',
           all(k in sum_txt for k in ('Tập luyện:', 'Dinh dưỡng:', 'Hồi phục:', 'Gợi ý cho coach:'))
           and 'AI có thể sai' in pg.inner_text('#aiSummaryCard'))

        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '01_client_top_dark_fix.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '01_client_top_light_fix.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")

        # 3b. Chỉ thanh tab sticky (không phải phần đầu avatar/tên), chiều cao sticky <= 120px ở 390x844, cuộn xuống hiện tên khách
        sticky_check = pg.evaluate("""() => {
          const hero = document.querySelector('#clientHubHead');
          const bar = document.querySelector('#clientTabsBar');
          return {
            heroPos: getComputedStyle(hero).position,
            barPos: getComputedStyle(bar).position,
            barH: bar.getBoundingClientRect().height,
            barBg: getComputedStyle(bar).backgroundColor,
          };
        }""")
        pg.evaluate("window.scrollTo(0, 260); window.dispatchEvent(new Event('scroll'));")
        pg.wait_for_function("document.querySelector('#clientTabsBar')?.classList.contains('is-stuck')")
        pg.wait_for_timeout(80)
        stuck_state = pg.evaluate("""() => {
          const bar = document.querySelector('#clientTabsBar');
          const nameEl = document.querySelector('#clientStickyName');
          return {
            isStuck: bar.classList.contains('is-stuck'),
            nameVisible: getComputedStyle(nameEl).display !== 'none',
            barHStuck: bar.getBoundingClientRect().height,
            barTop: bar.getBoundingClientRect().top,
          };
        }""")
        if save_shots:
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '01_client_scrolled_dark_fix.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '01_client_scrolled_light_fix.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")
        pg.evaluate("window.scrollTo(0, 0)")
        ok('3b Chỉ thanh tab dính (<= 120px, nền đặc), cuộn xuống hiện tên khách',
           sticky_check['heroPos'] != 'sticky' and 'sticky' in sticky_check['barPos']
           and sticky_check['barH'] <= 120 and stuck_state['barHStuck'] <= 120
           and stuck_state['isStuck'] and stuck_state['nameVisible']
           and not sticky_check['barBg'].startswith('rgba'))

        # 4. XSS check on cached AI summary
        pg.evaluate("""() => {
          const d = JSON.parse(localStorage.getItem('fakedb') || '{}');
          d.ai_summaries = d.ai_summaries || [];
          d.ai_summaries[0].content = 'Tập luyện: <img src=x onerror="window.__xss=1"> an toàn';
          localStorage.setItem('fakedb', JSON.stringify(d));
        }""")
        pg.goto('http://localhost:8783/coach/#/coach')
        pg.wait_for_selector('#btnBatchAiSummary')
        login(pg, 'c1', '#/coach/client/a1?tab=overview')
        pg.wait_for_selector('#aiSummaryBody .ai-sum-line')
        sum_xss_txt = pg.inner_text('#aiSummaryBody')
        xss_ran = pg.evaluate("Boolean(window.__xss)")
        ok('4 Render tóm tắt an toàn textContent (chặn XSS)', '<img' in sum_xss_txt and not xss_ran)

        pg.click('#btnAiSummaryForce')
        pg.wait_for_timeout(120)
        ok('5 Nút Làm mới gọi force tạo lại tóm tắt', 'Dinh dưỡng:' in pg.inner_text('#aiSummaryBody'))

        # 5. All 6 Tabs switch + Lazy load + Tab state persistence
        pg.click('[data-client-tab="training"]')
        pg.wait_for_selector('#clientTabPanel a[href*="/plan"]')
        train_txt = pg.inner_text('#clientTabPanel')
        ok('6 Tab Tập luyện hiện Giáo án & Top PR tên tiếng Anh', 'Barbell Squat' in train_txt and 'Squat tạ đòn' not in train_txt)

        pg.click('[data-client-tab="checkin"]')
        pg.wait_for_selector('#clientTabPanel:has-text("Báo cáo giai đoạn")')
        ci_txt = pg.inner_text('#clientTabPanel')
        ok('7 Tab Check-in tải danh sách check-in', 'Báo cáo giai đoạn' in ci_txt and 'Tuần 30/11' in ci_txt)

        pg.click('[data-client-tab="progress"]')
        pg.wait_for_selector('#clientTabPanel .bar-row, #clientTabPanel canvas, #clientTabPanel svg')
        ok('8 Tab Tiến độ nhúng dashboard tiến độ không lỗi', 'Tiến độ' in pg.inner_text('#clientTabsBar'))

        pg.click('[data-client-tab="nutrition"]')
        pg.wait_for_selector('#tf')
        ok('9 Tab Dinh dưỡng nhúng trình sửa macro (#tf)', pg.locator('#tf').is_visible())

        # Persistence test: leave client page -> come back without ?tab= -> keeps nutrition tab
        pg.goto('http://localhost:8783/coach/#/coach')
        pg.wait_for_selector('#btnBatchAiSummary')
        pg.goto('http://localhost:8783/coach/#/coach/client/a1')
        pg.wait_for_selector('#tf')
        active_nut = pg.locator('[data-client-tab="nutrition"]').evaluate("el => el.classList.contains('active')")
        ok('10 Ghi nhớ tab đang mở khi quay lại khách', active_nut)

        # Profile tab + screenshots
        pg.click('[data-client-tab="profile"]')
        pg.wait_for_selector('#pkg')
        pg.wait_for_selector('#aiCfgForm')
        ok('11 Tab Hồ sơ giữ nguyên Gói, Mục tiêu, Ghi chú, AI, OHSA, Cơ thể, Ảnh',
           pg.locator('#gf').is_visible() and pg.locator('#nf').is_visible() and pg.locator('#of').is_visible())
        if save_shots:
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '02_client_profile_dark.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '02_client_profile_light.png'))

        # 6. Coach Home batch AI summary + 429 quota stop
        login(pg, 'c1', '#/coach')
        pg.wait_for_selector('#btnBatchAiSummary')
        pg.click('#btnBatchAiSummary')
        pg.wait_for_function("document.querySelector('#batchSummaryStatus')?.textContent.includes('2/2')")
        ok('12 Home "Tóm tắt tất cả khách tuần này" chạy tuần tự đủ 2/2', '2/2' in pg.inner_text('#batchSummaryStatus'))

        pg.evaluate("""() => {
          const d = JSON.parse(localStorage.getItem('fakedb') || '{}');
          d._sum_mock = 'quota';
          d.ai_summaries = [];
          localStorage.setItem('fakedb', JSON.stringify(d));
        }""")
        pg.click('#btnBatchAiSummary')
        pg.wait_for_function("document.querySelector('#batchSummaryStatus')?.textContent.toLowerCase().includes('dừng')")
        ok('13 Gặp 429 hết lượt thì batch dừng ngay không spam', 'dừng' in pg.inner_text('#batchSummaryStatus').lower())

        ok('14 Không có JS pageerror hay 404 asset', len(errs) == 0 and len(bad_res) == 0)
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

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8783', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
    print(f'\ne2e_coach_client.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
