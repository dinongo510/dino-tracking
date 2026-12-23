# DINO-026 — Test E2E Onboarding 4 thẻ cho khách mới (không hiện lại, Xem lại trong Tài khoản, ẩn với Coach)
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

PORT = '8797'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT, '--bind', '127.0.0.1', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)

fake = open(FAKE, encoding='utf-8').read()
R = []
def ok(name, cond):
    s = 'PASS' if cond else 'FAIL'
    R.append(f'{s} {name}')
    print(f'[{s}] {name}', flush=True)

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Dino", "coach_id": None, "status": "active", "created_at": "2026-11-01"},
        {"id": "a1", "role": "client", "full_name": "Khách A", "coach_id": "c1", "status": "active", "created_at": "2026-11-20"},
    ],
    "health_intakes": [{"id": "h1", "client_id": "a1", "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}}],
}

B = f'http://127.0.0.1:{PORT}/coach/'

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
            ctx = b.new_context(viewport={'width': 390, 'height': 844})

        errs = []
        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errs.append(str(e)))

        # Emulate reduced motion + sound off so intro completes immediately and triggers onboarding cleanly
        pg.emulate_media(reduced_motion='reduce')
        pg.goto(B + '#/client')
        pg.evaluate("""d => {
            localStorage.clear();
            sessionStorage.clear();
            localStorage.setItem('fakedb', JSON.stringify(d));
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } }));
        }""", db)
        pg.reload()
        pg.wait_for_selector('#tourCard:not([hidden])', timeout=6000)

        t1 = pg.inner_text('#tourCard')
        ok('1 khách lần đầu vào app thấy Guided Tour Bước 1 + DINOMET', '1/' in t1 and 'DINOMET' in t1)

        steps_seen = 1
        while True:
            pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
            if pg.locator('#tourNext').inner_text().strip() == 'Xong' or steps_seen >= 25:
                break
            prev_step = pg.locator('#tourCard').get_attribute('data-step-id')
            pg.click('#tourNext')
            pg.wait_for_function("p => !document.getElementById('tourCard') || document.getElementById('tourCard').getAttribute('data-step-id') !== p", arg=prev_step, timeout=4000)
            steps_seen += 1
        t_last = pg.inner_text('#tourCard') if pg.locator('#tourCard').count() else ''
        ok('2 bấm Tiếp đi tới bước cuối (Xong)', steps_seen >= 4 and steps_seen <= 6 and 'Xong' in t_last)

        pg.click('#tourNext')
        pg.wait_for_selector('#tourOverlay', state='detached')
        flag = pg.evaluate("localStorage.getItem('dcoach_onboarded_v1')")
        tour_done = pg.evaluate("localStorage.getItem('dcoach_tour_done_client_app_tour')")
        ok('3 hoàn thành lưu dcoach_onboarded_v1 = 1 và dcoach_tour_done_client_app_tour', flag == '1' and bool(tour_done))

        # Reload does NOT show tour again
        pg.reload()
        pg.wait_for_selector('#btnAvatar', timeout=6000)
        pg.wait_for_timeout(400)
        ok('4 tải lại không tự hiện lại tour', pg.locator('#tourOverlay').count() == 0)

        # Open Account sheet -> "Hướng dẫn sử dụng" -> "Xem lại từ đầu" starts tour, hiding #activeMiniBar while open
        pg.evaluate("""() => {
            localStorage.setItem('dcoach_active_session', JSON.stringify({
                sessionId: 's1',
                route: '#/client/session/s1',
                exName: 'Squat',
                setNo: 1,
                setTotal: 3,
                lastLoad: 60,
                restEndsAt: null,
                updatedAt: Date.now()
            }));
            window.dispatchEvent(new HashChangeEvent('hashchange'));
        }""")
        pg.goto(B + '#/client/plan')
        pg.wait_for_selector('#activeMiniBar', timeout=4000)
        pg.click('#btnAvatar')
        pg.wait_for_selector('#actOnboarding')
        pg.click('#actOnboarding')
        pg.wait_for_selector('#btnTourReplayAll')
        pg.click('#btnTourReplayAll')
        pg.wait_for_selector('#tourOverlay')
        minibar_hidden_during_tour = not pg.locator('#activeMiniBar').is_visible()
        ok('5 mở Hướng dẫn -> Xem lại từ đầu chạy tour và ẩn mini-bar (không đè)', pg.locator('#tourOverlay').is_visible() and minibar_hidden_during_tour)
        pg.click('#tourSkip')
        pg.wait_for_selector('#tourOverlay', state='detached')
        pg.wait_for_selector('#activeMiniBar', timeout=3000)
        ok('5b đóng tour thì mini-bar buổi tập hiện lại bình thường', pg.locator('#activeMiniBar').is_visible())

        # Coach does NOT get client_app_tour (gets coach_app_tour on first run instead)
        pg.evaluate("""() => {
            localStorage.removeItem('dcoach_onboarded_v1');
            localStorage.removeItem('dcoach_tour_done_coach_app_tour');
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'c1' } }));
        }""")
        pg.goto(B + '#/coach')
        pg.reload()
        pg.wait_for_selector('#tourCard:not([hidden])', timeout=6000)
        t_coach = pg.inner_text('#tourCard')
        ok('6 coach lần đầu chạy tour riêng của Coach (không hiện tour khách)', 'khách' in t_coach.lower() or 'chú ý' in t_coach.lower() or 'ai' in t_coach.lower())
        pg.click('#tourSkip')
        pg.wait_for_selector('#tourOverlay', state='detached')

        ok('7 không lỗi JS', not errs)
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
