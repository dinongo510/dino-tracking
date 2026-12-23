# DINO-028 — E2E Danh sách "Cần chú ý" cho Coach (Xếp hạng mức độ, Hành động, Snooze 7 ngày)
# Chạy: py -3 tests/coach/e2e_attention.py [--browser chromium|webkit|pixel7|all] [--shots]
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '028_shots')

# Thứ Tư 02/12/2026 14:00 VN
FIXED_UTC = '2026-12-02T07:00:00Z'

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
        {"id": "a1", "role": "client", "full_name": "Nguyễn Văn Minh", "coach_id": "c1", "status": "active", "created_at": "2026-10-01"},
        {"id": "a2", "role": "client", "full_name": "Lê Bảo Ngọc", "coach_id": "c1", "status": "active", "created_at": "2026-10-01"},
    ],
    "packages": [
        {"id": "pk2", "client_id": "a2", "title": "Gói 8 buổi", "start_date": "2026-11-01", "end_date": "2026-12-25", "total_sessions": 8, "status": "active"},
    ],
    "package_uses": [
        {"id": f"pu{i}", "package_id": "pk2", "client_id": "a2", "used_at": f"2026-11-0{i}T09:00:00+07:00"} for i in range(1, 8)
    ],
    "programs": [{"id": "pr1", "client_id": "a1", "name": "Hybrid", "status": "published", "start_date": "2026-11-23"}],
    "phases": [{"id": "p1", "client_id": "a1", "program_id": "pr1", "order_no": 1, "name": "P1", "weeks": 4, "start_date": "2026-11-23", "end_date": "2026-12-20", "status": "published"}],
    "sessions": [
        {"id": "s1", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 1, "scheduled_on": "2026-11-30", "title": "Legs", "session_type": "strength"},
        {"id": "s2", "client_id": "a1", "phase_id": "p1", "week_no": 2, "day_no": 2, "scheduled_on": "2026-12-01", "title": "Push", "session_type": "strength"},
    ],
    "session_feedback": [
        {"id": "fb1", "client_id": "a1", "session_id": "s2", "completed": True, "pain": [{"area": "Vai phải", "level": 4}], "session_rpe": 9.5, "created_at": "2026-12-01T18:00:00+07:00"},
    ],
    "messages": [
        {"id": "mg1", "client_id": "a1", "author_id": "a1", "context_type": "general", "context_id": "a1", "body": "Vai hơi đau", "created_at": "2026-12-01T01:00:00Z"},
    ],
    "meal_slots": [{"id": "ms1", "client_id": "a2", "order_no": 1, "name": "Trưa", "kcal_pct": 100}],
    "meal_checks": [{"id": "mc1", "client_id": "a2", "slot_id": "ms1", "check_date": "2026-12-01", "level": "off"}],
    "checkins": [],
}


def login(pg, uid, h):
    if not pg.url.startswith('http'):
        pg.goto('http://localhost:8784/coach/#/login')
    pg.evaluate("""u => {
      document.getElementById('introSplash')?.remove();
      sessionStorage.setItem('dcoach_intro_shown', '1');
      localStorage.setItem('dcoach_onboarded_v1', '1');
      localStorage.setItem('dcoach_seen_version', 'v83');
      localStorage.setItem('dcoach_sound', 'off');
      sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
    }""", uid)
    pg.goto('http://localhost:8784/coach/' + h)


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
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('response', lambda r: bad_res.append(f'{r.status} {r.url}') if r.status >= 400 and '/favicon.ico' not in r.url else None)

    try:
        pg.goto('http://localhost:8784/coach/')
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

        # 1. Coach Home Cần chú ý: 1 khách = 1 thẻ, tiêu đề (2) = số khách, tất cả căn trái
        login(pg, 'c1', '#/coach')
        pg.wait_for_selector('#coachAttentionCard .attn-card')
        card_clients = pg.evaluate("[...document.querySelectorAll('#attnHomeList .attn-card')].map(r => r.dataset.attnClient)")
        card_count_title = pg.inner_text('#coachAttentionCard strong')
        a1_reasons = pg.locator('#attnHomeList .attn-card[data-attn-client="a1"] .attn-reason').count()
        left_aligned_home = pg.evaluate("""() => {
          const els = [...document.querySelectorAll('#coachAttentionCard .attn-panel, #coachAttentionCard .attn-card, #coachAttentionCard .attn-card__name, #coachAttentionCard .attn-reason__txt')];
          return els.length > 0 && els.every(el => getComputedStyle(el).textAlign !== 'center');
        }""")
        ok('1 Home Cần chú ý gộp 1 khách 1 thẻ (2 khách), xếp đau đầu, căn trái 100%',
           card_clients == ['a1', 'a2'] and '(2)' in card_count_title and a1_reasons >= 2 and left_aligned_home)

        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '03_coach_home_attn_dark_fix.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.screenshot(path=os.path.join(SHOT_DIR, '03_coach_home_attn_light_fix.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'dark')")

        # 2. Nhắn tin mở composer + điền sẵn mẫu, KHÔNG tự gửi
        msg_before = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).messages.length")
        pg.click('[data-attn-msg="a1"]')
        pg.wait_for_selector('#coachChatSheet #mf textarea[name="body"]')
        draft_val = pg.input_value('#coachChatSheet #mf textarea[name="body"]')
        msg_after = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).messages.length")
        ok('2 Nút Nhắn tin điền sẵn mẫu và KHÔNG tự gửi', len(draft_val) > 10 and 'Minh' in draft_val and msg_before == msg_after)
        pg.click('#btnChatSheetClose')
        pg.wait_for_selector('#coachChatSheet', state='detached')

        # 3. Bấm "…" -> Ẩn 7 ngày lý do đau -> xóa đúng lý do pain, vẫn giữ thẻ a1 với lý do còn lại
        pg.click('[data-attn-menu="a1"]')
        pg.wait_for_selector('#attnSnooze_a1:not([hidden])')
        pg.click('[data-home-snooze="a1:pain"]')
        pg.wait_for_timeout(120)
        a1_rules_after = pg.evaluate("[...document.querySelectorAll('#attnHomeList .attn-card[data-attn-client=\"a1\"] .attn-reason')].map(r => r.dataset.attnRule)")
        snooze_saved = pg.evaluate("Boolean(JSON.parse(localStorage.getItem('dcoach_attn_snooze') || '{}')['a1:pain'])")
        ok('3 Nút "…" ẩn 7 ngày đúng lý do pain và lưu dcoach_attn_snooze', 'pain' not in a1_rules_after and len(a1_rules_after) >= 1 and snooze_saved)

        # Reload preserves snooze
        login(pg, 'c1', '#/coach')
        pg.wait_for_selector('#coachAttentionCard .attn-card')
        a1_rules_reload = pg.evaluate("[...document.querySelectorAll('#attnHomeList .attn-card[data-attn-client=\"a1\"] .attn-reason')].map(r => r.dataset.attnRule)")
        ok('4 Reload giữ nguyên trạng thái đã ẩn 7 ngày', 'pain' not in a1_rules_reload)

        # 4. Vào trang khách a2: Cần chú ý KHÔNG lặp avatar/tên, căn trái, nút Gia hạn gói chuyển sang Hồ sơ
        pg.click('.attn-card[data-attn-client="a2"] a.attn-card__name')
        pg.wait_for_selector('#clientHubHead')
        pg.wait_for_selector('#attnClientList .attn-reason')
        client_rules = pg.evaluate("[...document.querySelectorAll('#attnClientList .attn-reason')].map(r => r.dataset.attnRule)")
        no_repeat_head = pg.locator('#attnClientBox .avatar-btn').count() == 0
        left_aligned_client = pg.evaluate("""() => {
          const els = [...document.querySelectorAll('#attnClientBox .attn-reasons, #attnClientBox .attn-reason__txt')];
          return els.length > 0 && els.every(el => getComputedStyle(el).textAlign !== 'center');
        }""")
        ok('5 Trang khách a2 hiện đúng cảnh báo gói tập, không lặp avatar, căn trái',
           'package_low' in client_rules and no_repeat_head and left_aligned_client)
        pg.click('[data-attn-act="pkg"]')
        pg.wait_for_selector('#pkg')
        ok('6 Bấm Gia hạn gói chuyển thẳng sang tab Hồ sơ (#pkg)', pg.locator('#pkg').is_visible())

        ok('7 Không có JS pageerror hay 404 asset', len(errs) == 0 and len(bad_res) == 0)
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

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8784', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
    print(f'\ne2e_attention.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
