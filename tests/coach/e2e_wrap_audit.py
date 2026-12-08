# DINO-037b — Rà lỗi xuống dòng xấu (360, 375, 390 × neon/pixel × dark/light)
# Chạy: py tests/coach/e2e_wrap_audit.py [--mode before|after] [--port 8789]
import argparse
import datetime
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
REPORTS_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports')
SHOTS_DIR = os.path.join(REPORTS_DIR, '037b_shots')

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
            {'id': 'mm2', 'client_id': 'a1', 'context_type': 'general', 'context_id': None, 'author_id': 'c1', 'body': 'Tuần này nhớ ngủ đủ giấc và uống đủ 2,5 lít nước mỗi ngày nhé!', 'created_at': D(0) + 'T07:30:00Z'},
        ],
    }

WRAP_AUDIT_JS = """() => {
  const issues = [];
  const iw = window.innerWidth;
  const sw = document.documentElement.scrollWidth;
  if (sw > iw + 2) {
    issues.push({ kind: 'page_overflow', sel: 'documentElement', text: `scrollWidth=${sw} > innerWidth=${iw}` });
  }

  function selOf(el) {
    if (!el || !el.tagName) return '';
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = (typeof el.className === 'string' ? el.className : '').trim().split(/\\s+/).filter(Boolean).slice(0, 2);
    if (cls.length) s += '.' + cls.join('.');
    return s;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest('[hidden], [aria-hidden="true"]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function getLineStrings(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const pieces = [];
    let tn;
    while ((tn = walker.nextNode())) {
      const parent = tn.parentElement;
      if (!parent || !isVisible(parent)) continue;
      if (parent.closest('.px-only') && getComputedStyle(parent.closest('.px-only')).display === 'none') continue;
      const val = tn.textContent || '';
      if (!val.trim()) continue;
      // Scan word/token offsets using Range
      const re = /\\S+/g;
      let m;
      while ((m = re.exec(val))) {
        const range = document.createRange();
        range.setStart(tn, m.index);
        range.setEnd(tn, m.index + m[0].length);
        const rects = [...range.getClientRects()].filter(rr => rr.width > 0 && rr.height > 0);
        if (!rects.length) continue;
        // If single token itself splits across lines (e.g. long word/date wrap)
        const top = Math.round(rects[0].top / 4) * 4;
        const botTop = Math.round(rects[rects.length - 1].top / 4) * 4;
        pieces.push({ word: m[0], top, botTop, bottom: rects[rects.length - 1].bottom, left: rects[0].left, right: rects[rects.length - 1].right });
      }
    }
    if (!pieces.length) return [];
    const lines = [];
    for (const p of pieces) {
      let line = lines.find(l => Math.abs(l.top - p.top) <= 6);
      if (!line) { line = { top: p.top, tokens: [] }; lines.push(line); }
      line.tokens.push(p.word);
    }
    lines.sort((a, b) => a.top - b.top);
    return lines;
  }

  // Scope to foreground modal/overlay when open so underlying background screen is not re-audited
  const activeOverlay = document.querySelector('#sharePreviewOverlay, #wrappedOverlay, #toolsSheet, #fsTimerOverlay, #accountSheet[open], #tourOverlay');
  const rootEl = activeOverlay || document;

  // 1. Buttons, chips, tabs, labels, headings should not wrap awkwardly into 2+ lines
  const singleLineCandidates = rootEl.querySelectorAll(
    'button, a.btn, .chip, .tab, .tabbar-item, .seg-btn, .badge, .pill, h1, h2, .card-title, .prog-sec-h'
  );
  const UNIT_RE = /^(kg|km|kcal|g|phút|bước|%|giây|buổi|tuần|ngày|vòng|hiệp|m|cm|rep|lít|bữa|lần|chặng|bao|chiếc|con)[.,!?:)]*$/i;
  const NUM_END_RE = /[\\d/%]$/;

  for (const el of singleLineCandidates) {
    if (!isVisible(el)) continue;
    if (el.closest('[data-wrap-ok]')) continue;
    // Skip intentionally multi-line composite cards that act as buttons
    if (el.classList.contains('skin-opt') || el.classList.contains('tour-help-tile') || el.classList.contains('rec-card') || el.classList.contains('mood-btn')) continue;
    // Skip fullscreen overlay secondary hints or long coach prompts in H2 inside wrapped story if long title
    if (el.classList.contains('wrapped-title') && (el.textContent || '').trim().length > 26) continue;
    // If button has explicit stacked sub-label (.btn-sub / .px-btn-sub), inspect main span cleanly
    const sub = el.querySelector('.btn-sub, .px-btn-sub, .px-btn-tag');
    if (sub && el.querySelector('.btn-main')) {
      const mLines = getLineStrings(el.querySelector('.btn-main'));
      if (mLines.length >= 2) {
        issues.push({ kind: 'multi_line_cta', sel: selOf(el) + ' .btn-main', text: mLines.map(l => l.tokens.join(' ')).join(' / ') });
      }
      continue;
    }
    const lines = getLineStrings(el);
    if (lines.length >= 2) {
      const txt = lines.map(l => l.tokens.join(' ')).join(' / ');
      // Allow H1/H2 only if long > 28 chars AND clean balance without orphan
      if ((el.tagName === 'H1' || el.tagName === 'H2') && (el.textContent || '').trim().length > 28) {
        if (lines[lines.length - 1].tokens.length === 1) {
          issues.push({ kind: 'orphan_word', sel: selOf(el), text: txt });
        }
      } else {
        issues.push({ kind: 'multi_line_cta', sel: selOf(el), text: txt });
      }
    }
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 3 && cs.overflowX !== 'hidden' && cs.overflow !== 'hidden') {
      issues.push({ kind: 'text_overflow', sel: selOf(el), text: (el.textContent || '').trim().slice(0, 60) });
    }
  }

  // 2. Paragraphs, subtexts, list items, hints: orphan last word & split number+unit
  const blockCandidates = rootEl.querySelectorAll(
    'main p, main .small, main .muted, main .sub, main .card-sub, main li, main li > div, .tour-text, .sheet p, .sheet .small, #wrappedOverlay p, #wrappedOverlay .wrapped-sub, #wrappedOverlay .wrapped-pill, #sharePreviewOverlay .small'
  );
  for (const el of blockCandidates) {
    if (!isVisible(el)) continue;
    // Skip containers that wrap nested children/rows to avoid double-reporting
    if (el.querySelector('p, li, button, .btn, .chip, div')) continue;
    // Skip row--between counters when inside flex row where left+right are sibling spans
    if (el.classList.contains('row') && el.classList.contains('row--between')) continue;
    const raw = (el.textContent || '').trim();
    if (!raw) continue;
    const lines = getLineStrings(el);
    if (lines.length >= 2) {
      const lastTokens = lines[lines.length - 1].tokens;
      const allTokensCount = lines.reduce((a, b) => a + b.tokens.length, 0);
      if (lastTokens.length === 1 && allTokensCount >= 4) {
        issues.push({
          kind: 'orphan_word',
          sel: selOf(el),
          text: lines.map(l => l.tokens.join(' ')).join(' / '),
        });
      }
      for (let i = 0; i < lines.length - 1; i++) {
        const prevEnd = lines[i].tokens[lines[i].tokens.length - 1] || '';
        const nextStart = lines[i + 1].tokens[0] || '';
        if (NUM_END_RE.test(prevEnd) && UNIT_RE.test(nextStart)) {
          issues.push({
            kind: 'split_num_unit',
            sel: selOf(el),
            text: `${prevEnd} / ${nextStart} (${raw.slice(0, 48)})`,
          });
        }
        if (/^(Tuần|Tháng|Tập|Buổi|Hiệp|Vòng|Cấp)$/i.test(prevEnd) && /^\\d/.test(nextStart)) {
          issues.push({
            kind: 'split_num_unit',
            sel: selOf(el),
            text: `${prevEnd} / ${nextStart} (${raw.slice(0, 48)})`,
          });
        }
      }
    }
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 3 && cs.overflowX !== 'hidden' && cs.overflow !== 'hidden') {
      issues.push({ kind: 'text_overflow', sel: selOf(el), text: raw.slice(0, 60) });
    }
  }

  // 3. Check FAB overlap with cards when not in overlay
  const fab = activeOverlay ? null : document.getElementById('btnNewAdhoc');
  if (fab && isVisible(fab)) {
    const fr = fab.getBoundingClientRect();
    const cards = document.querySelectorAll('main .card, main .coach-msg, main .hero-card');
    for (const c of cards) {
      if (!isVisible(c)) continue;
      const cr = c.getBoundingClientRect();
      const hit = !(fr.right < cr.left || fr.left > cr.right || fr.bottom < cr.top || fr.top > cr.bottom);
      if (hit) {
        issues.push({ kind: 'fab_overlap', sel: selOf(c), text: `#btnNewAdhoc overlaps ${selOf(c)}` });
      }
    }
  }

  // Deduplicate by kind+sel+text
  const seen = new Set();
  return issues.filter(it => {
    const k = it.kind + '|' + it.sel + '|' + it.text;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}"""

def login(pg, base, uid, route_hash):
    if not pg.url.startswith('http'):
        pg.goto(base + '#/login')
    pg.evaluate(
        "u => { document.getElementById('introSplash')?.remove(); sessionStorage.clear(); sessionStorage.setItem('dcoach_intro_shown', '1'); localStorage.setItem('dcoach_onboarded_v1', '1'); localStorage.setItem('dcoach_tour_legacy_seen_v1', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } })); }",
        uid,
    )
    pg.goto(base + route_hash)
    pg.wait_for_timeout(320)

def settle(pg, sel='main'):
    try:
        pg.wait_for_selector(sel, timeout=3000)
    except Exception:
        pass
    pg.wait_for_timeout(120)

def run_audit(mode_arg, port):
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    base = f'http://localhost:{port}/coach/'
    fake_body = open(FAKE, encoding='utf-8').read()
    all_findings = []
    before_shots_done = False

    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            for width in (360, 375, 390):
                for skin in ('neon', 'pixel'):
                    for theme in ('dark', 'light'):
                        print(f'  auditing {width}px {skin}/{theme}...', flush=True)
                        ctx = b.new_context(viewport={'width': width, 'height': 844}, has_touch=False)
                        pg_tout = ctx.set_default_timeout(6000)
                        ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_body))
                        ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
                        pg = ctx.new_page()
                        pg.goto(base)
                        pg.evaluate(
                            "([d, s, t]) => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); localStorage.setItem('dcoach_skin', s); localStorage.setItem('dcoach_theme_mode', t); }",
                            [make_db(), skin, theme],
                        )
                        pg.reload()
                        login(pg, base, 'a1', '#/client')
                        settle(pg, 'main .card--hi')

                        def audit_screen(label):
                            if skin == 'pixel':
                                pg.evaluate("() => document.fonts && document.fonts.ready")
                            res = pg.evaluate(WRAP_AUDIT_JS)
                            for it in res:
                                all_findings.append({
                                    'width': width, 'skin': skin, 'theme': theme,
                                    'screen': label, **it,
                                })

                        # Scroll bottom on home so FAB overlap is tested honestly
                        pg.evaluate("() => window.scrollTo(0, document.body.scrollHeight)")
                        pg.wait_for_timeout(120)
                        audit_screen('home')
                        pg.evaluate("() => window.scrollTo(0, 0)")

                        # Capture 6 Neon before/after reference screens at 390 dark on demand
                        if width == 390 and skin == 'neon' and theme == 'dark' and not before_shots_done:
                            os.makedirs(SHOTS_DIR, exist_ok=True)
                            prefix = '_neon_before_' if mode_arg == 'before' else '_neon_after_'
                            pg.evaluate("() => window.scrollTo(0, document.body.scrollHeight)")
                            pg.wait_for_timeout(120)
                            pg.screenshot(path=os.path.join(SHOTS_DIR, prefix + '1_home.png'))

                        client_screens = [
                            ('plan', '#/client/plan', 'main h1'),
                            ('eat', '#/client/eat', '#ev'),
                            ('dash', '#/client/dash', '#charts'),
                            ('achievements', '#/client/achievements', '#badgesGrid'),
                            ('ai', '#/client/ai', '#aiView'),
                            ('checkin', '#/client/checkin', '#cv'),
                            ('profile', '#/client/profile', '#skinPick'),
                            ('log', '#/client/session/today', '#log'),
                        ]
                        for sname, rhash, sel in client_screens:
                            pg.goto(base + rhash)
                            settle(pg, sel)
                            audit_screen(sname)
                            if width == 390 and skin == 'neon' and theme == 'dark':
                                prefix = '_neon_before_' if mode_arg == 'before' else '_neon_after_'
                                if sname == 'eat': pg.screenshot(path=os.path.join(SHOTS_DIR, prefix + '2_eat.png'))
                                elif sname == 'achievements': pg.screenshot(path=os.path.join(SHOTS_DIR, prefix + '3_achievements.png'))
                                elif sname == 'profile': pg.screenshot(path=os.path.join(SHOTS_DIR, prefix + '4_profile.png'))
                                elif sname == 'log': pg.screenshot(path=os.path.join(SHOTS_DIR, prefix + '5_log.png'))

                            if sname == 'log':
                                pg.click('#btnLogTools')
                                settle(pg, '#toolsSheetBody #tools')
                                audit_screen('tools_sheet')
                                pg.click('#toolsSheetClose')

                        # Circuit fullscreen timer
                        pg.goto(base + '#/client/session/circuit')
                        settle(pg, '[data-fs-timer]')
                        pg.click('[data-fs-timer]')
                        settle(pg, '#fsTimerOverlay')
                        audit_screen('circuit_fs')
                        pg.click('[data-fs-close]')

                        # Tour modal
                        pg.goto(base + '#/client')
                        settle(pg, 'main .card--hi')
                        pg.evaluate("async () => { await import('/coach/js/lib/tourSteps.js'); const { startTour } = await import('/coach/js/lib/tour.js'); startTour('client_app_tour'); }")
                        settle(pg, '#tourCard:not([hidden])')
                        audit_screen('tour')
                        pg.click('#tourSkip')

                        # Wrapped + Share sheet modals
                        pg.evaluate("""async () => {
                          const { openWrappedStory } = await import('/coach/js/views/shared/wrapped.js');
                          openWrappedStory({
                            summary: {
                              weekStart: '2026-11-30', weekLabel: '30/11 - 06/12', hasActivity: true,
                              completedCount: 4, plannedCount: 4, totalVolumeKg: 4850, totalKm: 12.5, streak: 5,
                              prs: [{ exerciseName: 'Squat tạ đòn', best1RM: 125 }],
                              badgesEarned: [{ title: 'Khởi hành', group: 'workouts', image: '/coach/img/art/ach/workouts-1.webp' }],
                              topMuscle: { label: 'Thân dưới', sets: 18, exercises: [{ name: 'Squat', sets: 9 }] },
                              proteinGoalDays: 5, avgSteps: 8200,
                            },
                            fullName: 'Nguyễn Văn Minh',
                            canShare: true,
                          });
                        }""")
                        settle(pg, '#wrappedOverlay')
                        audit_screen('wrapped_s1')
                        for _ in range(4):
                            pg.keyboard.press('ArrowRight')
                            pg.wait_for_timeout(80)
                        audit_screen('wrapped_s5')
                        if pg.locator('#btnWrappedShare').is_visible():
                            pg.click('#btnWrappedShare')
                            settle(pg, '#btnShareClose')
                            audit_screen('share_sheet')
                            pg.click('#btnShareClose')
                        pg.click('#btnWrappedClose')

                        # Coach home + client + account
                        login(pg, base, 'c1', '#/coach')
                        settle(pg, '#group')
                        audit_screen('coach_home')
                        if width == 390 and skin == 'neon' and theme == 'dark':
                            prefix = '_neon_before_' if mode_arg == 'before' else '_neon_after_'
                            pg.screenshot(path=os.path.join(SHOTS_DIR, prefix + '6_coach_home.png'))
                            before_shots_done = True
                        pg.goto(base + '#/coach/client/a1')
                        settle(pg, '.client-tabs')
                        audit_screen('coach_client')
                        pg.click('#btnAvatar')
                        settle(pg, '#accountSheet #skinPick')
                        audit_screen('account_sheet')
                        pg.click('#actCloseSheet')

                        ctx.close()
            b.close()
    finally:
        srv.terminate()

    out_name = '037b_wrap_before.md' if mode_arg == 'before' else '037b_wrap_after.md'
    os.makedirs(REPORTS_DIR, exist_ok=True)
    out_path = os.path.join(REPORTS_DIR, out_name)

    lines = [
        f'# DINO-037b Wrap Audit ({mode_arg.upper()})',
        '',
        f'- Tổng lỗi phát hiện (360/375/390 × neon/pixel × dark/light): **{len(all_findings)}**',
        f'- Ở 375px: **{sum(1 for f in all_findings if f["width"] == 375)}** · Ở 390px: **{sum(1 for f in all_findings if f["width"] == 390)}** · Ở 360px: **{sum(1 for f in all_findings if f["width"] == 360)}**',
        '',
        '| Width | Skin | Theme | Screen | Kind | Selector | Text |',
        '|---|---|---|---|---|---|---|',
    ]
    for f in all_findings:
        txt = f['text'].replace('|', '\\|').replace('\n', ' ')
        lines.append(f"| {f['width']} | {f['skin']} | {f['theme']} | {f['screen']} | {f['kind']} | `{f['sel']}` | {txt[:90]} |")

    with open(out_path, 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(lines) + '\n')

    w375_390 = [f for f in all_findings if f['width'] in (375, 390)]
    print(f'Wrap audit ({mode_arg}): total={len(all_findings)}, w375+390={len(w375_390)}, w360={len(all_findings) - len(w375_390)} -> {out_path}')
    if mode_arg == 'after':
        try:
            from PIL import Image, ImageDraw
            for idx, suffix in enumerate(['1_home', '2_eat', '3_achievements', '4_profile', '5_log', '6_coach_home'], 1):
                bp = os.path.join(SHOTS_DIR, f'_neon_before_{suffix}.png')
                ap = os.path.join(SHOTS_DIR, f'_neon_after_{suffix}.png')
                if os.path.exists(bp) and os.path.exists(ap):
                    ib = Image.open(bp).convert('RGB')
                    ia = Image.open(ap).convert('RGB')
                    w, h = ib.size
                    pad = 12
                    pair = Image.new('RGB', (w * 2 + pad * 3, h + 34), (16, 18, 28))
                    dr = ImageDraw.Draw(pair)
                    dr.text((pad, 8), f'NEON BEFORE ({suffix})', fill=(255, 119, 168))
                    dr.text((w + pad * 2, 8), f'NEON AFTER ({suffix})', fill=(0, 228, 54))
                    pair.paste(ib, (pad, 28))
                    pair.paste(ia, (w + pad * 2, 28))
                    pair.save(os.path.join(SHOTS_DIR, f'neon_pair_{suffix}.png'))
        except Exception as exc:
            print('Pair stitch skip:', exc)
        if len(w375_390) > 0:
            for f in w375_390[:20]:
                print('  FAIL:', f)
            sys.exit(1)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--mode', choices=['before', 'after'], default='after')
    parser.add_argument('--port', type=int, default=8789)
    args = parser.parse_args()
    run_audit(args.mode, args.port)
