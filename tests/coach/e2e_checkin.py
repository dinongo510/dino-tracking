# DINO-038 — Kiểm thử E2E Check-in tuần: 3 trạng thái + buổi adhoc (phase_id=null) + lỗi tải có nút Thử lại
# Chạy từ gốc repo: py tests/coach/e2e_checkin.py --browser all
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

parser = argparse.ArgumentParser()
parser.add_argument('--browser', choices=['chromium', 'webkit', 'all'], default='all')
args, _ = parser.parse_known_args()

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())
PAST_MON = MON - datetime.timedelta(days=7)
OLDER_MON = MON - datetime.timedelta(days=14)


def make_db():
    return {
        'profiles': [
            {'id': 'c1', 'role': 'coach', 'full_name': 'Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
            {'id': 'a1', 'role': 'client', 'full_name': 'Nguyễn Thị Phương Thảo', 'phone': '0901234567', 'coach_id': 'c1', 'status': 'active', 'created_at': '2026-10-01'},
        ],
        'programs': [
            {'id': 'pr1', 'client_id': 'a1', 'name': 'Hybrid', 'model': 'linear', 'status': 'published', 'start_date': OLDER_MON.isoformat()},
        ],
        'phases': [
            {'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'Giai đoạn 1', 'weeks': 4, 'start_date': OLDER_MON.isoformat(), 'end_date': D(21), 'status': 'published'},
        ],
        'sessions': [
            {'id': 's_sched', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': 1, 'scheduled_on': MON.isoformat(), 'title': 'Thân dưới', 'session_type': 'strength', 'adhoc': False},
            {'id': 's_next', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': T.weekday() + 1, 'scheduled_on': D(0), 'title': 'Thân trên', 'session_type': 'strength', 'adhoc': False},
            # Buổi tự do ngoài lịch (phase_id=null): từng gây lỗi 22P02 trên Postgres trong clientSnapshot
            {'id': 's_adhoc', 'client_id': 'a1', 'phase_id': None, 'week_no': 1, 'day_no': 2, 'scheduled_on': MON.isoformat(), 'title': 'Buổi tự do trưa', 'session_type': 'conditioning', 'adhoc': True, 'mode': 'self'},
        ],
        'session_feedback': [
            {'id': 'fb1', 'client_id': 'a1', 'session_id': 's_sched', 'completed': True, 'session_rpe': 8},
        ],
        'measurements': [
            {'id': 'm1', 'client_id': 'a1', 'measured_on': D(-8), 'weight_kg': 65.2},
            {'id': 'm2', 'client_id': 'a1', 'measured_on': D(-1), 'weight_kg': 64.8},
        ],
        'nutrition_targets': [
            {'id': 'nt1', 'client_id': 'a1', 'kcal': 2000, 'protein_g': 140, 'carb_g': 210, 'fat_g': 60, 'status': 'approved', 'valid_from': D(-14), 'created_at': D(-14) + 'T08:00:00Z'},
        ],
        'meal_slots': [
            {'id': 'ms1', 'client_id': 'a1', 'name': 'Sáng', 'order_no': 1, 'kcal_pct': 35},
        ],
        'meal_checks': [
            {'id': 'mc1', 'client_id': 'a1', 'check_date': MON.isoformat(), 'slot_id': 'ms1', 'level': 'on'},
        ],
        'health_intakes': [
            {'id': 'h1', 'client_id': 'a1', 'goal': 'cut', 'updated_at': D(-14)},
        ],
        'weekly_checkins': [
            {
                'id': 'ci_past', 'client_id': 'a1', 'week_start': PAST_MON.isoformat(),
                'avg_weight_kg': 65.2, 'sleep_score': 4, 'stress_score': 2, 'energy_score': 4,
                'hardest': 'Ngủ muộn cuối tuần', 'client_note': 'Tổng thể ổn.',
                'coach_reply': 'Giữ đà tốt lắm Thảo! Tuần này tăng thêm 2,5 kg Squat nhé.',
                'created_at': PAST_MON.isoformat() + 'T18:00:00Z',
            },
            {
                'id': 'ci_older', 'client_id': 'a1', 'week_start': OLDER_MON.isoformat(),
                'avg_weight_kg': 65.8, 'sleep_score': 3, 'stress_score': 3, 'energy_score': 3,
                'hardest': 'Đau nhẹ cẳng chân', 'client_note': '', 'coach_reply': None,
                'created_at': OLDER_MON.isoformat() + 'T18:00:00Z',
            },
        ],
        'messages': [
            {'id': 'msg1', 'client_id': 'a1', 'context_type': 'checkin', 'context_id': 'ci_past', 'author_id': 'c1', 'body': 'Nhớ uống đủ nước 2 lít/ngày nhé!', 'created_at': PAST_MON.isoformat() + 'T19:00:00Z'},
        ],
    }


def login(pg, base, skin='neon'):
    pg.goto(base + '#/login')
    pg.evaluate(
        "([d, sk]) => { document.getElementById('introSplash')?.remove(); localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); localStorage.setItem('dcoach_skin', sk); localStorage.setItem('dcoach_onboarded_v1', '1'); localStorage.setItem('dcoach_tour_legacy_seen_v1', '1'); sessionStorage.setItem('dcoach_intro_shown', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: 'a1' } })); }",
        [make_db(), skin],
    )
    pg.goto(base + '#/client')
    pg.wait_for_selector('main .card--hi', timeout=5000)


def main():
    port = '8791'
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', port, '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    base = f'http://localhost:{port}/coach/'
    fake_body = open(FAKE, encoding='utf-8').read()
    results = []
    ok = lambda name, cond: (results.append(('PASS ' if cond else 'FAIL ') + name), print(('PASS ' if cond else 'FAIL ') + name, flush=True))

    try:
        with sync_playwright() as p:
            targets = ['chromium', 'webkit'] if args.browser == 'all' else [args.browser]
            for eng in targets:
                b = p.webkit.launch() if eng == 'webkit' else p.chromium.launch()
                for skin in ('neon', 'pixel'):
                    ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=(eng == 'webkit'))
                    ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_body))
                    ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
                    errs = []
                    pg = ctx.new_page()
                    pg.on('pageerror', lambda e: errs.append(str(e)))
                    login(pg, base, skin)

                    # Trạng thái 1: bấm từ Home hoặc vào thẳng tuần hiện tại chưa gửi check-in (dù có buổi adhoc phase_id=null)
                    pg.goto(base + f'#/client/checkin?w={MON.isoformat()}')
                    pg.wait_for_selector('#cf', timeout=5000)
                    has_form = pg.locator('#cf [data-score]').count() == 15
                    ok(f'[{eng}/{skin}] Check-in trạng thái 1 (chưa gửi + có buổi adhoc phase_id=null) tải form đầy đủ', has_form)

                    # Trạng thái 2: gửi check-in mới -> chuyển sang xem đã gửi + chat
                    pg.locator('#cf [data-score="sleep_score"][data-v="4"]').click()
                    pg.locator('#cf [data-score="stress_score"][data-v="2"]').click()
                    pg.locator('#cf [data-score="energy_score"][data-v="5"]').click()
                    pg.fill('#cf textarea[name="hardest"]', 'Hơi bận công việc giữa tuần')
                    pg.click('#cf button.btn--primary')
                    pg.wait_for_selector('#chat #mf', timeout=5000)
                    submitted_ok = 'Đã gửi check-in' in pg.locator('#cv').inner_text()
                    ok(f'[{eng}/{skin}] Gửi check-in tuần mới chuyển sang màn đã gửi + khung chat', submitted_ok)

                    # Trạng thái 3: xem tuần cũ ?w= có trả lời Coach & tin nhắn chat cũ
                    pg.goto(base + f'#/client/checkin?w={PAST_MON.isoformat()}')
                    pg.wait_for_selector('#msgs [data-msg="msg1"]', timeout=5000)
                    txt = pg.locator('#cv').inner_text()
                    past_ok = ('Giữ đà tốt lắm Thảo' in txt) and ('uống đủ nước' in txt)
                    ok(f'[{eng}/{skin}] Check-in trạng thái 3 (?w= tuần cũ) hiện phản hồi Coach và lịch sử chat', past_ok)

                    # Bấm thẻ "Coach đã trả lời check-in" trên Home (nếu có) hoặc link tuần cũ không bị treo
                    pg.fill('#mf textarea[name="body"]', 'Dạ em đã uống đủ nước rồi Coach!')
                    pg.click('#mf button[type="submit"]')
                    pg.wait_for_timeout(300)
                    chat_sent = 'đủ nước rồi Coach' in pg.locator('#msgs').inner_text()
                    ok(f'[{eng}/{skin}] Nhắn chat trong check-in lưu và hiển thị ngay', chat_sent)

                    # Khi DB lỗi: KHÔNG treo trắng -> hiện thẻ lỗi tiếng Việt + nút Thử lại hoạt động
                    pg.evaluate("() => { const d = JSON.parse(localStorage.getItem('fakedb')); d.__missingTables = ['weekly_checkins']; localStorage.setItem('fakedb', JSON.stringify(d)); }")
                    pg.goto(base + f'#/client/checkin?w={OLDER_MON.isoformat()}')
                    pg.wait_for_selector('#checkinErrCard #btnRetryCheckin', timeout=5000)
                    err_shown = 'Không tải được check-in' in pg.locator('#checkinErrCard').inner_text()
                    pg.evaluate("() => { const d = JSON.parse(localStorage.getItem('fakedb')); d.__missingTables = []; localStorage.setItem('fakedb', JSON.stringify(d)); }")
                    pg.click('#btnRetryCheckin')
                    pg.wait_for_selector('#chat #mf', timeout=5000)
                    retry_ok = err_shown and 'Đau nhẹ cẳng chân' in pg.locator('#cv').inner_text()
                    ok(f'[{eng}/{skin}] Lỗi tải check-in hiện thẻ lỗi tiếng Việt + bấm Thử lại khôi phục được', retry_ok)

                    ok(f'[{eng}/{skin}] 0 lỗi JS ({errs})', len(errs) == 0)
                    ctx.close()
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
