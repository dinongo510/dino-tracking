# DINO-058 — E2E: áp mẫu 6 tuần (scheme), áp lỗi không để nháp rỗng, chống double click,
# huỷ nháp, sinh tuần xác nhận ghi đè + deload, và khách thấy "nhịp".
# Chạy: python tests/coach/e2e_plan_058.py [--browser chromium|webkit|all]
import argparse
import datetime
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
VER = json.load(open(os.path.join(ROOT, 'coach', 'version.json'), encoding='utf-8'))['version']

TODAY = datetime.date.today()
MON = TODAY - datetime.timedelta(days=TODAY.weekday())
TODAY_DAY = TODAY.weekday() + 1

EXERCISES = [
    {'id': 'ex_gob', 'name_vi': 'Goblet squat', 'category': 'strength', 'primary_muscles': ['quadriceps'], 'tags': [], 'image_urls': []},
    {'id': 'ex_bp', 'name_vi': 'Đẩy ngực tạ đơn', 'category': 'strength', 'primary_muscles': ['chest'], 'tags': [], 'image_urls': []},
    {'id': 'ex_rdl', 'name_vi': 'RDL tạ đơn', 'category': 'strength', 'primary_muscles': ['hamstrings'], 'tags': [], 'image_urls': []},
    {'id': 'ex_lat', 'name_vi': 'Kéo xô rộng', 'category': 'strength', 'primary_muscles': ['lats'], 'tags': [], 'image_urls': []},
    {'id': 'ex_lp', 'name_vi': 'Đạp đùi máy', 'category': 'strength', 'primary_muscles': ['quadriceps'], 'tags': [], 'image_urls': []},
    {'id': 'ex_row', 'name_vi': 'Chèo máy', 'category': 'strength', 'primary_muscles': ['middle back'], 'tags': [], 'image_urls': []},
]

TPL_6W = {
    'name': 'NASM P2/P3 Full body 3 buổi',
    'goal': 'fat_loss',
    'model': 'linear',
    'weeks': 6,
    'handover_note': '6 tuần, kiểm soát nhịp 2/0/2.',
    'sessions': [
        {
            'day': TODAY_DAY,
            'title': 'A – Chuỗi trước',
            'type': 'strength',
            'blocks': [
                {
                    'type': 'straight',
                    'label': 'A',
                    'items': [
                        {
                            'exercise': 'Goblet squat',
                            'sets': 3,
                            'reps_min': 12,
                            'reps_max': 12,
                            'target_rpe': 7.5,
                            'tempo': '2/0/2',
                            'rest_sec': 75,
                            'progression_rule': {
                                'type': 'scheme',
                                'weeks': [[3, 12], [3, 12], [4, 10], [4, 10], [4, 8], [4, 8]],
                                'upper_kg': 1,
                                'lower_kg': 2,
                            },
                        },
                        {
                            'exercise': 'Đẩy ngực tạ đơn',
                            'sets': 3,
                            'reps_min': 12,
                            'reps_max': 12,
                            'target_rpe': 7.5,
                            'tempo': '2/0/2',
                            'rest_sec': 75,
                            'progression_rule': {'type': 'double', 'upper_kg': 1, 'lower_kg': 2},
                        },
                    ],
                },
            ],
        },
        {
            'day': 1 if TODAY_DAY != 1 else 2,
            'title': 'B – Chuỗi sau',
            'type': 'strength',
            'blocks': [
                {'type': 'straight', 'label': 'A', 'items': [{'exercise': 'RDL tạ đơn', 'sets': 3, 'reps_min': 12, 'reps_max': 12, 'tempo': '2/0/2', 'rest_sec': 75}]},
            ],
        },
        {
            'day': 5 if TODAY_DAY != 5 else 6,
            'title': 'C – Toàn thân',
            'type': 'strength',
            'blocks': [
                {'type': 'straight', 'label': 'A', 'items': [{'exercise': 'Đạp đùi máy', 'sets': 3, 'reps_min': 12, 'reps_max': 12, 'tempo': '2/0/2', 'rest_sec': 75}]},
            ],
        },
    ],
}

TPL_BROKEN = {
    'name': 'Mẫu bài sai tên',
    'goal': 'fat_loss',
    'model': 'linear',
    'weeks': 4,
    'sessions': [
        {
            'day': 1,
            'title': 'Buổi 1',
            'type': 'strength',
            'blocks': [{'type': 'straight', 'label': 'A', 'items': [{'exercise': 'Bài Không Tồn Tại ABC', 'sets': 3, 'reps_min': 10, 'reps_max': 10}]}],
        }
    ],
}

BASE_DB = {
    'profiles': [
        {'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
        {'id': 'a1', 'role': 'client', 'full_name': 'Khách A', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-11-01'},
    ],
    'health_intakes': [{'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-20', 'goal': 'fat_loss', 'parq': {}, 'lifestyle': {}, 'diet': {}}],
    'exercises': EXERCISES,
    'program_templates': [
        {'id': 'tpl6', 'coach_id': 'c1', 'name': TPL_6W['name'], 'goal': 'fat_loss', 'model': 'linear', 'weeks': 6, 'payload': TPL_6W},
        {'id': 'tpl_bad', 'coach_id': 'c1', 'name': TPL_BROKEN['name'], 'goal': 'fat_loss', 'model': 'linear', 'weeks': 4, 'payload': TPL_BROKEN},
    ],
}

URL_BASE = 'http://localhost:8789/coach/'


def login(pg, uid, route):
    pg.evaluate(
        """x => {
          localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: x.uid } }));
          localStorage.setItem('dcoach_onboarded_v1', '1');
          localStorage.setItem('dcoach_seen_version', x.ver);
          sessionStorage.clear();
          sessionStorage.setItem('dcoach_intro_shown', '1');
        }""",
        {'uid': uid, 'ver': VER},
    )
    pg.goto('about:blank')
    pg.goto(URL_BASE + route)


def read_db(pg):
    return pg.evaluate("JSON.parse(localStorage.getItem('fakedb'))")


def run_browser(p, bname, fake_js):
    R = []
    ok = lambda label, cond: R.append(('PASS' if cond else 'FAIL') + f' [{bname}] ' + label)
    browser = (p.webkit if bname == 'webkit' else p.chromium).launch()
    ctx = browser.new_context(viewport={'width': 390, 'height': 844})
    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_js))
    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))

    try:
        pg.goto(URL_BASE)
        pg.evaluate('d => { localStorage.clear(); localStorage.setItem("fakedb", JSON.stringify(d)); }', BASE_DB)

        # 1. Áp mẫu có bài sai tên -> báo lỗi + 0 chương trình rỗng
        login(pg, 'c1', '#/coach/client/a1/plan')
        pg.wait_for_selector('#np [name=tpl]')
        ok('1 có nút "Quay lại hồ sơ khách" ở đầu trang', pg.is_visible('#btnBackClient:has-text("Quay lại hồ sơ khách")'))
        pg.select_option('#np [name=tpl]', 'tpl_bad')
        pg.click('#np button[type=submit], #np .btn--primary')
        pg.wait_for_selector('#toast:not([hidden])')
        toast_txt = pg.inner_text('#toast')
        d1 = read_db(pg)
        ok(
            '2 áp mẫu sai tên bài -> báo lỗi rõ + 0 chương trình, 0 giai đoạn rỗng',
            'Bài Không Tồn Tại ABC' in toast_txt and len(d1.get('programs', [])) == 0 and len(d1.get('phases', [])) == 0,
        )

        # 2. Bấm áp nhanh 2 lần (6 tuần) -> chỉ 1 chương trình + đủ 18 buổi + scheme đúng + adhoc=false
        pg.fill('#np [name=start]', MON.isoformat())
        pg.select_option('#np [name=tpl]', 'tpl6')
        pg.evaluate("""() => {
          const f = document.getElementById('np');
          const b = f.querySelector('button');
          b.click();
          b.click();
          f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        }""")
        pg.wait_for_selector('#gen')
        d2 = read_db(pg)
        ss = d2.get('sessions', [])
        ph = d2['phases'][0]
        gen_lbl = pg.inner_text('#gen')
        squat_by_wk = {}
        blk_to_wk = {b['id']: next(s['week_no'] for s in ss if s['id'] == b['session_id']) for b in d2['session_blocks']}
        for it in d2['block_items']:
            if it['exercise_id'] == 'ex_gob':
                squat_by_wk[blk_to_wk[it['block_id']]] = (it['sets'], it['reps_min'], it['reps_max'], it['target_rpe'], it['tempo'])
        ok(
            '3 double-click áp mẫu 6 tuần -> 1 program, 18 buổi, đúng weeks=6, nhãn "Sinh tuần 2–6 từ tuần 1"',
            len(d2['programs']) == 1 and ph['weeks'] == 6 and len(ss) == 18
            and 'Sinh tuần 2–6 từ tuần 1' in gen_lbl
            and all(s.get('adhoc') is False for s in ss),
        )
        ok(
            '4 scheme 6 tuần đúng [3x12, 3x12, 4x10, 4x10, 4x8, 4x8] & không deload tuần 6',
            [squat_by_wk[w][:3] for w in range(1, 7)] == [(3, 12, 12), (3, 12, 12), (4, 10, 10), (4, 10, 10), (4, 8, 8), (4, 8, 8)]
            and squat_by_wk[6][3] == 7.5,
        )

        # 3. Sinh tuần an toàn: huỷ giữ nguyên; xác nhận "Ghi đè N buổi đã soạn?" với deload tắt
        pg.click('#gen')
        pg.wait_for_selector('#dgen[open]')
        modal_title = pg.inner_text('#tgen')
        # Huỷ mặc định không ghi đè
        pg.click('#dgen [data-close]')
        pg.wait_for_selector('#dgen[open]', state='detached')
        d_cancel = read_db(pg)
        same_ids = [s['id'] for s in d_cancel['sessions']] == [s['id'] for s in ss]
        ok(
            '5 mở Sinh tuần hiện "Ghi đè 15 buổi đã soạn?" và bấm Huỷ giữ nguyên',
            'Ghi đè 15 buổi đã soạn?' in modal_title and same_ids,
        )

        # Mở lại và bỏ tick deload -> bài double tuần 6 vẫn 3 hiệp (không deload)
        pg.click('#gen')
        pg.wait_for_selector('#dgen[open]')
        pg.uncheck('#fgen [name=deload]')
        pg.click('#bgen')
        pg.wait_for_selector('#dgen[open]', state='detached')
        pg.wait_for_selector('text=Đã sinh tuần 2–6')
        d_regen = read_db(pg)
        blk_to_wk2 = {b['id']: next(s['week_no'] for s in d_regen['sessions'] if s['id'] == b['session_id']) for b in d_regen['session_blocks']}
        bp_w6 = [it for it in d_regen['block_items'] if it['exercise_id'] == 'ex_bp' and blk_to_wk2[it['block_id']] == 6][0]
        ok('6 bỏ tick deload khi sinh lại -> bài double tuần 6 giữ 3 hiệp', bp_w6['sets'] == 3)

        # 4. Vào 1 buổi sửa bài: kiểm tra bảng Theo tuần & nhãn nhịp -> lưu -> phát hành -> khách thấy "nhịp 2/0/2"
        w1_today = [s for s in d_regen['sessions'] if s['week_no'] == 1 and s['day_no'] == TODAY_DAY][0]
        pg.click(f'a[href="#/coach/session/{w1_today["id"]}"]')
        pg.wait_for_selector('[data-blk="0"] [data-it="0"] [data-it-toggle]')
        pg.click('[data-blk="0"] [data-it="0"] [data-it-toggle]')
        pg.wait_for_selector('[data-scheme-box]')
        sum_txt = pg.inner_text('[data-blk="0"] [data-it="0"] [data-sum]')
        pg.fill('[data-blk="0"] [data-it="0"] [data-scheme-w="5"][data-scheme-f="1"]', '6')
        pg.click('#save')
        pg.wait_for_selector('text=Đã lưu buổi tập.')
        ok(
            '7 sửa buổi thấy bảng Theo tuần & "nhịp 2/0/2" cạnh số hiệp × lần',
            '3 × 12 · nhịp 2/0/2' in sum_txt and read_db(pg)['block_items'][0]['progression_rule']['weeks'][5][1] == 6,
        )

        # Phát hành -> nút Huỷ nháp biến mất, khách thấy "nhịp 2/0/2" ở màn buổi tập
        pg.goto(URL_BASE + '#/coach/client/a1/plan')
        pg.wait_for_selector('#pub')
        pg.click('#pub')
        pg.wait_for_selector('#pub:has-text("Thu hồi")')
        pub_no_del = pg.locator('#delProg').count() == 0
        login(pg, 'a1', f'#/client/session/{w1_today["id"]}')
        pg.wait_for_selector(f'[data-item]')
        client_txt = pg.inner_text('#log')
        ok(
            '8 đã phát hành không hiện nút Huỷ nháp; khách thấy "nhịp 2/0/2"',
            pub_no_del and 'nhịp 2/0/2' in client_txt,
        )

        # 5. Huỷ chương trình nháp + dọn nháp rỗng khi có nhiều chương trình rỗng
        pg.evaluate("""() => {
          const d = JSON.parse(localStorage.getItem('fakedb'));
          d.programs.push(
            { id: 'draft_1', client_id: 'a1', name: 'Nháp rỗng 1', model: 'linear', start_date: '2026-12-14', status: 'draft', created_at: '2026-12-12T01:00:00Z' },
            { id: 'draft_2', client_id: 'a1', name: 'Nháp rỗng 2', model: 'linear', start_date: '2026-12-14', status: 'draft', created_at: '2026-12-12T02:00:00Z' }
          );
          d.phases.push(
            { id: 'dph_1', client_id: 'a1', program_id: 'draft_1', order_no: 1, name: 'G1', weeks: 4, start_date: '2026-12-14', end_date: '2027-01-10', status: 'draft' },
            { id: 'dph_2', client_id: 'a1', program_id: 'draft_2', order_no: 1, name: 'G1', weeks: 4, start_date: '2026-12-14', end_date: '2027-01-10', status: 'draft' }
          );
          localStorage.setItem('fakedb', JSON.stringify(d));
        }""")
        login(pg, 'c1', '#/coach/client/a1/plan')
        pg.wait_for_selector('#btnCleanEmptyDrafts')
        pg.click('#btnCleanEmptyDrafts')
        pg.wait_for_selector('#confirmModal[open] #dlgConfirm')
        pg.click('#dlgConfirm')
        pg.wait_for_selector('#emptyDraftBanner', state='detached')
        d_clean = read_db(pg)
        ok('9 dọn nhiều chương trình nháp rỗng chỉ giữ chương trình thật', len(d_clean['programs']) == 1 and d_clean['programs'][0]['status'] == 'published')

        # Huỷ 1 chương trình nháp riêng lẻ qua nút "Huỷ chương trình nháp"
        pg.evaluate("""() => {
          const d = JSON.parse(localStorage.getItem('fakedb'));
          d.programs = [{ id: 'draft_x', client_id: 'a1', name: 'Chương trình nháp thử', model: 'linear', start_date: '2026-12-14', status: 'draft', created_at: '2026-12-12T03:00:00Z' }];
          d.phases = [{ id: 'dph_x', client_id: 'a1', program_id: 'draft_x', order_no: 1, name: 'G1', weeks: 4, start_date: '2026-12-14', end_date: '2027-01-10', status: 'draft' }];
          d.sessions = [{ id: 'ds_1', client_id: 'a1', phase_id: 'dph_x', week_no: 1, day_no: 1, scheduled_on: '2026-12-14', title: 'Buổi 1', session_type: 'strength', adhoc: false }];
          d.session_blocks = [];
          d.block_items = [];
          localStorage.setItem('fakedb', JSON.stringify(d));
        }""")
        login(pg, 'c1', '#/coach/client/a1/plan')
        pg.wait_for_selector('#delProg')
        pg.click('#delProg')
        pg.wait_for_selector('#confirmModal[open]')
        cfm_txt = pg.inner_text('#confirmModal')
        pg.click('#dlgConfirm')
        pg.wait_for_selector('#np')
        d_after_del = read_db(pg)
        ok('10 bấm "Huỷ chương trình nháp" nêu số buổi sẽ mất & xoá sạch về form tạo', '1 buổi' in cfm_txt and len(d_after_del['programs']) == 0 and len(d_after_del['sessions']) == 0)

        ok('11 không có pageerror', len(errs) == 0)
        if errs:
            print('PAGEERR:', errs)
    finally:
        browser.close()
    return R


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--browser', default='all', choices=['chromium', 'webkit', 'all'])
    args = ap.parse_args()
    targets = ['chromium', 'webkit'] if args.browser == 'all' else [args.browser]

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8789', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    fake_js = open(FAKE, encoding='utf-8').read()
    results = []
    try:
        with sync_playwright() as p:
            for b in targets:
                results.extend(run_browser(p, b, fake_js))
    finally:
        srv.terminate()

    for line in results:
        print(line)
    sys.exit(0 if all(line.startswith('PASS') for line in results) else 1)


if __name__ == '__main__':
    main()
