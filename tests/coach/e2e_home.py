# DINO-044 — E2E Trang chủ khách gọn 6 khối (Chromium & WebKit)
# Chạy: py tests/coach/e2e_home.py [--browser chromium|webkit|all]
import datetime
import json
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

T = datetime.date(2026, 12, 10)  # cố định ngày thường trong tuần (Thứ Năm) để không dính check-in cuối tuần
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())


def base_profiles():
    return {
        'profiles': [
            {'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
            {'id': 'a1', 'role': 'client', 'full_name': 'Nguyễn Phương Thảo', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-11-01'},
        ],
        'health_intakes': [{'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-20', 'parq': {}, 'lifestyle': {}, 'diet': {}}],
    }


def make_many_done_db():
    db = base_profiles()
    db.update({
        'exercises': [
            {'id': 'sq', 'name_vi': 'Squat', 'name_en': 'Back Squat', 'category': 'strength', 'tags': [], 'image_urls': []},
            {'id': 'rn', 'name_vi': 'Chạy nhẹ', 'name_en': 'Easy Run', 'category': 'run', 'tags': [], 'image_urls': []},
        ],
        'programs': [{'id': 'pr1', 'client_id': 'a1', 'name': 'Hybrid', 'model': 'linear', 'status': 'published', 'start_date': MON.isoformat()}],
        'phases': [{'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'Nền tảng', 'weeks': 4, 'start_date': MON.isoformat(), 'end_date': D(3), 'status': 'published'}],
        'sessions': [
            {'id': 's_today', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': T.weekday() + 1, 'scheduled_on': D(0), 'title': 'Buổi hôm nay', 'session_type': 'strength', 'adhoc': False},
            {'id': 's_next', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': ((T.weekday() + 2) % 7) + 1, 'scheduled_on': D(2), 'title': 'Buổi kế tiếp', 'session_type': 'strength', 'adhoc': False},
            {'id': 'adh1', 'client_id': 'a1', 'phase_id': None, 'scheduled_on': D(0), 'title': 'Chạy sáng 5 km', 'session_type': 'run', 'adhoc': True},
            {'id': 'adh2', 'client_id': 'a1', 'phase_id': None, 'scheduled_on': D(0), 'title': 'Mobility tối', 'session_type': 'corrective', 'adhoc': True},
        ],
        'session_blocks': [{'id': 'b1', 'client_id': 'a1', 'session_id': 's_next', 'order_no': 1, 'block_type': 'straight'}],
        'block_items': [{'id': 'i1', 'client_id': 'a1', 'block_id': 'b1', 'exercise_id': 'sq', 'order_no': 1, 'sets': 4, 'reps_min': 6, 'reps_max': 8}],
        'session_feedback': [
            {'id': 'f1', 'client_id': 'a1', 'session_id': 's_today', 'completed': True, 'duration_min': 50},
            {'id': 'f2', 'client_id': 'a1', 'session_id': 'adh1', 'completed': True, 'duration_min': 32},
            {'id': 'f3', 'client_id': 'a1', 'session_id': 'adh2', 'completed': True, 'duration_min': 18},
        ],
        'measurements': [
            {'id': 'm1', 'client_id': 'a1', 'measured_on': D(-8), 'weight_kg': 61.8},
            {'id': 'm2', 'client_id': 'a1', 'measured_on': D(-1), 'weight_kg': 61.4},
        ],
        'meal_slots': [{'id': 'ms1', 'client_id': 'a1', 'name': 'Sáng', 'order_no': 1, 'kcal_pct': 40}],
        'meal_checks': [{'id': 'mc1', 'client_id': 'a1', 'check_date': D(0), 'slot_id': 'ms1', 'level': 'on'}],
        'nutrition_targets': [{'id': 'nt1', 'client_id': 'a1', 'kcal': 2100, 'status': 'approved', 'valid_from': D(-5)}],
        'weekly_checkins': [
            {'id': 'ci_prev', 'client_id': 'a1', 'week_start': (MON - datetime.timedelta(days=7)).isoformat(), 'avg_weight_kg': 61.8, 'coach_reply': 'Giữ nhịp rất tốt!', 'replied_at': D(-1) + 'T09:00:00Z'},
        ],
        'messages': [
            {'id': 'mg1', 'client_id': 'a1', 'context_type': 'session', 'context_id': 's_next', 'author_id': 'c1', 'body': 'Khởi động kỹ nhé!', 'created_at': D(0) + 'T08:00:00Z'},
        ],
        'packages': [
            {'id': 'pk1', 'client_id': 'a1', 'name': 'Gói Hybrid', 'total_sessions': 24, 'start_date': D(-20), 'end_date': D(5)},
        ],
        'ai_settings': [{'client_id': 'a1', 'enabled': False, 'daily_limit': 10}],
    })
    return db


def make_pending_db():
    db = make_many_done_db()
    db['session_feedback'] = []
    # 1 buổi lịch chưa tập + 1 buổi tự do chưa tập -> hero là buổi lịch, buổi tự do hiển thị 1 dòng phụ
    db['sessions'] = [s for s in db['sessions'] if s['id'] != 'adh2']
    db['session_blocks'].append({'id': 'b0', 'client_id': 'a1', 'session_id': 's_today', 'order_no': 1, 'block_type': 'straight'})
    db['block_items'].append({'id': 'i0', 'client_id': 'a1', 'block_id': 'b0', 'exercise_id': 'sq', 'order_no': 1, 'sets': 3, 'reps_min': 8, 'reps_max': 10})
    return db


def run_target(p, name, fake_base, port):
    R = []
    ok = lambda label, cond: R.append(('PASS' if cond else 'FAIL') + f' [{name}] ' + label)
    if name == 'webkit':
        browser = p.webkit.launch()
        dev_opts = {k: v for k, v in p.devices['iPhone 13'].items() if k != 'default_browser_type'}
        ctx = browser.new_context(**dev_opts)
    else:
        browser = p.chromium.launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})

    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_base))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

    base = f'http://127.0.0.1:{port}/coach/'
    errs = []
    rec_err = lambda pfx, e: None if ('version.json' in str(e) and 'access control' in str(e).lower()) else errs.append((pfx + str(e)) if pfx else str(e))
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: rec_err('', e))
    pg.add_init_script("""(() => {
      const Fixed = Date.parse('2026-12-10T09:00:00Z');
      const Orig = window.Date;
      class MockDate extends Orig { constructor(...a){ if(!a.length) super(Fixed); else super(...a); } static now(){ return Fixed; } }
      MockDate.UTC = Orig.UTC; MockDate.parse = Orig.parse; window.Date = MockDate;
    })();""")
    pg.emulate_media(reduced_motion='reduce')

    try:
        # 1. Đã xong 1 buổi lịch + 2 buổi tự do -> 1 dải gọn "đã xong 3 buổi", mở rộng đủ 3 link phiếu tập, hero = Buổi kế tiếp, số thẻ <= 7
        pg.goto(base + '#/login')
        pg.evaluate("""d => {
          localStorage.clear(); sessionStorage.clear();
          localStorage.setItem('fakedb', JSON.stringify(d));
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } }));
          localStorage.setItem('dcoach_seen_version', 'v95');
          localStorage.setItem('dcoach_onboarded_v1', '1');
          localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-10');
          sessionStorage.setItem('dcoach_intro_shown', '1');
          sessionStorage.setItem('dcoach_ach_checked_at', String(Date.now()));
        }""", make_many_done_db())
        pg.goto(base + '#/client')
        pg.wait_for_selector('#todayDoneStrip', timeout=5000)

        strip_txt = pg.locator('#todayDoneToggle').text_content()
        hero_txt = pg.locator('#heroCard').text_content()
        top_cards = pg.evaluate("() => document.querySelectorAll('main > .card').length")
        has_todos = pg.locator('#todoCard .todo-row').count() >= 4
        has_old_pkg = pg.locator('#pkgcard').count() == 0
        ok('1a 3 buổi xong gộp thành 1 dải "Hôm nay: đã xong 3 buổi" & Hero = Buổi kế tiếp',
           'Hôm nay: đã xong 3 buổi' in strip_txt and 'Buổi kế tiếp' in hero_txt and 'Xem trước buổi tập' in hero_txt)
        ok('1b Khối Việc cần bạn gom đủ việc, không còn #pkgcard riêng & tổng main > .card <= 7',
           has_todos and has_old_pkg and top_cards <= 7)

        pg.click('#todayDoneToggle')
        pg.wait_for_selector('#todayDoneList:not([hidden])', timeout=3000)
        done_links = pg.locator('#todayDoneList .today-strip__link').count()
        ok('1c Bấm dải Hôm nay mở danh sách 3 buổi đã xong kèm link Xem lại phiếu tập',
           done_links == 3 and 'Chạy sáng 5 km' in pg.locator('#todayDoneList').text_content())

        # Đóng mẹo cài app -> ẩn ngay và lưu dcoach_install_tip_dismissed
        pg.click('#btnDismissInstallTip')
        pg.wait_for_function("() => !document.getElementById('installTipCard')", timeout=3000)
        tip_flag = pg.evaluate("localStorage.getItem('dcoach_install_tip_dismissed')")
        pg.reload(wait_until='domcontentloaded')
        pg.wait_for_selector('#heroCard', timeout=5000)
        ok('2 Đóng mẹo cài app lưu dcoach_install_tip_dismissed và reload không hiện lại',
           tip_flag == '1' and pg.locator('#installTipCard').count() == 0)

        # Kiểm tra thông tin gói vẫn có ở Hồ sơ & Tổng kết tuần có lối vào ở Tiến độ
        pg.goto(base + '#/client/profile')
        pg.wait_for_selector('#profilePkgCard', timeout=5000)
        pkg_prof = pg.locator('#profilePkgCard').text_content()
        pg.goto(base + '#/client/body')
        pg.wait_for_selector('#btnBodyWrapped', timeout=5000)
        ok('3 Hồ sơ giữ đầy đủ thông tin gói & Tiến độ có nút Tổng kết tuần',
           'Gói Hybrid' in pkg_prof and 'Tổng kết tuần' in pg.locator('#btnBodyWrapped').text_content())

        # 2. Khách còn buổi lịch hôm nay + 1 buổi tự do chưa tập -> Hero "Bắt đầu tập" + 1 dòng phụ buổi tự do
        pg.evaluate("""d => {
          localStorage.setItem('fakedb', JSON.stringify(d));
        }""", make_pending_db())
        pg.goto(base + '#/client')
        pg.wait_for_selector('#heroCard', timeout=5000)
        pend_txt = pg.locator('#heroCard').text_content()
        ok('4 Khách chưa tập -> Hero Bắt đầu tập + 1 dòng "Còn 1 buổi tự do chưa tập"',
           'Buổi hôm nay' in pend_txt and 'Bắt đầu tập' in pend_txt and 'Còn 1 buổi tự do chưa tập' in pend_txt and pg.locator('#todayDoneStrip').count() == 0)

        # 3. Khách mới tinh (trống hết) -> Hero empty gọn 48px, không dải Hôm nay, không Todo, AI + Công cụ 2 ô
        pg.evaluate("""d => {
          localStorage.setItem('fakedb', JSON.stringify(d));
        }""", base_profiles())
        pg.reload(wait_until='domcontentloaded')
        pg.wait_for_selector('#heroCard.hero-empty-compact', timeout=5000)
        empty_cards = pg.evaluate("() => document.querySelectorAll('main > .card').length")
        ok('5 Khách mới tinh -> empty state gọn + 2 ô AI/Công cụ + <= 7 thẻ',
           'Coach đang soạn giáo án' in pg.locator('#heroCard').text_content()
           and pg.locator('#todayDoneStrip').count() == 0
           and pg.locator('#todoCard').count() == 0
           and pg.locator('#homeQuickRow .home-quick-tile').count() == 2
           and empty_cards <= 7)

        # 4. Standalone display -> ẩn mẹo cài app ngay dù chưa từng đóng
        ctx_st = browser.new_context(**(
            {k: v for k, v in p.devices['iPhone 13'].items() if k != 'default_browser_type'}
            if name == 'webkit' else {'viewport': {'width': 390, 'height': 844}}
        ))
        ctx_st.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_base))
        ctx_st.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg_st = ctx_st.new_page()
        pg_st.on('pageerror', lambda e: rec_err('standalone: ', e))
        pg_st.add_init_script("""
          try { Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true }); } catch {}
        """)
        pg_st.goto(base + '#/login')
        pg_st.evaluate("""d => {
          document.getElementById('introSplash')?.remove();
          localStorage.clear(); sessionStorage.clear();
          localStorage.setItem('fakedb', JSON.stringify(d));
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } }));
          localStorage.setItem('dcoach_seen_version', 'v95');
          localStorage.setItem('dcoach_onboarded_v1', '1');
          localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-10');
          sessionStorage.setItem('dcoach_intro_shown', '1');
        }""", base_profiles())
        pg_st.goto(base + '#/client')
        pg_st.wait_for_selector('#heroCard', timeout=5000)
        ok('6 Khi mở app standalone -> ẩn hẳn mẹo cài app', pg_st.locator('#installTipCard').count() == 0)
        ctx_st.close()

        # 5. Wrapped chỉ hiện khi !wrappedSeen -> xem xong reload không còn trên Trang chủ
        ctx_w = browser.new_context(**(
            {k: v for k, v in p.devices['iPhone 13'].items() if k != 'default_browser_type'}
            if name == 'webkit' else {'viewport': {'width': 390, 'height': 844}}
        ))
        ctx_w.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_base))
        ctx_w.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg_w = ctx_w.new_page()
        pg_w.on('pageerror', lambda e: rec_err('wrapped: ', e))
        pg_w.add_init_script("""(() => {
          const Fixed = Date.parse('2026-12-06T12:00:00Z');
          const Orig = window.Date;
          class MockDate extends Orig { constructor(...a){ if(!a.length) super(Fixed); else super(...a); } static now(){ return Fixed; } }
          MockDate.UTC = Orig.UTC; MockDate.parse = Orig.parse; window.Date = MockDate;
        })();""")
        w_db = base_profiles()
        w_db['programs'] = [{'id': 'pr1', 'client_id': 'a1', 'name': 'H', 'model': 'linear', 'status': 'published', 'start_date': '2026-11-30'}]
        w_db['phases'] = [{'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'G1', 'weeks': 2, 'start_date': '2026-11-30', 'end_date': '2026-12-07', 'status': 'published'}]
        w_db['sessions'] = [{'id': 'sw1', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': 2, 'scheduled_on': '2026-12-01', 'title': 'Squat', 'session_type': 'strength'}]
        w_db['session_feedback'] = [{'id': 'fbw1', 'client_id': 'a1', 'session_id': 'sw1', 'completed': True}]
        w_db['weekly_checkins'] = [{'id': 'ciw1', 'client_id': 'a1', 'week_start': '2026-11-23', 'avg_weight_kg': 61.5, 'coach_reply': 'Tốt!', 'replied_at': '2026-12-05T10:00:00Z'}]
        w_db['messages'] = [{'id': 'mw1', 'client_id': 'a1', 'context_type': 'session', 'context_id': 'sw1', 'author_id': 'c1', 'body': 'Nhớ giãn cơ', 'created_at': '2026-12-06T08:00:00Z'}]
        w_db['packages'] = [{'id': 'pkw1', 'client_id': 'a1', 'name': 'Gói Test', 'total_sessions': 20, 'start_date': '2026-11-15', 'end_date': '2026-12-10'}]
        pg_w.goto(base + '#/login')
        pg_w.evaluate("""d => {
          document.getElementById('introSplash')?.remove();
          localStorage.clear(); sessionStorage.clear();
          localStorage.setItem('fakedb', JSON.stringify(d));
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } }));
          localStorage.setItem('dcoach_seen_version', 'v95');
          localStorage.setItem('dcoach_onboarded_v1', '1');
          localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-06');
          sessionStorage.setItem('dcoach_intro_shown', '1');
          sessionStorage.setItem('dcoach_ach_checked_at', String(Date.now()));
        }""", w_db)
        pg_w.goto(base + '#/client')
        pg_w.wait_for_selector('#wrappedCard', timeout=5000)
        unseen_has_badge = 'Mới' in pg_w.locator('#wrappedCard').text_content()
        todos_all_5 = pg_w.locator('#todoCard .todo-row').count() == 5
        pg_w.click('#btnOpenWrapped')
        pg_w.wait_for_selector('#wrappedOverlay', timeout=4000)
        pg_w.click('#btnWrappedClose')
        pg_w.reload(wait_until='domcontentloaded')
        pg_w.wait_for_selector('#heroCard', timeout=5000)
        ok('7 Wrapped chỉ hiện khi !wrappedSeen (xem xong reload ẩn đi) & đủ 5 việc Chủ nhật',
           unseen_has_badge and todos_all_5 and pg_w.locator('#wrappedCard').count() == 0)
        ctx_w.close()

        ok('8 Không có lỗi JS phát sinh', len(errs) == 0)
        if errs:
            print('JS ERRORS:', errs)
    finally:
        ctx.close()
        browser.close()
    return R


def main():
    mode = 'all'
    if '--browser' in sys.argv:
        mode = sys.argv[sys.argv.index('--browser') + 1].lower()
    targets = ['chromium', 'webkit'] if mode == 'all' else [mode]

    port = 8794
    srv = subprocess.Popen(
        [sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '-d', ROOT],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(1)
    fake_base = open(FAKE, encoding='utf-8').read()
    results = []
    try:
        with sync_playwright() as p:
            for t in targets:
                results.extend(run_target(p, t, fake_base, port))
    finally:
        srv.terminate()

    for line in results:
        print(line)
    fails = sum(1 for r in results if r.startswith('FAIL'))
    print(f'\nTONG: {len(results) - fails}/{len(results)} PASS')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
