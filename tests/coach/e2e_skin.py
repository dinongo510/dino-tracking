# DINO-037 — Kiểm thử E2E Skin Pixel Arcade & Chụp ảnh kiểm duyệt
# Chạy từ gốc repo: py tests/coach/e2e_skin.py --browser all [--capture]
import argparse
import datetime
import os
import subprocess
import sys
import time
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOTS_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '037c_shots')
SHOTS_037B_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '037b_shots')

VI_LOWER = (
    'áàảãạ'
    'ăắằẳẵặ'
    'âấầẩẫậ'
    'éèẻẽẹ'
    'êếềểễệ'
    'íìỉĩị'
    'óòỏõọ'
    'ôốồổỗộ'
    'ơớờởỡợ'
    'úùủũụ'
    'ưứừửữự'
    'ýỳỷỹỵ'
    'đ'
)
VI_134 = VI_LOWER + VI_LOWER.upper()
assert len(VI_134) == 134

parser = argparse.ArgumentParser()
parser.add_argument('--browser', choices=['chromium', 'webkit', 'all'], default='all')
parser.add_argument('--capture', action='store_true')
args, _ = parser.parse_known_args()

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())

def make_db():
    return {
        'profiles': [
            {'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
            {'id': 'a1', 'role': 'client', 'full_name': 'Nguyễn Văn Minh', 'phone': '0901234567', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-10-01'},
        ],
        'health_intakes': [{
            'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-25', 'goal': 'recomp',
            'sex': 'male', 'dob': '1995-05-12', 'active_days_60min': 4,
            'parq_flag': False, 'return_cleared': True,
            'parq': {}, 'lifestyle': {'experience': 'Trung bình'}, 'diet': {},
        }],
        'exercises': [
            {'id': 'ex1', 'name_en': 'Barbell Back Squat', 'name_vi': 'Squat tạ đòn', 'category': 'strength', 'primary_muscles': ['quadriceps', 'glutes'], 'equipment': ['barbell'], 'featured': True, 'tags': [], 'image_urls': []},
            {'id': 'ex2', 'name_en': 'Kettlebell Swing', 'name_vi': 'Vung tạ ấm', 'category': 'conditioning', 'primary_muscles': ['hamstrings', 'glutes'], 'equipment': ['kettlebell'], 'featured': True, 'tags': [], 'image_urls': []},
            {'id': 'ex3', 'name_en': 'Push-Up', 'name_vi': 'Chống đẩy', 'category': 'strength', 'primary_muscles': ['chest'], 'equipment': ['body only'], 'featured': True, 'tags': [], 'image_urls': []},
        ],
        'programs': [
            {'id': 'pr1', 'client_id': 'a1', 'name': 'Hybrid 2-Week', 'model': 'linear', 'status': 'published', 'start_date': MON.isoformat()},
        ],
        'phases': [
            {'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'Giai đoạn 1', 'weeks': 4, 'start_date': MON.isoformat(), 'end_date': D(27), 'status': 'published'},
        ],
        'sessions': [
            {'id': 'today', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': T.weekday() + 1, 'scheduled_on': D(0), 'title': 'Thân dưới & Sức mạnh', 'session_type': 'strength'},
            {'id': 'circuit', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': ((T.weekday() + 1) % 7) + 1, 'scheduled_on': D(1), 'title': 'Circuit Điều hòa', 'session_type': 'conditioning'},
        ],
        'session_blocks': [
            {'id': 'b1', 'client_id': 'a1', 'session_id': 'today', 'order_no': 1, 'block_type': 'straight'},
            {'id': 'b2', 'client_id': 'a1', 'session_id': 'circuit', 'order_no': 1, 'block_type': 'circuit', 'rounds': 3, 'work_sec': 40, 'rest_sec': 20},
        ],
        'block_items': [
            {'id': 'i1', 'client_id': 'a1', 'block_id': 'b1', 'exercise_id': 'ex1', 'order_no': 1, 'sets': 3, 'reps_min': 8, 'reps_max': 10, 'rest_sec': 90, 'progression_rule': {'type': 'none'}},
            {'id': 'i2', 'client_id': 'a1', 'block_id': 'b2', 'exercise_id': 'ex2', 'order_no': 1, 'sets': 3, 'reps_min': 15, 'reps_max': 20, 'progression_rule': {'type': 'none'}},
            {'id': 'i3', 'client_id': 'a1', 'block_id': 'b2', 'exercise_id': 'ex3', 'order_no': 2, 'sets': 3, 'reps_min': 10, 'reps_max': 15, 'progression_rule': {'type': 'none'}},
        ],
        'set_logs': [],
        'session_feedback': [],
        'measurements': [
            {'id': 'm1', 'client_id': 'a1', 'measured_on': D(-7), 'weight_kg': 72.4, 'waist_cm': 81},
            {'id': 'm2', 'client_id': 'a1', 'measured_on': D(-1), 'weight_kg': 71.8, 'waist_cm': 80.5},
        ],
        'foods': [
            {'id': 'fd1', 'name_vi': 'Ức gà áp chảo', 'kcal_100g': 165, 'protein_100g': 31, 'carb_100g': 0, 'fat_100g': 3.6, 'serving': '150g'},
            {'id': 'fd2', 'name_vi': 'Cơm trắng', 'kcal_100g': 130, 'protein_100g': 2.7, 'carb_100g': 28, 'fat_100g': 0.3, 'serving': '1 chén'},
        ],
        'nutrition_targets': [
            {'id': 'nt1', 'client_id': 'a1', 'kcal': 2200, 'protein_g': 165, 'carb_g': 230, 'fat_g': 65, 'status': 'approved', 'valid_from': D(-14)},
        ],
        'meal_slots': [
            {'id': 'ms1', 'client_id': 'a1', 'name': 'Bữa sáng', 'order_no': 1, 'kcal_pct': 30, 'options': [{'id': 'mo1', 'label': 'Phương án 1', 'items': [{'food_id': 'fd1', 'qty': 1}, {'food_id': 'fd2', 'qty': 1}]}]},
            {'id': 'ms2', 'client_id': 'a1', 'name': 'Bữa trưa', 'order_no': 2, 'kcal_pct': 40, 'options': [{'id': 'mo2', 'label': 'Phương án 1', 'items': [{'food_id': 'fd1', 'qty': 1.5}, {'food_id': 'fd2', 'qty': 1.5}]}]},
        ],
        'meal_checks': [
            {'id': 'mc1', 'client_id': 'a1', 'check_date': D(0), 'slot_id': 'ms1', 'option_id': 'mo1', 'level': 'on'},
        ],
        'weekly_checkins': [
            {'id': 'ci1', 'client_id': 'a1', 'week_start': (MON - datetime.timedelta(days=7)).isoformat(), 'avg_weight_kg': 72.1, 'sleep_score': 4, 'stress_score': 2, 'energy_score': 4, 'coach_reply': 'Giữ nhịp tốt tuần này nhé!'},
        ],
        'ai_settings': [
            {'client_id': 'a1', 'enabled': True, 'daily_limit': 10, 'allow_meal_actions': True, 'allow_session_actions': True},
        ],
        'ai_messages': [
            {'id': 'am1', 'client_id': 'a1', 'role': 'user', 'content': 'Hôm nay tập xong ăn gì?', 'created_at': D(0) + 'T08:00:00Z'},
            {'id': 'am2', 'client_id': 'a1', 'role': 'assistant', 'content': 'Ưu tiên ức gà áp chảo và cơm trắng để bù đạm và tinh bột sau buổi tập.', 'created_at': D(0) + 'T08:00:10Z'},
        ],
        'achievements': [
            {'id': 'ach1', 'client_id': 'a1', 'code': 'workout_1', 'value': 1, 'earned_at': D(-5) + 'T10:00:00Z'},
            {'id': 'ach2', 'client_id': 'a1', 'code': 'pr_1', 'value': 1, 'earned_at': D(-2) + 'T10:00:00Z'},
            {'id': 'ach3', 'client_id': 'a1', 'code': 'run_5', 'value': 5, 'earned_at': D(-1) + 'T10:00:00Z'},
            {'id': 'ach4', 'client_id': 'a1', 'code': 'steps_5k', 'value': 5000, 'earned_at': D(0) + 'T09:00:00Z'},
        ],
        'daily_steps': [
            {'id': 'ds1', 'client_id': 'a1', 'day': D(0), 'steps': 6500},
        ],
        'messages': [
            {'id': 'mm1', 'client_id': 'a1', 'context_type': 'session', 'context_id': 'today', 'author_id': 'c1', 'body': 'Nhớ khởi động kỹ khớp hông trước khi squat!', 'created_at': D(0) + 'T07:00:00Z'},
        ],
    }

AUDIT_JS = r"""() => {
  const sw = document.documentElement.scrollWidth;
  const iw = window.innerWidth;
  const overflow = sw > iw + 1;
  const smallTaps = [];
  const candidates = document.querySelectorAll('button, a.btn, a.tabbar-item, .tabbar a, .chip, .seg-btn, .skin-opt, .tour-help-tile, button.avatar-btn');
  for (const el of candidates) {
    if (el.offsetParent === null) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (el.classList.contains('card-dash-link') || el.hasAttribute('data-edit')) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.height < 43.5) {
      smallTaps.push({ tag: el.tagName, cls: el.className, text: (el.textContent || '').trim().slice(0, 30), h: Math.round(r.height * 10) / 10 });
    }
  }
  const smallFonts = [];
  const longPixelText = [];
  const moment = document.documentElement.getAttribute('data-moment') || 'calm';
  const mainEl = document.querySelector('main');
  if (mainEl) {
    const heads = mainEl.querySelectorAll('h1, h2, .tile-v, .num[style*="font-size:2"], .num[style*="font-size:3"], .num[style*="font-size: 2"], .num[style*="font-size: 3"], #animTonnage, #animDistance');
    for (const el of heads) {
      if (el.offsetParent === null) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const fs = parseFloat(cs.fontSize) || 0;
      if (fs < 17.5) {
        smallFonts.push({ text: (el.textContent || '').trim().slice(0, 25), fs, cls: el.className });
      }
    }
    const w = document.createTreeWalker(mainEl, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const txt = (n.textContent || '').trim();
      if (txt.length <= 40 || !/[A-Za-zÀ-ỹ]/.test(txt)) continue;
      const el = n.parentElement;
      if (!el || el.offsetParent === null) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const ff = (cs.fontFamily || '').toLowerCase();
      if (ff.includes('vt323') || ff.includes('press start')) {
        longPixelText.push({ text: txt.slice(0, 45), ff: cs.fontFamily });
      }
    }
  }
  const blockShadows = [];
  const accentBorders = new Set();
  const isNeutralOrBg = (col) => {
    const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/i.exec(col || '');
    if (!m) return true;
    const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
    const a = m[4] !== undefined ? Number(m[4]) : 1;
    if (a <= 0.05) return true;
    // Navy neutrals (#0F1530, #141E3E, #1D2B53, #243463, #3A4B78) & Cream/White/Gray neutrals
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    if (spread <= 28) return true;
    if (b >= r && b >= g && r <= 75 && g <= 95 && b <= 135) return true;
    return false;
  };
  if (moment === 'calm') {
    for (const el of document.querySelectorAll('body *')) {
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (el.closest('#workoutCelebration, #achievementCelebrationModal, #wrappedOverlay, #fsTimerOverlay, #introSplash')) continue;
      if (cs.boxShadow && cs.boxShadow !== 'none') {
        blockShadows.push({ tag: el.tagName, cls: String(el.className || '').slice(0, 40), bs: cs.boxShadow.slice(0, 40) });
      }
      if (el.closest('.eat-bar, .badge--ok, .badge--warn, .badge--danger, .badge--hot, .card--flag, .lvl--on, .lvl--near, .lvl--off, .grade--hit, .grade--over, .grade--under')) continue;
      for (const side of ['borderTop', 'borderRight', 'borderBottom', 'borderLeft']) {
        const bw = parseFloat(cs[side + 'Width']) || 0;
        if (bw < 0.5) continue;
        const bc = cs[side + 'Color'];
        if (!isNeutralOrBg(bc)) accentBorders.add(bc);
      }
    }
  }
  return {
    overflow, sw, iw, moment,
    smallTaps: smallTaps.slice(0, 5),
    smallFonts: smallFonts.slice(0, 5),
    longPixelText: longPixelText.slice(0, 5),
    blockShadowCount: blockShadows.length,
    blockShadows: blockShadows.slice(0, 5),
    accentBorderCount: accentBorders.size,
    accentBorders: [...accentBorders],
  };
}"""

def setup_ctx(browser, is_webkit, width=390, height=844):
    if is_webkit and width == 390:
        ctx = browser.new_context(**browser.playwright_devices['iPhone 13']) if hasattr(browser, 'playwright_devices') else browser.new_context(viewport={'width': width, 'height': height}, has_touch=True)
    else:
        ctx = browser.new_context(viewport={'width': width, 'height': height}, has_touch=is_webkit)
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=open(FAKE, encoding='utf-8').read()))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    return ctx

def login(pg, base, uid, route_hash):
    if not pg.url.startswith('http'):
        pg.goto(base + '#/login')
    pg.evaluate(
        "u => { document.getElementById('introSplash')?.remove(); sessionStorage.clear(); sessionStorage.setItem('dcoach_intro_shown', '1'); sessionStorage.setItem('dcoach_ach_checked_at', String(Date.now())); localStorage.setItem('dcoach_onboarded_v1', '1'); localStorage.setItem('dcoach_seen_version', 'v85'); localStorage.setItem('dcoach_tour_legacy_seen_v1', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } })); }",
        uid,
    )
    pg.goto(base + route_hash)
    pg.wait_for_timeout(350)

def goto_clean(pg, base, rhash):
    pg.evaluate("""() => {
      document.getElementById('achievementCelebrationModal')?.close?.();
      document.getElementById('achievementCelebrationModal')?.remove();
      for (const k of Object.keys(localStorage)) { if (k.startsWith('dcoach_draft_') || k === 'dcoach_active_session') localStorage.removeItem(k); }
    }""")
    if pg.locator('#confirmModal[open]').count():
        pg.click('#dlgConfirm')
        pg.wait_for_timeout(150)
    pg.goto(base + rhash)
    if pg.locator('#confirmModal[open]').count():
        pg.click('#dlgConfirm')
        pg.wait_for_timeout(150)
        pg.goto(base + rhash)
def settle(pg, sel='main'):
    try:
        pg.wait_for_selector(sel, timeout=5000)
    except Exception:
        pass
    pg.wait_for_timeout(350)

def build_overview(shots_dir, entries):
    if not entries:
        return
    cols = 4
    w, h = 240, 519
    pad = 14
    rows = (len(entries) + cols - 1) // cols
    canvas = Image.new('RGB', (cols * (w + pad) + pad, rows * (h + 26 + pad) + pad), (24, 24, 30))
    draw = ImageDraw.Draw(canvas)
    for idx, (label, path) in enumerate(entries):
        r, c = divmod(idx, cols)
        x = pad + c * (w + pad)
        y = pad + r * (h + 26 + pad)
        im = Image.open(path).convert('RGB').resize((w, h), Image.Resampling.LANCZOS)
        canvas.paste(im, (x, y))
        draw.text((x + 4, y + h + 4), label, fill=(235, 235, 240))
    canvas.save(os.path.join(shots_dir, 'overview.png'))

def main():
    port = '8787'
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', port, '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    base = f'http://localhost:{port}/coach/'
    results = []
    ok = lambda name, cond: (results.append(('PASS ' if cond else 'FAIL ') + name), print(('PASS ' if cond else 'FAIL ') + name, flush=True))

    try:
        with sync_playwright() as p:
            targets = ['chromium', 'webkit'] if args.browser == 'all' else [args.browser]
            for eng in targets:
                b = p.webkit.launch() if eng == 'webkit' else p.chromium.launch()
                # 1. Test at 375x812 (small mobile overflow & tap target checks)
                ctx = b.new_context(viewport={'width': 375, 'height': 812}, has_touch=(eng == 'webkit'))
                fake_body = open(FAKE, encoding='utf-8').read()
                ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_body))
                ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
                errs = []
                pg = ctx.new_page()
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto(base)
                pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", make_db())

                # Neon baseline check
                login(pg, base, 'a1', '#/client')
                settle(pg, 'main .card--hi')
                neon_state = pg.evaluate("""() => ({
                  skin: document.documentElement.getAttribute('data-skin'),
                  pxHidden: [...document.querySelectorAll('.px-only')].every(e => getComputedStyle(e).display === 'none'),
                  r: getComputedStyle(document.documentElement).getPropertyValue('--r').trim(),
                  fontsDisabled: !document.getElementById('pixelFontsCss') || document.getElementById('pixelFontsCss').disabled
                })""")
                ok(f'[{eng}] Neon mặc định giữ nguyên (data-skin=neon, .px-only ẩn, --r=20px)',
                   neon_state['skin'] == 'neon' and neon_state['pxHidden'] and neon_state['r'] == '20px' and neon_state['fontsDisabled'])

                # Switch skin at Profile -> reload persists
                pg.goto(base + '#/client/profile')
                settle(pg, '#skinPick')
                pg.click('#skinPick [data-skin-opt="pixel"]')
                pg.wait_for_timeout(200)
                after_click = pg.evaluate("() => [document.documentElement.getAttribute('data-skin'), localStorage.getItem('dcoach_skin')]")
                pg.reload()
                settle(pg, '#skinPick')
                after_reload = pg.evaluate("() => [document.documentElement.getAttribute('data-skin'), localStorage.getItem('dcoach_skin')]")
                ok(f'[{eng}] Đổi sang Pixel Arcade ở Hồ sơ & reload vẫn giữ',
                   after_click == ['pixel', 'pixel'] and after_reload == ['pixel', 'pixel'])

                # Verify Pixel ignores user tint + has pixel logo on topbar
                tint_logo = pg.evaluate("""() => {
                  const cs = getComputedStyle(document.documentElement);
                  const note = document.querySelector('#themePick .px-theme-note');
                  const logo = document.querySelector('.topbar img');
                  return {
                    tint: cs.getPropertyValue('--tint').trim().toUpperCase(),
                    noteVis: Boolean(note && getComputedStyle(note).display !== 'none'),
                    logoSrc: logo ? logo.getAttribute('src') : '',
                    zone: document.documentElement.getAttribute('data-zone'),
                  };
                }""")
                pg.evaluate("() => localStorage.setItem('dcoach_hue', '217')")
                pg.reload()
                settle(pg, '#skinPick')
                tint_after_hue = pg.evaluate("() => getComputedStyle(document.documentElement).getPropertyValue('--tint').trim().toUpperCase()")
                ok(f'[{eng}] Pixel bỏ qua màu tint người dùng (tint={tint_after_hue}, note={tint_logo["noteVis"]}) & logo pixel ({tint_logo["logoSrc"][:24]})',
                   tint_after_hue == tint_logo['tint'] and tint_logo['noteVis'] and tint_logo['logoSrc'].startswith('data:image/svg+xml'))

                # Check VT323 covers all 134 accented Vietnamese chars
                font_check = pg.evaluate("""async (chars) => {
                  await document.fonts.ready;
                  const missing = [];
                  for (const ch of chars) {
                    if (!document.fonts.check('19px "VT323"', ch)) missing.push(ch);
                  }
                  const c = document.createElement('canvas');
                  c.width = 48; c.height = 48;
                  const x = c.getContext('2d');
                  x.font = '28px "VT323", serif';
                  x.fillStyle = '#000';
                  x.fillText('ĐẶ', 2, 34);
                  const d1 = x.getImageData(0, 0, 48, 48).data;
                  x.clearRect(0, 0, 48, 48);
                  x.font = '28px serif';
                  x.fillText('ĐẶ', 2, 34);
                  const d2 = x.getImageData(0, 0, 48, 48).data;
                  let diff = 0;
                  for (let i = 3; i < d1.length; i += 4) if (Math.abs(d1[i] - d2[i]) > 20) diff++;
                  return { missing, diff };
                }""", VI_134)
                ok(f'[{eng}] Font VT323 tải cục bộ đủ 134 chữ tiếng Việt (diff={font_check["diff"]})',
                   len(font_check['missing']) == 0 and font_check['diff'] > 10)

                # Walk all screens in scope at 375px in Dark + Light modes
                screens = [
                    ('home', '#/client', 'main .card--hi'),
                    ('plan', '#/client/plan', 'main h1'),
                    ('log', '#/client/session/today', '#log'),
                    ('eat', '#/client/eat', '#ev'),
                    ('dash', '#/client/dash', '#charts'),
                    ('achievements', '#/client/achievements', '#badgesGrid'),
                    ('ai', '#/client/ai', '#aiView'),
                    ('checkin', '#/client/checkin', '#cv'),
                    ('profile', '#/client/profile', '#skinPick'),
                    ('tools', '#/tools', '#tools'),
                ]
                overflow_bad = []
                tap_bad = []
                font_bad = []
                long_px_bad = []
                shadow_bad = []
                accent_bad = []
                for mode in ('dark', 'light'):
                    print(f'[{eng}] auditing {mode} screens...', flush=True)
                    pg.evaluate("m => { localStorage.setItem('dcoach_theme_mode', m); }", mode)
                    pg.reload()
                    settle(pg, 'main')
                    for sname, rhash, sel in screens:
                        print(f'  [{eng}] {mode}/{sname}', flush=True)
                        goto_clean(pg, base, rhash)
                        settle(pg, sel)
                        if sname == 'achievements' and mode == 'dark':
                            ach_px = pg.evaluate("() => [...document.querySelectorAll('#badgesGrid img')].filter(i => (i.getAttribute('src') || '').includes('/coach/img/ach/pixel/')).length")
                            mom_ach = pg.evaluate("() => document.documentElement.getAttribute('data-moment')")
                            ok(f'[{eng}] Thành tựu skin pixel dùng đủ 54 hình pixel ({ach_px}, moment={mom_ach})', ach_px == 54 and mom_ach == 'arcade')
                        if sname == 'log':
                            # Start rest timer & open tools sheet
                            done_btn = pg.locator('#log [data-done]').first
                            if done_btn.count():
                                done_btn.click()
                                pg.wait_for_timeout(150)
                        aud = pg.evaluate(AUDIT_JS)
                        if aud['overflow']:
                            overflow_bad.append((mode, sname, aud['sw'], aud['iw']))
                        if aud['smallTaps']:
                            tap_bad.append((mode, sname, aud['smallTaps']))
                        if aud['smallFonts']:
                            font_bad.append((mode, sname, aud['smallFonts']))
                        if aud['longPixelText']:
                            long_px_bad.append((mode, sname, aud['longPixelText']))
                        if aud['moment'] == 'calm':
                            if aud['blockShadowCount'] > 2:
                                shadow_bad.append((mode, sname, aud['blockShadowCount'], aud['blockShadows']))
                            if aud['accentBorderCount'] > 1:
                                accent_bad.append((mode, sname, aud['accentBorderCount'], aud['accentBorders']))
                        if sname == 'log':
                            pg.locator('#rskip').click() if pg.locator('#rskip').count() else None
                            pg.click('#btnLogTools')
                            settle(pg, '#toolsSheetBody #tools')
                            aud_sheet = pg.evaluate(AUDIT_JS)
                            if aud_sheet['overflow']:
                                overflow_bad.append((mode, 'tools_sheet', aud_sheet['sw'], aud_sheet['iw']))
                            pg.click('#toolsSheetClose')
                            # Hoàn tác set tick & tải lại sạch để thoát leaveGuard
                            pg.locator('#log [data-done]').first.click()
                            pg.wait_for_timeout(120)
                            pg.evaluate("() => { for (const k of Object.keys(localStorage)) { if (k.startsWith('dcoach_draft_') || k === 'dcoach_active_session') localStorage.removeItem(k); } }")
                            pg.reload()
                            settle(pg, '#log')

                # Circuit fullscreen timer
                if eng == 'webkit':
                    pg.reload()
                    settle(pg, 'main')
                pg.goto(base + '#/client/session/circuit')
                settle(pg, '[data-fs-timer]')
                pg.click('[data-fs-timer]')
                settle(pg, '#fsTimerOverlay')
                aud_fs = pg.evaluate(AUDIT_JS)
                if aud_fs['overflow']:
                    overflow_bad.append(('dark', 'fs_timer', aud_fs['sw'], aud_fs['iw']))
                pg.click('[data-fs-close]')

                # Tour grouped step with numbered pins
                if eng == 'webkit':
                    pg.close()
                    pg = ctx.new_page()
                    pg.on('pageerror', lambda e: errs.append(str(e)))
                    login(pg, base, 'a1', '#/client')
                pg.goto(base + '#/client')
                settle(pg, 'main .card--hi')
                pg.evaluate("""async () => {
                  await import('/coach/js/lib/tourSteps.js');
                  const { startTour } = await import('/coach/js/lib/tour.js');
                  startTour('client_app_tour');
                }""")
                settle(pg, '#tourNext')
                pg.click('#tourNext')
                settle(pg, '.tour-pin')
                tour_pins = pg.locator('.tour-pin').count()
                ok(f'[{eng}] Tour hướng dẫn bước nhóm & pin số hiển thị dưới skin Pixel ({tour_pins} pins)', tour_pins >= 1)
                pg.click('#tourSkip')

                # Coach home, Coach client hub, Coach account sheet
                login(pg, base, 'c1', '#/coach')
                settle(pg, '#group')
                aud_ch = pg.evaluate(AUDIT_JS)
                if aud_ch['overflow']:
                    overflow_bad.append(('dark', 'coach_home', aud_ch['sw'], aud_ch['iw']))
                pg.click('#btnAvatar')
                settle(pg, '#accountSheet #skinPick')
                coach_has_skin = pg.locator('#accountSheet #skinPick [data-skin-opt]').count() == 2
                pg.click('#actCloseSheet')
                pg.goto(base + '#/coach/client/a1')
                settle(pg, '.client-tabs')
                aud_cc = pg.evaluate(AUDIT_JS)
                if aud_cc['overflow']:
                    overflow_bad.append(('dark', 'coach_client', aud_cc['sw'], aud_cc['iw']))

                ok(f'[{eng}] Coach Tài khoản có bộ chọn Phong cách (2 ô)', coach_has_skin)
                ok(f'[{eng}] Không tràn ngang ở 375px (Dark & Light) across all screens ({overflow_bad})', len(overflow_bad) == 0)
                ok(f'[{eng}] Mọi ô bấm trong phạm vi >= 44px ({tap_bad})', len(tap_bad) == 0)
                ok(f'[{eng}] Tiêu đề/số lớn Pixel VT323 >= 18px ({font_bad})', len(font_bad) == 0)
                ok(f'[{eng}] Không đoạn > 40 ký tự dùng font pixel ({long_px_bad})', len(long_px_bad) == 0)
                ok(f'[{eng}] Màn thường Pixel nhẹ giữ <= 2 box-shadow khối ({shadow_bad})', len(shadow_bad) == 0)
                ok(f'[{eng}] Màn thường Pixel nhẹ giữ <= 1 màu viền nhấn ({accent_bad})', len(accent_bad) == 0)
                ok(f'[{eng}] Không lỗi JS ({errs[:2]})', len(errs) == 0)

                # Capture 390x844 screenshots on Chromium when --capture
                if args.capture and eng == 'chromium':
                    os.makedirs(SHOTS_DIR, exist_ok=True)
                    ctx2 = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=False)
                    ctx2.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_body))
                    ctx2.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
                    sp = ctx2.new_page()
                    sp.goto(base)
                    sp.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); localStorage.setItem('dcoach_skin', 'pixel'); localStorage.setItem('dcoach_theme_mode', 'dark'); }", make_db())
                    sp.reload()
                    entries = []
                    def snap(fname, sel='main'):
                        settle(sp, sel)
                        sp.evaluate("""async () => {
                          for (const img of document.images) {
                            if (img.loading === 'lazy') img.loading = 'eager';
                            if (!img.complete) await new Promise(res => { img.addEventListener('load', res, { once: true }); img.addEventListener('error', res, { once: true }); setTimeout(res, 1200); });
                          }
                        }""")
                        sp.wait_for_timeout(250)
                        p_out = os.path.join(SHOTS_DIR, fname)
                        sp.screenshot(path=p_out)
                        entries.append((fname.replace('.png', ''), p_out))

                    login(sp, base, 'a1', '#/client')
                    snap('01_home_dark.png', 'main .card--hi')
                    sp.evaluate("() => { localStorage.setItem('dcoach_theme_mode','light'); }")
                    sp.reload()
                    snap('02_home_light.png', 'main .card--hi')
                    sp.evaluate("() => { localStorage.setItem('dcoach_theme_mode','dark'); }")
                    sp.reload()
                    goto_clean(sp, base, '#/client/plan')
                    snap('03_plan_dark.png', 'main h1')
                    goto_clean(sp, base, '#/client/session/today')
                    settle(sp, '#log [data-done]')
                    sp.locator('#log [data-done]').first.click()
                    snap('04_log_rest_dark.png', '#restbar')
                    sp.click('#btnLogTools')
                    snap('05_tools_sheet_dark.png', '#toolsSheetBody #tools')
                    sp.click('#toolsSheetClose')
                    sp.locator('#log [data-done]').first.click()
                    sp.wait_for_timeout(120)
                    goto_clean(sp, base, '#/client/session/circuit')
                    settle(sp, '[data-fs-timer]')
                    sp.click('[data-fs-timer]')
                    snap('06_circuit_fs_dark.png', '#fsTimerOverlay')
                    sp.click('[data-fs-close]')
                    goto_clean(sp, base, '#/client/eat')
                    snap('07_eat_dark.png', '#ev')
                    goto_clean(sp, base, '#/client/dash')
                    snap('08_dash_dark.png', '#charts')
                    goto_clean(sp, base, '#/client/achievements')
                    snap('09_achievements_dark.png', '#badgesGrid')
                    sp.locator('#badgesGrid').scroll_into_view_if_needed()
                    snap('09b_ach_grid_dark.png', '#badgesGrid')
                    sp.evaluate("() => { localStorage.setItem('dcoach_theme_mode','light'); }")
                    sp.reload()
                    snap('10_achievements_light.png', '#badgesGrid')
                    goto_clean(sp, base, '#/client/eat')
                    snap('17_eat_light.png', '#ev')
                    goto_clean(sp, base, '#/client/dash')
                    snap('18_dash_light.png', '#charts')
                    goto_clean(sp, base, '#/client/ai')
                    snap('19_ai_light.png', '#aiView')
                    goto_clean(sp, base, '#/client/profile')
                    sp.locator('#skinPick').scroll_into_view_if_needed()
                    snap('20_profile_light.png', '#skinPick')
                    sp.evaluate("() => { localStorage.setItem('dcoach_theme_mode','dark'); }")
                    sp.reload()
                    goto_clean(sp, base, '#/client/ai')
                    snap('11_ai_dark.png', '#aiView')
                    goto_clean(sp, base, '#/client/checkin')
                    snap('12_checkin_dark.png', '#cv')
                    goto_clean(sp, base, '#/client/profile')
                    sp.locator('#skinPick').scroll_into_view_if_needed()
                    snap('13_profile_dark.png', '#skinPick')
                    sp.goto(base + '#/client')
                    settle(sp, 'main .card--hi')
                    sp.evaluate("async () => { await import('/coach/js/lib/tourSteps.js'); const { startTour } = await import('/coach/js/lib/tour.js'); startTour('client_app_tour'); }")
                    settle(sp, '#tourNext')
                    sp.click('#tourNext')
                    snap('14_tour_dark.png', '.tour-pin')
                    sp.click('#tourSkip')
                    login(sp, base, 'c1', '#/coach')
                    snap('15_coach_home_dark.png', '#group')
                    sp.goto(base + '#/coach/client/a1')
                    snap('16_coach_client_dark.png', '.client-tabs')
                    # Game moments: STAGE CLEAR & ITEM GET (từ tài khoản khách hàng)
                    login(sp, base, 'a1', '#/client/session/today')
                    settle(sp, '#log')
                    sp.evaluate("""() => {
                      const main = document.querySelector('main');
                      if (!main || document.getElementById('workoutCelebration')) return;
                      const wrap = document.createElement('div');
                      wrap.className = 'card card--hi center px-game-moment';
                      wrap.id = 'workoutCelebration';
                      wrap.style.cssText = 'margin:12px 0;padding:24px 16px;position:relative;overflow:hidden';
                      wrap.innerHTML = '<div class="px-only px-label px-stage-clear">STAGE CLEAR</div><div class="celebrate-label small muted" style="letter-spacing:0.08em;text-transform:uppercase;margin-bottom:14px;font-weight:700;color:var(--tint)">Buổi tập đã hoàn thành!</div><div class="art-frame center" style="margin:0 auto;display:flex;justify-content:center"><img src="/coach/img/art/eq/xe-buyt.webp" width="180" height="180" style="width:55%;max-width:180px;aspect-ratio:1/1;object-fit:contain;margin:0 auto"></div><div class="num" style="margin-top:16px;font-size:36px;color:var(--tint)">4.250 kg</div>';
                      main.prepend(wrap);
                    }""")
                    snap('21_moment_stage_clear.png', '#workoutCelebration')
                    sp.evaluate("""async () => {
                      document.getElementById('workoutCelebration')?.remove();
                      const { BADGES, showAchievementModal } = await import('/coach/js/lib/achievements.js');
                      if (typeof showAchievementModal === 'function') {
                        showAchievementModal([{ badge: BADGES[0], tier: 'silver', isNew: true }]);
                      }
                    }""")
                    snap('22_moment_item_get.png', '#achievementCelebrationModal[open]')
                    sp.evaluate("() => { document.getElementById('achievementCelebrationModal')?.close?.(); document.getElementById('achievementCelebrationModal')?.remove?.(); }")
                    # Login pixel screen + logo preview
                    sp.evaluate("() => { sessionStorage.clear(); sessionStorage.setItem('dcoach_intro_shown', '1'); }")
                    sp.goto(base + '#/login')
                    snap('00_login_pixel_dark.png', 'form#f')
                    ctx2.close()
                    # Copy/compose logo preview into 037c_shots/
                    try:
                        im_lg = Image.open(os.path.join(ROOT, 'coach', 'img', 'logo-pixel-512.png')).convert('RGBA')
                        im_bg = Image.new('RGB', (560, 560), (29, 43, 83))
                        im_bg.paste(im_lg, (24, 24), im_lg)
                        im_bg.save(os.path.join(SHOTS_DIR, 'logo_pixel_preview.png'))
                    except Exception:
                        pass
                    # Build pixel_037b_vs_037c.png (Home, Eat, Dash: 037b left vs 037c right)
                    try:
                        pairs = [('Home', '01_home_dark.png'), ('Eat', '07_eat_dark.png'), ('Dash', '08_dash_dark.png')]
                        cw, ch, gap, top_h = 390, 844, 16, 36
                        comp = Image.new('RGB', (cw * 2 + gap * 3, (ch + top_h) * len(pairs) + gap), (18, 22, 36))
                        cdraw = ImageDraw.Draw(comp)
                        for idx, (lbl, fn) in enumerate(pairs):
                            y0 = gap + idx * (ch + top_h)
                            p_b = os.path.join(SHOTS_037B_DIR, fn)
                            p_c = os.path.join(SHOTS_DIR, fn)
                            if os.path.exists(p_b) and os.path.exists(p_c):
                                cdraw.text((gap, y0 + 6), f'{lbl} — 037b (Truoc)', fill=(255, 200, 140))
                                cdraw.text((gap * 2 + cw, y0 + 6), f'{lbl} — 037c (Pixel nhe)', fill=(160, 255, 190))
                                comp.paste(Image.open(p_b).convert('RGB').resize((cw, ch)), (gap, y0 + top_h - 8))
                                comp.paste(Image.open(p_c).convert('RGB').resize((cw, ch)), (gap * 2 + cw, y0 + top_h - 8))
                        comp.save(os.path.join(SHOTS_DIR, 'pixel_037b_vs_037c.png'))
                    except Exception as ex:
                        print('WARN vs sheet:', ex)
                    build_overview(SHOTS_DIR, entries)
                    print(f'Saved {len(entries)} screenshots + overview.png to {SHOTS_DIR}')

                b.close()
    finally:
        srv.terminate()

    print('\n'.join(results))
    passed = sum(1 for r in results if r.startswith('PASS'))
    print(f'{passed}/{len(results)} PASS')
    if passed != len(results):
        sys.exit(1)

if __name__ == '__main__':
    main()
