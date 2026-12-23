# DINO-069, 070, 072 — E2E: App Badge khi đóng/push/visibility; AI đánh giá tư thế (chỉ coach xem AI + OHSA/corrective); Báo cáo tháng & print A4
# Chạy: py tests/coach/e2e_upgrade_069_072.py [--browser chromium|webkit|all]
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

TODAY = datetime.date.today()
D = lambda n: (TODAY + datetime.timedelta(days=n)).isoformat()
THIS_MONTH = TODAY.isoformat()[:7]
FIRST_OF_MONTH = f'{THIS_MONTH}-01'

# Stub MediaPipe với tư thế bàn chân xoay ngoài > 15°, gối đổ vào > 10° (FPPA), thân đổ trước > 12°
MEDIAPIPE_POSTURE_STUB = """
const LM = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.96 }));
LM[0]  = { x: 0.55, y: 0.14, z: 0, visibility: 0.96 };
LM[7]  = { x: 0.56, y: 0.14, z: 0, visibility: 0.96 };
LM[8]  = { x: 0.56, y: 0.14, z: 0, visibility: 0.96 };
LM[11] = { x: 0.36, y: 0.25, z: 0, visibility: 0.96 };
LM[12] = { x: 0.68, y: 0.26, z: 0, visibility: 0.96 };
LM[13] = { x: 0.42, y: 0.22, z: 0, visibility: 0.96 };
LM[14] = { x: 0.72, y: 0.22, z: 0, visibility: 0.96 };
LM[23] = { x: 0.38, y: 0.54, z: 0, visibility: 0.96 };
LM[24] = { x: 0.58, y: 0.54, z: 0, visibility: 0.96 };
LM[25] = { x: 0.46, y: 0.72, z: 0, visibility: 0.96 }; // gối trái đổ vào trong (>10° FPPA)
LM[26] = { x: 0.54, y: 0.72, z: 0, visibility: 0.96 }; // gối phải đổ vào trong
LM[27] = { x: 0.38, y: 0.88, z: 0, visibility: 0.96 };
LM[28] = { x: 0.58, y: 0.88, z: 0, visibility: 0.96 };
LM[31] = { x: 0.33, y: 0.93, z: 0, visibility: 0.96 }; // mũi chân xoay ngoài (>15°)
LM[32] = { x: 0.63, y: 0.93, z: 0, visibility: 0.96 };

export const FilesetResolver = { async forVisionTasks() { return {}; } };
export const PoseLandmarker = {
  async createFromOptions() {
    return { detectForVideo() { return { landmarks: [LM] }; }, close() {} };
  },
};
"""

INIT_MOCK_JS = """
(() => {
  try { sessionStorage.setItem('dcoach_intro_shown', '1'); } catch {}
  window.__badgeCalls = [];
  window.__printCalls = 0;
  try { window.print = () => { window.__printCalls += 1; }; } catch {}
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
    window.MediaRecorder = class MockMR {
      constructor(stream) { this.stream = stream; this.state = 'inactive'; }
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; }
    };
  } catch {}
  try {
    const fakeGetUserMedia = async () => {
      const c = document.createElement('canvas');
      c.width = 480; c.height = 640;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#9aa8b8'; ctx.fillRect(0, 0, 480, 640);
      ctx.fillStyle = '#223344'; ctx.fillRect(140, 120, 200, 420);
      if (typeof c.captureStream === 'function') {
        const s = c.captureStream(10);
        for (const t of s.getTracks()) {
          const orig = t.stop.bind(t);
          t.stop = () => orig();
        }
        return s;
      }
      if (!window.__mockVideoShimmed) {
        window.__mockVideoShimmed = true;
        const srcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'srcObject');
        Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
          configurable: true,
          get() { return this.__mockSrcObj !== undefined ? this.__mockSrcObj : (srcDesc?.get ? srcDesc.get.call(this) : null); },
          set(v) { this.__mockSrcObj = v; if (v && v.__isMockStream) return; if (srcDesc?.set) srcDesc.set.call(this, v); },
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
      const dummy = { kind: 'video', readyState: 'live', stop() { this.readyState = 'ended'; } };
      return { __isMockStream: true, getTracks: () => [dummy], getVideoTracks: () => [dummy], getAudioTracks: () => [] };
    };
    const md = navigator.mediaDevices || {};
    Object.defineProperty(md, 'getUserMedia', { configurable: true, value: fakeGetUserMedia });
    if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: md });
  } catch {}
})();
"""


def make_png_dataurl(w=180, h=240, color=(120, 60, 80)):
    img = Image.new('RGB', (w, h), color)
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return 'data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')


def make_db():
    clients = [
        {'id': 'a1', 'role': 'client', 'full_name': 'Nguyễn Minh An', 'coach_id': 'c1', 'status': 'active', 'created_at': D(-60)},
    ]
    profiles = [{'id': 'c1', 'role': 'coach', 'full_name': 'Dino Coach', 'coach_id': None, 'status': 'active', 'created_at': D(-90)}, *clients]
    exercises = [
        {'id': 'ex_sq', 'name_en': 'Barbell Back Squat', 'name_vi': 'Squat tạ đòn', 'category': 'strength', 'movement_pattern': 'squat', 'primary_muscles': ['quadriceps'], 'tags': []},
        {'id': 'ex_c1', 'name_en': 'SMR Calves', 'name_vi': 'Lăn foam bắp chân', 'category': 'corrective', 'corrective_step': 'inhibit', 'tags': ['corrective', 'ohsa:feet_turn_out', 'ohsa:knees_in']},
        {'id': 'ex_c2', 'name_en': 'Calf Stretch', 'name_vi': 'Kéo giãn bắp chân', 'category': 'corrective', 'corrective_step': 'lengthen', 'tags': ['corrective', 'ohsa:feet_turn_out']},
        {'id': 'ex_c3', 'name_en': 'Banded Clamshell', 'name_vi': 'Mở gối dây kháng lực', 'category': 'corrective', 'corrective_step': 'activate', 'tags': ['corrective', 'ohsa:knees_in']},
        {'id': 'ex_c4', 'name_en': 'Goblet Squat with Band', 'name_vi': 'Squat vòng dây gối', 'category': 'corrective', 'corrective_step': 'integrate', 'tags': ['corrective', 'ohsa:knees_in', 'ohsa:feet_turn_out']},
    ]
    prev_day = f'{THIS_MONTH}-02' if TODAY.day >= 2 else D(-10)
    sessions = [
        {'id': 's_m1', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': 1, 'title': 'A – Squat', 'session_type': 'strength', 'scheduled_on': prev_day, 'adhoc': False, 'mode': 'self'},
        {'id': 's_td', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 2, 'day_no': TODAY.weekday() + 1, 'title': 'B – Sức mạnh', 'session_type': 'strength', 'scheduled_on': TODAY.isoformat(), 'adhoc': False, 'mode': 'self'},
    ]
    blocks = [{'id': 'b1', 'client_id': 'a1', 'session_id': 's_m1', 'order_no': 1, 'block_type': 'straight', 'label': 'A'}]
    items = [{'id': 'i1', 'client_id': 'a1', 'block_id': 'b1', 'exercise_id': 'ex_sq', 'order_no': 1, 'sets': 3, 'reps_min': 5, 'reps_max': 5, 'load_kg': 90, 'progression_rule': {'type': 'none'}}]
    set_logs = [
        {'id': 'sl0', 'client_id': 'a1', 'block_item_id': 'i1', 'set_no': 1, 'reps': 5, 'load_kg': 80, 'done': True, 'logged_at': D(-40) + 'T08:00:00Z'},
        {'id': 'sl1', 'client_id': 'a1', 'block_item_id': 'i1', 'set_no': 1, 'reps': 5, 'load_kg': 95, 'done': True, 'logged_at': prev_day + 'T08:00:00Z'},
    ]
    fbs = [{'id': 'fb1', 'session_id': 's_m1', 'client_id': 'a1', 'completed': True, 'session_rpe': 8, 'pain': [], 'coach_reviewed': True, 'created_at': prev_day + 'T09:00:00Z'}]
    lm_a = {'shoulderY': 0.28, 'hipY': 0.57, 'ankleY': 0.87, 'centerX': 0.47, 'leftShoulderY': 0.28, 'rightShoulderY': 0.28, 'leftHipY': 0.57, 'rightHipY': 0.57, 'shoulderWidth': 0.18}
    lm_b = {'shoulderY': 0.25, 'hipY': 0.56, 'ankleY': 0.88, 'centerX': 0.50, 'leftShoulderY': 0.25, 'rightShoulderY': 0.25, 'leftHipY': 0.56, 'rightHipY': 0.56, 'shoulderWidth': 0.20}
    photos = [
        {'id': 'ph_m1', 'client_id': 'a1', 'angle': 'front', 'taken_on': FIRST_OF_MONTH, 'storage_path': 'a1/m_a.webp', 'pose_landmarks': lm_a, 'created_at': FIRST_OF_MONTH + 'T07:00:00Z'},
        {'id': 'ph_m2', 'client_id': 'a1', 'angle': 'front', 'taken_on': TODAY.isoformat(), 'storage_path': 'a1/m_b.webp', 'pose_landmarks': lm_b, 'created_at': TODAY.isoformat() + 'T07:00:00Z'},
    ]
    fakestore = {
        'a1/m_a.webp': {'type': 'image/png', 'size': 1200, 'data': make_png_dataurl(180, 240, (140, 60, 70))},
        'a1/m_b.webp': {'type': 'image/png', 'size': 1200, 'data': make_png_dataurl(180, 240, (60, 120, 150))},
    }
    return {
        'db': {
            'profiles': profiles,
            'health_intakes': [{'id': 'h1', 'client_id': 'a1', 'updated_at': D(-50), 'goal': 'recomp', 'parq': {}, 'lifestyle': {}, 'diet': {}}],
            'exercises': exercises,
            'programs': [{'id': 'pr1', 'client_id': 'a1', 'name': 'Hybrid', 'status': 'published', 'start_date': D(-40)}],
            'phases': [{'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'GĐ 1', 'weeks': 8, 'start_date': D(-40), 'end_date': D(15), 'status': 'published'}],
            'sessions': sessions,
            'session_blocks': blocks,
            'block_items': items,
            'set_logs': set_logs,
            'session_feedback': fbs,
            'alerts': [],
            'messages': [],
            'weekly_checkins': [{'id': 'ci1', 'client_id': 'a1', 'week_start': FIRST_OF_MONTH, 'avg_weight_kg': 71.0, 'sleep_hrs': 7.5, 'client_note': 'Ngủ ngon', 'created_at': FIRST_OF_MONTH + 'T18:00:00Z'}],
            'measurements': [
                {'id': 'm1', 'client_id': 'a1', 'measured_on': FIRST_OF_MONTH, 'weight_kg': 72.0, 'waist_cm': 81},
                {'id': 'm2', 'client_id': 'a1', 'measured_on': TODAY.isoformat(), 'weight_kg': 71.0, 'waist_cm': 80},
            ],
            'inbody_scans': [],
            'assessments': [],
            'posture_submissions': [],
            'posture_ai_results': [],
            'monthly_reports': [
                # 1 bản nháp coach chưa gửi -> khách KHÔNG đọc được
                {'id': 'mr_draft', 'client_id': 'a1', 'coach_id': 'c1', 'month_key': '2026-10', 'summary': {}, 'status': 'draft'},
            ],
            'meal_slots': [{'id': 'ms1', 'client_id': 'a1', 'name': 'Sáng', 'order_no': 1}],
            'meal_checks': [{'id': 'mc1', 'client_id': 'a1', 'check_date': TODAY.isoformat(), 'slot_id': 'ms1', 'done': True}],
            'nutrition_targets': [],
            'packages': [], 'package_uses': [], 'achievements': [], 'program_templates': [],
            'progress_photos': photos, 'tracked_lifts': [{'id': 'tl1', 'client_id': 'a1', 'exercise_id': 'ex_sq'}],
            'coach_notes': [], 'ai_messages': [],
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
    pg.goto('about:blank')
    pg.goto(base + route)


def run_browser(p, name):
    R = []
    def ok(label, cond, detail=''):
        R.append(('PASS' if cond else 'FAIL') + f' [{name}] {label}' + (f' ({detail})' if detail else ''))

    srv = subprocess.Popen(
        [sys.executable, '-m', 'http.server', '8794', '--bind', '127.0.0.1', '-d', ROOT],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    time.sleep(0.8)
    base = 'http://127.0.0.1:8794/coach/'
    fake = open(FAKE, encoding='utf-8').read()

    try:
        browser = getattr(p, name).launch()
        ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.add_init_script(INIT_MOCK_JS)
        pg.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake))
        pg.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg.route('**/fonts.gstatic.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
        pg.route('**/coach/vendor/mediapipe/vision_bundle.mjs*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=MEDIAPIPE_POSTURE_STUB))

        pg.goto(base + '#/login')
        bundle = make_db()
        pg.evaluate("([db, fs]) => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(db)); localStorage.setItem('fakestore', JSON.stringify(fs)); }", [bundle['db'], bundle['fakestore']])

        # --- 1. DINO-069: Badge UI note + visibilitychange + SW push simulation ---
        login(pg, base, 'a1', '#/client/profile')
        pg.wait_for_selector('#profilePushCard .push-badge-note', timeout=8000)
        badge_note = pg.locator('#profilePushCard').inner_text()
        ok('069 Cài đặt thông báo hiện dòng giải thích Badge & Android chấm',
           'Số trên biểu tượng cần cài app ra màn hình chính và bật thông báo; Android có thể chỉ hiện chấm.' in badge_note)

        sw_push_calls = pg.evaluate("""async () => {
          const swTxt = await fetch('/coach/sw.js').then(r => r.text());
          const calls = [];
          const listeners = {};
          const mockSelf = {
            URL, Promise, console, navigator: {},
            location: { origin: location.origin, pathname: '/coach/sw.js' },
            caches: { open: async () => ({ match: async () => null, add: async () => {}, put: async () => {} }), keys: async () => [] },
            addEventListener: (ev, fn) => { listeners[ev] = fn; },
            registration: {
              setAppBadge: async (n) => { calls.push(['set', n]); },
              clearAppBadge: async () => { calls.push(['clear']); },
              showNotification: async (t) => { calls.push(['notif', t]); },
            },
            clients: { matchAll: async () => [] },
          };
          mockSelf.self = mockSelf;
          new Function('self', 'addEventListener', 'registration', 'clients', 'caches', 'navigator', 'location', swTxt)(
            mockSelf, mockSelf.addEventListener, mockSelf.registration, mockSelf.clients, mockSelf.caches, mockSelf.navigator, mockSelf.location
          );
          let p1 = null;
          listeners.push({ data: { json: () => ({ title: 'Việc mới', body: 'Báo cáo', badge: 5 }) }, waitUntil: (p) => { p1 = p; } });
          await p1;
          return calls;
        }""")
        ok('069 SW push handler gọi setAppBadge(5) TRƯỚC showNotification',
           sw_push_calls == [['set', 5], ['notif', 'Việc mới']], str(sw_push_calls))

        # Trigger visibilitychange -> hidden
        pg.evaluate("""() => {
          window.__badgeCalls = [];
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
          document.dispatchEvent(new Event('visibilitychange'));
        }""")
        pg.wait_for_timeout(450)
        vis_calls = pg.evaluate('window.__badgeCalls')
        ok('069 visibilitychange về hidden tự tính lại App Badge', len(vis_calls) >= 1 and vis_calls[-1].get('n') == 1, str(vis_calls))

        # --- 2. DINO-070: Client hoàn thành 4 bước đánh giá tư thế (KHÔNG lộ AI) ---
        login(pg, base, 'a1', '#/client/assessment')
        pg.wait_for_selector('[data-capture-step="stand_front"]', timeout=8000)

        pg.click('#btnPostureStanceHelp')
        pg.wait_for_selector('#postureHelpOverlay', timeout=4000)
        ok('070 nút ? mở hướng dẫn 4 bước & cách đứng chuẩn', 'Chân rộng bằng vai' in pg.locator('#postureHelpOverlay').inner_text())
        pg.click('#btnPostureHelpOk')

        # Bước 1 & 2 (ảnh)
        for st_key in ('stand_front', 'stand_side'):
            pg.click(f'[data-capture-step="{st_key}"]')
            pg.wait_for_selector('#postureCamOverlay', timeout=6000)
            pg.click('#pcActionBtn')
            pg.wait_for_selector('#postureCamOverlay', state='detached', timeout=8000)

        # Bước 3 & 4 (video <=15s: click start -> wait 500ms -> click stop)
        for st_key in ('squat_front', 'squat_side'):
            pg.click(f'[data-capture-step="{st_key}"]')
            pg.wait_for_selector('#postureCamOverlay', timeout=6000)
            pg.click('#pcActionBtn')
            pg.wait_for_timeout(450)
            pg.click('#pcActionBtn')
            pg.wait_for_selector('#postureCamOverlay', state='detached', timeout=8000)

        pg.wait_for_selector('#btnSubmitPosture:not([disabled])', timeout=5000)
        pg.click('#btnSubmitPosture')
        pg.wait_for_selector('#clientPostureSentCard', timeout=8000)
        sent_text = pg.locator('#app').inner_text()
        ok('070 màn sau khi gửi chỉ báo Đã gửi cho coach, KHÔNG lộ số AI',
           'Đã gửi cho coach. Coach sẽ xem và gửi bài sửa tư thế cho bạn.' in sent_text
           and 'FPPA' not in sent_text and 'Cờ AI' not in sent_text and '°' not in sent_text)

        # RLS check dưới quyền khách a1: đọc bảng posture_ai_results & posture_frames bị chặn + không có file video
        # + DINO-072b: storage upsert=true trên posture_frames và insert().select() trên posture_ai_results bị chặn RLS
        rls_client_ai = pg.evaluate("""async () => {
          const m = await import('/coach/js/supabaseClient.js');
          const db = await m.sb();
          const selAi = await db.from('posture_ai_results').select('*');
          const updAi = await db.from('posture_ai_results').update({ metrics: {} }).eq('client_id', 'a1');
          const insSelAi = await db.from('posture_ai_results').insert({ submission_id: 's_rls', client_id: 'a1' }).select();
          const upRes = await db.storage.from('posture_frames').upload('a1/test_upsert.jpg', new Blob(['x'], { type: 'image/jpeg' }), { upsert: true });
          const rawDb = JSON.parse(localStorage.getItem('fakedb'));
          const paths = rawDb.posture_ai_results?.[0]?.frame_paths?.map(x => x.split(':')[1]) || [];
          const signRes = await db.storage.from('posture_frames').createSignedUrls(paths);
          const signedNonNull = (signRes.data || []).filter(d => d.signedUrl).length;
          return {
            aiRowsVisibleToClient: selAi.data?.length || 0,
            updErr: !!updAi.error,
            insSelErr: !!insSelAi.error,
            upsertErr: !!upRes.error,
            paths,
            signedNonNull,
          };
        }""")
        ok('070 RLS chặn khách đọc/sửa/insert+select AI & upsert posture_frames, tên file duy nhất JPEG (không video)',
           rls_client_ai['aiRowsVisibleToClient'] == 0
           and rls_client_ai['updErr']
           and rls_client_ai['insSelErr']
           and rls_client_ai['upsertErr']
           and rls_client_ai['signedNonNull'] == 0
           and len(rls_client_ai['paths']) == 4
           and all(re.search(r'_(\d+)\.jpg$', p) for p in rls_client_ai['paths']),
           str(rls_client_ai))

        # --- 3. DINO-070: Coach thấy ở Inbox & Tab Đánh giá -> sửa 1 mục Sai -> Xác nhận OHSA -> Tạo khối corrective ---
        login(pg, base, 'c1', '#/coach/inbox')
        pg.wait_for_selector('#inboxPostureCard', timeout=8000)
        ok('070 Hộp việc coach hiện mục "Đánh giá tư thế chờ xem"', 'Đánh giá tư thế chờ xem' in pg.locator('#app').inner_text())

        login(pg, base, 'c1', '#/coach/client/a1?tab=assessment')
        pg.wait_for_selector('#coachAiWarnBanner', timeout=8000)
        coach_assess_txt = pg.locator('#app').inner_text()
        svg_overlays = pg.locator('.posture-frame-stage svg.posture-lm-svg').count()
        ok('070 Coach thấy nhãn đỏ cảnh báo AI, 4 khung có trục SVG & bảng chỉ số AI',
           'AI chỉ tham khảo — Coach xác nhận' in coach_assess_txt and svg_overlays >= 2 and 'FPPA' in coach_assess_txt,
           f'overlays={svg_overlays}')

        # Coach bấm Sai cho knees_in -> kiểm tra checkbox OHSA knees_in bỏ chọn
        pg.click('[data-verdict="knees_in"][data-val="wrong"]')
        pg.wait_for_timeout(150)
        knees_checked = pg.locator('#coachPostureConfirmForm input[name="knees_in"]').is_checked()
        ok('070 Coach bấm Sai cho gối đổ vào -> tự bỏ chọn checkbox OHSA knees_in', not knees_checked)

        pg.fill('#coachPostureConfirmForm textarea[name="coach_summary"]', 'Mũi chân hơi xoay ngoài, cần kích hoạt mông và giãn bắp chân.')
        pg.click('#btnConfirmPostureOhsa')
        pg.wait_for_timeout(400)
        saved_ass = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).assessments.slice(-1)[0]")
        ok('070 Xác nhận & lưu vào phiếu OHSA ghi đúng bản assessments (feet_turn_out=True, knees_in=False)',
           bool(saved_ass and saved_ass['ohsa']['feet_turn_out'] is True and saved_ass['ohsa']['knees_in'] is False),
           str(saved_ass))

        # Coach tạo khối khởi động sửa tư thế vào buổi s_m1
        pg.click('#btnCreateCorrectiveBlock')
        pg.wait_for_timeout(400)
        corr_blocks = pg.evaluate("JSON.parse(localStorage.getItem('fakedb')).session_blocks.filter(b => b.block_type === 'corrective')")
        ok('070 Tạo khối khởi động sửa tư thế thêm block corrective vào buổi tập', len(corr_blocks) == 1)

        # Khách quay lại #/client/assessment -> CHỈ thấy kết luận của coach & khối bài sửa tư thế
        login(pg, base, 'a1', '#/client/assessment')
        pg.wait_for_selector('#clientCoachConfirmedCard', timeout=8000)
        cli_conf_txt = pg.locator('#app').inner_text()
        ok('070 Sau xác nhận khách thấy Kết quả đánh giá của coach + khối bài corrective (0 số AI)',
           'Kết quả đánh giá của coach' in cli_conf_txt
           and 'Mũi chân hơi xoay ngoài' in cli_conf_txt
           and 'SMR Calves' in cli_conf_txt
           and 'FPPA' not in cli_conf_txt)

        # --- 4. DINO-072: Coach soạn & gửi báo cáo tháng; Khách xem & Print CSS ---
        login(pg, base, 'c1', f'#/coach/client/a1/report?month={THIS_MONTH}')
        pg.wait_for_selector('#monthlyReportSheet', timeout=8000)
        has_rings_mr = pg.locator('#monthlyReportSheet .dino-rings-svg').count() == 1
        has_aligned_photos = pg.locator('#monthlyReportSheet .mr-photo-box img').evaluate_all('els => els.some(e => (e.getAttribute("style") || "").includes("transform:"))')
        pg.fill('#mrCoachNote', 'Tháng này tập rất đều, Squat tăng tải tốt.')
        pg.fill('#mrNextGoals', 'Giữ chuỗi 4 buổi/tuần và cải thiện cổ chân.')
        pg.click('#btnSendMonthlyReport')
        pg.wait_for_timeout(400)
        ok('072 Coach soạn báo cáo tháng có 3 vòng, ảnh tự căn & gửi thành công',
           has_rings_mr and has_aligned_photos and 'Đã gửi' in pg.locator('#mrCoachForm').inner_text())

        # Khách kiểm tra RLS + xem báo cáo + Lưu PDF (print media)
        login(pg, base, 'a1', '#/client/reports')
        pg.wait_for_selector('#monthlyReportSheet', timeout=8000)
        rls_mr = pg.evaluate("""async () => {
          const m = await import('/coach/js/supabaseClient.js');
          const db = await m.sb();
          const sel = await db.from('monthly_reports').select('id, status');
          const ins = await db.from('monthly_reports').insert({ client_id: 'a1', month_key: '2026-09' });
          return { statuses: (sel.data || []).map(x => x.status), insErr: !!ins.error };
        }""")
        ok('072 RLS khách chỉ đọc được báo cáo sent (bản draft bị ẩn) và bị chặn ghi',
           rls_mr['statuses'] == ['sent'] and rls_mr['insErr'], str(rls_mr))

        no_photo_share = pg.locator('text=Chia sẻ ảnh').count() == 0
        pg.click('#btnPrintMonthlyReport')
        print_cnt = pg.evaluate('window.__printCalls')
        pg.emulate_media(media='print')
        pg.wait_for_timeout(150)
        print_check = pg.evaluate("""() => {
          const tab = document.getElementById('tabbar');
          const bg = getComputedStyle(document.body).backgroundColor;
          const cardBg = getComputedStyle(document.querySelector('#monthlyReportSheet .card')).backgroundColor;
          return { tabDisp: tab ? getComputedStyle(tab).display : 'none', bg, cardBg };
        }""")
        pg.emulate_media(media='screen')
        ok('072 Khách Lưu PDF gọi window.print(), không có chia sẻ ảnh, @media print ẩn tabbar & nền trắng A4',
           no_photo_share and print_cnt >= 1 and print_check['tabDisp'] == 'none' and '255, 255, 255' in print_check['cardBg'],
           str(print_check))

        ok('Không lỗi JS (pageerror = 0)', len(errs) == 0, str(errs[:2]) if errs else '')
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
