# DINO-064..068 — E2E: Camera bóng mờ + hướng dẫn + chép tạ; 3 vòng tuần + thẻ coach + heatmap 12 tuần;
# Sơ đồ cơ 2D + sheet; MediaPipe Pose + tự căn ảnh; View Transitions + App Badge + Timeline
# Chạy: py tests/coach/e2e_upgrade_064_068.py [--browser chromium|webkit|all]
import argparse
import base64
import datetime
import io
import json
import os
import subprocess
import sys
import time
from PIL import Image
from playwright.sync_api import sync_playwright

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
VER = json.load(open(os.path.join(ROOT, 'coach', 'version.json'), encoding='utf-8'))['version']

TODAY = datetime.date.today()
MON = TODAY - datetime.timedelta(days=TODAY.weekday())
D = lambda n: (TODAY + datetime.timedelta(days=n)).isoformat()

# Stub ESM for MediaPipe so camera live quality check + landmark persistence test deterministically in both Chromium & WebKit
MEDIAPIPE_STUB_JS = """
const LM = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.99 }));
LM[0] = { x: 0.5, y: 0.14, z: 0, visibility: 0.99 };
LM[11] = { x: 0.39, y: 0.25, z: 0, visibility: 0.99 };
LM[12] = { x: 0.61, y: 0.25, z: 0, visibility: 0.99 };
LM[15] = { x: 0.33, y: 0.50, z: 0, visibility: 0.99 };
LM[16] = { x: 0.67, y: 0.50, z: 0, visibility: 0.99 };
LM[23] = { x: 0.42, y: 0.54, z: 0, visibility: 0.99 };
LM[24] = { x: 0.58, y: 0.54, z: 0, visibility: 0.99 };
LM[27] = { x: 0.43, y: 0.87, z: 0, visibility: 0.99 };
LM[28] = { x: 0.57, y: 0.87, z: 0, visibility: 0.99 };

export const FilesetResolver = {
  async forVisionTasks() { return {}; },
};
export const PoseLandmarker = {
  async createFromOptions() {
    return {
      detectForVideo() { return { landmarks: [LM] }; },
      close() {},
    };
  },
};
"""

CAMERA_AND_BADGE_INIT_JS = """
(() => {
  try { sessionStorage.setItem('dcoach_intro_shown', '1'); } catch {}
  window.__badgeCalls = [];
  window.__camTrackStops = 0;
  window.__camUsedCount = 0;
  try {
    Object.defineProperty(navigator, 'setAppBadge', {
      configurable: true,
      value: (n) => { window.__badgeCalls.push({ fn: 'set', n: n ?? null }); return Promise.resolve(); },
    });
    Object.defineProperty(navigator, 'clearAppBadge', {
      configurable: true,
      value: () => { window.__badgeCalls.push({ fn: 'clear' }); return Promise.resolve(); },
    });
  } catch {}
  try {
    const fakeGetUserMedia = async () => {
      window.__camUsedCount += 1;
      const c = document.createElement('canvas');
      c.width = 480;
      c.height = 640;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#9aa8b8';
      ctx.fillRect(0, 0, 480, 640);
      ctx.fillStyle = '#223344';
      ctx.fillRect(140, 120, 200, 420);
      if (typeof c.captureStream === 'function') {
        const s = c.captureStream(10);
        for (const t of s.getTracks()) {
          const origStop = t.stop.bind(t);
          t.stop = () => { window.__camTrackStops += 1; origStop(); };
        }
        return s;
      }
      // Fallback mock stream + MediaElement shim for headless engines without canvas.captureStream (e.g. Playwright WebKit on Windows)
      if (!window.__mockVideoShimmed) {
        window.__mockVideoShimmed = true;
        const srcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'srcObject');
        Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
          configurable: true,
          get() { return this.__mockSrcObj !== undefined ? this.__mockSrcObj : (srcDesc?.get ? srcDesc.get.call(this) : null); },
          set(v) {
            this.__mockSrcObj = v;
            if (v && v.__isMockStream) return;
            if (srcDesc?.set) srcDesc.set.call(this, v);
          },
        });
        for (const [prop, val] of [['readyState', 4], ['videoWidth', 480], ['videoHeight', 640]]) {
          const d = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, prop) || Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, prop);
          const host = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, prop) ? HTMLVideoElement.prototype : HTMLMediaElement.prototype;
          Object.defineProperty(host, prop, {
            configurable: true,
            get() { return this.__mockSrcObj?.__isMockStream ? val : (d?.get ? d.get.call(this) : 0); },
          });
        }
      }
      const dummyTrack = {
        kind: 'video',
        readyState: 'live',
        stop() { this.readyState = 'ended'; window.__camTrackStops += 1; },
      };
      return {
        __isMockStream: true,
        getTracks() { return [dummyTrack]; },
        getVideoTracks() { return [dummyTrack]; },
        getAudioTracks() { return []; },
      };
    };
    const md = navigator.mediaDevices || {};
    Object.defineProperty(md, 'getUserMedia', { configurable: true, value: fakeGetUserMedia });
    if (!navigator.mediaDevices) {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: md });
    }
  } catch {}
})();
"""


def make_png_dataurl(w, h, color):
    img = Image.new('RGB', (w, h), color)
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')


def make_db():
    clients = [
        {'id': 'a1', 'role': 'client', 'full_name': 'Trần An', 'coach_id': 'c1', 'status': 'active', 'created_at': D(-90)},
        {'id': 'a2', 'role': 'client', 'full_name': 'Lê Bình', 'coach_id': 'c1', 'status': 'active', 'created_at': D(-60)},
    ]
    profiles = [
        {'id': 'c1', 'role': 'coach', 'full_name': 'Dino Coach', 'coach_id': None, 'status': 'active', 'created_at': D(-120)},
        *clients,
    ]
    exercises = [
        {'id': 'ex_sq', 'name_en': 'Barbell Back Squat', 'name_vi': 'Squat tạ đòn', 'category': 'strength', 'movement_pattern': 'squat', 'primary_muscles': ['quadriceps', 'glutes'], 'tags': ['compound'], 'image_urls': []},
        {'id': 'ex_bp', 'name_en': 'Barbell Bench Press', 'name_vi': 'Đẩy ngực tạ đòn', 'category': 'strength', 'movement_pattern': 'push', 'primary_muscles': ['chest', 'triceps'], 'tags': ['compound'], 'image_urls': []},
        {'id': 'ex_rdl', 'name_en': 'Romanian Deadlift', 'name_vi': 'Deadlift gập hông', 'category': 'strength', 'movement_pattern': 'hinge', 'primary_muscles': ['hamstrings', 'glutes'], 'tags': ['compound'], 'image_urls': []},
        {'id': 'ex_row', 'name_en': 'Barbell Row', 'name_vi': 'Kéo lưng tạ đòn', 'category': 'strength', 'movement_pattern': 'pull', 'primary_muscles': ['back', 'biceps'], 'tags': ['compound'], 'image_urls': []},
        {'id': 'ex_fly', 'name_en': 'Dumbbell Fly', 'name_vi': 'Ép ngực tạ đơn', 'category': 'strength', 'movement_pattern': 'push', 'primary_muscles': ['chest'], 'tags': [], 'image_urls': []},
        {'id': 'ex_pushup', 'name_en': 'Push-up', 'name_vi': 'Chống đẩy', 'category': 'strength', 'movement_pattern': 'push', 'primary_muscles': ['chest', 'triceps'], 'tags': [], 'image_urls': []},
    ]
    programs = [{'id': 'pr_a1', 'client_id': 'a1', 'name': 'Hybrid Sức mạnh', 'model': 'linear', 'status': 'published', 'start_date': D(-84)}]
    phases = [{'id': 'ph_1', 'client_id': 'a1', 'program_id': 'pr_a1', 'order_no': 1, 'name': 'GĐ Nền tảng', 'weeks': 12, 'start_date': D(-84), 'end_date': D(0), 'status': 'published', 'handover_note': 'Giữ form ổn định.'}]

    sessions = []
    blocks = []
    items = []
    set_logs = []
    fbs = []

    # 20 past sessions spanning 12 weeks -> heatmap levels & > 20 timeline milestones
    for i in range(20):
        day_off = -(82 - i * 4)
        if day_off >= -2:
            day_off = -3 - i
        sid = f's_hist_{i}'
        bid = f'blk_h_{i}'
        iid = f'bi_h_{i}'
        date_str = D(day_off)
        ex_id = 'ex_sq' if i % 2 == 0 else 'ex_bp'
        sessions.append({
            'id': sid, 'client_id': 'a1', 'phase_id': 'ph_1',
            'week_no': 1 + (i // 3), 'day_no': (i % 7) + 1,
            'title': f'Buổi {i + 1} – {"Thân dưới" if i % 2 == 0 else "Ngực & Vai"}',
            'session_type': 'strength', 'scheduled_on': date_str, 'adhoc': False, 'mode': 'self',
        })
        blocks.append({'id': bid, 'client_id': 'a1', 'session_id': sid, 'order_no': 1, 'block_type': 'straight', 'label': 'A'})
        kg = 80 + (i % 5) * 2.5
        items.append({'id': iid, 'client_id': 'a1', 'block_id': bid, 'exercise_id': ex_id, 'order_no': 1, 'sets': 3, 'reps_min': 5, 'reps_max': 8, 'load_kg': kg, 'target_rpe': 8, 'rest_sec': 90, 'progression_rule': {'type': 'none'}})
        for sn in (1, 2, 3):
            set_logs.append({
                'id': f'sl_h_{i}_{sn}', 'client_id': 'a1', 'block_item_id': iid,
                'set_no': sn, 'reps': 6, 'load_kg': kg, 'rpe': 8.0, 'done': True,
                'logged_at': f'{date_str}T08:{10 + sn:02d}:00Z',
            })
        fbs.append({
            'id': f'fb_h_{i}', 'session_id': sid, 'client_id': 'a1',
            'completed': True, 'session_rpe': 7.5, 'pain': [], 'readiness': {'level': 'green', 'pain': []},
            'coach_reviewed': i < 18,  # 2 unreviewed for coach inbox
            'created_at': f'{date_str}T09:00:00Z',
        })

    # Recent done session (-2d) with known values for "= lần trước" quick copy on today's session
    sessions.append({
        'id': 's_prev', 'client_id': 'a1', 'phase_id': 'ph_1', 'week_no': 12, 'day_no': 1,
        'title': 'Buổi A – Đẩy & Squat', 'session_type': 'strength', 'scheduled_on': D(-2), 'adhoc': False, 'mode': 'self',
    })
    blocks.append({'id': 'blk_prev', 'client_id': 'a1', 'session_id': 's_prev', 'order_no': 1, 'block_type': 'straight', 'label': 'A'})
    items.append({'id': 'bi_prev_sq', 'client_id': 'a1', 'block_id': 'blk_prev', 'exercise_id': 'ex_sq', 'order_no': 1, 'sets': 2, 'reps_min': 5, 'reps_max': 5, 'load_kg': 92.5, 'target_rpe': 8, 'rest_sec': 90, 'progression_rule': {'type': 'none'}})
    set_logs.append({'id': 'sl_prev_1', 'client_id': 'a1', 'block_item_id': 'bi_prev_sq', 'set_no': 1, 'reps': 7, 'load_kg': 92.5, 'rpe': 8, 'done': True, 'logged_at': f'{D(-2)}T10:00:00Z'})

    # Today's planned session (pending) so client starts with unfinished session & can test quick copy
    sessions.append({
        'id': 's_today', 'client_id': 'a1', 'phase_id': 'ph_1', 'week_no': 12, 'day_no': TODAY.weekday() + 1,
        'title': 'Buổi Hôm nay – Squat & Ngực', 'session_type': 'strength', 'scheduled_on': TODAY.isoformat(), 'adhoc': False, 'mode': 'self',
    })
    blocks.append({'id': 'blk_td', 'client_id': 'a1', 'session_id': 's_today', 'order_no': 1, 'block_type': 'straight', 'label': 'A'})
    items.append({'id': 'bi_td_sq', 'client_id': 'a1', 'block_id': 'blk_td', 'exercise_id': 'ex_sq', 'order_no': 1, 'sets': 2, 'reps_min': 5, 'reps_max': 5, 'load_kg': 90, 'target_rpe': 8, 'rest_sec': 90, 'progression_rule': {'type': 'none'}})

    # Weekly check-ins & measurements & achievements for timeline pagination (>20 milestones)
    checkins = [
        {'id': f'ci_{k}', 'client_id': 'a1', 'week_start': D(-7 * (k + 1)), 'energy': 4, 'sleep_hours': 7.5, 'soreness': 2, 'stress': 2, 'created_at': f'{D(-7 * (k + 1))}T18:00:00Z'}
        for k in range(5)
    ]
    measurements = [
        {'id': f'm_{k}', 'client_id': 'a1', 'measured_on': D(-63 + k * 7), 'weight_kg': round(74.2 - k * 0.3, 1), 'waist_cm': round(83.0 - k * 0.3, 1)}
        for k in range(10)
    ]
    achievements = [
        {'id': f'ach_{k}', 'client_id': 'a1', 'code': f'sessions_{k + 1}', 'earned_at': f'{D(-30 + k * 4)}T12:00:00Z'}
        for k in range(4)
    ]
    lm_old = {'shoulderY': 0.30, 'hipY': 0.58, 'ankleY': 0.86, 'centerX': 0.45, 'leftShoulderY': 0.30, 'rightShoulderY': 0.30, 'leftHipY': 0.58, 'rightHipY': 0.58, 'shoulderWidth': 0.16}
    lm_new = {'shoulderY': 0.25, 'hipY': 0.56, 'ankleY': 0.88, 'centerX': 0.50, 'leftShoulderY': 0.25, 'rightShoulderY': 0.25, 'leftHipY': 0.56, 'rightHipY': 0.56, 'shoulderWidth': 0.21}
    photos = [
        {'id': 'ph1_f', 'client_id': 'a1', 'angle': 'front', 'taken_on': D(-21), 'storage_path': 'a1/ph1_front.webp', 'entered_by': 'a1', 'pose_landmarks': lm_old, 'created_at': D(-21) + 'T08:00:00Z'},
        {'id': 'ph2_f', 'client_id': 'a1', 'angle': 'front', 'taken_on': D(-7), 'storage_path': 'a1/ph2_front.webp', 'entered_by': 'a1', 'pose_landmarks': lm_new, 'created_at': D(-7) + 'T08:00:00Z'},
        {'id': 'ph2_s', 'client_id': 'a1', 'angle': 'side', 'taken_on': D(-7), 'storage_path': 'a1/ph2_side.webp', 'entered_by': 'a1', 'pose_landmarks': lm_new, 'created_at': D(-7) + 'T08:05:00Z'},
    ]
    fakestore = {
        'a1/ph1_front.webp': {'type': 'image/png', 'size': 1500, 'data': make_png_dataurl(240, 320, (140, 60, 80))},
        'a1/ph2_front.webp': {'type': 'image/png', 'size': 1600, 'data': make_png_dataurl(240, 320, (60, 120, 170))},
        'a1/ph2_side.webp': {'type': 'image/png', 'size': 1550, 'data': make_png_dataurl(240, 320, (80, 150, 110))},
    }
    alerts = [
        {'id': 'al_1', 'client_id': 'a1', 'kind': 'rpe_high', 'ref_key': TODAY.isoformat(), 'ref_id': None, 'message': 'RPE Squat tăng cao ở tuần cuối', 'created_at': f'{TODAY.isoformat()}T07:00:00Z', 'resolved_at': None},
    ]

    return {
        'db': {
            'profiles': profiles,
            'health_intakes': [
                {'id': 'h1', 'client_id': 'a1', 'updated_at': D(-60), 'goal': 'recomp', 'sex': 'male', 'dob': '1994-06-01', 'active_days_60min': 4, 'parq_flag': False, 'return_cleared': True, 'parq': {}, 'lifestyle': {}, 'diet': {}},
                {'id': 'h2', 'client_id': 'a2', 'updated_at': D(-40), 'goal': 'fat_loss', 'sex': 'female', 'dob': '1997-02-14', 'active_days_60min': 3, 'parq_flag': False, 'return_cleared': True, 'parq': {}, 'lifestyle': {}, 'diet': {}},
            ],
            'exercises': exercises,
            'programs': programs,
            'phases': phases,
            'sessions': sessions,
            'session_blocks': blocks,
            'block_items': items,
            'set_logs': set_logs,
            'session_feedback': fbs,
            'alerts': alerts,
            'messages': [],
            'weekly_checkins': checkins,
            'ai_messages': [],
            'measurements': measurements,
            'nutrition_targets': [{'id': 'nt1', 'client_id': 'a1', 'calories_kcal': 2400, 'protein_g': 160, 'carbs_g': 260, 'fat_g': 75, 'water_ml': 2800}],
            'meal_slots': [{'id': 'ms_1', 'client_id': 'a1', 'name': 'Bữa sáng', 'order_no': 1, 'active': True}],
            'meal_checks': [{'id': 'mc_1', 'client_id': 'a1', 'meal_slot_id': 'ms_1', 'checked_on': D(0), 'done': True}],
            'packages': [],
            'package_uses': [],
            'achievements': achievements,
            'program_templates': [],
            'progress_photos': photos,
            'tracked_lifts': [{'id': 'tl_1', 'client_id': 'a1', 'exercise_id': 'ex_sq', 'created_at': D(-60) + 'T07:00:00Z'}],
            'inbody_scans': [],
            'assessments': [],
            'coach_notes': [],
        },
        'fakestore': fakestore,
    }


def login(pg, base, uid, route):
    pg.evaluate("""([u, v]) => {
        localStorage.setItem('dcoach_auth', JSON.stringify({ user: { id: u } }));
        sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } }));
        localStorage.setItem('dcoach_seen_version', v);
        localStorage.setItem('dcoach_onboarded_v1', '1');
        localStorage.setItem('dcoach_install_guide_seen', '1');
        localStorage.setItem('dcoach_tour_done_client_app_tour', '2026-12-12');
        localStorage.setItem('dcoach_tour_done_coach_app_tour', '2026-12-12');
        localStorage.setItem('dcoach_photo_guide_seen', '1');
        sessionStorage.setItem('dcoach_intro_shown', '1');
        document.getElementById('introSplash')?.remove();
    }""", [uid, VER])
    pg.goto('data:text/html,<!doctype html><html></html>')
    pg.goto(base + route)


def run_browser(p, name):
    R = []
    def ok(label, cond, detail=''):
        R.append(('PASS' if cond else 'FAIL') + f' [{name}] {label}' + (f' ({detail})' if detail else ''))

    srv = subprocess.Popen(
        [sys.executable, '-m', 'http.server', '8790', '--bind', '127.0.0.1', '-d', ROOT],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    time.sleep(0.8)
    base = 'http://127.0.0.1:8790/coach/'
    fake = open(FAKE, encoding='utf-8').read()

    try:
        browser = getattr(p, name).launch()
        # --- 1. MOBILE CLIENT FLOWS (390x844) ---
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.add_init_script(CAMERA_AND_BADGE_INIT_JS)
        pg.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg.route('**/fonts.gstatic.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))

        # Verify self-hosted MediaPipe runtime files exist and serve HTTP 200 BEFORE stubbing vision_bundle.mjs
        pg.goto(base + '#/login')
        vendor_ok = pg.evaluate("""async () => {
            const urls = [
                '/coach/vendor/mediapipe/vision_bundle.mjs',
                '/coach/vendor/mediapipe/wasm/vision_wasm_internal.wasm',
                '/coach/vendor/mediapipe/pose_landmarker_lite.task',
            ];
            const res = await Promise.all(urls.map((u) => fetch(u, { method: 'HEAD' }).then((r) => ({ u, status: r.status }))));
            return res;
        }""")
        ok('067 self-hosted MediaPipe files HTTP 200', all(x['status'] == 200 for x in vendor_ok), str([x['status'] for x in vendor_ok]))

        # Intercept vision_bundle.mjs with deterministic 33-landmark stub for camera capture testing
        pg.route('**/coach/vendor/mediapipe/vision_bundle.mjs*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MEDIAPIPE_STUB_JS))

        bundle = make_db()
        pg.evaluate("([db, fs]) => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(db)); localStorage.setItem('fakestore', JSON.stringify(fs)); }", [bundle['db'], bundle['fakestore']])

        # Client Body: 5-step guide + camera + ghost overlay + timer + save + aligned comparison
        login(pg, base, 'a1', '#/client/body')
        pg.wait_for_selector('#btnPhotoGuide', timeout=10000)

        pg.click('#btnPhotoGuide')
        pg.wait_for_selector('#photoGuideOverlay', timeout=5000)
        steps_count = pg.locator('#photoGuideOverlay .photo-guide-step').count()
        ok('064 sheet hướng dẫn 5 bước mở & đủ 5 bước', steps_count == 5, f'steps={steps_count}')
        pg.click('#btnPhotoGuideOk')
        pg.wait_for_timeout(150)

        # Comparison alignment toggle
        pg.wait_for_selector('#btnCmpAlign', timeout=5000)
        align_hidden = pg.locator('#btnCmpAlign').is_hidden()
        ok('067 nút Đã căn / Ảnh gốc hiện khi có landmarks', not align_hidden)
        if not align_hidden:
            before_styles = pg.locator('#cmp img').evaluate_all('els => els.map(e => e.getAttribute("style") || "")')
            pg.click('#btnCmpAlign')
            pg.wait_for_timeout(120)
            after_styles = pg.locator('#cmp img').evaluate_all('els => els.map(e => e.getAttribute("style") || "")')
            btn_txt = pg.locator('#btnCmpAlign').inner_text().strip()
            has_before_tf = any('transform:' in s or 'scale(' in s or 'translate' in s for s in before_styles)
            cleared_after = not any('transform:' in s or 'scale(' in s or 'translate' in s for s in after_styles)
            ok('067 bấm Đã căn -> chuyển Ảnh gốc & transform khác khi bật', btn_txt == 'Ảnh gốc' and has_before_tf and cleared_after, f'{before_styles} -> {after_styles}')
            pg.click('#btnCmpAlign')

        # Open camera overlay
        pg.click('#btnPhotoCam')
        pg.wait_for_selector('#photoCamOverlay', timeout=8000)
        ghost_vis = pg.locator('#camGhostImg').is_visible()
        ghost_op = pg.locator('#camGhostOpacity').input_value()
        pose_txt = pg.locator('#camPoseBar').inner_text()
        ok('064+067 camera mở, bóng mờ mặc định 30%, thanh pose hiện', ghost_vis and ghost_op == '30' and len(pose_txt.strip()) > 0, f'op={ghost_op}')

        # Adjust opacity slider to 50%, switch angle to side, verify ghost & slider
        pg.locator('#camGhostOpacity').fill('50')
        pg.locator('#camGhostOpacity').dispatch_event('input')
        pg.click('[data-cam-angle="side"]')
        pg.wait_for_timeout(120)
        ok('064 chuyển góc Nghiêng & chỉnh slider bóng mờ 50%', pg.locator('[data-cam-angle="side"].is-on').count() == 1 and pg.locator('#camGhostOpacity').input_value() == '50')

        # Select 3s timer, trigger shutter, wait for preview & Save
        pg.click('[data-cam-timer="3"]')
        pg.click('#camShutter')
        pg.wait_for_selector('#camSave', state='visible', timeout=8000)
        pg.click('#camSave')
        pg.wait_for_selector('#photoCamOverlay', state='detached', timeout=10000)
        stops = pg.evaluate('window.__camTrackStops')
        saved_photos = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).progress_photos")
        has_saved_lm = any(p.get('angle') == 'side' and p.get('pose_landmarks') and p['pose_landmarks'].get('shoulderY') for p in saved_photos)
        ok('064+067 chụp hẹn giờ 3s lưu ảnh kèm pose_landmarks & đóng stream (track.stop)', stops >= 1 and len(saved_photos) == 4 and has_saved_lm, f'stops={stops}, photos={len(saved_photos)}, lm={has_saved_lm}')

        # Client Log: Quick copy "= lần trước"
        login(pg, base, 'a1', '#/client/session/s_today')
        pg.wait_for_selector('[data-copy-last]', timeout=10000)
        pg.locator('[data-copy-last]').first.click()
        pg.wait_for_timeout(200)
        tr_row = pg.locator('tr[data-set="1"]').first
        kg_val = tr_row.locator('[data-k="load_kg"]').input_value()
        reps_val = tr_row.locator('[data-k="reps"]').input_value()
        ok('064 bấm "= lần trước" chép đúng tạ & reps (92.5 x 7)', kg_val in ('92.5', '92,5') and reps_val == '7', f'{kg_val}x{reps_val}')

        # Client Dash: 3 rings, 12w heatmap tooltip, 2D bodymap Neon + sheet (NO coach add btn), Timeline 20/page
        login(pg, base, 'a1', '#/client/dash')
        pg.wait_for_selector('#weekRingsCard .dino-rings-svg', timeout=10000)
        pg.wait_for_selector('#heatmap12Card .hm12-grid .hm12-cell', timeout=10000)
        hm_cells = pg.locator('#heatmap12Card .hm12-grid .hm12-cell').count()
        pg.locator('#heatmap12Card .hm12-grid .hm12-cell').first.click()
        hm_tip = pg.locator('#hm12Tooltip').inner_text()
        ok('065 client dash có 3 vòng tuần, lưới 84 ô & chạm ô hiện tooltip', hm_cells == 84 and '/' in hm_tip, f'cells={hm_cells}')

        # 2D Bodymap Neon (<path> + .bm-silhouette) & Muscle bottom sheet (client: no add button)
        pg.wait_for_selector('#bodymapContainer .bf-fig.is-ready', timeout=8000)
        neon_paths = pg.locator('#bodymapContainer path.muscle-poly').count()
        pg.locator('#bodymapContainer path.muscle-poly[data-muscle="chest"]').first.dispatch_event('click')
        pg.wait_for_selector('#muscleDetailOverlay', timeout=5000)
        sheet_sum = pg.locator('#muscleDetailOverlay').inner_text()
        coach_add_cnt = pg.locator('#muscleDetailOverlay [data-add-muscle-ex]').count()
        ok('066 sơ đồ cơ Neon có silhouette + path; sheet khách không có nút Thêm vào buổi', neon_paths >= 5 and len(sheet_sum.strip()) > 0 and coach_add_cnt == 0, f'paths={neon_paths}, add={coach_add_cnt}')
        pg.click('#btnMuscleClose')

        # Timeline (>20 milestones -> 20 first + "Xem thêm" -> click detail sheet)
        pg.wait_for_selector('#timelineHost .tl-item', timeout=10000)
        tl_initial = pg.locator('#timelineHost .tl-item').count()
        has_more = pg.locator('#btnTimelineMore').count() == 1
        ok('068 timeline phân trang 20 mốc đầu & có nút Xem thêm', tl_initial == 20 and has_more, f'initial={tl_initial}')
        if has_more:
            pg.click('#btnTimelineMore')
            pg.wait_for_timeout(150)
            tl_after = pg.locator('#timelineHost .tl-item').count()
            ok('068 bấm Xem thêm tải thêm mốc (> 20)', tl_after > 20, f'after={tl_after}')
        pg.locator('#timelineHost .tl-item').first.click()
        pg.wait_for_selector('#timelineDetailOverlay', timeout=5000)
        ok('068 chạm dòng mốc mở sheet chi tiết', pg.locator('#timelineDetailOverlay').is_visible())
        pg.click('#btnTlClose')

        # App Badge check on client Home (has pending session s_today -> badge = 1)
        login(pg, base, 'a1', '#/client/home')
        pg.wait_for_timeout(600)
        client_badges = pg.evaluate('window.__badgeCalls')
        last_client_set = [b for b in client_badges if b['fn'] == 'set'][-1] if any(b['fn'] == 'set' for b in client_badges) else None
        ok('068 client Home cập nhật App Badge > 0', bool(last_client_set and last_client_set['n'] >= 1), str(last_client_set))

        # --- 2. MOBILE COACH FLOWS (390x844): Coach Home cards + App Badge = 3 + Muscle Sheet Coach Add ---
        pg.evaluate('window.__badgeCalls = []')
        login(pg, base, 'c1', '#/coach/home')
        pg.wait_for_selector('li.client-card .dino-rings-svg', timeout=10000)
        card_dots = pg.locator('li.client-card').first.locator('.client-card__dots .dk-dot').count()
        card_e1rm = pg.locator('li.client-card').first.locator('.client-card__e1rm').count()
        pg.wait_for_timeout(600)
        coach_badges = pg.evaluate('window.__badgeCalls')
        # 2 unreviewed session_feedback + 1 unresolved alert = 3
        coach_set_3 = any(b['fn'] == 'set' and b['n'] == 3 for b in coach_badges)
        ok('065+068 coach mobile card có 3 vòng + e1RM + 7 chấm & App Badge = 3', card_dots == 7 and card_e1rm == 1 and coach_set_3, str(coach_badges))

        # Coach viewing client Progress: Muscle sheet HAS "+ Thêm vào buổi"
        login(pg, base, 'c1', '#/coach/client/a1?tab=progress')
        pg.wait_for_selector('#bodymapContainer path.muscle-poly', timeout=10000)
        pg.locator('#bodymapContainer path.muscle-poly[data-muscle="chest"]').first.dispatch_event('click')
        pg.wait_for_selector('#muscleDetailOverlay', timeout=5000)
        coach_add_cnt2 = pg.locator('#muscleDetailOverlay [data-add-muscle-ex]').count()
        ok('066 sheet cơ ở màn coach có nút Thêm vào buổi', coach_add_cnt2 >= 1, f'addBtns={coach_add_cnt2}')
        pg.click('#btnMuscleClose')

        # Pixel skin check: bodymap uses <polygon>
        pg.evaluate("localStorage.setItem('dcoach_skin', 'pixel')")
        login(pg, base, 'a1', '#/client/dash')
        pg.wait_for_selector('#bodymapContainer polygon.muscle-poly', timeout=10000)
        px_polys = pg.locator('#bodymapContainer polygon.muscle-poly').count()
        ok('066 skin Pixel dùng đa giác polygon góc cạnh', px_polys >= 5, f'polys={px_polys}')
        pg.evaluate("localStorage.setItem('dcoach_skin', 'neon')")

        # SignOut clears badge
        login(pg, base, 'c1', '#/coach/home')
        pg.wait_for_selector('#signOut, [data-signout], #btnSignOut', timeout=8000) if pg.locator('#signOut').count() else None
        pg.evaluate("""async () => { const a = await import('/coach/js/auth.js'); window.__badgeCalls = []; await a.signOut(); }""")
        clear_calls = pg.evaluate("window.__badgeCalls.filter(b => b.fn === 'clear').length")
        ok('068 signOut gọi clearAppBadge()', clear_calls >= 1, f'clears={clear_calls}')

        # --- 3. DESKTOP COACH FLOW (1440x900) ---
        dctx = browser.new_context(viewport={'width': 1440, 'height': 900})
        dpg = dctx.new_page()
        dpg.on('pageerror', lambda e: errs.append(str(e)))
        dpg.add_init_script(CAMERA_AND_BADGE_INIT_JS)
        dpg.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        dpg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        dpg.route('**/fonts.gstatic.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        dpg.goto(base + '#/login')
        dpg.evaluate("([db, fs]) => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(db)); localStorage.setItem('fakestore', JSON.stringify(fs)); }", [bundle['db'], bundle['fakestore']])
        login(dpg, base, 'c1', '#/coach/home')
        dpg.wait_for_selector('#deskHome table.dk-table td.dk-c-rings .dino-rings-svg', timeout=10000)
        rings_in_table = dpg.locator('#deskHome td.dk-c-rings .dino-rings-svg').count()
        ok('065 desktop bảng khách hiện cột 3 vòng tuần', rings_in_table >= 2, f'count={rings_in_table}')

        ok('Không lỗi JS (pageerror = 0)', len(errs) == 0, str(errs[:2]) if errs else '')
        dctx.close()
        ctx.close()
        browser.close()
    finally:
        srv.terminate()
    return R


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--browser', default='all', choices=['chromium', 'webkit', 'all'])
    args = ap.parse_args()
    targets = ['chromium', 'webkit'] if args.browser == 'all' else [args.browser]
    all_res = []
    with sync_playwright() as p:
        for t in targets:
            all_res.extend(run_browser(p, t))
    print('\n'.join(all_res))
    if any(r.startswith('FAIL') for r in all_res):
        sys.exit(1)


if __name__ == '__main__':
    main()
