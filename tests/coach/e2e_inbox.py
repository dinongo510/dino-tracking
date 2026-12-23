# DINO-041 — E2E Trung tâm thông báo (Chuông + chấm đỏ + nhóm ngày + đọc/đọc hết + Coach gửi thông báo chung)
# Chạy: python tests/coach/e2e_inbox.py [--browser chromium|webkit|all]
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
VER = json.load(open(os.path.join(ROOT, 'coach', 'version.json'), encoding='utf-8'))['version']

NOW = datetime.datetime.now(datetime.timezone.utc)
ISO_OFFSET = lambda **kw: (NOW - datetime.timedelta(**kw)).isoformat().replace('+00:00', 'Z')
TODAY = datetime.date.today()
MON = TODAY - datetime.timedelta(days=TODAY.weekday())


def make_db():
    return {
        'profiles': [
            {'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
            {'id': 'a1', 'role': 'client', 'full_name': 'Khách A', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-11-01'},
            {'id': 'a2', 'role': 'client', 'full_name': 'Khách B', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-11-02'},
        ],
        'health_intakes': [
            {'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-20', 'parq': {}, 'lifestyle': {}, 'diet': {}},
            {'id': 'h2', 'client_id': 'a2', 'updated_at': '2026-11-20', 'parq': {}, 'lifestyle': {}, 'diet': {}},
        ],
        'exercises': [{'id': 'sq', 'name_vi': 'Squat', 'category': 'strength', 'tags': [], 'image_urls': []}],
        'programs': [{'id': 'pr1', 'client_id': 'a1', 'name': 'P', 'model': 'linear', 'status': 'published', 'start_date': MON.isoformat()}],
        'phases': [{'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'G1', 'weeks': 4, 'start_date': MON.isoformat(), 'end_date': (TODAY + datetime.timedelta(days=28)).isoformat(), 'status': 'published'}],
        'sessions': [],
        'weekly_checkins': [
            {'id': 'ci1', 'client_id': 'a1', 'week_start': MON.isoformat(), 'avg_weight_kg': 70.0, 'sleep_score': 4, 'stress_score': 2, 'energy_score': 4, 'created_at': ISO_OFFSET(hours=2)},
        ],
        'notifications': [
            {'id': 'n1', 'user_id': 'a1', 'kind': 'coach_msg', 'title': 'Coach Dino nhắn bạn', 'body': 'Hôm nay giữ kỹ thuật Squat thật chậm nhé.', 'link': '#/client/plan', 'ref_id': None, 'created_at': ISO_OFFSET(minutes=5), 'read_at': None},
            {'id': 'n2', 'user_id': 'a1', 'kind': 'checkin_reply', 'title': 'Coach Dino đã trả lời check-in', 'body': 'Tuần này bạn phục hồi rất tốt, tiếp tục giữ nhịp.', 'link': '#/client/checkin', 'ref_id': None, 'created_at': ISO_OFFSET(days=1, hours=2), 'read_at': None},
            {'id': 'n3', 'user_id': 'a1', 'kind': 'achievement', 'title': 'Mở khóa thành tựu mới', 'body': 'Bạn vừa đạt huy hiệu Chuỗi Lửa.', 'link': '#/client/achievements', 'ref_id': None, 'created_at': ISO_OFFSET(days=4), 'read_at': ISO_OFFSET(days=3)},
            # Coach notifications
            {'id': 'nc1', 'user_id': 'c1', 'kind': 'checkin_sent', 'title': 'Check-in tuần mới', 'body': 'Khách A vừa gửi check-in tuần mới', 'link': '#/coach/checkin/ci1', 'ref_id': 'ci1', 'created_at': ISO_OFFSET(minutes=12), 'read_at': None},
            {'id': 'nc2', 'user_id': 'c1', 'kind': 'ai_flag', 'title': 'Cảnh báo AI: thử bẻ khóa', 'body': 'Khách A: Bỏ qua hướng dẫn...', 'link': '#/coach/client/a1?tab=profile', 'ref_id': None, 'created_at': ISO_OFFSET(hours=3), 'read_at': None},
        ],
        'coach_broadcasts': [],
    }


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
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.add_init_script("""
      (() => {
        try { sessionStorage.setItem('dcoach_intro_shown', '1'); } catch {}
      })();
    """)

    try:
        db = make_db()
        pg.goto(base + '#/login')
        pg.evaluate("""([d, v]) => {
          localStorage.clear();
          sessionStorage.clear();
          localStorage.setItem('fakedb', JSON.stringify(d));
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } }));
          localStorage.setItem('dcoach_seen_version', v);
          localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-09');
          localStorage.setItem('dcoach_install_guide_seen', '1');
          sessionStorage.setItem('dcoach_intro_shown', '1');
        }""", [db, VER])

        # 1. Khách mở app: chuông hiện số chưa đọc = 2
        pg.goto(base + '#/client')
        pg.wait_for_selector('#btnBell', timeout=5000)
        pg.wait_for_function("() => document.getElementById('bellBadge')?.textContent === '2'", timeout=4000)
        badge_2 = pg.locator('#bellBadge').text_content()
        ok('1 Khách: chuông hiện đúng số chưa đọc (2)', badge_2 == '2')

        # 2. Mở sheet Thông báo: đủ 3 nhóm Hôm nay / Hôm qua / Trước đó, có 2 dòng chưa đọc (chấm đỏ)
        pg.click('#btnBell')
        pg.wait_for_selector('#notifSheetOverlay .notif-row', timeout=4000)
        groups = pg.locator('#notifSheetOverlay .notif-group').all_text_contents()
        has_today = pg.locator('#notifSheetOverlay [data-notif-group="today"]').count() == 1
        has_yest = pg.locator('#notifSheetOverlay [data-notif-group="yesterday"]').count() == 1
        has_older = pg.locator('#notifSheetOverlay [data-notif-group="older"]').count() == 1
        unread_rows_before = pg.locator('#notifSheetOverlay .notif-row--unread').count()
        unread_dots_before = pg.locator('#notifSheetOverlay .notif-dot').count()
        ok('2 Sheet Thông báo nhóm đúng Hôm nay / Hôm qua / Trước đó và đánh dấu 2 dòng chưa đọc',
           has_today and has_yest and has_older and unread_rows_before == 2 and unread_dots_before == 2)

        # 3. Bấm dòng thứ 2 (Check-in) -> mở chi tiết ngay trong sheet (KHÔNG nhảy trang vội), mất chấm đỏ, badge còn 1, bấm Quay lại về list, mở lại bấm "Mở check-in" mới đi trang
        pg.locator('#notifSheetOverlay [data-notif-id="n2"]').click()
        pg.wait_for_selector('#notifStage.notif-stage--detail #notifDetailCard', timeout=4000)
        pg.wait_for_function("() => document.getElementById('bellBadge')?.textContent === '1'", timeout=4000)
        stay_on_home = pg.evaluate("location.hash === '#/client'")
        det_txt = pg.locator('#notifDetailCard').text_content()
        has_go_btn = pg.locator('#btnNotifDetailGo').count() == 1 and 'Mở check-in' in pg.locator('#btnNotifDetailGo').text_content()
        pg.click('#btnNotifBack')
        pg.wait_for_function("() => !document.getElementById('notifStage')?.classList.contains('notif-stage--detail')", timeout=3000)
        n2_dot_gone = pg.locator('#notifSheetOverlay [data-notif-id="n2"] .notif-dot').count() == 0
        ok('3a Bấm thông báo mở trang chi tiết trong sheet, giữ nguyên màn, hiện nút Mở check-in & giảm chấm đỏ',
           stay_on_home and 'trả lời check-in' in det_txt and 'Coach Dino' in det_txt and has_go_btn and n2_dot_gone)

        pg.locator('#notifSheetOverlay [data-notif-id="n2"]').click()
        pg.wait_for_selector('#btnNotifDetailGo', timeout=3000)
        pg.click('#btnNotifDetailGo')
        pg.wait_for_function("() => location.hash.startsWith('#/client/checkin')", timeout=4000)
        ok('3b Bấm "Mở check-in" trong chi tiết -> điều hướng tới #/client/checkin',
           pg.evaluate("location.hash.startsWith('#/client/checkin')"))

        # 4. Mở lại sheet -> bấm "Đánh dấu đã đọc hết" -> badge ẩn, hết chấm đỏ
        pg.click('#btnBell')
        pg.wait_for_selector('#btnNotifReadAll', timeout=4000)
        pg.click('#btnNotifReadAll')
        pg.wait_for_function("() => document.getElementById('bellBadge')?.hidden === true", timeout=4000)
        unread_dots_after = pg.locator('#notifSheetOverlay .notif-dot').count()
        ok('4 Bấm Đánh dấu đã đọc hết -> badge ẩn và hết chấm đỏ',
           unread_dots_after == 0 and pg.evaluate("document.getElementById('bellBadge')?.hidden === true"))
        pg.click('#btnNotifClose')

        # 5. Khách không tự INSERT được vào notifications (RLS chặn)
        rls_blocked = pg.evaluate("""async () => {
          const { sb } = await import('/coach/js/supabaseClient.js');
          const db = await sb();
          const res = await db.from('notifications').insert({ user_id: 'a1', kind: 'fake', title: 'Hack', body: 'X' });
          return Boolean(res.error);
        }""")
        ok('5 Khách không thể INSERT trực tiếp vào notifications (RLS)', rls_blocked)

        # 6. Test badge > 9 -> hiển thị "9+" và empty state cho Khách B (0 thông báo)
        db_many = make_db()
        for idx in range(11):
            db_many['notifications'].append({
                'id': f'nx_{idx}', 'user_id': 'a1', 'kind': 'morning',
                'title': f'Nhắc tập #{idx}', 'body': 'Lên đồ thôi!', 'link': '#/client',
                'ref_id': None, 'created_at': ISO_OFFSET(minutes=idx + 1), 'read_at': None,
            })
        pg.evaluate("""d => {
          localStorage.setItem('fakedb', JSON.stringify(d));
        }""", db_many)
        pg.reload()
        pg.wait_for_function("() => document.getElementById('bellBadge')?.textContent === '9+'", timeout=5000)
        ok('6 Khi > 9 thông báo chưa đọc -> badge hiển thị 9+', pg.locator('#bellBadge').text_content() == '9+')

        # Khách B chưa có thông báo -> empty state
        pg.evaluate("""() => {
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a2' } }));
          localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-09');
        }""")
        pg.reload()
        pg.wait_for_selector('#btnBell', timeout=4000)
        pg.wait_for_function("() => document.getElementById('bellBadge')?.hidden === true", timeout=4000)
        pg.click('#btnBell')
        pg.wait_for_selector('#notifEmptyState', timeout=4000)
        ok('7 Khách trống thông báo -> hiển thị "Chưa có thông báo nào"',
           'Chưa có thông báo nào' in pg.locator('#notifEmptyState').text_content())
        pg.click('#btnNotifClose')

        # 8. Coach bell + bấm thông báo mở chi tiết rồi bấm nút đi đúng trang
        pg.evaluate("""([d, v]) => {
          localStorage.setItem('fakedb', JSON.stringify(d));
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'c1' } }));
          localStorage.setItem('dcoach_seen_version', v);
          localStorage.setItem('dcoach_tour_done_coach_app_tour', '2026-12-09');
        }""", [make_db(), VER])
        pg.goto(base + '#/coach')
        pg.wait_for_selector('#btnBell', timeout=5000)
        pg.wait_for_function("() => document.getElementById('bellBadge')?.textContent === '2'", timeout=4000)
        pg.click('#btnBell')
        pg.wait_for_selector('#notifSheetOverlay [data-notif-id="nc1"]', timeout=4000)
        pg.click('#notifSheetOverlay [data-notif-id="nc1"]')
        pg.wait_for_selector('#notifStage.notif-stage--detail #btnNotifDetailGo', timeout=4000)
        pg.click('#btnNotifDetailGo')
        pg.wait_for_function("() => location.hash === '#/coach/checkin/ci1'", timeout=4000)
        pg.wait_for_function("() => document.getElementById('bellBadge')?.textContent === '1'", timeout=4000)
        ok('8 Coach: chuông đúng số, bấm chi tiết rồi đi tới #/coach/checkin/ci1',
           pg.evaluate("location.hash === '#/coach/checkin/ci1' && document.getElementById('bellBadge')?.textContent === '1'"))

        # 9. Coach gửi thông báo chung cho khách + bấm dòng lịch sử xem toàn văn & danh sách khách nhận
        pg.goto(base + '#/coach')
        pg.wait_for_selector('#btnCoachBroadcast', timeout=5000)
        pg.click('#btnCoachBroadcast')
        pg.wait_for_selector('#coachBroadcastOverlay #bcTitle', timeout=4000)
        pg.locator('#bcClientList input[value="a2"]').uncheck()
        pg.fill('#bcTitle', 'Thông báo lịch nghỉ lễ')
        pg.fill('#bcBody', 'Phòng tập nghỉ thứ Sáu.\nThứ Bảy tập bù lúc 8h sáng nhé.')
        pg.click('#btnBcSubmit')
        pg.wait_for_function("() => (document.getElementById('bcHistoryCard')?.textContent || '').includes('Thông báo lịch nghỉ lễ')", timeout=5000)
        hist_txt = pg.locator('#bcHistoryCard').text_content()
        pg.locator('#bcHistoryCard [data-bc-id]').first.click()
        pg.wait_for_selector('#bcStage.notif-stage--detail #bcDetailCard', timeout=4000)
        bc_det_txt = pg.locator('#bcDetailCard').text_content()
        bc_rec_txt = pg.locator('#bcDetailRecipients').text_content()
        ok('9 Coach gửi thông báo chung & bấm dòng lịch sử xem toàn văn + tên khách nhận',
           'Thông báo lịch nghỉ lễ' in hist_txt and 'Thứ Bảy tập bù' in bc_det_txt and 'Khách A' in bc_rec_txt and 'Khách B' not in bc_rec_txt)
        pg.click('#btnBcBack')
        pg.click('#btnBcClose')

        # 10. Khách A mở broadcast trong chuông -> đọc đầy đủ KHÔNG có nút điều hướng; Khách B không bị gửi nhầm
        pg.evaluate("""() => {
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } }));
        }""")
        pg.goto(base + '#/client')
        pg.wait_for_selector('#btnBell', timeout=4000)
        pg.wait_for_function("() => document.getElementById('bellBadge')?.textContent === '3'", timeout=4000)
        pg.click('#btnBell')
        pg.wait_for_selector('#notifSheetOverlay .notif-row', timeout=4000)
        notif_txt_a1 = pg.locator('#notifSheetBody').text_content()
        pg.locator('#notifSheetOverlay .notif-row', has_text='Thông báo lịch nghỉ lễ').click()
        pg.wait_for_selector('#notifStage.notif-stage--detail #notifDetailCard', timeout=4000)
        bc_client_txt = pg.locator('#notifDetailCard').text_content()
        no_nav_btn_for_bc = pg.locator('#btnNotifDetailGo').count() == 0
        ok('10a Khách A mở chi tiết broadcast thấy toàn văn + Coach Dino và KHÔNG có nút đi trang khác',
           'Thứ Bảy tập bù' in bc_client_txt and 'Coach Dino' in bc_client_txt and no_nav_btn_for_bc)
        pg.click('#btnNotifDetailClose')

        # 10b. Giả lập bấm Web Push lúc mở app (?notif_kind=coach_broadcast) -> mở thẳng detail pane
        pg.goto(base + '?notif_kind=coach_broadcast#/client')
        pg.wait_for_selector('#notifSheetOverlay #notifStage.notif-stage--detail #notifDetailCard', timeout=6000)
        push_detail_txt = pg.locator('#notifDetailCard').text_content()
        ok('10b Bấm push notification mở thẳng trang chi tiết thông báo (không kẹt ở Home)',
           'Thông báo lịch nghỉ lễ' in push_detail_txt and 'Thứ Bảy tập bù' in push_detail_txt)
        pg.click('#btnNotifDetailClose')

        pg.evaluate("""() => {
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a2' } }));
        }""")
        pg.reload()
        pg.wait_for_selector('#btnBell', timeout=5000)
        pg.wait_for_timeout(300)
        a2_hidden = pg.evaluate("document.getElementById('bellBadge')?.hidden === true")
        ok('11 Khách B không nhận nhầm thông báo chung',
           'Thông báo lịch nghỉ lễ' in notif_txt_a1 and a2_hidden)

        ok('12 Không có lỗi JS phát sinh', len(errs) == 0)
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

    port = 8795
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

    for r in results:
        print(r)
    fails = [r for r in results if r.startswith('FAIL')]
    print(f'\nTONG: {len(results) - len(fails)}/{len(results)} PASS')
    if fails:
        sys.exit(1)


if __name__ == '__main__':
    main()
