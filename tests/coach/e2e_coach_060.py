# DINO-060 — E2E: Chi tiết cảnh báo, Inbox vấn đề, Dino Training, Soi ảnh, Nhật ký theo vai trò, Bản đồ tăng tiến
# Chạy: python tests/coach/e2e_coach_060.py [--browser chromium|webkit|all]
import argparse
import base64
import datetime
import io
import json
import os
import re
import subprocess
import sys
import time
from PIL import Image
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
VER = json.load(open(os.path.join(ROOT, 'coach', 'version.json'), encoding='utf-8'))['version']
SHOTS_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports', '060_shots')

TODAY = datetime.date.today()
MON = TODAY - datetime.timedelta(days=TODAY.weekday())
D = lambda n: (TODAY + datetime.timedelta(days=n)).isoformat()


def make_tiny_png_dataurl(color=(180, 40, 60)):
    img = Image.new('RGB', (120, 160), color)
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    b64 = base64.b64encode(buf.getvalue()).decode('ascii')
    return 'data:image/png;base64,' + b64


def make_db():
    clients = [
        {'id': 'a1', 'role': 'client', 'full_name': 'Khách 01', 'coach_id': 'c1', 'status': 'active', 'created_at': D(-30)},
        {'id': 'a2', 'role': 'client', 'full_name': 'Khách 02', 'coach_id': 'c1', 'status': 'active', 'created_at': D(-30)},
    ]
    profiles = [{'id': 'c1', 'role': 'coach', 'full_name': 'Dino Coach', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'}, *clients]
    programs = [{'id': 'pr_a1', 'client_id': 'a1', 'name': 'Hybrid 6 tuần', 'model': 'linear', 'status': 'published', 'start_date': MON.isoformat()}]
    phases = [{'id': 'ph_6w', 'client_id': 'a1', 'program_id': 'pr_a1', 'order_no': 1, 'name': 'GĐ 1 Sức mạnh', 'weeks': 6, 'start_date': MON.isoformat(), 'end_date': (MON + datetime.timedelta(days=41)).isoformat(), 'status': 'published', 'handover_note': 'Ưu tiên kỹ thuật.'}]
    sessions = [
        {'id': 's_pain', 'client_id': 'a1', 'phase_id': 'ph_6w', 'week_no': 1, 'day_no': 1, 'title': 'A – Sức mạnh chính', 'session_type': 'strength', 'scheduled_on': MON.isoformat(), 'adhoc': False, 'mode': 'self'},
        {'id': 's_norm', 'client_id': 'a2', 'phase_id': None, 'week_no': None, 'day_no': 1, 'title': 'Buổi 1 bình thường', 'session_type': 'strength', 'scheduled_on': TODAY.isoformat(), 'adhoc': False, 'mode': 'self'},
        {'id': 's_today', 'client_id': 'a1', 'phase_id': 'ph_6w', 'week_no': 1, 'day_no': TODAY.weekday() + 1 if TODAY.weekday() > 0 else 2, 'title': 'B – Thân trên', 'session_type': 'strength', 'scheduled_on': TODAY.isoformat(), 'adhoc': False, 'mode': 'self'},
    ]
    blocks = [
        {'id': 'blk_1', 'client_id': 'a1', 'session_id': 's_pain', 'order_no': 1, 'block_type': 'straight', 'label': 'A'},
        {'id': 'blk_td', 'client_id': 'a1', 'session_id': 's_today', 'order_no': 1, 'block_type': 'straight', 'label': 'A'},
    ]
    items = [
        {'id': 'bi_sq', 'client_id': 'a1', 'block_id': 'blk_1', 'exercise_id': 'ex_sq', 'order_no': 1, 'sets': 3, 'reps_min': 12, 'reps_max': 12, 'load_kg': 80, 'target_rpe': 7.5, 'rest_sec': 120, 'progression_rule': {'type': 'none'}},
        {'id': 'bi_curl', 'client_id': 'a1', 'block_id': 'blk_td', 'exercise_id': 'ex_curl', 'order_no': 1, 'sets': 3, 'reps_min': 10, 'reps_max': 12, 'load_kg': 12, 'target_rpe': 7.5, 'rest_sec': 60, 'progression_rule': {'type': 'none'}},
    ]
    run_logs = [
        {'id': 'rl_4', 'client_id': 'a1', 'distance_m': 10000, 'done': True, 'logged_at': (MON - datetime.timedelta(days=26)).isoformat() + 'T07:00:00Z'},
        {'id': 'rl_3', 'client_id': 'a1', 'distance_m': 11000, 'done': True, 'logged_at': (MON - datetime.timedelta(days=19)).isoformat() + 'T07:00:00Z'},
        {'id': 'rl_2', 'client_id': 'a1', 'distance_m': 10000, 'done': True, 'logged_at': (MON - datetime.timedelta(days=12)).isoformat() + 'T07:00:00Z'},
        {'id': 'rl_1', 'client_id': 'a1', 'distance_m': 11000, 'done': True, 'logged_at': (MON - datetime.timedelta(days=5)).isoformat() + 'T07:00:00Z'},
        {'id': 'rl_0', 'client_id': 'a1', 'distance_m': 24000, 'done': True, 'logged_at': MON.isoformat() + 'T07:00:00Z'},
    ]
    set_logs = [
        {'id': 'sl_1', 'client_id': 'a1', 'block_item_id': 'bi_sq', 'set_no': 1, 'reps': 5, 'load_kg': 80, 'rpe': 9.5, 'done': True, 'logged_at': TODAY.isoformat() + 'T09:05:00Z'},
        *run_logs,
    ]
    fbs = [
        {'id': 'fb_pain', 'session_id': 's_pain', 'client_id': 'a1', 'completed': True, 'session_rpe': 9.2, 'pain': [{'area': 'Gối', 'level': 4}], 'readiness': {'level': 'green', 'pain': []}, 'coach_reviewed': False, 'created_at': TODAY.isoformat() + 'T09:00:00Z'},
        {'id': 'fb_norm', 'session_id': 's_norm', 'client_id': 'a2', 'completed': True, 'session_rpe': 7.0, 'pain': [], 'readiness': {'level': 'green', 'pain': []}, 'coach_reviewed': False, 'created_at': TODAY.isoformat() + 'T08:00:00Z'},
    ]
    alerts = [
        {'id': 'al_rl', 'client_id': 'a1', 'kind': 'run_load', 'ref_key': MON.isoformat(), 'ref_id': None, 'message': 'Km chạy tăng 128% so với TB 4 tuần trước (24,0 km vs 10,5 km)', 'created_at': TODAY.isoformat() + 'T07:30:00Z', 'resolved_at': None},
    ]
    photos = [
        {'id': 'ph1_f', 'client_id': 'a1', 'angle': 'front', 'taken_on': D(-14), 'storage_path': 'a1/m1_front.webp', 'entered_by': 'a1', 'created_at': D(-14) + 'T07:00:00Z'},
        {'id': 'ph2_f', 'client_id': 'a1', 'angle': 'front', 'taken_on': D(0), 'storage_path': 'a1/m2_front.webp', 'entered_by': 'a1', 'created_at': D(0) + 'T07:00:00Z'},
    ]
    fakestore = {
        'a1/m1_front.webp': {'type': 'image/png', 'size': 1234, 'data': make_tiny_png_dataurl((160, 40, 60))},
        'a1/m2_front.webp': {'type': 'image/png', 'size': 1234, 'data': make_tiny_png_dataurl((40, 120, 180))},
    }
    return {
        'db': {
            'profiles': profiles,
            'health_intakes': [{'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-25', 'goal': 'recomp', 'sex': 'male', 'dob': '1995-05-12', 'active_days_60min': 4, 'parq_flag': False, 'return_cleared': True, 'parq': {}, 'lifestyle': {}, 'diet': {}}],
            'exercises': [
                {'id': 'ex_sq', 'name_en': 'Barbell Back Squat', 'name_vi': 'Squat tạ đòn', 'category': 'strength', 'movement_pattern': 'squat', 'primary_muscles': ['quadriceps'], 'tags': [], 'image_urls': []},
                {'id': 'ex_curl', 'name_en': 'Dumbbell Curl', 'name_vi': 'Cuốn tạ đơn', 'category': 'strength', 'movement_pattern': 'pull', 'primary_muscles': ['biceps'], 'tags': [], 'image_urls': []},
            ],
            'programs': programs, 'phases': phases, 'sessions': sessions, 'session_blocks': blocks, 'block_items': items,
            'set_logs': set_logs, 'session_feedback': fbs, 'alerts': alerts, 'messages': [], 'weekly_checkins': [], 'ai_messages': [],
            'measurements': [{'id': 'm1', 'client_id': 'a1', 'measured_on': D(-7), 'weight_kg': 71.2}, {'id': 'm2', 'client_id': 'a1', 'measured_on': D(0), 'weight_kg': 70.6}],
            'nutrition_targets': [{'id': 'nt1', 'client_id': 'a1', 'calories_kcal': 2400, 'protein_g': 160, 'carbs_g': 260, 'fat_g': 75, 'water_ml': 2800}],
            'meal_slots': [], 'meal_checks': [], 'packages': [], 'package_uses': [], 'achievements': [], 'program_templates': [],
            'progress_photos': photos, 'tracked_lifts': [],
        },
        'fakestore': fakestore,
    }


def login(pg, uid, rhash, seen_ver=VER):
    pg.evaluate("""([u, v]) => {
      localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: u } }));
      sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
      localStorage.setItem('dcoach_seen_version', v);
      localStorage.setItem('dcoach_onboarded_v1', '1');
      localStorage.setItem('dcoach_install_tip_dismissed', '1');
      localStorage.setItem('dcoach_install_guide_seen', '1');
      localStorage.setItem('dcoach_backup_last_at', new Date().toISOString());
      localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-12');
      localStorage.setItem('dcoach_tour_done_coach_home', '2026-12-12');
      localStorage.setItem('dcoach_tour_done_coach_desktop', '2026-12-12');
      localStorage.setItem('dcoach_tour_done_coach_inbox', '2026-12-12');
    }""", [uid, seen_ver])
    pg.goto('about:blank')
    pg.goto(f'http://127.0.0.1:4261/coach/{rhash}')


def run_suite(browser_name, save_mob=False, save_desk=False):
    fake = open(FAKE, encoding='utf-8').read()
    results = []
    ok = lambda label, cond: results.append(('PASS' if cond else 'FAIL', label))
    if save_mob or save_desk:
        os.makedirs(SHOTS_DIR, exist_ok=True)

    B = 'http://127.0.0.1:4261/coach/'
    seed = make_db()

    with sync_playwright() as p:
        launcher = getattr(p, browser_name)
        b = launcher.launch(headless=True)
        errs = []

        try:
            # --- 1. MOBILE (390x844) ---
            ctx = b.new_context(viewport={'width': 390, 'height': 844})
            ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
            ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
            pg = ctx.new_page()
            pg.add_init_script("try{sessionStorage.setItem('dcoach_intro_shown','1');sessionStorage.setItem('dcoach_ach_checked_at',String(Date.now()+3600000));}catch{}")
            pg.on('pageerror', lambda e: errs.append(f'{browser_name}-mob: {e}'))

            pg.goto(B + '#/login')
            pg.evaluate("""([d, st]) => {
              localStorage.clear();
              localStorage.setItem('fakedb', JSON.stringify(d));
              localStorage.setItem('fakestore', JSON.stringify(st));
            }""", [seed['db'], seed['fakestore']])

            # 1a. Coach Home: "Dino Training" thay "Tập của tôi" + ảnh after_home_390
            login(pg, 'c1', '#/coach')
            pg.wait_for_selector('#selfPinnedCard')
            home_txt = pg.inner_text('main')
            ok(f'[{browser_name}] mobile Home đổi thành "Dino Training", không còn "Tập của tôi"', 'Dino Training' in home_txt and 'Tập của tôi' not in home_txt)
            if save_mob:
                pg.wait_for_timeout(300)
                pg.screenshot(path=os.path.join(SHOTS_DIR, 'after_home_390.png'))

            # 1b. Smart Inbox vấn đề: không có buổi bình thường, auto-review s_norm, s_pain hiện chip Đau
            login(pg, 'c1', '#/coach/inbox')
            pg.wait_for_selector('a[href="#/coach/alert/al_rl"]')
            pg.wait_for_timeout(350)
            inbox_txt = pg.inner_text('main')
            norm_fb = pg.evaluate("() => JSON.parse(localStorage.getItem('fakedb')).session_feedback.find(x => x.id === 'fb_norm')?.coach_reviewed")
            ok(f'[{browser_name}] mobile Inbox loại buổi bình thường & auto-review fb_norm', 'Buổi 1 bình thường' not in inbox_txt and norm_fb is True and 'Đau' in inbox_txt)
            if save_mob:
                pg.screenshot(path=os.path.join(SHOTS_DIR, 'after_inbox_390.png'))

            # 1c. Bấm cảnh báo run_load -> #/coach/alert/al_rl -> 5 tuần bảng & cột -> Đã xử lý -> reload không hồi sinh
            pg.click('a[href="#/coach/alert/al_rl"]')
            pg.wait_for_selector('#coachAlertDetail')
            al_txt = pg.inner_text('#coachAlertDetail')
            ok(f'[{browser_name}] mobile trang chi tiết cảnh báo 5 tuần (24 km vs 10,5 km) & nút hành động',
               pg.locator('.alert-bar-col').count() == 5 and '24 km' in al_txt and '10,5 km' in al_txt and pg.locator('#btnAlertResolve').count() == 1 and pg.locator('#btnAlertChat').count() == 1 and pg.locator('#btnAlertPlan').count() == 1)
            if save_mob:
                pg.wait_for_timeout(200)
                pg.screenshot(path=os.path.join(SHOTS_DIR, 'after_alert_390.png'))
            pg.click('#btnAlertResolve')
            pg.wait_for_selector('#coachAlertDetail', state='detached', timeout=6000)
            # Reload Inbox (kích hoạt computeAlerts lại) -> al_rl vẫn resolved & không tạo bản trùng
            pg.goto(B + '#/coach/inbox')
            pg.wait_for_selector('a[href="#/coach/review/s_pain"]')
            pg.wait_for_timeout(400)
            rl_alerts = pg.evaluate("() => JSON.parse(localStorage.getItem('fakedb')).alerts.filter(a => a.kind === 'run_load')")
            ok(f'[{browser_name}] Đã xử lý cảnh báo không hồi sinh khi tải lại', len(rl_alerts) == 1 and bool(rl_alerts[0].get('resolved_at')) and pg.locator('a[href="#/coach/alert/al_rl"]').count() == 0)

            # 1d. Bấm buổi đau -> #/coach/review/s_pain -> box Vấn đề + highlight
            pg.click('a[href="#/coach/review/s_pain"]')
            pg.wait_for_selector('#rvProblemsBox')
            ok(f'[{browser_name}] Review hiện #rvProblemsBox & highlight bài có vấn đề',
               pg.locator('.rv-problem-item').count() >= 1 and 'Đau' in pg.inner_text('#rvProblemsBox'))
            if save_mob:
                pg.wait_for_timeout(250)
                pg.screenshot(path=os.path.join(SHOTS_DIR, 'after_review_390.png'))

            # 1e. Soi ảnh & mặc định Cạnh nhau -> chuyển Kéo so sánh trên mobile
            login(pg, 'c1', '#/coach/client/a1?tab=profile')
            pg.wait_for_selector('#photos [data-photo-open]')
            pg.click('[data-cmp-mode="slider"]')
            pg.wait_for_selector('.photo-cmp-slider')
            ok(f'[{browser_name}] mobile coach profile chuyển sang Kéo so sánh có .photo-cmp-slider', pg.locator('.photo-cmp-slider').count() >= 1)
            pg.click('[data-cmp-mode="side"]')
            if save_mob:
                pg.wait_for_timeout(250)
                pg.screenshot(path=os.path.join(SHOTS_DIR, 'after_client_390.png'))
            pg.locator('#photos [data-photo-open]').first.click()
            pg.wait_for_selector('#photoViewerOverlay')
            pg.click('#pvZoomIn')
            zoom_txt = pg.inner_text('#pvZoomReset')
            dl_name = pg.evaluate("""async () => {
              let captured = '';
              const origClick = HTMLAnchorElement.prototype.click;
              HTMLAnchorElement.prototype.click = function() { captured = this.download || ''; };
              document.getElementById('pvDownload').click();
              await new Promise(r => setTimeout(r, 150));
              HTMLAnchorElement.prototype.click = origClick;
              return captured;
            }""")
            ok(f'[{browser_name}] PhotoViewer zoom ({zoom_txt}) & tải tên chuẩn ({dl_name})', zoom_txt == '150%' and bool(re.match(r'^khach-01_truoc_\d{4}-\d{2}-\d{2}\.jpg$', dl_name)))
            if save_mob:
                pg.screenshot(path=os.path.join(SHOTS_DIR, 'after_photo_390.png'))
            pg.click('#pvClose')

            # 1f. Bản đồ tăng tiến trên Plan: Tab Tăng tiến -> gắn Chính -> Xem trước & Áp dụng linear -> Sửa 1 ô -> Hoàn tác
            login(pg, 'c1', '#/coach/client/a1/plan?phase=ph_6w')
            pg.wait_for_selector('[data-plan-view="map"]')
            if save_mob:
                pg.wait_for_timeout(250)
                pg.screenshot(path=os.path.join(SHOTS_DIR, 'after_plan_390.png'))
            pg.click('[data-plan-view="map"]')
            pg.wait_for_selector('#planProgMapHost #pmapTable')
            pg.locator('#planProgMapHost [data-pmap-main]').first.click()
            pg.wait_for_selector('#planProgMapHost [data-pmap-main].is-main')
            pg.select_option('#pmapTarget', 'main')
            pg.select_option('#pmapPresetSel', 'linear')
            pg.click('#btnPmapPreview')
            pg.wait_for_selector('#pmapPreviewBar')
            pg.click('#btnPmapApply')
            pg.wait_for_selector('#pmapPreviewBar', state='detached', timeout=6000)
            w6_cell = pg.locator('[data-pmap-cell$="|6"]').first.inner_text()
            # Lần 2 khi tuần 2..6 đã tồn tại -> hiện confirmModal hỏi trước khi ghi đè -> Hủy/chọn giữ nguyên
            pg.select_option('#pmapPresetSel', 'wave')
            pg.click('#btnPmapPreview')
            pg.wait_for_selector('#pmapPreviewBar')
            pg.click('#btnPmapApply')
            pg.wait_for_selector('#confirmModal #dlgCancel')
            pg.click('#confirmModal #dlgCancel')
            pg.click('#btnPmapCancelPreview')
            pg.wait_for_selector('#pmapPreviewBar', state='detached')
            # Sửa ô tuần 3 thành 5x5 -> Lưu -> Hoàn tác
            pg.locator('[data-pmap-cell$="|3"]').first.click()
            pg.wait_for_selector('#pmapCellEditor')
            pg.fill('#ceSets', '5')
            pg.fill('#ceRmin', '5')
            pg.fill('#ceRmax', '5')
            pg.click('#btnPmapCellSave')
            pg.wait_for_selector('#pmapCellEditor', state='detached')
            cell_edited = pg.locator('[data-pmap-cell$="|3"]').first.inner_text()
            pg.click('#btnPmapUndo')
            pg.wait_for_timeout(300)
            cell_undone = pg.locator('[data-pmap-cell$="|3"]').first.inner_text()
            ok(f'[{browser_name}] Bản đồ tăng tiến linear 6w + confirm ghi đè + sửa ô + Hoàn tác', '4×8' in w6_cell and '5×5' in cell_edited and '5×5' not in cell_undone)
            if save_mob:
                pg.screenshot(path=os.path.join(SHOTS_DIR, 'after_progmap_390.png'))

            # 1g. Client phía khách: dòng "Tuần này: ..." trên #/client/plan & #/client/session/s_pain
            login(pg, 'a1', '#/client/plan')
            pg.wait_for_selector('#clientWeekFocus')
            plan_focus = pg.inner_text('#clientWeekFocus')
            pg.goto(B + '#/client/session/s_pain')
            pg.wait_for_selector('#clientWeekFocus')
            log_focus = pg.inner_text('#clientWeekFocus')
            ok(f'[{browser_name}] Phía khách hiện dòng ngắn "Tuần này: ..." trên Plan & Log', plan_focus.startswith('Tuần này:') and log_focus.startswith('Tuần này:'))

            # 1h. Lọc Changelog theo vai trò: Client nâng qua v85 KHÔNG thấy popup; nâng lên v86 thấy <=2 mục client
            v85_opened = pg.evaluate("""async () => {
              const m = await import('/coach/js/lib/whatsNew.js');
              localStorage.setItem('dcoach_seen_version', 'v84');
              await m.openWhatsNewSheet({ role: 'client', version: 'v85', markSeen: true });
              return !!document.getElementById('whatsNewOverlay');
            }""")
            login(pg, 'a1', '#/client', seen_ver='v85')
            pg.wait_for_selector('#whatsNewOverlay', timeout=6000)
            v86_cli_items = pg.locator('#whatsNewOverlay .whatsnew-item').count()
            pg.click('#btnWhatsNewDone')
            ok(f'[{browser_name}] Changelog lọc theo vai trò (client v85=0 popup, v86={v86_cli_items} mục)', (not v85_opened) and 1 <= v86_cli_items < 4)

            ctx.close()

            # --- 2. DESKTOP (1440x900) ---
            ctx_d = b.new_context(viewport={'width': 1440, 'height': 900})
            ctx_d.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
            ctx_d.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
            pgd = ctx_d.new_page()
            pgd.add_init_script("try{sessionStorage.setItem('dcoach_intro_shown','1');sessionStorage.setItem('dcoach_ach_checked_at',String(Date.now()+3600000));}catch{}")
            pgd.on('pageerror', lambda e: errs.append(f'{browser_name}-desk: {e}'))

            seed_d = make_db()
            pgd.goto(B + '#/login')
            pgd.evaluate("""([d, st]) => {
              localStorage.clear();
              localStorage.setItem('fakedb', JSON.stringify(d));
              localStorage.setItem('fakestore', JSON.stringify(st));
            }""", [seed_d['db'], seed_d['fakestore']])

            # 2a. Desktop Home
            login(pgd, 'c1', '#/coach')
            pgd.wait_for_selector('#dkSelfBody')
            dk_home_txt = pgd.inner_text('main')
            ok(f'[{browser_name}] Desktop Home dùng "Dino Training", không còn "Tập của tôi"', 'Dino Training' in dk_home_txt and 'Tập của tôi' not in dk_home_txt)
            if save_desk:
                pgd.wait_for_timeout(300)
                pgd.screenshot(path=os.path.join(SHOTS_DIR, 'after_home_1440.png'))

            # 2b. Desktop Inbox + Phím E xử lý cảnh báo + Review bên phải
            login(pgd, 'c1', '#/coach/inbox')
            pgd.wait_for_selector('#deskInboxAside')
            pgd.wait_for_timeout(300)
            if save_desk:
                pgd.screenshot(path=os.path.join(SHOTS_DIR, 'after_inbox_1440.png'))
            # Bấm dòng cảnh báo ở sidebar -> hiện chi tiết cảnh báo bên phải -> bấm E -> xử lý
            pgd.click('#deskInboxAside a[href="#/coach/alert/al_rl"]')
            pgd.wait_for_selector('#coachAlertDetail')
            if save_desk:
                pgd.screenshot(path=os.path.join(SHOTS_DIR, 'after_alert_1440.png'))
            pgd.keyboard.press('e')
            pgd.wait_for_timeout(450)
            rl_resolved_desk = pgd.evaluate("() => Boolean(JSON.parse(localStorage.getItem('fakedb')).alerts.find(a => a.id === 'al_rl')?.resolved_at)")
            ok(f'[{browser_name}] Desktop Inbox phím E xử lý cảnh báo đang xem', rl_resolved_desk)
            if pgd.locator('#deskInboxAside a[href="#/coach/review/s_pain"]').count() > 0:
                pgd.click('#deskInboxAside a[href="#/coach/review/s_pain"]')
                pgd.wait_for_selector('#rvProblemsBox')
                if save_desk:
                    pgd.screenshot(path=os.path.join(SHOTS_DIR, 'after_review_1440.png'))

            # 2c. Desktop Client profile & photo viewer & no mobile slider
            login(pgd, 'c1', '#/coach/client/a1?tab=profile')
            pgd.wait_for_selector('#photos [data-photo-open]')
            if save_desk:
                pgd.wait_for_timeout(250)
                pgd.screenshot(path=os.path.join(SHOTS_DIR, 'after_client_1440.png'))
            no_slider_desk = pgd.locator('#photos .photo-cmp-slider').count() == 0
            pgd.locator('#photos [data-photo-open]').first.click()
            pgd.wait_for_selector('#photoViewerOverlay')
            if save_desk:
                pgd.screenshot(path=os.path.join(SHOTS_DIR, 'after_photo_1440.png'))
            pgd.click('#pvClose')
            ok(f'[{browser_name}] Desktop so sánh 2 ảnh cạnh nhau & mở viewer thành công', no_slider_desk)

            # 2d. Desktop Plan + ProgMap screenshot
            login(pgd, 'c1', '#/coach/client/a1/plan?phase=ph_6w')
            pgd.wait_for_selector('[data-plan-view="map"]')
            if save_desk:
                pgd.wait_for_timeout(250)
                pgd.screenshot(path=os.path.join(SHOTS_DIR, 'after_plan_1440.png'))
            pgd.click('[data-plan-view="map"]')
            pgd.wait_for_selector('#planProgMapHost #pmapTable')
            if save_desk:
                pgd.wait_for_timeout(200)
                pgd.screenshot(path=os.path.join(SHOTS_DIR, 'after_progmap_1440.png'))

            # 2e. Coach changelog đủ 5 mục ở v86
            v86_coach_items = pgd.evaluate("""async () => {
              const m = await import('/coach/js/lib/whatsNew.js');
              await m.openWhatsNewSheet({ role: 'coach', version: 'v86', markSeen: false });
              return document.querySelectorAll('#whatsNewOverlay .whatsnew-item').length;
            }""")
            ok(f'[{browser_name}] Coach thấy đủ mục changelog v86 ({v86_coach_items} mục)', v86_coach_items >= 5)

            ctx_d.close()
        finally:
            b.close()

    ok(f'[{browser_name}] Không có pageerror', len(errs) == 0)
    if errs:
        print('PAGEERRORS:', errs)
    return results


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', choices=['chromium', 'webkit', 'all'], default='all')
    parser.add_argument('--shots', action='store_true', help='Save after_*.png into docs/dino-coach/reports/060_shots')
    args = parser.parse_args()

    srv = subprocess.Popen([sys.executable, '-m', 'http.server', '4261', '--bind', '127.0.0.1', '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.0)
    try:
        browsers = ['chromium', 'webkit'] if args.browser == 'all' else [args.browser]
        all_res = []
        for br in browsers:
            all_res.extend(run_suite(
                br,
                save_mob=(args.shots and (br == 'webkit' or len(browsers) == 1)),
                save_desk=(args.shots and (br == 'chromium' or len(browsers) == 1)),
            ))
        for status, label in all_res:
            print(f'{status}: {label}')
        fails = [x for x in all_res if x[0] != 'PASS']
        sys.exit(1 if fails else 0)
    finally:
        srv.terminate()


if __name__ == '__main__':
    main()
