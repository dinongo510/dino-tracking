# DINO-026 — Test E2E Onboarding 4 thẻ cho khách mới (không hiện lại, Xem lại trong Tài khoản, ẩn với Coach)
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright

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
        pg.wait_for_selector('#onboardingOverlay', timeout=6000)

        t1 = pg.inner_text('#onboardingOverlay')
        img1_ok = pg.evaluate("() => { const img = document.querySelector('#onboardingOverlay img'); return !!img && img.complete && img.naturalWidth > 0; }")
        ok('1 khách lần đầu vào app thấy Onboarding thẻ 1/4 + ảnh artwork tải được', '1 / 4' in t1 and 'Lịch tập' in t1 and img1_ok)

        pg.click('#btnOnbNext'); pg.wait_for_function("() => document.querySelector('#onboardingOverlay')?.innerText.includes('2 / 4')")
        pg.click('#btnOnbNext'); pg.wait_for_function("() => document.querySelector('#onboardingOverlay')?.innerText.includes('3 / 4')")
        pg.click('#btnOnbNext'); pg.wait_for_function("() => document.querySelector('#onboardingOverlay')?.innerText.includes('4 / 4')")
        t4 = pg.inner_text('#onboardingOverlay')
        ok('2 trượt qua đủ 4 thẻ (Ăn uống -> AI Coach -> Cài app & thông báo)', 'Cài app & bật thông báo' in t4 and 'Bắt đầu tập!' in t4)

        pg.click('#btnOnbNext')
        pg.wait_for_selector('#onboardingOverlay', state='detached')
        flag = pg.evaluate("localStorage.getItem('dcoach_onboarded_v1')")
        ok('3 hoàn thành lưu dcoach_onboarded_v1 = 1', flag == '1')

        # Reload does NOT show onboarding again
        pg.reload()
        pg.wait_for_selector('#btnAvatar', timeout=6000)
        pg.wait_for_timeout(400)
        ok('4 tải lại không tự hiện lại Onboarding', pg.locator('#onboardingOverlay').count() == 0)

        # Open Account sheet -> "Xem lại hướng dẫn" opens onboarding, hiding #activeMiniBar while open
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
        pg.wait_for_selector('#onboardingOverlay')
        minibar_hidden_during_onb = pg.locator('#activeMiniBar').count() == 0
        ok('5 bấm "Xem lại hướng dẫn" mở lại Onboarding và ẩn mini-bar (không đè)', pg.locator('#onboardingOverlay').is_visible() and minibar_hidden_during_onb)
        pg.click('#btnOnbSkip')
        pg.wait_for_selector('#onboardingOverlay', state='detached')
        pg.wait_for_selector('#activeMiniBar', timeout=3000)
        ok('5b đóng Onboarding thì mini-bar buổi tập hiện lại bình thường', pg.locator('#activeMiniBar').is_visible())

        # Coach does NOT get onboarding even if flag cleared
        pg.evaluate("""() => {
            localStorage.removeItem('dcoach_onboarded_v1');
            sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'c1' } }));
        }""")
        pg.goto(B + '#/coach')
        pg.reload()
        pg.wait_for_selector('#btnAvatar', timeout=6000)
        pg.wait_for_timeout(400)
        ok('6 coach không bao giờ bị hiện Onboarding', pg.locator('#onboardingOverlay').count() == 0)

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
