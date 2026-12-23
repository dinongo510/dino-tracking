# DINO-033 — Screenshot Before/After/Compare/DarkCheck & Kiểm tra tương phản chế độ Sáng + bất biến chế độ Tối
# Chạy: py tests/coach/e2e_light_033.py [--capture before|after] [--browser chromium|webkit|all]
import argparse
import os
import subprocess
import sys
import time
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
SHOTS_BASE = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '033_shots')

parser = argparse.ArgumentParser()
parser.add_argument('--capture', choices=['before', 'after', 'fix'], default=None)
parser.add_argument('--browser', choices=['chromium', 'webkit', 'all'], default='all')
args, _ = parser.parse_known_args()

# Chủ nhật 06/12/2026 19:00 UTC+7 -> hiện Wrapped Story & số liệu tuần đẹp
FIXED_UTC = '2026-12-06T12:00:00Z'
TODAY = '2026-12-06'
MOCK_DATE_JS = f"""
(() => {{
  const Fixed = Date.parse('{FIXED_UTC}');
  const Orig = window.Date;
  class MockDate extends Orig {{
    constructor(...a) {{ super(...(a.length ? a : [Fixed])); }}
    static now() {{ return Fixed; }}
  }}
  window.Date = MockDate;
}})();
"""

def make_db():
    return {
        'profiles': [
            {'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
            {'id': 'a1', 'role': 'client', 'full_name': 'Nguyễn Văn Minh', 'phone': '0901234567', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-10-01'},
            {'id': 'a2', 'role': 'client', 'full_name': 'Trần Thảo Vy', 'phone': '0907654321', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-10-15'},
        ],
        'health_intakes': [{
            'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-25', 'goal': 'recomp',
            'sex': 'male', 'dob': '1995-05-12', 'active_days_60min': 4,
            'parq_flag': False, 'return_cleared': True,
            'parq': {}, 'lifestyle': {'experience': 'Trung bình'}, 'diet': {},
        }],
        'exercises': [
            {'id': 'ex1', 'name_en': 'Barbell Back Squat', 'name_vi': 'Squat tạ đòn', 'category': 'strength', 'primary_muscles': ['quadriceps', 'glutes'], 'secondary_muscles': ['lower back'], 'equipment': ['barbell'], 'featured': True, 'instructions': ['Đặt thanh đòn lên cầu vai', 'Hạ hông xuống song song mặt sàn rồi đẩy lên'], 'tags': [], 'image_urls': []},
            {'id': 'ex2', 'name_en': 'Cat-Cow Stretch', 'name_vi': 'Giãn lưng mèo bò', 'category': 'mobility', 'primary_muscles': ['lower back'], 'equipment': ['body only'], 'featured': True, 'instructions': ['Chống 2 tay 2 gối', 'Võng lưng hít vào, gù lưng thở ra'], 'tags': [], 'image_urls': []},
            {'id': 'ex3', 'name_en': 'Kettlebell Swing', 'name_vi': 'Vung tạ ấm', 'category': 'conditioning', 'primary_muscles': ['hamstrings', 'glutes'], 'equipment': ['kettlebell'], 'featured': True, 'tags': [], 'image_urls': []},
        ],
        'client_exercise_prefs': [
            {'id': 'cep1', 'client_id': 'a1', 'exercise_id': 'ex1', 'favorite': True, 'note': 'Giữ ngực mở và gồng core chắc trước khi hạ.', 'video_url': None},
        ],
        'programs': [
            {'id': 'pr1', 'client_id': 'a1', 'name': 'Hybrid 2-Week', 'model': 'linear', 'status': 'published', 'start_date': '2026-11-23'},
        ],
        'phases': [
            {'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'Nền tảng sức mạnh', 'weeks': 4, 'start_date': '2026-11-23', 'end_date': '2026-12-20', 'status': 'published'},
        ],
        'sessions': [
            {'id': 's_done', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 2, 'day_no': 3, 'scheduled_on': '2026-12-02', 'title': 'Lower Strength', 'session_type': 'strength', 'adhoc': False},
            {'id': 's_active', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 2, 'day_no': 7, 'scheduled_on': TODAY, 'title': 'Hybrid Circuit & Power', 'session_type': 'hyrox', 'adhoc': False, 'coach_note': 'Khởi động kỹ khớp hông 5 phút trước khi vào khối.'},
            {'id': 's_next', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 3, 'day_no': 2, 'scheduled_on': '2026-12-08', 'title': 'Upper Strength', 'session_type': 'strength', 'adhoc': False},
        ],
        'session_blocks': [
            {'id': 'b_done', 'client_id': 'a1', 'session_id': 's_done', 'order_no': 1, 'block_type': 'straight', 'label': 'Bài chính'},
            {'id': 'b_act1', 'client_id': 'a1', 'session_id': 's_active', 'order_no': 1, 'block_type': 'straight', 'label': 'Sức mạnh'},
            {'id': 'b_act2', 'client_id': 'a1', 'session_id': 's_active', 'order_no': 2, 'block_type': 'circuit', 'label': 'Circuit', 'rounds': 3, 'work_sec': 40, 'rest_sec': 20},
        ],
        'block_items': [
            {'id': 'i_done1', 'client_id': 'a1', 'block_id': 'b_done', 'exercise_id': 'ex1', 'order_no': 1, 'sets': 4, 'reps_min': 6, 'reps_max': 8, 'load_kg': 100, 'rest_sec': 120},
            {'id': 'i_act1', 'client_id': 'a1', 'block_id': 'b_act1', 'exercise_id': 'ex1', 'order_no': 1, 'sets': 3, 'reps_min': 8, 'reps_max': 10, 'load_kg': 90, 'rest_sec': 90},
            {'id': 'i_act2', 'client_id': 'a1', 'block_id': 'b_act2', 'exercise_id': 'ex3', 'order_no': 1, 'sets': 3, 'reps_min': 15, 'reps_max': 15, 'rest_sec': 20},
            {'id': 'i_act3', 'client_id': 'a1', 'block_id': 'b_act2', 'exercise_id': 'ex2', 'order_no': 2, 'sets': 3, 'duration_sec': 45, 'rest_sec': 20},
        ],
        'session_feedback': [
            {'id': 'fb1', 'client_id': 'a1', 'session_id': 's_done', 'completed': True, 'session_rpe': 8, 'coach_reviewed': False, 'created_at': '2026-12-02T11:00:00Z', 'readiness': {'score': 82, 'level': 'green', 'sleep': 4, 'soreness': 2, 'stress': 2, 'energy': 4}},
            {'id': 'fb2', 'client_id': 'a1', 'session_id': 's_active', 'completed': False, 'readiness': {'score': 76, 'level': 'green', 'sleep': 4, 'soreness': 2, 'stress': 2, 'energy': 4}},
        ],
        'set_logs': [
            {'id': 'l1', 'client_id': 'a1', 'block_item_id': 'i_done1', 'exercise_id': 'ex1', 'set_no': 1, 'reps': 8, 'load_kg': 100, 'done': True, 'logged_at': '2026-12-02T10:10:00+07:00'},
            {'id': 'l2', 'client_id': 'a1', 'block_item_id': 'i_done1', 'exercise_id': 'ex1', 'set_no': 2, 'reps': 8, 'load_kg': 100, 'done': True, 'logged_at': '2026-12-02T10:15:00+07:00'},
            {'id': 'l3', 'client_id': 'a1', 'block_item_id': 'i_done1', 'exercise_id': 'ex1', 'set_no': 3, 'reps': 8, 'load_kg': 100, 'done': True, 'logged_at': '2026-12-02T10:20:00+07:00'},
            {'id': 'l4', 'client_id': 'a1', 'block_item_id': 'i_done1', 'exercise_id': 'ex1', 'set_no': 4, 'reps': 8, 'load_kg': 100, 'done': True, 'logged_at': '2026-12-02T10:25:00+07:00'},
        ],
        'measurements': [
            {'id': 'm1', 'client_id': 'a1', 'measured_on': '2026-11-18', 'weight_kg': 73.2},
            {'id': 'm2', 'client_id': 'a1', 'measured_on': '2026-11-24', 'weight_kg': 72.6},
            {'id': 'm3', 'client_id': 'a1', 'measured_on': '2026-11-30', 'weight_kg': 72.1},
            {'id': 'm4', 'client_id': 'a1', 'measured_on': '2026-12-05', 'weight_kg': 71.7},
        ],
        'weekly_checkins': [
            {'id': 'ci1', 'client_id': 'a1', 'week_start': '2026-11-23', 'avg_weight_kg': 72.4, 'sleep_score': 4, 'stress_score': 2, 'energy_score': 4, 'sessions_pct': 100, 'eat_pct': 90, 'hardest': 'Giữ nhịp ngủ'},
        ],
        'nutrition_targets': [
            {'id': 'nt1', 'client_id': 'a1', 'status': 'approved', 'kcal': 2200, 'protein_g': 160, 'carb_g': 240, 'fat_g': 65, 'valid_from': '2026-11-01', 'created_at': '2026-11-01'},
        ],
        'foods': [
            {'id': 'fd1', 'name_vi': 'Ức gà luộc', 'serving': '150g', 'kcal': 248, 'protein_g': 46, 'carb_g': 0, 'fat_g': 5},
            {'id': 'fd2', 'name_vi': 'Cơm gạo lứt', 'serving': '1 chén', 'kcal': 215, 'protein_g': 5, 'carb_g': 45, 'fat_g': 2},
        ],
        'meal_slots': [
            {'id': 'sl1', 'client_id': 'a1', 'name': 'Bữa sáng', 'order_no': 1, 'kcal_pct': 30},
            {'id': 'sl2', 'client_id': 'a1', 'name': 'Bữa trưa', 'order_no': 2, 'kcal_pct': 40},
            {'id': 'sl3', 'client_id': 'a1', 'name': 'Bữa tối', 'order_no': 3, 'kcal_pct': 30},
        ],
        'meal_options': [
            {'id': 'mo1', 'client_id': 'a1', 'slot_id': 'sl1', 'label': 'Phương án A', 'items': [{'food_id': 'fd1', 'qty': 1}, {'food_id': 'fd2', 'qty': 1}]},
            {'id': 'mo2', 'client_id': 'a1', 'slot_id': 'sl2', 'label': 'Cơm gà chuẩn', 'items': [{'food_id': 'fd1', 'qty': 1.2}, {'food_id': 'fd2', 'qty': 1.5}]},
        ],
        'meal_checks': [
            {'id': 'mc1', 'client_id': 'a1', 'slot_id': 'sl1', 'option_id': 'mo1', 'check_date': TODAY, 'level': 'on'},
            {'id': 'mc2', 'client_id': 'a1', 'slot_id': 'sl2', 'option_id': 'mo2', 'check_date': '2026-12-05', 'level': 'on'},
        ],
        'meal_extras': [
            {'id': 'me1', 'client_id': 'a1', 'check_date': TODAY, 'slot_id': 'sl2', 'source': 'recipe', 'ref_id': 'rec1', 'name': 'Cơm gạo lứt ức gà xé phay', 'qty': 1, 'kcal': 400, 'protein_g': 40, 'carb_g': 41, 'fat_g': 8},
        ],
        'recipes': [
            {'id': 'rec1', 'name_vi': 'Cơm gạo lứt ức gà xé phay', 'category': 'com', 'is_veg': False, 'servings': 1, 'kcal': 400, 'protein_g': 40, 'carb_g': 41, 'fat_g': 8, 'published': True},
            {'id': 'rec2', 'name_vi': 'Ức gà áp chảo tiêu đen', 'category': 'ga', 'is_veg': False, 'servings': 1, 'kcal': 212, 'protein_g': 35, 'carb_g': 3, 'fat_g': 6, 'published': True},
        ],
        'achievements': [
            {'id': 'ach1', 'client_id': 'a1', 'code': 'sessions_1', 'unlocked_at': '2026-12-02T11:00:00Z'},
            {'id': 'ach2', 'client_id': 'a1', 'code': 'meals_1', 'unlocked_at': '2026-12-05T12:00:00Z'},
        ],
        'daily_steps': [
            {'id': 'ds1', 'client_id': 'a1', 'day': TODAY, 'steps': 8450},
        ],
        'ai_settings': [
            {'client_id': 'a1', 'enabled': True, 'daily_limit': 15, 'allow_meal_actions': True, 'allow_session_actions': True},
        ],
        'ai_messages': [
            {'id': 'aim1', 'client_id': 'a1', 'role': 'user', 'content': 'Còn macro hôm nay, ăn gì?', 'created_at': '2026-12-06T10:00:00Z'},
            {
                'id': 'aim2', 'client_id': 'a1', 'role': 'assistant',
                'content': 'Bữa này bạn có thể ghép Ức gà áp chảo tiêu đen với Cơm gạo lứt ức gà xé phay để đủ đạm và tinh bột.',
                'actions': [
                    {'t': 'meal', 'recipe_id': 'rec2', 'name': 'Ức gà áp chảo tiêu đen', 'category': 'ga', 'qty': 1, 'kcal': 212, 'protein_g': 35, 'carb_g': 3, 'fat_g': 6, 'per_kcal': 212, 'per_protein_g': 35, 'per_carb_g': 3, 'per_fat_g': 6},
                ],
                'created_at': '2026-12-06T10:00:05Z',
            },
            {
                'id': 'aim3', 'client_id': 'a1', 'role': 'assistant',
                'content': 'Nếu hôm nay hơi mỏi, bạn tập nhẹ buổi giãn cơ phục hồi bên dưới nhé.',
                'actions': [
                    {'t': 'session', 'title': 'Phục hồi nhẹ Mobility', 'session_type': 'corrective', 'items': [{'exercise_id': 'ex2', 'name': 'Cat-Cow Stretch', 'sets': 2, 'reps': '45s', 'reps_min': None, 'reps_max': None, 'duration_sec': 45}]},
                ],
                'created_at': '2026-12-06T10:05:00Z',
            },
        ],
        'ai_action_log': [],
        'alerts': [
            {'id': 'al1', 'client_id': 'a2', 'kind': 'missed', 'ref_key': '2026-11-30', 'message': 'Bỏ 2/4 buổi tuần trước', 'created_at': '2026-12-05T08:00:00Z', 'resolved_at': None},
        ],
        'messages': [
            {'id': 'msg1', 'client_id': 'a1', 'context_type': 'session', 'context_id': 's_active', 'author_id': 'c1', 'body': 'Nhớ khởi động kỹ khớp hông nhé!', 'created_at': '2026-12-06T08:00:00Z'},
        ],
        'packages': [
            {'id': 'pk1', 'client_id': 'a1', 'name': 'Gói Hybrid 12 tuần', 'kind': 'hybrid', 'total_sessions': 24, 'start_date': '2026-11-01', 'end_date': '2027-01-31'},
        ],
        'package_uses': [],
    }

# Kiểm tra tương phản màu thực tế từ getComputedStyle() trên mọi phần tử văn bản đang hiển thị
CONTRAST_JS = """
() => {
  const parseRgba = (s) => {
    const m = /rgba?\\(\\s*(\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/.exec(s || '');
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] == null ? 1 : Number(m[4])];
  };
  const blend = (fg, bg) => {
    const a = fg[3];
    return [
      fg[0] * a + bg[0] * (1 - a),
      fg[1] * a + bg[1] * (1 - a),
      fg[2] * a + bg[2] * (1 - a),
      1,
    ];
  };
  const lum = ([r, g, b]) => {
    const lin = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const ratio = (c1, c2) => {
    const l1 = lum(c1), l2 = lum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const firstGradientBg = (bgImg) => {
    if (!bgImg || bgImg === 'none') return null;
    const gm = /(?:linear|radial)-gradient\\((?:[^()]|\\([^()]*\\))*\\)/.exec(bgImg);
    if (!gm) return null;
    const cols = gm[0].match(/rgba?\\([^)]+\\)/g);
    if (!cols || !cols.length) return null;
    const parsed = cols.map(parseRgba).filter((c) => c && c[3] > 0);
    return parsed.length ? parsed[0] : null;
  };
  const getEffectiveBg = (el) => {
    const layers = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const st = getComputedStyle(cur);
      const gradBg = firstGradientBg(st.backgroundImage);
      const bg = parseRgba(st.backgroundColor);
      if (gradBg) {
        layers.push(gradBg);
        if (bg && bg[3] > 0 && gradBg[3] < 1) layers.push(bg);
      } else if (bg && bg[3] > 0) {
        layers.push(bg);
      }
      cur = cur.parentElement;
    }
    const htmlBg = parseRgba(getComputedStyle(document.documentElement).backgroundColor) || [245, 243, 241, 1];
    let acc = [htmlBg[0], htmlBg[1], htmlBg[2], 1];
    for (let i = layers.length - 1; i >= 0; i--) acc = blend(layers[i], acc);
    return acc;
  };
  const failures = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (!node.textContent || !node.textContent.trim()) continue;
    const el = node.parentElement;
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    if (el.closest('#wrappedOverlay, #sharePreviewOverlay, .badge-card--locked, .share-stage, [hidden]')) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (el.disabled || el.closest(':disabled')) continue;
    const fg = parseRgba(cs.color);
    if (!fg) continue;
    const bg = getEffectiveBg(el);
    const fgSolid = fg[3] < 1 ? blend(fg, bg) : fg;
    const r = ratio(fgSolid, bg);
    const fs = parseFloat(cs.fontSize) || 15;
    const fw = parseInt(cs.fontWeight, 10) || 400;
    const isLarge = fs >= 24 || (fs >= 18.66 && fw >= 700);
    const minReq = isLarge ? 3.0 : 4.5;
    if (r < minReq) {
      failures.push({
        text: node.textContent.trim().slice(0, 40),
        ratio: Math.round(r * 100) / 100,
        minReq,
        color: cs.color,
        bg: `rgb(${Math.round(bg[0])},${Math.round(bg[1])},${Math.round(bg[2])})`,
        cls: el.className || el.tagName,
      });
    }
  }
  return failures;
}
"""

ART_LIGHT_JS = r"""
() => {
  const parseRgba = (s) => {
    const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(s || '');
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] == null ? 1 : Number(m[4])];
  };
  const lum = ([r, g, b]) => {
    const lin = (v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const bad = [];
  for (const img of document.querySelectorAll('img[src*="/coach/img/art/"]')) {
    if (img.closest('#wrappedOverlay, [hidden]')) continue;
    const cs = getComputedStyle(img);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
    const r = img.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (cs.mixBlendMode === 'screen') bad.push({ src: img.getAttribute('src'), err: 'mix-blend-mode:screen' });
    if (!(img.getAttribute('src') || '').includes('.light.webp')) bad.push({ src: img.getAttribute('src'), err: 'not-light-webp' });
    let cur = img.parentElement;
    while (cur && cur !== document.documentElement) {
      const pcs = getComputedStyle(cur);
      const bg = parseRgba(pcs.backgroundColor);
      if (bg && bg[3] >= 0.4 && lum(bg) < 0.45) {
        bad.push({ src: img.getAttribute('src'), err: `dark-bg:${pcs.backgroundColor}`, cls: cur.className });
        break;
      }
      cur = cur.parentElement;
    }
  }
  return bad;
}
"""

def wait_settled(pg, sel=None):
    if sel:
        pg.wait_for_selector(sel, timeout=10000)
    pg.wait_for_timeout(450)

def setup_page(ctx, fake_js, theme_mode='light'):
    ctx.add_init_script(MOCK_DATE_JS)
    ctx.add_init_script(f"localStorage.setItem('dcoach_onboarded_v1','1'); if (!localStorage.getItem('dcoach_theme_mode')) localStorage.setItem('dcoach_theme_mode',{theme_mode!r}); sessionStorage.setItem('dcoach_intro_shown','1'); sessionStorage.setItem('dcoach_ach_checked_at', String(Date.parse('{FIXED_UTC}')));")
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_js))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    pg = ctx.new_page()
    return pg

def login(pg, base_url, uid, hash_route):
    if not pg.url.startswith('http'):
        pg.goto(base_url + '#/login')
    pg.evaluate(
        "u => { document.getElementById('introSplash')?.remove(); sessionStorage.setItem('dcoach_intro_shown','1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({user:{id:u}})); }",
        uid,
    )
    pg.goto(base_url + hash_route)

def collect_screens(pg, base_url, shot_dir=None, check_contrast=False, art_issues=None):
    issues = {}
    def snap(name, sel=None):
        if sel:
            wait_settled(pg, sel)
        else:
            pg.wait_for_timeout(450)
        pg.evaluate("""async () => {
          document.getElementById('achievementCelebrationModal')?.close?.();
          document.getElementById('achievementCelebrationModal')?.remove();
          for (const img of document.images) {
            if (img.loading === 'lazy') img.loading = 'eager';
            if (!img.complete) {
              await new Promise((res) => { img.addEventListener('load', res, { once: true }); img.addEventListener('error', res, { once: true }); setTimeout(res, 1500); });
            }
            if (img.decode) await img.decode().catch(() => {});
          }
        }""")
        pg.wait_for_timeout(750)
        if shot_dir:
            pg.screenshot(path=os.path.join(shot_dir, name))
        if check_contrast:
            bad = pg.evaluate(CONTRAST_JS)
            if bad:
                issues[name] = bad[:5]
            if art_issues is not None:
                abad = pg.evaluate(ART_LIGHT_JS)
                if abad:
                    art_issues[name] = abad[:5]

    # 1. Đăng nhập (trước khi đăng nhập)
    pg.goto(base_url + '#/login')
    snap('16_login.png', '#f')

    # 2. Trang chủ khách
    login(pg, base_url, 'a1', '#/client')
    snap('01_client_home.png', 'main .card--hi')

    # 3. Lịch tập
    pg.goto(base_url + '#/client/plan')
    snap('02_client_plan.png', 'main h1')

    # 4. Buổi tập đang tập
    pg.goto(base_url + '#/client/session/s_active')
    snap('03_session_active.png', '#log')

    # 5. Đồng hồ toàn màn hình
    pg.click('[data-fs-timer]')
    snap('05_fs_timer.png', '#fsTimerOverlay')
    pg.click('[data-fs-close]')
    pg.wait_for_timeout(150)

    # 6. Buổi tập đã xong (có hình chúc mừng)
    pg.goto(base_url + '#/client/session/s_done')
    snap('04_session_done.png', '#workoutCelebration')

    # 7. Bảng chia sẻ 3 tab (mở từ buổi đã xong)
    pg.click('#btnShareSession')
    snap('11_share_sheet.png', '#sharePreviewOverlay')
    pg.click('#btnShareClose')
    pg.wait_for_timeout(150)

    # 8. Ăn
    pg.goto(base_url + '#/client/eat')
    snap('06_client_eat.png', '#ev')

    # 9. Thêm món
    pg.click('[data-add-extra]')
    snap('07_add_food.png', '#addFoodSheet')
    pg.evaluate("document.getElementById('addFoodSheet')?.close?.(); document.getElementById('addFoodSheet')?.remove()")

    # 10. Tiến độ (biểu đồ)
    pg.goto(base_url + '#/client/dash')
    snap('08_progress_charts.png', '.chart svg')

    # 11. Tổng kết tuần (story)
    pg.goto(base_url + '#/client')
    wait_settled(pg, '#btnOpenWrapped')
    pg.evaluate("document.getElementById('achievementCelebrationModal')?.close?.(); document.getElementById('achievementCelebrationModal')?.remove()")
    pg.click('#btnOpenWrapped')
    snap('10_wrapped_story.png', '#wrappedOverlay')
    pg.click('#btnWrappedClose')
    pg.wait_for_timeout(150)

    # 12. Thành tựu
    pg.goto(base_url + '#/client/achievements')
    snap('09_achievements.png', '#userTierCard')

    # 13. AI Coach (có thẻ món + thẻ buổi)
    pg.goto(base_url + '#/client/ai')
    snap('12_ai_coach.png', '[data-ai-action="session"]')

    # 14. Kho bài tập
    pg.goto(base_url + '#/client/library')
    snap('13_client_library.png', 'main h1')

    # 15. Chi tiết bài
    pg.goto(base_url + '#/exercise/ex1')
    snap('14_exercise_detail.png', 'main h1')

    # 16. Hồ sơ
    pg.goto(base_url + '#/client/profile')
    snap('15_client_profile.png', '#themePick')

    # 17-19. Phía Coach
    login(pg, base_url, 'c1', '#/coach')
    snap('17_coach_home.png', 'main h1')

    pg.goto(base_url + '#/coach/client/a1')
    snap('18_coach_client.png', '.client-tabs')

    pg.goto(base_url + '#/coach/inbox')
    snap('19_coach_inbox.png', 'main h1')

    return issues

def make_compare(before_dir, after_dir, compare_dir):
    os.makedirs(compare_dir, exist_ok=True)
    for fname in sorted(os.listdir(before_dir)):
        if not fname.endswith('.png'):
            continue
        bp = os.path.join(before_dir, fname)
        ap = os.path.join(after_dir, fname)
        if not os.path.exists(ap):
            continue
        im1 = Image.open(bp).convert('RGB')
        im2 = Image.open(ap).convert('RGB')
        h = max(im1.height, im2.height)
        w = im1.width + 12 + im2.width
        canvas = Image.new('RGB', (w, h + 28), (225, 222, 218))
        draw = ImageDraw.Draw(canvas)
        draw.text((12, 6), f'BEFORE: {fname}', fill=(30, 30, 35))
        draw.text((im1.width + 24, 6), f'AFTER: {fname}', fill=(30, 30, 35))
        canvas.paste(im1, (0, 28))
        canvas.paste(im2, (im1.width + 12, 28))
        canvas.save(os.path.join(compare_dir, fname))

def main():
    srv = subprocess.Popen(
        [sys.executable, '-m', 'http.server', '8796', '--bind', '127.0.0.1', '-d', ROOT],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(1)
    fake_js = open(FAKE, encoding='utf-8').read()
    base_url = 'http://127.0.0.1:8796/coach/'

    try:
        with sync_playwright() as p:
            if args.capture == 'fix':
                fix_after = os.path.join(SHOTS_BASE, 'fix', 'after')
                fix_compare = os.path.join(SHOTS_BASE, 'fix', 'compare')
                os.makedirs(fix_after, exist_ok=True)
                b = p.webkit.launch()
                ctx = b.new_context(**p.devices['iPhone 13'])
                pg = setup_page(ctx, fake_js, 'light')
                pg.goto(base_url + '#/login')
                pg.evaluate("d => { localStorage.setItem('fakedb', JSON.stringify(d)); }", make_db())
                def snap_fix(fname, sel):
                    wait_settled(pg, sel)
                    pg.evaluate("""async () => {
                      document.getElementById('achievementCelebrationModal')?.close?.();
                      document.getElementById('achievementCelebrationModal')?.remove();
                      for (const img of document.images) {
                        if (img.loading === 'lazy') img.loading = 'eager';
                        if (!img.complete) {
                          await new Promise((res) => { img.addEventListener('load', res, { once: true }); img.addEventListener('error', res, { once: true }); setTimeout(res, 1500); });
                        }
                        if (img.decode) await img.decode().catch(() => {});
                      }
                    }""")
                    pg.wait_for_timeout(750)
                    pg.screenshot(path=os.path.join(fix_after, fname))

                login(pg, base_url, 'a1', '#/client')
                snap_fix('01_client_home.png', 'main .card--hi')
                pg.evaluate("document.getElementById('achievementCelebrationModal')?.close?.(); document.getElementById('achievementCelebrationModal')?.remove()")
                pg.click('#btnOpenWrapped')
                snap_fix('10_wrapped_story.png', '#wrappedOverlay')
                pg.click('#btnWrappedClose')
                pg.wait_for_timeout(150)
                pg.goto(base_url + '#/client/session/s_done')
                snap_fix('04_session_done.png', '#workoutCelebration')
                pg.goto(base_url + '#/client/achievements')
                snap_fix('09_achievements.png', '#userTierCard')
                pg.goto(base_url + '#/client/ai')
                snap_fix('12_ai_coach.png', '[data-ai-action="session"]')
                b.close()
                make_compare(os.path.join(SHOTS_BASE, 'before'), fix_after, fix_compare)
                print(f'Captured 5 fix screenshots to {fix_after} and generated {fix_compare}')
                return

            if args.capture in ('before', 'after'):
                out_dir = os.path.join(SHOTS_BASE, args.capture)
                os.makedirs(out_dir, exist_ok=True)
                b = p.webkit.launch()
                ctx = b.new_context(**p.devices['iPhone 13'])
                pg = setup_page(ctx, fake_js, 'light')
                pg.goto(base_url + '#/login')
                pg.evaluate("d => { localStorage.setItem('fakedb', JSON.stringify(d)); }", make_db())
                collect_screens(pg, base_url, shot_dir=out_dir, check_contrast=False)
                b.close()
                print(f'Captured {len(os.listdir(out_dir))} screenshots to {out_dir}')

                if args.capture == 'after':
                    make_compare(
                        os.path.join(SHOTS_BASE, 'before'),
                        os.path.join(SHOTS_BASE, 'after'),
                        os.path.join(SHOTS_BASE, 'compare'),
                    )
                    dark_dir = os.path.join(SHOTS_BASE, 'dark_check')
                    os.makedirs(dark_dir, exist_ok=True)
                    b2 = p.webkit.launch()
                    ctx2 = b2.new_context(**p.devices['iPhone 13'])
                    pg2 = setup_page(ctx2, fake_js, 'dark')
                    pg2.goto(base_url + '#/login')
                    pg2.evaluate("d => { localStorage.setItem('fakedb', JSON.stringify(d)); }", make_db())
                    def snap_dark(fname, sel):
                        wait_settled(pg2, sel)
                        pg2.evaluate("""async () => {
                          document.getElementById('achievementCelebrationModal')?.close?.();
                          document.getElementById('achievementCelebrationModal')?.remove();
                          for (const img of document.images) {
                            if (img.loading === 'lazy') img.loading = 'eager';
                            if (!img.complete) {
                              await new Promise((res) => { img.addEventListener('load', res, { once: true }); img.addEventListener('error', res, { once: true }); setTimeout(res, 1500); });
                            }
                            if (img.decode) await img.decode().catch(() => {});
                          }
                        }""")
                        pg2.wait_for_timeout(750)
                        pg2.screenshot(path=os.path.join(dark_dir, fname))

                    login(pg2, base_url, 'a1', '#/client')
                    snap_dark('01_client_home.png', 'main .card--hi')
                    pg2.goto(base_url + '#/client/achievements')
                    snap_dark('09_achievements.png', '#userTierCard')
                    login(pg2, base_url, 'c1', '#/coach')
                    snap_dark('17_coach_home.png', 'main h1')
                    b2.close()
                    print(f'Generated compare/ and dark_check/ under {SHOTS_BASE}')
                return

            # Chế độ kiểm thử tự động: chạy cả Chromium & WebKit iPhone 13
            targets = ['chromium', 'webkit'] if args.browser == 'all' else [args.browser]
            results = []
            for eng in targets:
                if eng == 'webkit':
                    b = p.webkit.launch()
                    ctx = b.new_context(**p.devices['iPhone 13'])
                else:
                    b = p.chromium.launch()
                    ctx = b.new_context(viewport={'width': 390, 'height': 844})

                errs = []
                pg = setup_page(ctx, fake_js, 'light')
                pg.on('pageerror', lambda e: errs.append(str(e)))
                pg.goto(base_url + '#/login')
                pg.evaluate("d => { localStorage.setItem('fakedb', JSON.stringify(d)); }", make_db())

                art_issues = {}
                issues = collect_screens(pg, base_url, shot_dir=None, check_contrast=True, art_issues=art_issues)
                ok_contrast = len(issues) == 0
                ok_art = len(art_issues) == 0
                results.append((f'PASS [{eng}] light-mode contrast >= 4.5:1 across all 19 screens' if ok_contrast else f'FAIL [{eng}] contrast issues: {issues}'))
                results.append((f'PASS [{eng}] light-mode art has no dark box & no mix-blend-mode: screen' if ok_art else f'FAIL [{eng}] art issues: {art_issues}'))
                results.append((f'PASS [{eng}] no JS errors on light-mode tour' if not errs else f'FAIL [{eng}] JS errors: {errs[:3]}'))

                # Kiểm tra biến màu chế độ Tối giữ nguyên chuẩn gốc (#08080b / #f4f4f5 / #a1a1aa)
                pg.evaluate("() => { localStorage.setItem('dcoach_theme_mode','dark'); document.documentElement.setAttribute('data-theme','dark'); }")
                pg.reload()
                wait_settled(pg, 'main')
                dark_vars = pg.evaluate("""() => {
                  const cs = getComputedStyle(document.documentElement);
                  return {
                    theme: document.documentElement.getAttribute('data-theme'),
                    bg: cs.getPropertyValue('--bg').trim().toLowerCase(),
                    text: cs.getPropertyValue('--text').trim().toLowerCase(),
                    muted: cs.getPropertyValue('--muted').trim().toLowerCase(),
                    l: cs.getPropertyValue('--l').trim(),
                  };
                }""")
                dark_ok = (
                    dark_vars.get('theme') == 'dark'
                    and dark_vars.get('bg') == '#08080b'
                    and dark_vars.get('text') == '#f4f4f5'
                    and dark_vars.get('muted') == '#a1a1aa'
                    and dark_vars.get('l') == '62%'
                )
                results.append((f'PASS [{eng}] dark-mode CSS vars unchanged ({dark_vars})' if dark_ok else f'FAIL [{eng}] dark-mode vars changed: {dark_vars}'))
                b.close()

            print('\n'.join(results))
            passed = sum(1 for r in results if r.startswith('PASS'))
            print(f'{passed}/{len(results)} PASS')
            if passed != len(results):
                sys.exit(1)
    finally:
        srv.terminate()

if __name__ == '__main__':
    main()
