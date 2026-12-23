# DINO-023 — Món tự thêm + kho công thức. Chạy từ gốc repo: python tests/coach/e2e_recipes.py
import subprocess, time, os, sys, datetime, re
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
PORT = '8788'
srv = subprocess.Popen([sys.executable, '-m', 'http.server', PORT, '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
fake = open(FAKE, encoding='utf-8').read()
R = []

def ok(n, c):
  R.append(('PASS' if c else 'FAIL') + ' ' + n)

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = (T - datetime.timedelta(days=T.weekday())).isoformat()
A = 'a1'
C = 'c1'

A = 'a1'
C = 'c1'
B = f'http://localhost:{PORT}/coach/'

def login(pg, uid, hash_path):
  if not pg.url.startswith('http'):
    pg.goto(B + '#/login')
  pg.evaluate("u => { localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: u } })); localStorage.setItem('dcoach_onboarded_v1', '1'); sessionStorage.setItem('dcoach_intro_shown', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } })); }", uid)
  pg.goto('about:blank')
  pg.goto(B + hash_path)


recipes = [
  {"id": "r1", "name_vi": "Ức gà áp chảo sốt tiêu đen", "category": "ga", "is_veg": False, "servings": 2, "prep_min": 10, "cook_min": 15,
   "ingredients": [{"name": "Ức gà bỏ da", "grams": 300}, {"name": "Tỏi băm", "grams": 10}], "steps": ["Ướp gà.", "Áp chảo 5 phút mỗi mặt."],
   "kcal": 260, "protein_g": 40, "carb_g": 8, "fat_g": 7, "tags": ["giam-mo"], "published": True},
  {"id": "r2", "name_vi": "Bò xào bông cải", "category": "bo", "is_veg": False, "servings": 2, "prep_min": 10, "cook_min": 10,
   "ingredients": [{"name": "Thăn bò", "grams": 250}], "steps": ["Xào bò."], "kcal": 320, "protein_g": 30, "carb_g": 12, "fat_g": 16, "tags": [], "published": True},
  {"id": "r3", "name_vi": "Đậu hũ sốt cà chua", "category": "chay", "is_veg": True, "servings": 2, "prep_min": 5, "cook_min": 15,
   "ingredients": [{"name": "Đậu hũ", "grams": 300}], "steps": ["Chiên đậu.", "Sốt cà."], "kcal": 220, "protein_g": 16, "carb_g": 14, "fat_g": 11, "tags": [], "published": True},
]
db = {
  "profiles": [
    {"id": C, "role": "coach", "full_name": "Ngô Đức Anh", "coach_id": None, "status": "active", "created_at": "2026-10-01"},
    {"id": A, "role": "client", "full_name": "Khách A", "coach_id": C, "status": "active", "coach_mode": "online", "created_at": "2026-10-01"}],
  "health_intakes": [{"id": "h" + x, "client_id": x, "updated_at": "2026-11-25", "parq": {}, "lifestyle": {}, "diet": {}} for x in (C, A)],
  "foods": [{"id": "f1", "name_vi": "Chuối", "serving": "1 quả (100 g)", "kcal": 90, "protein_g": 1.1, "carb_g": 23, "fat_g": 0.3},
            {"id": "f2", "name_vi": "Cơm trắng", "serving": "1 chén (150 g)", "kcal": 195, "protein_g": 4, "carb_g": 43, "fat_g": 0.4}],
  "nutrition_targets": [{"id": "t1", "client_id": A, "valid_from": D(-10), "kcal": 2000, "protein_g": 150, "carb_g": 200, "fat_g": 60, "status": "approved", "created_at": D(-10)}],
  "meal_slots": [{"id": "s1", "client_id": A, "order_no": 1, "name": "Sáng", "kcal_pct": 30}, {"id": "s2", "client_id": A, "order_no": 2, "name": "Trưa", "kcal_pct": 40}],
  "meal_options": [{"id": "o1", "client_id": A, "slot_id": "s1", "label": "Cơm + chuối", "items": [{"food_id": "f2", "qty": 1}, {"food_id": "f1", "qty": 1}], "kcal": 285, "protein_g": 5.1},
                   {"id": "o2", "client_id": A, "slot_id": "s2", "label": "Cơm 2 chén", "items": [{"food_id": "f2", "qty": 2}], "kcal": 390, "protein_g": 8}],
  "meal_checks": [], "meal_extras": [], "recipes": recipes,
  "measurements": [], "inbody_scans": [], "programs": [], "phases": [], "sessions": [], "session_blocks": [], "block_items": [], "set_logs": [],
  "session_feedback": [], "alerts": [], "weekly_checkins": [], "packages": [], "package_uses": [], "tracked_lifts": [], "exercises": [], "meal_templates": [], "day_plan_templates": [],
}
DB = lambda pg: pg.evaluate("JSON.parse(localStorage.getItem('fakedb'))")

try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 390, 'height': 844})
    errs = []
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    co = ctx.new_page()
    co.on('pageerror', lambda e: errs.append('page error: ' + str(e)))
    co.goto(B)
    co.evaluate("d => { localStorage.clear(); localStorage.setItem('dcoach_intro_day', new Date().toISOString().slice(0,10)); localStorage.setItem('fakedb', JSON.stringify(d)); }", db)

    login(co, A, '#/client/eat')
    co.wait_for_selector('[data-slot="s1"]')
    ok('1 Tab Ăn có nút Công thức + thanh "Đã ăn"', co.locator('a[href="#/recipes"]').count() == 1 and co.locator('.eat-bar').count() == 4)
    ok('2 Mỗi bữa có nút thêm món + có thẻ "Ăn thêm ngoài bữa"', co.locator('[data-add-extra="s1"]').count() == 1 and co.locator('[data-free]').count() == 1)

    # Check bữa sáng Đúng → calo đã ăn = 285
    co.click('[data-slot="s1"] [data-level="on"]'); co.wait_for_timeout(300)
    co.goto(B + '#/client/eat?x=1'); co.wait_for_selector('.eat-bar')
    ok('3 Check Đúng bữa Sáng → Đã ăn 285 kcal', '285' in co.locator('.eat-bar').first.inner_text())

    # Thêm món từ công thức: 2 phần ức gà vào bữa Trưa → +520 kcal
    co.click('[data-add-extra="s2"]'); co.wait_for_selector('#addFoodSheet[open]')
    co.fill('#afQ', 'uc ga'); co.wait_for_timeout(600)
    co.click('#afRes [data-pick="r1"]'); co.wait_for_selector('#afSave')
    co.click('#addFoodSheet [data-qty="2"]'); co.wait_for_timeout(100)
    ok('4 Xem trước 2 phần = 520 kcal · P 80', '520 kcal · P 80' in co.inner_text('#addFoodSheet'))
    co.click('#afSave'); co.wait_for_timeout(700)
    ex = DB(co)['meal_extras']
    ok('5 Lưu meal_extras: recipe r1, qty 2, kcal 520, slot Trưa', len(ex) == 1 and ex[0]['source'] == 'recipe' and ex[0]['ref_id'] == 'r1' and float(ex[0]['qty']) == 2 and float(ex[0]['kcal']) == 520 and ex[0]['slot_id'] == 's2')
    co.wait_for_selector('[data-del-extra]')
    ok('6 Món hiện dưới bữa Trưa, tổng Đã ăn = 805 kcal', co.locator('[data-slot="s2"] [data-del-extra]').count() == 1 and '805' in co.locator('.eat-bar').first.inner_text())

    # Tự nhập ngoài bữa, bỏ trống macro
    co.click('[data-free] [data-add-extra]'); co.wait_for_selector('#addFoodSheet[open]')
    co.click('#addFoodSheet [data-tab="custom"]')
    co.fill('#afCustom [name="name"]', 'Trà sữa'); co.fill('#afCustom [name="kcal"]', '350')
    co.click('#afCustom button.btn--primary'); co.wait_for_timeout(700)
    ex = DB(co)['meal_extras']; tea = [e for e in ex if e['name'] == 'Trà sữa']
    ok('7 Tự nhập "Trà sữa" 350 kcal, ngoài bữa, macro trống = null', len(tea) == 1 and tea[0]['slot_id'] is None and tea[0]['protein_g'] is None and tea[0]['source'] == 'custom')

    # Thực phẩm: nửa quả chuối
    co.click('[data-add-extra="s1"]'); co.wait_for_selector('#addFoodSheet[open]')
    co.click('#addFoodSheet [data-tab="food"]'); co.fill('#afQ', 'chuoi'); co.wait_for_timeout(300)
    co.click('#afRes [data-pick="f1"]'); co.click('#addFoodSheet [data-qty="0.5"]'); co.click('#afSave'); co.wait_for_timeout(700)
    ban = [e for e in DB(co)['meal_extras'] if e['source'] == 'food']
    ok('8 Thực phẩm: chuối ×0,5 = 45 kcal', len(ban) == 1 and float(ban[0]['kcal']) == 45)

    # Xóa món
    n0 = len(DB(co)['meal_extras'])
    co.locator('[data-free] [data-del-extra]').first.click(); co.wait_for_selector('#confirmModal[open]'); co.click('#dlgConfirm'); co.wait_for_timeout(600)
    ok('9 Xóa món (có hỏi xác nhận)', len(DB(co)['meal_extras']) == n0 - 1)

    # Kho công thức
    co.click('a[href="#/recipes"]'); co.wait_for_selector('.recipe-card')
    ok('10 Kho công thức: 3 món, chay xếp cuối', co.locator('.recipe-card').count() == 3 and 'Đậu hũ' in co.locator('.recipe-card').last.inner_text())
    co.fill('#rq', 'bo xao'); co.wait_for_timeout(400)
    ok('11 Tìm "bo xao" (không dấu) → Bò xào bông cải', co.locator('.recipe-card').count() == 1 and 'Bò xào' in co.inner_text('#rlist'))
    co.fill('#rq', ''); co.wait_for_timeout(300)
    co.click('[data-cat="chay"]'); co.wait_for_timeout(200)
    ok('12 Lọc nhóm Chay', co.locator('.recipe-card').count() == 1)
    co.click('[data-cat=""]'); co.wait_for_timeout(200)
    co.click('a[href="#/recipes/r1"]'); co.wait_for_selector('.recipe-hero')
    co.click('#sPlus'); co.click('#sPlus'); co.wait_for_timeout(100)
    ok('13 Chi tiết: 2 → 4 phần, Ức gà 300 g → 600 g', '600 g' in co.inner_text('.list'))
    ok('14 Có 2 bước làm + 4 ô dinh dưỡng', co.locator('.recipe-steps li').count() == 2 and co.locator('.recipe-macros > div').count() == 4)
    co.click('#addEat'); co.wait_for_selector('#addFoodSheet[open]')
    ok('15 "Thêm vào bữa" mở thẳng món đã chọn', 'Ức gà áp chảo' in co.inner_text('#addFoodSheet'))
    co.click('#afSave'); co.wait_for_timeout(900)
    ok('16 Lưu xong quay về tab Ăn', '#/client/eat' in co.url)

    # Khách không ghi được công thức
    w = co.evaluate("(async()=>{ const {sb} = await import('/coach/js/supabaseClient.js'); const d = await sb(); const r = await d.from('recipes').insert({name_vi:'Hack', category:'ga', kcal:1}); return !!r.error; })()")
    ok('17 Khách thêm công thức bị chặn', w)

    # Coach thấy món tự thêm trong nhật ký ăn
    login(co, C, '#/coach/client/' + A + '/nutrition'); co.wait_for_selector('h2')
    co.wait_for_timeout(800)
    ok('18 Coach thấy "Khách tự thêm" + tên món', 'Khách tự thêm' in co.inner_text('body') and 'Ức gà áp chảo' in co.inner_text('body'))
    co.goto(B + '#/recipes'); co.wait_for_selector('.recipe-card')
    ok('19 Coach mở kho công thức (không có nút thêm vào bữa)', co.locator('.recipe-card').count() == 3)

    ok('20 Không lỗi trang', not errs)
    if errs: print(errs)
    b.close()
finally:
  srv.kill()
for r in R: print(r)
n = sum(1 for r in R if r.startswith('PASS')); print(f'{n}/{len(R)}')
