# DINO-032 — E2E AI Coach Actions (thẻ món theo macro DB, đổi phần, thêm bữa, thẻ buổi tập, tắt quyền, lịch sử, migration thiếu)
# Chạy: python tests/coach/e2e_ai_actions.py [--browser all|chromium|webkit]
import argparse, subprocess, time, os, sys
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')

parser = argparse.ArgumentParser()
parser.add_argument('--browser', default='all', choices=['chromium', 'webkit', 'all'])
args, _ = parser.parse_known_args()

srv = subprocess.Popen(
    [sys.executable, '-m', 'http.server', '8793', '-d', ROOT],
    stdout=subprocess.DEVNULL,
    stderr=subprocess.DEVNULL,
)
time.sleep(1)

fake = open(FAKE, encoding='utf-8').read()
B = 'http://localhost:8793/coach/'
A, C = 'a1', 'c1'

from datetime import datetime, timedelta, timezone
TODAY = (datetime.now(timezone.utc) + timedelta(hours=7)).strftime('%Y-%m-%d')

def make_db():
    return {
        'profiles': [
            {'id': C, 'role': 'coach', 'full_name': 'Dino', 'coach_id': None, 'status': 'active', 'created_at': '2026-11-01'},
            {'id': A, 'role': 'client', 'full_name': 'Khách A', 'coach_id': C, 'status': 'active', 'created_at': '2026-11-20'},
        ],
        'health_intakes': [{'id': 'h1', 'client_id': A, 'updated_at': '2026-11-25', 'goal': 'fat_loss', 'parq': {}, 'lifestyle': {}, 'diet': {}}],
        'ai_settings': [{'client_id': A, 'enabled': True, 'daily_limit': 20, 'allow_meal_actions': True, 'allow_session_actions': True}],
        'ai_messages': [],
        'ai_usage': [],
        'ai_action_log': [],
        'nutrition_targets': [{'id': 't1', 'client_id': A, 'status': 'approved', 'kcal': 2000, 'protein_g': 150, 'carb_g': 200, 'fat_g': 65, 'valid_from': '2026-11-01', 'created_at': '2026-11-01'}],
        'meal_slots': [
            {'id': 'sl1', 'client_id': A, 'name': 'Bữa trưa', 'order_no': 1, 'kcal_pct': 50},
            {'id': 'sl2', 'client_id': A, 'name': 'Bữa tối', 'order_no': 2, 'kcal_pct': 50},
        ],
        'meal_options': [],
        'meal_checks': [],
        'meal_extras': [],
        'foods': [],
        'recipes': [
            {'id': 'r1', 'name_vi': 'Ức gà áp chảo chuẩn DB', 'category': 'ga', 'is_veg': False, 'servings': 1, 'kcal': 320, 'protein_g': 42, 'carb_g': 10, 'fat_g': 9, 'published': True},
        ],
        'exercises': [
            {'id': 'e1', 'name_en': 'Goblet Squat', 'name_vi': 'Squat tạ đơn', 'category': 'strength', 'primary_muscles': ['quadriceps'], 'equipment': ['dumbbell']},
            {'id': 'e2', 'name_en': 'Cat-Cow Stretch', 'name_vi': 'Giãn lưng mèo bò', 'category': 'mobility', 'primary_muscles': ['lower back'], 'equipment': ['body only']},
        ],
        'sessions': [],
        'session_blocks': [],
        'block_items': [],
        'packages': [],
        'package_uses': [],
    }

R = []
def ok(tag, cond):
    R.append(('PASS ' if cond else 'FAIL ') + tag)

def set_user(pg, uid, route_hash):
    if not pg.url.startswith('http'):
        pg.goto(B + '#/login')
    pg.evaluate(
        "u => { document.getElementById('introSplash')?.remove(); sessionStorage.setItem('dcoach_intro_shown', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({user:{id:u}})); }",
        uid,
    )
    pg.goto(B + route_hash)

def run_suite(p, engine_name):
    if engine_name == 'webkit':
        iphone = p.devices['iPhone 13']
        b = p.webkit.launch()
        ctx = b.new_context(**iphone)
    else:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844})

    ctx.add_init_script("localStorage.setItem('dcoach_onboarded_v1','1'); sessionStorage.setItem('dcoach_intro_shown','1');")
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))

    pg.goto(B + '#/login')
    pg.evaluate("d => { localStorage.clear(); localStorage.setItem('dcoach_onboarded_v1','1'); localStorage.setItem('fakedb', JSON.stringify(d)); }", make_db())

    # 1. Mở AI Coach, nạp stub actions (cố tình gửi kcal=9999 để kiểm chứng client lấy số từ DB recipes = 320 kcal)
    pg.evaluate("""() => {
      const d = JSON.parse(localStorage.getItem('fakedb'));
      d._ai_reply = 'Bạn còn thiếu đạm, thử món ức gà nhé.';
      d._ai_actions = [{
        t: 'meal', recipe_id: 'r1', name: 'Tên bịa từ AI', category: 'ga',
        qty: 1, kcal: 9999, protein_g: 1, carb_g: 1, fat_g: 1,
        per_kcal: 9999, per_protein_g: 1, per_carb_g: 1, per_fat_g: 1
      }];
      localStorage.setItem('fakedb', JSON.stringify(d));
    }""")
    set_user(pg, A, '#/client/ai')
    pg.wait_for_selector('#aiForm')

    # Gửi câu hỏi món ăn
    pg.fill('#aiInput', 'Còn macro hôm nay ăn món gà gì?')
    pg.click('#aiSend')
    pg.wait_for_selector('[data-ai-action="meal"]')

    card_text = pg.inner_text('[data-ai-action="meal"]')
    ok(f'[{engine_name}] 1 Thẻ món hiện tên & macro THẬT từ DB recipes (320 kcal, không phải 9999)',
       'Ức gà áp chảo chuẩn DB' in card_text and '320 kcal' in card_text and '9999' not in card_text)

    # 2. Đổi số phần lên 1,5 -> macro đổi thành 480 kcal
    pg.click('[data-ai-action="meal"] [data-ai-qty="0.5"]')
    macro_after = pg.inner_text('[data-ai-action="meal"] [data-ai-macros]')
    ok(f'[{engine_name}] 2 Tăng số phần lên 1,5 -> macro tự tính lại thành 480 kcal',
       '480 kcal' in macro_after and '1,5 phần' in pg.inner_text('[data-ai-action="meal"] [data-ai-qty-val]'))

    # 3. Thêm vào bữa ăn -> ghi meal_extras đúng recipe_id, qty=1.5, kcal=480, khóa nút, không bấm 2 lần
    pg.click('[data-ai-add-meal]')
    pg.wait_for_selector('[data-ai-add-meal][disabled]')
    db_after_meal = pg.evaluate("JSON.parse(localStorage.getItem('fakedb'))")
    extras = db_after_meal.get('meal_extras', [])
    logs_after_meal = db_after_meal.get('ai_action_log', [])
    ok(f'[{engine_name}] 3 Thêm vào bữa -> meal_extras có 1 dòng đúng recipe/qty/macro DB & khóa nút',
       len(extras) == 1 and extras[0]['ref_id'] == 'r1' and float(extras[0]['qty']) == 1.5 and float(extras[0]['kcal']) == 480
       and pg.is_disabled('[data-ai-add-meal]') and len(logs_after_meal) == 1)

    # 4. Mở màn Ăn kiểm tra số kcal cập nhật
    pg.goto(B + '#/client/eat')
    pg.wait_for_selector('#ev')
    eat_txt = pg.inner_text('#ev')
    ok(f'[{engine_name}] 4 Màn Ăn (#/client/eat) cập nhật đúng 480 kcal vừa thêm', '480' in eat_txt)

    # 5. Quay lại AI Coach: kiểm tra thẻ lịch sử vẫn hiện + trạng thái "Đã thêm", rồi hỏi buổi tập
    pg.goto(B + '#/client/ai')
    pg.wait_for_selector('[data-ai-action="meal"]')
    ok(f'[{engine_name}] 5 Mở lại #/client/ai vẫn hiện thẻ từ lịch sử với trạng thái Đã thêm',
       'Đã thêm' in pg.inner_text('[data-ai-add-meal]') and pg.is_disabled('[data-ai-add-meal]'))

    pg.evaluate("""() => {
      const d = JSON.parse(localStorage.getItem('fakedb'));
      d._ai_reply = 'Hôm nay tập nhẹ phục hồi nhé.';
      d._ai_actions = [{
        t: 'session', title: 'Phục hồi nhẹ', session_type: 'mobility',
        items: [
          { exercise_id: 'e1', name: 'Goblet Squat', sets: 3, reps: '8-10', reps_min: 8, reps_max: 10, duration_sec: null },
          { exercise_id: 'e2', name: 'Cat-Cow Stretch', sets: 2, reps: '45s', reps_min: null, reps_max: null, duration_sec: 45 }
        ]
      }];
      localStorage.setItem('fakedb', JSON.stringify(d));
    }""")
    pg.fill('#aiInput', 'Hôm nay mệt, tập gì?')
    pg.click('#aiSend')
    pg.wait_for_selector('[data-ai-action="session"]')
    pg.click('[data-ai-add-session]')
    pg.wait_for_selector('[data-ai-open-session]:not([hidden])')
    db_after_sess = pg.evaluate("JSON.parse(localStorage.getItem('fakedb'))")
    sess_list = db_after_sess.get('sessions', [])
    item_list = db_after_sess.get('block_items', [])
    ok(f'[{engine_name}] 6 Thêm buổi tập -> tạo adhoc đúng tiền tố, coach_note, 2 bài, rest_sec hợp lý (60s/20s), mở được buổi',
       len(sess_list) == 1 and sess_list[0]['adhoc'] is True and sess_list[0]['mode'] == 'self'
       and sess_list[0]['title'].startswith('AI gợi ý') and sess_list[0]['coach_note'] == 'Buổi do AI Coach gợi ý'
       and len(item_list) == 2 and item_list[0].get('rest_sec') == 60 and item_list[1].get('rest_sec') == 20
       and pg.is_disabled('[data-ai-add-session]'))

    pg.click('[data-ai-open-session]')
    pg.wait_for_selector('h1')
    sess_txt = pg.inner_text('#log').replace('\u00a0', ' ')
    ok(f'[{engine_name}] 7 Bấm Mở buổi tập điều hướng tới buổi vừa tạo, bài mobility hiện 45 giây & nghỉ 0:20',
       '#/client/session/' in pg.url and '45 giây' in sess_txt and 'nghỉ 0:20' in sess_txt)
    # Bấm nút đếm giờ 45s cho bài timed -> restbar hiện 0:45
    pg.click('[data-timed-go]')
    pg.wait_for_selector('#restbar')
    clock_45 = pg.inner_text('#rleft')
    pg.click('#rskip')
    ok(f'[{engine_name}] 7b Đồng hồ bài tính giây 45s chạy đúng ({clock_45})', clock_45 in ('0:45', '0:44'))

    # 8. Coach xem hội thoại AI (thấy thẻ ở chế độ chỉ xem) & tắt "AI được gợi ý thêm buổi tập"
    set_user(pg, C, f'#/coach/client/{A}?tab=profile')
    pg.wait_for_selector('#aiCfgForm')
    pg.click('#aiViewLogs')
    pg.wait_for_selector('#aiLogDlg[open] .ai-act-card')
    ro_btns = pg.locator('#aiLogDlg [data-ai-add-meal], #aiLogDlg [data-ai-add-session]').count()
    ok(f'[{engine_name}] 8 Coach xem hội thoại AI thấy thẻ action chỉ xem (không có nút Thêm)',
       ro_btns == 0 and 'Đã thêm' in pg.inner_text('#aiLogDlg'))
    pg.click('#aiLogClose')

    pg.uncheck('#aiAllowSession')
    pg.click('#aiSave')
    pg.wait_for_selector('text=Đã lưu cài đặt AI Coach.')

    # Khách quay lại #/client/ai, hỏi tiếp -> không còn thẻ buổi
    set_user(pg, A, '#/client/ai')
    pg.wait_for_selector('#aiForm')
    pg.fill('#aiInput', 'Gợi ý thêm buổi tập nữa?')
    pg.click('#aiSend')
    pg.wait_for_function("() => document.querySelectorAll('#aiMsgs .ai-msg--bot').length === 3")
    ok(f'[{engine_name}] 9 Coach tắt gợi ý buổi tập -> khách không thấy thẻ buổi nữa',
       pg.locator('[data-ai-action="session"]').count() == 0)

    # 10. Chạy khi chưa có migration 0026 (__missingTables = ['ai_action_log']) + không tràn ngang 390px
    pg.evaluate("""() => {
      const d = JSON.parse(localStorage.getItem('fakedb'));
      d.__missingTables = ['ai_action_log'];
      localStorage.setItem('fakedb', JSON.stringify(d));
    }""")
    pg.reload()
    pg.wait_for_selector('#aiForm')
    overflow = pg.evaluate("document.documentElement.scrollWidth > window.innerWidth")
    ok(f'[{engine_name}] 10 Chưa chạy migration 0026 vẫn mở #/client/ai êm và không tràn ngang 390px', overflow is False)

    ok(f'[{engine_name}] 11 Không có lỗi JS ({errs})', len(errs) == 0)
    b.close()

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
