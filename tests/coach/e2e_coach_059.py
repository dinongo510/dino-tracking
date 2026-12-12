# DINO-059 — E2E: "Tập của tôi", Hộp việc thông minh, UI Coach sạch mobile (390) & desktop (1440)
# Chạy: python tests/coach/e2e_coach_059.py [--browser chromium|webkit|all]
import argparse
import datetime
import json
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
VER = json.load(open(os.path.join(ROOT, 'coach', 'version.json'), encoding='utf-8'))['version']

TODAY = datetime.date.today()
MON = TODAY - datetime.timedelta(days=TODAY.weekday())


def make_db():
    clients = [
        {'id': f'a{i}', 'role': 'client', 'full_name': f'Khách {i:02d}', 'coach_id': 'c1', 'status': 'active', 'created_at': (TODAY - datetime.timedelta(days=30)).isoformat()}
        for i in range(1, 11)
    ]
    profiles = [
        {'id': 'c1', 'role': 'coach', 'full_name': 'Dino Coach', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
        *clients,
    ]
    programs = [
        {'id': 'pr_a1', 'client_id': 'a1', 'name': 'Hybrid 6 tuần', 'model': 'linear', 'status': 'published', 'start_date': MON.isoformat()},
    ]
    phases = [
        {'id': 'ph_a1', 'client_id': 'a1', 'program_id': 'pr_a1', 'order_no': 1, 'name': 'GĐ 1 Sức mạnh', 'weeks': 2, 'start_date': MON.isoformat(), 'end_date': (MON + datetime.timedelta(days=13)).isoformat(), 'status': 'published'},
    ]
    sessions = []
    session_blocks = []
    block_items = []
    session_feedback = []
    messages = []
    weekly_checkins = [
        {'id': 'ck_4', 'client_id': 'a4', 'week_start': MON.isoformat(), 'avg_weight_kg': 68.5, 'sleep_score': 4, 'stress_score': 2, 'energy_score': 4, 'sessions_pct': 100, 'eat_pct': 90, 'coach_reply': None, 'created_at': TODAY.isoformat() + 'T08:00:00Z'},
    ]

    # 10 khách x 3 buổi đã tập (tổng 30 buổi): 2 buổi bất thường (a1 đau trước buổi, a2 RPE 9),
    # 1 buổi cũ >7 ngày (a10 buổi 3), các buổi khác bình thường trong 7 ngày.
    for ci in range(1, 11):
        cid = f'a{ci}'
        for si in range(1, 4):
            sid = f's_{ci}_{si}'
            is_older = (ci == 10 and si == 3)
            d = (TODAY - datetime.timedelta(days=10 if is_older else (4 - si))).isoformat()
            srow = {
                'id': sid,
                'client_id': cid,
                'phase_id': 'ph_a1' if (ci == 1 and si <= 2) else None,
                'week_no': 1 if (ci == 1 and si <= 2) else None,
                'day_no': si,
                'title': f'Buổi {si} - {cid}',
                'session_type': 'strength',
                'scheduled_on': d,
                'adhoc': False,
                'mode': 'self',
            }
            sessions.append(srow)
            is_pain = (ci == 1 and si == 1)
            is_rpe = (ci == 2 and si == 2)
            rpe_val = 9 if is_rpe else 7
            readiness = {'level': 'yellow', 'pain': ['Vai']} if is_pain else {'level': 'green', 'pain': []}
            session_feedback.append({
                'id': f'fb_{ci}_{si}',
                'session_id': sid,
                'client_id': cid,
                'completed': True,
                'session_rpe': rpe_val,
                'pain': [],
                'readiness': readiness,
                'coach_reviewed': False,
                'created_at': d + 'T10:00:00Z',
            })

    # Thêm 2 bài tập vào s_1_1 để test Desktop session table editor
    session_blocks.append({'id': 'blk_1', 'client_id': 'a1', 'session_id': 's_1_1', 'order_no': 1, 'block_type': 'straight', 'label': 'A'})
    block_items.append({'id': 'bi_1', 'block_id': 'blk_1', 'client_id': 'a1', 'exercise_id': 'ex_sq', 'order_no': 1, 'sets': 4, 'reps_min': 6, 'reps_max': 8, 'load_kg': 80, 'target_rpe': 8, 'rest_sec': 120, 'progression_rule': {'type': 'none'}})
    block_items.append({'id': 'bi_2', 'block_id': 'blk_1', 'client_id': 'a1', 'exercise_id': 'ex_bp', 'order_no': 2, 'sets': 3, 'reps_min': 8, 'reps_max': 10, 'load_kg': 60, 'target_rpe': 7.5, 'rest_sec': 90, 'progression_rule': {'type': 'none'}})

    # 1 tin nhắn chưa đọc từ Khách 03 gắn buổi s_3_1
    messages.append({
        'id': 'm_3', 'client_id': 'a3', 'author_id': 'a3', 'context_type': 'session',
        'context_id': 's_3_1', 'body': 'Em thấy ổn, hỏi nhẹ nhịp xuống tạ ạ.', 'read_at': None,
        'created_at': TODAY.isoformat() + 'T09:00:00Z',
    })

    return {
        'profiles': profiles,
        'health_intakes': [],
        'exercises': [
            {'id': 'ex_sq', 'name_vi': 'Back Squat', 'category': 'strength', 'tags': [], 'image_urls': []},
            {'id': 'ex_bp', 'name_vi': 'Đẩy ngực đòn', 'category': 'strength', 'tags': [], 'image_urls': []},
        ],
        'programs': programs,
        'phases': phases,
        'sessions': sessions,
        'session_blocks': session_blocks,
        'block_items': block_items,
        'set_logs': [],
        'session_feedback': session_feedback,
        'messages': messages,
        'weekly_checkins': weekly_checkins,
        'alerts': [],
        'ai_messages': [],
        'packages': [],
        'package_uses': [],
        'meal_checks': [],
        'meal_slots': [],
        'measurements': [],
        'achievements': [],
        'program_templates': [],
    }


def seed_page(pg, base, db, desktop=False):
    pg.goto(base + '#/login')
    pg.evaluate("""([d, ver]) => {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem('fakedb', JSON.stringify(d));
      localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'c1' } }));
      localStorage.setItem('dcoach_seen_version', ver);
      localStorage.setItem('dcoach_tour_done_coach_home', '2026-12-12');
      localStorage.setItem('dcoach_tour_done_coach_desktop', '2026-12-12');
      localStorage.setItem('dcoach_tour_done_coach_inbox', '2026-12-12');
      localStorage.setItem('dcoach_install_guide_seen', '1');
      localStorage.setItem('dcoach_backup_last_at', new Date().toISOString());
    }""", [db, VER])
    pg.goto(base + '#/coach')
    pg.wait_for_selector('#dkSelfBody' if desktop else '#selfPinnedCard', timeout=10000)


def run_target(p, name, fake_base, port):
    R = []
    ok = lambda label, cond: R.append(('PASS' if cond else 'FAIL') + f' [{name}] ' + label)
    if name == 'webkit':
        browser = p.webkit.launch()
        mob_ctx = browser.new_context(**{k: v for k, v in p.devices['iPhone 13'].items() if k != 'default_browser_type'})
    else:
        browser = p.chromium.launch()
        mob_ctx = browser.new_context(viewport={'width': 390, 'height': 844})

    desk_ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
    for ctx in (mob_ctx, desk_ctx):
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_base))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

    base = f'http://127.0.0.1:{port}/coach/'
    errs = []

    try:
        # ---------- PART 1: Mobile 390x844 ----------
        pg = mob_ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(f'mob:{e}'))
        pg.add_init_script("try{sessionStorage.setItem('dcoach_intro_shown','1')}catch{}")
        seed_page(pg, base, make_db(), desktop=False)

        # 1) "Tập của tôi" ghim ở đầu & coach bị loại trừ khỏi số liệu khách (chỉ đếm 10 khách)
        pinned = pg.locator('#selfPinnedCard')
        ok('M1: Thẻ Tập của tôi ghim trên Coach Home + badge Bạn', pinned.is_visible() and 'Tập của tôi' in pinned.inner_text() and 'Bạn' in pinned.inner_text())
        main_text = pg.locator('main').inner_text()
        ok('M2: Coach không bị tính vào tổng số khách (10, không phải 11)', '10 đang tập' in main_text and '11 đang tập' not in main_text)

        # Badge Inbox chỉ đếm việc cần xem/bất thường (1 msg + 1 checkin + 2 buổi bất thường = 4, KHÔNG đếm 26 buổi bình thường)
        tab_badge = pg.locator('#tabbar a[href="#/coach/inbox"] .tab-badge').inner_text().strip()
        ok(f'M3: Badge Hộp việc = {tab_badge} (loại trừ 26 buổi bình thường)', tab_badge == '4')

        # 2) Mở hồ sơ "Tập của tôi" -> #/coach/client/c1
        pinned.locator('a').first.click()
        pg.wait_for_selector('#btnEnterSelfMode', timeout=8000)
        cli_html = pg.locator('main').inner_text()
        ok('M4: Hồ sơ Tập của tôi hiện nút Vào tập & ẩn Gói tập/Nhắn tin/Cần chú ý',
           pg.locator('#btnEnterSelfMode').is_visible()
           and 'Gói tập' not in cli_html
           and 'Cần chú ý' not in cli_html)

        # Cuộn ngang tab trên 390px -> tab Hồ sơ phải chạm & hiển thị sạch
        tabs_overflow = pg.evaluate("""() => {
          const w = document.querySelector('#clientTabsWrap .client-tabs');
          return w ? w.scrollWidth > w.clientWidth : true;
        }""")
        pg.locator('[data-client-tab="profile"]').click()
        pg.wait_for_timeout(150)
        ok('M5: Thanh 6 tab cuộn ngang mượt & chọn tab Hồ sơ', pg.locator('[data-client-tab="profile"]').get_attribute('aria-selected') == 'true' and tabs_overflow)

        # Sang tab Tập luyện -> tạo giáo án + thêm buổi + lưu -> Phát hành -> Vào tập (selfMode)
        pg.locator('[data-client-tab="training"]').click()
        pg.wait_for_selector('a[href*="/coach/client/c1/plan"]', timeout=8000)
        pg.locator('a[href*="/coach/client/c1/plan"]').first.click()
        pg.wait_for_selector('#btnPhMore, #np', timeout=8000)
        if pg.locator('#np').count():
            pg.locator('#np input[name="start"]').fill(MON.isoformat())
            pg.locator('#np button.btn--primary').click()
            pg.wait_for_selector('#btnPhMore', timeout=8000)

        # Kiểm tra nút "…" gộp menu phụ & dòng tuần trống 1 hàng
        pg.locator('#btnPhMore').click()
        ok('M6: Plan gom nút phụ vào menu "…"', pg.locator('#phMorePop').is_visible() and pg.locator('#edPh').is_visible())
        pg.locator('#btnPhMore').click()
        ok('M7: Tuần trống hiển thị 1 dòng gọn', pg.locator('.week-empty-row').count() >= 1)

        # Thêm buổi vào Tuần 1 (đúng thứ hôm nay) qua dialog #dss
        pg.locator('.week-empty-row [data-add]').first.click()
        pg.wait_for_selector('#dss[open] #fss', timeout=5000)
        pg.locator('#fss select[name="day"]').select_option(str(TODAY.weekday() + 1))
        pg.locator('#fss input[name="title"]').fill('Buổi tự tập 059')
        pg.locator('#fss button.btn--primary').click()
        pg.wait_for_selector('#addB', timeout=8000)
        pg.locator('#addB').click()
        pg.locator('[data-addi]').first.click()
        pg.wait_for_selector('#dex[open] #exl button', timeout=5000)
        pg.locator('#exl button').first.click()
        pg.wait_for_selector('.session-item-card', timeout=5000)
        # Thêm bài thứ 2 để kiểm tra chỉ 1 bài mở cùng lúc (accordion)
        pg.locator('[data-addi]').first.click()
        pg.wait_for_selector('#dex[open] #exl button', timeout=5000)
        pg.locator('#exl button').nth(1).click()
        pg.wait_for_timeout(150)
        pg.locator('.session-item-toggle').first.click()
        pg.wait_for_selector('.session-item-card.is-open .item-advanced', timeout=5000)
        open_first_ok = pg.locator('.session-item-card.is-open').count() == 1 and pg.locator('.item-advanced').count() == 1
        pg.locator('.session-item-toggle').nth(1).click()
        pg.wait_for_timeout(150)
        open_second_only = pg.locator('.session-item-card.is-open').count() == 1 and pg.locator('.session-item-card').nth(1).evaluate("el => el.classList.contains('is-open')")
        ok('M8: Session mobile accordion mở 1 bài/lần + <details class="item-advanced">', open_first_ok and open_second_only)
        pg.locator('#save').click()
        pg.wait_for_timeout(200)
        pg.locator('#back').click()
        pg.wait_for_selector('#pub', timeout=8000)
        pg.locator('#pub').click()
        pg.wait_for_function("() => document.querySelector('#pub')?.textContent?.includes('Thu hồi')", timeout=6000)

        # Vào client mode từ nút Vào tập ở coach/client/c1
        pg.goto(base + '#/coach/client/c1')
        pg.wait_for_selector('#btnEnterSelfMode', timeout=8000)
        pg.locator('#btnEnterSelfMode').click()
        pg.wait_for_selector('#back', timeout=8000)
        client_self_text = pg.locator('main').inner_text()
        ok('M9: Bấm Vào tập chuyển sang selfMode và thấy buổi tự soạn', pg.evaluate("() => localStorage.getItem('dcoach_self')") == '1' and 'Buổi tự tập 059' in client_self_text)

        # Quay lại chế độ Coach để test Hộp việc
        pg.evaluate("""() => { localStorage.removeItem('dcoach_self'); localStorage.removeItem('dcoach_self_mode'); }""")
        pg.goto(base + '#/coach/inbox')
        pg.wait_for_selector('#inboxFilters', timeout=8000)

        # Kiểm tra 2 nhóm thu gọn Bình thường & Cũ hơn 7 ngày mặc định ĐÓNG
        normal_open = pg.locator('#inboxNormalGroup').get_attribute('open')
        older_open = pg.locator('#inboxOlderGroup').get_attribute('open')
        ok('M10: Inbox nhóm Bình thường & Cũ hơn 7 ngày thu gọn mặc định', normal_open is None and older_open is None)

        # Nhóm Khách 04/05 trong Bình thường gom nhiều buổi thành 1 dòng + "RPE TB 7"
        pg.locator('#inboxNormalGroup > summary').click()
        norm_txt = pg.locator('#inboxNormalGroup').inner_text()
        ok('M11: Inbox gom nhiều buổi theo khách (3 buổi chưa xem · RPE TB 7)', '3 buổi chưa xem · RPE TB 7' in norm_txt)

        # Lọc nhanh theo Check-in -> lưu dcoach_inbox_filter
        pg.locator('[data-inbox-filter="checkin"]').click()
        pg.wait_for_timeout(200)
        saved_f = pg.evaluate("() => localStorage.getItem('dcoach_inbox_filter')")
        ok('M12: Filter nhanh Check-in lưu dcoach_inbox_filter & chỉ hiện Check-in', saved_f == 'checkin' and pg.locator('#inboxNormalGroup').count() == 0 and 'Check-in chờ trả lời' in pg.locator('main').inner_text())

        # Trả về Tất cả & bấm "Đã xem tất cả" cho nhóm Bình thường -> xác nhận modal -> biến mất khỏi Bình thường
        pg.locator('[data-inbox-filter="all"]').click()
        pg.wait_for_selector('#btnMarkAllNormal', timeout=5000)
        pg.locator('#btnMarkAllNormal').click()
        pg.wait_for_selector('#confirmModal #dlgConfirm', timeout=5000)
        pg.locator('#confirmModal #dlgConfirm').click()
        pg.wait_for_timeout(300)
        ok('M13: Đã xem tất cả nhóm Bình thường qua confirmModal -> cập nhật coach_reviewed & xóa nhóm', pg.locator('#inboxNormalGroup').count() == 0)

        # ---------- PART 2: Desktop 1440x900 ----------
        dpg = desk_ctx.new_page()
        dpg.on('pageerror', lambda e: errs.append(f'desk:{e}'))
        dpg.add_init_script("try{sessionStorage.setItem('dcoach_intro_shown','1')}catch{}")
        seed_page(dpg, base, make_db(), desktop=True)

        dk_head = dpg.locator('.dk-head').inner_text()
        dk_all_count = dpg.locator('.dk-view[data-dk-view="all"] .dk-count').inner_text().strip()
        ok('D1: Desktop Home ghim Tập của tôi ở #dkSelfBody & giữ tổng khách = 10', dpg.locator('#dkSelfBody #self').count() == 1 and '10 đang tập' in dk_head and dk_all_count == '10')

        dpg.goto(base + '#/coach/client/a1/plan')
        dpg.wait_for_selector('.plan-week-grid', timeout=8000)
        cols = dpg.evaluate("""() => {
          const el = document.querySelector('.plan-week-grid');
          return el ? getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
        }""")
        ok(f'D2: Desktop Plan hiện lưới 7 cột T2-CN (computed cols={cols})', cols == 7)

        dpg.goto(base + '#/coach/session/s_1_1')
        dpg.wait_for_selector('.ses-tbl', timeout=8000)
        ok('D3: Desktop Session hiện bảng 1 dòng/bài (.ses-tbl)', dpg.locator('.ses-tbl tbody tr').count() >= 2)
        dpg.locator('.ses-tbl input[data-ik="sets"]').first.fill('5')
        dpg.locator('#save').click()
        dpg.wait_for_timeout(200)
        sets_saved = dpg.evaluate("() => JSON.parse(localStorage.getItem('fakedb')).block_items.find(b => b.id === 'bi_1')?.sets")
        ok('D4: Sửa trực tiếp bảng desktop & Lưu buổi cập nhật sets = 5', sets_saved == 5)

        dpg.goto(base + '#/coach/inbox')
        dpg.wait_for_selector('#deskInboxAside [data-dki-filter]', timeout=8000)
        dk_norm_open = dpg.locator('#dkiNormalWrap').get_attribute('open')
        dk_older_open = dpg.locator('#dkiOlderWrap').get_attribute('open')
        ok('D5: Desktop Inbox hiện chip lọc + thu gọn Bình thường / >7 ngày',
           dpg.locator('#deskInboxAside [data-dki-filter]').count() >= 5 and dk_norm_open is None and dk_older_open is None)

        ok('Zero uncaught pageerror', not errs)
    finally:
        mob_ctx.close()
        desk_ctx.close()
        browser.close()
    if errs:
        print(f'[{name}] ERRORS:', errs)
    return R


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--browser', default='all', choices=['chromium', 'webkit', 'all'])
    args = ap.parse_args()
    targets = ['chromium', 'webkit'] if args.browser == 'all' else [args.browser]

    port = 4159
    srv = subprocess.Popen(
        [sys.executable, '-m', 'http.server', str(port), '--directory', ROOT],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    time.sleep(1.2)
    fake_base = open(FAKE, encoding='utf-8').read()
    all_res = []
    try:
        with sync_playwright() as p:
            for b in targets:
                all_res.extend(run_target(p, b, fake_base, port))
    finally:
        srv.terminate()

    for line in all_res:
        print(line)
    fails = [x for x in all_res if x.startswith('FAIL')]
    print(f'TONG: {len(all_res) - len(fails)}/{len(all_res)} PASS')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
