# DINO-027 — E2E Skeleton Loading trên các màn hình chính (Chromium, WebKit iPhone 13, Pixel 7)
# Chạy: python tests/coach/e2e_skeleton.py [--browser chromium|webkit|pixel7|all] [--shots]
import subprocess, time, os, sys
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOT_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '027_shots')

db = {
    "profiles": [
        {"id": "c1", "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
        {"id": "a1", "role": "client", "full_name": "Nguyễn Văn Minh", "coach_id": "c1", "status": "active", "created_at": "2026-10-01"},
    ],
    "health_intakes": [{"id": "h1", "client_id": "a1", "updated_at": "2026-11-01", "parq": {}, "lifestyle": {}, "diet": {}}],
    "exercises": [],
    "programs": [], "phases": [], "sessions": [], "session_feedback": [],
    "measurements": [], "inbody_scans": [], "block_items": [], "set_logs": [],
    "meal_slots": [], "meal_checks": [], "recipes": [], "foods": [],
}

def login(pg, uid, h):
    if not pg.url.startswith('http'): pg.goto('http://localhost:8783/coach/#/login')
    pg.evaluate("""u => {
      document.getElementById('introSplash')?.remove();
      sessionStorage.clear();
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

    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

    errs = []
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))

    try:
        pg.goto('http://localhost:8783/coach/')
        pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)
        login(pg, 'a1', '#/client')
        pg.wait_for_selector('main')

        # 1. Kiểm tra tất cả 5 biến thể ui.skeleton(kind) render & có kích thước > 0
        dims = pg.evaluate("""async () => {
          const ui = await import('/coach/js/ui.js');
          const kinds = ['cards', 'list', 'chart', 'session', 'recipe-grid'];
          const out = {};
          for (const k of kinds) {
            ui.render(ui.skeleton(k));
            const first = document.querySelector('main .skel');
            out[k] = first ? first.getBoundingClientRect().height : 0;
          }
          return out;
        }""")
        ok('1 ui.skeleton(cards|list|chart|session|recipe-grid) hiển thị kích thước thực > 0', all(v > 5 for v in dims.values()))

        if save_shots:
            os.makedirs(SHOT_DIR, exist_ok=True)
            pg.evaluate("""async () => {
              const ui = await import('/coach/js/ui.js');
              ui.render(ui.skeleton('cards'));
            }""")
            pg.screenshot(path=os.path.join(SHOT_DIR, '05_skeleton_dark.png'))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')")
            pg.wait_for_timeout(120)
            pg.screenshot(path=os.path.join(SHOT_DIR, '05_skeleton_light.png'))
            pg.evaluate("document.documentElement.removeAttribute('data-theme')")

        # 2. Kiểm tra prefers-reduced-motion: reduce tắt animation shimmer
        pg.emulate_media(reduced_motion='reduce')
        anim_name = pg.evaluate("""async () => {
          const ui = await import('/coach/js/ui.js');
          ui.render(ui.skeleton('cards'));
          return getComputedStyle(document.querySelector('main .skel')).animationName;
        }""")
        ok('2 prefers-reduced-motion tắt animation shimmer', anim_name == 'none')
        pg.emulate_media(reduced_motion='no-preference')

        # 3. Quét các trang đã thay skeleton không còn chuỗi "Đang tải…" chết sau khi render
        for label, route in [
            ('home', '#/client'),
            ('plan', '#/client/plan'),
            ('eat', '#/client/eat'),
            ('recipes', '#/recipes'),
            ('dash', '#/client/dash'),
            ('ai', '#/client/ai'),
        ]:
            login(pg, 'a1', route)
            pg.wait_for_timeout(180)
            txt = pg.inner_text('main')
            ok(f'3 {label} tải xong sạch sẽ, không kẹt "Đang tải…"', 'Đang tải…' not in txt and 'Đang tải công thức…' not in txt)

        login(pg, 'c1', '#/coach/client/a1')
        pg.wait_for_timeout(180)
        ok('4 coach/client tải xong sạch sẽ', 'Đang tải…' not in pg.inner_text('main'))
        ok('5 Không có JS pageerror', len(errs) == 0)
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

    for line in all_r: print(line)
    fails = sum(1 for r in all_r if r.startswith('FAIL'))
    print(f'\ne2e_skeleton.py SUMMARY: {len(all_r)-fails}/{len(all_r)} passed')
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
