# DINO-036 — E2E Luồng mời khách, đặt mật khẩu, link hết hạn, đồng ý dữ liệu, cài app & xuất dữ liệu
# Chạy: py -u tests/coach/e2e_invite.py [--browser chromium|webkit|all] [--shots]
import argparse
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
EMAIL_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'email_templates')
SHOTS_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '036_shots')
LOGO_LOCAL = os.path.join(ROOT, 'coach', 'icons', 'logo-full.png')

parser = argparse.ArgumentParser()
parser.add_argument('--browser', default='all', choices=['chromium', 'webkit', 'all'])
parser.add_argument('--shots', action='store_true')
args = parser.parse_args()

PORT = '8798'
srv = subprocess.Popen(
    [sys.executable, '-m', 'http.server', PORT, '--bind', '127.0.0.1', '-d', ROOT],
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
)
time.sleep(1)

fake = open(FAKE, encoding='utf-8').read()
BASE = f'http://127.0.0.1:{PORT}/coach/'
R = []


def ok(name, cond):
    status = 'PASS' if cond else 'FAIL'
    R.append(f'{status} {name}')
    print(f'[{status}] {name}', flush=True)


def make_db():
    return {
        'profiles': [
            {'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-11-01', 'activated_at': '2026-11-01'},
            {'id': 'a1', 'role': 'client', 'full_name': 'Trần Minh Anh', 'phone': '0901234567', 'email': 'minhanh@example.com', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-12-01', 'activated_at': None, 'consent_at': None},
            {'id': 'a2', 'role': 'client', 'full_name': 'Lê Hoàng Nam', 'phone': '0909888777', 'email': 'hoangnam@example.com', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-11-15', 'activated_at': '2026-11-16', 'consent_at': None},
        ],
        'health_intakes': [
            {'id': 'h2', 'client_id': 'a2', 'updated_at': '2026-11-16T10:00:00Z', 'goal': 'recomp', 'parq': {}, 'lifestyle': {}, 'diet': {}},
        ],
        'measurements': [
            {'id': 'm1', 'client_id': 'a2', 'measured_on': '2026-12-01', 'weight_kg': 70.5},
        ],
        'ai_settings': [
            {'client_id': 'a2', 'enabled': True, 'daily_limit': 20, 'allow_meal_actions': True, 'allow_session_actions': True},
        ],
        'messages': [],
    }


def ctx_with_routes(browser, p, eng):
    if eng == 'webkit':
        opts = {k: v for k, v in p.devices['iPhone 13'].items() if k != 'default_browser_type'}
    else:
        opts = {'viewport': {'width': 390, 'height': 844}}
    ctx = browser.new_context(**opts, service_workers='block')
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    ctx.route('https://dino-tracking-six.vercel.app/coach/icons/logo-full.png', lambda r: r.fulfill(
        status=200, content_type='image/png', body=open(LOGO_LOCAL, 'rb').read(),
    ))
    return ctx


def shot(pg, name):
    if not args.shots:
        return
    os.makedirs(SHOTS_DIR, exist_ok=True)
    pg.screenshot(path=os.path.join(SHOTS_DIR, f'{name}.png'))


def run_suite(p, eng):
    errs = []
    browser = p.webkit.launch(headless=True) if eng == 'webkit' else p.chromium.launch(headless=True)
    ctx = ctx_with_routes(browser, p, eng)
    ctx.add_init_script("try { Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => false }); } catch {}")
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))

    pg.add_init_script("sessionStorage.setItem('dcoach_intro_shown', '1');")
    # Khởi tạo fakedb + giả lập khách mới a1 bấm link mời → #/set-password
    pg.goto(BASE + '#/login')
    pg.evaluate("d => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); sessionStorage.setItem('dcoach_intro_shown', '1'); document.getElementById('introSplash')?.remove(); }", make_db())
    pg.wait_for_selector('#loginPrivacyLink', timeout=4000)

    # 1. Màn hình Chính sách quyền riêng tư xem được khi CHƯA đăng nhập
    pg.click('#loginPrivacyLink')
    pg.wait_for_selector('#privacyPage')
    priv_txt = pg.inner_text('#privacyPage')
    ok(f'[{eng}] 1 Trang Chính sách quyền riêng tư #/privacy xem được khi chưa đăng nhập',
       'Nghị định 13/2023' in priv_txt and 'không phải văn bản tư vấn pháp lý' in priv_txt and 'AI Coach' in priv_txt)
    if eng == 'chromium':
        shot(pg, 'privacy_neon')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('pixel'); }")
        pg.wait_for_timeout(120)
        shot(pg, 'privacy_pixel')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('neon'); }")

    # 2. Link hết hạn (error_code=otp_expired) -> màn tiếng Việt + Gửi lại link với production redirectTo
    pg.goto(BASE + '?error_code=otp_expired#/login')
    pg.wait_for_selector('#linkErrorCard')
    err_txt = pg.inner_text('#linkErrorCard')
    ok(f'[{eng}] 2 Link hết hạn hiện màn tiếng Việt & form Gửi lại link',
       'Link đã hết hạn hoặc đã dùng' in err_txt and pg.locator('#resendLinkForm').count() == 1)
    if eng == 'chromium':
        shot(pg, 'link_expired_neon')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('pixel'); }")
        pg.wait_for_timeout(120)
        shot(pg, 'link_expired_pixel')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('neon'); }")
    pg.fill('#resendEmail', 'minhanh@example.com')
    pg.click('#btnResendLink')
    pg.wait_for_selector('#resendStatus:not([hidden])')
    reset_calls = pg.evaluate("JSON.parse(localStorage.getItem('fakedb'))._reset_calls || []")
    ok(f'[{eng}] 2b Bấm Gửi lại link dùng đúng redirectTo production',
       len(reset_calls) == 1 and reset_calls[0]['email'] == 'minhanh@example.com' and reset_calls[0]['redirectTo'] == 'https://dino-tracking-six.vercel.app/coach/')

    # 3. Nhánh Quên mật khẩu cũng dùng đúng redirectTo production
    pg.goto(BASE + '#/forgot')
    pg.wait_for_selector('#f [name="email"]')
    pg.fill('#f [name="email"]', 'forgot@example.com')
    pg.click('#f button.btn--primary')
    pg.wait_for_selector('#forgotStatus:not([hidden])')
    reset_calls2 = pg.evaluate("JSON.parse(localStorage.getItem('fakedb'))._reset_calls || []")
    ok(f'[{eng}] 3 Quên mật khẩu dùng redirectTo production',
       len(reset_calls2) == 2 and reset_calls2[1]['redirectTo'] == 'https://dino-tracking-six.vercel.app/coach/')

    # 4. Đặt mật khẩu khi chưa có session → fallback tiếng Việt + Gửi lại link
    pg.goto(BASE + '#/set-password')
    pg.wait_for_selector('#linkErrorCard')
    ok(f'[{eng}] 4 Vào #/set-password không có phiên hiện màn hết hạn an toàn', pg.locator('#resendLinkForm').count() == 1)

    # 5. Khách a1 có phiên mời -> Đặt mật khẩu (< 8 ký tự báo lỗi, nút hiện/ẩn) -> Intake + Consent bắt buộc -> Tour -> Hướng dẫn cài app
    pg.evaluate("() => { localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a1' } })); }")
    pg.reload()
    pg.wait_for_selector('#f [name="p1"]', timeout=5000)
    pg.click('[data-toggle-pw="p1"]')
    p1_type = pg.get_attribute('#f [name="p1"]', 'type')
    pg.fill('#f [name="p1"]', '1234567')
    pg.fill('#f [name="p2"]', '1234567')
    pg.click('#f button.btn--primary')
    pg.wait_for_selector('#setPwErr:not([hidden])')
    pw_err = pg.inner_text('#setPwErr')
    pg.fill('#f [name="p1"]', 'password123')
    pg.fill('#f [name="p2"]', 'password123')
    pg.click('#f button.btn--primary')
    pg.wait_for_selector('#intakeConsent', timeout=5000)
    ok(f'[{eng}] 5 Đặt mật khẩu (hiện/ẩn + tối thiểu 8 ký tự) chuyển vào Intake Bước 1',
       p1_type == 'text' and '8 ký tự' in pw_err)

    # Intake step 1 yêu cầu đồng ý NĐ 13/2023
    pg.fill('[data-k="dob"]', '1996-03-15')
    pg.select_option('[data-k="sex"]', 'female')
    pg.fill('[data-k="height_cm"]', '162')
    pg.fill('[data-k="measure.weight_kg"]', '56')
    pg.fill('[data-k="emergency_contact"]', 'Anh Minh - 0901112223')
    pg.click('#f button.btn--primary')
    pg.wait_for_selector('#toast:not([hidden])')
    still_step1 = 'Bước 1/5' in pg.inner_text('main')
    pg.check('#intakeConsent')
    if eng == 'chromium':
        shot(pg, 'intake_consent_neon')
    pg.click('#f button.btn--primary')
    pg.wait_for_selector('text=Bước 2/5', timeout=4000)
    # Bước 2..5 nhanh
    for step_no in (2, 3, 4):
        pg.click('#f button.btn--primary')
        pg.wait_for_selector(f'text=Bước {step_no + 1}/5', timeout=4000)
    for i in range(1, 8):
        pg.click(f'input[data-k="parq.q{i}"][value="no"]')
    pg.click('#f button.btn--primary')
    pg.wait_for_selector('#btnIntakeToHome', timeout=5000)
    pg.click('#btnIntakeToHome')
    pg.wait_for_selector('#tourCard:not([hidden])', timeout=6000)
    ok(f'[{eng}] 6 Intake bắt buộc tích đồng ý → hoàn thành → về Trang chủ & tự chạy Guided Tour', still_step1)

    # Chạy hết onboarding tour → tự bật Hướng dẫn cài app (vì standalone=false)
    pg.emulate_media(reduced_motion='reduce')
    steps = 0
    while steps < 20:
        pg.wait_for_selector('#tourNext:not([disabled])', timeout=4000)
        lbl = pg.inner_text('#tourNext').strip()
        prev_id = pg.locator('#tourCard').get_attribute('data-step-id')
        pg.click('#tourNext')
        if lbl == 'Xong':
            break
        pg.wait_for_function("p => !document.getElementById('tourCard') || document.getElementById('tourCard').getAttribute('data-step-id') !== p", arg=prev_id, timeout=4000)
        steps += 1
    pg.wait_for_selector('#installGuideOverlay', timeout=5000)
    ig_txt = pg.inner_text('#installGuideOverlay')
    ok(f'[{eng}] 7 Xong onboarding → tự hiện hướng dẫn cài DINOMET lên MH chính (Safari & Chrome)',
       'iPhone / iPad (Safari)' in ig_txt and 'Android (Chrome)' in ig_txt)
    if eng == 'chromium':
        shot(pg, 'install_guide_neon')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('pixel'); }")
        pg.wait_for_timeout(120)
        shot(pg, 'install_guide_pixel')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('neon'); }")
    pg.click('#btnInstallDone')

    # 8. Khách cũ a2 (completed intake, DB consent_at = null) → hiện modal Đồng ý 1 lần
    pg.evaluate("() => { localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'a2' } })); localStorage.setItem('dcoach_onboarded_v1', '1'); }")
    pg.goto(BASE + '#/client?u=a2')
    pg.wait_for_selector('#aiCoachCard', timeout=8000)
    pg.wait_for_selector('#consentGateOverlay', timeout=5000)
    if eng == 'chromium':
        shot(pg, 'consent_gate_neon')
    pg.click('#btnLegacyConsentOk')
    pg.wait_for_selector('#legacyConsentErr:not([hidden])')
    pg.check('#legacyConsentChk')
    pg.click('#btnLegacyConsentOk')
    pg.wait_for_selector('#consentGateOverlay', state='detached', timeout=4000)
    pg.reload()
    pg.wait_for_selector('#aiCoachCard', timeout=5000)
    ok(f'[{eng}] 8 Khách cũ consent_at=null hiện modal đồng ý 1 lần, tải lại không hiện lại',
       pg.locator('#consentGateOverlay').count() == 0)

    # 9. Màn AI hiện "Còn 20 lượt hôm nay" (mặc định mới 20)
    pg.click('#aiCoachCard')
    pg.wait_for_selector('#aiQuota', timeout=4000)
    q_txt = pg.inner_text('#aiQuota')
    ok(f'[{eng}] 9 Màn AI hiển thị mặc định "Còn 20 lượt hôm nay"', 'Còn 20 lượt hôm nay' in q_txt)
    if eng == 'chromium':
        shot(pg, 'ai_quota_neon')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('pixel'); }")
        pg.wait_for_timeout(120)
        shot(pg, 'ai_quota_pixel')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('neon'); }")

    # 10. Hồ sơ → Dữ liệu của tôi (Tải JSON + Yêu cầu xóa tài khoản gửi tin Coach)
    pg.goto(BASE + '#/client/profile')
    pg.wait_for_selector('#myDataCard', timeout=5000)
    if eng == 'chromium':
        pg.locator('#myDataCard').scroll_into_view_if_needed()
        shot(pg, 'my_data_neon')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('pixel'); }")
        pg.wait_for_timeout(120)
        shot(pg, 'my_data_pixel')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('neon'); }")
    exported = pg.evaluate("""async () => {
      const { exportClientDataJson } = await import('/coach/js/lib/privacy.js');
      return await exportClientDataJson('a2');
    }""")
    has_no_photos = 'progress_photos' not in exported.get('tables', {})
    has_meas = len(exported.get('tables', {}).get('measurements', [])) == 1
    pg.click('#btnDeleteAccountReq')
    pg.wait_for_selector('#deleteAccountOverlay', timeout=3000)
    pg.click('#btnDelConfirm')
    pg.wait_for_selector('#deleteReqStatus:not([hidden])', timeout=4000)
    msgs_after = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).messages || []")
    ok(f'[{eng}] 10 Xuất JSON (không ảnh) + Yêu cầu xóa tài khoản (7 ngày) gửi chat cho Coach',
       has_no_photos and has_meas and any('[Yêu cầu xóa tài khoản]' in m.get('body', '') for m in msgs_after))

    # 11. Coach: xem khách chưa kích hoạt ("Đã mời · chưa đăng nhập") + bấm "Gửi lại lời mời"
    pg.evaluate("""() => {
      const d = JSON.parse(localStorage.getItem('fakedb'));
      d.profiles.push({ id: 'a3', role: 'client', full_name: 'Phạm Bảo Ngọc', email: 'baongoc@example.com', coach_id: 'c1', status: 'active', created_at: '2026-12-08', activated_at: null });
      localStorage.setItem('fakedb', JSON.stringify(d));
      localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: 'c1' } }));
    }""")
    pg.goto(BASE + '#/coach')
    pg.wait_for_selector('[data-resend-invite="a3"]', timeout=5000)
    coach_txt = pg.inner_text('#group')
    if eng == 'chromium':
        pg.evaluate("() => { const t = document.getElementById('toast'); if (t) t.hidden = true; }")
        pg.locator('[data-resend-invite="a3"]').scroll_into_view_if_needed()
        shot(pg, 'coach_invite_neon')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('pixel'); }")
        pg.wait_for_timeout(120)
        pg.locator('[data-resend-invite="a3"]').scroll_into_view_if_needed()
        shot(pg, 'coach_invite_pixel')
        pg.evaluate("async () => { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin('neon'); }")
    pg.click('[data-resend-invite="a3"]')
    pg.wait_for_selector('#resendInviteOverlay', timeout=3000)
    pg.click('#btnResendInvSend')
    pg.wait_for_selector('#resendInviteOverlay', state='detached', timeout=4000)
    reset_calls3 = pg.evaluate("JSON.parse(localStorage.getItem('fakedb'))._reset_calls || []")
    ok(f'[{eng}] 11 Coach thấy trạng thái "Đã mời · chưa đăng nhập" & Gửi lại lời mời đúng email + redirectTo',
       'Đã mời · chưa đăng nhập' in coach_txt and any(r['email'] == 'baongoc@example.com' and r['redirectTo'] == 'https://dino-tracking-six.vercel.app/coach/' for r in reset_calls3))

    # Render ảnh xem trước 4 mẫu email HTML (chỉ chạy 1 lần ở chromium khi --shots)
    if args.shots and eng == 'chromium':
        for tpl in ('invite', 'recovery', 'confirm_signup', 'email_change'):
            ep = ctx.new_page()
            raw = open(os.path.join(EMAIL_DIR, f'{tpl}.html'), encoding='utf-8').read()
            html = (
                raw.replace('{{ .SiteURL }}', 'https://dino-tracking-six.vercel.app/coach/')
                   .replace('{{ .Email }}', 'minhanh@example.com')
                   .replace('{{ .ConfirmationURL }}', 'https://dino-tracking-six.vercel.app/coach/#access_token=sample')
            )
            ep.set_content(html, wait_until='load')
            ep.screenshot(path=os.path.join(SHOTS_DIR, f'email_{tpl}.png'), full_page=True)
            ep.close()

    ok(f'[{eng}] 12 Không lỗi JS runtime ({errs})', len(errs) == 0)
    ctx.close()
    browser.close()


try:
    with sync_playwright() as p:
        engines = ['chromium', 'webkit'] if args.browser == 'all' else [args.browser]
        for eng in engines:
            run_suite(p, eng)
finally:
    srv.terminate()

print('\n'.join(R))
passed = sum(1 for r in R if r.startswith('PASS'))
print(f'{passed}/{len(R)} PASS')
if passed != len(R):
    sys.exit(1)
