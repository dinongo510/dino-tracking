# DINO-038 — Kiểm tra wrap chữ & căn giữa toàn app trên WebKit + Chromium (320, 360, 375, 390, 430)
# Chạy: py tests/coach/e2e_wrap_audit.py [--mode before|after] [--browser webkit|chromium|all] [--center] [--port 8789]
import argparse
import datetime
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright
import _classic  # noqa: F401 — giao diện Cổ điển

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.environ.get('DCOACH_ROOT') or os.path.abspath(os.path.join(HERE, '..', '..'))
FAKE = os.environ.get('DCOACH_FAKE') or os.path.join(HERE, 'fake_supabase.js')
REPORTS_DIR = os.path.join(ROOT, 'docs', 'dino-coach', 'reports')
SHOTS_DIR = os.path.join(REPORTS_DIR, '038_shots')

T = datetime.date.today()
D = lambda n: (T + datetime.timedelta(days=n)).isoformat()
MON = T - datetime.timedelta(days=T.weekday())

def make_db():
    return {
        'profiles': [
            {'id': 'c1', 'role': 'coach', 'full_name': 'Huấn luyện viên Ngô Đức Anh', 'coach_id': None, 'status': 'active', 'created_at': '2026-10-01'},
            {'id': 'a1', 'role': 'client', 'full_name': 'Nguyễn Thị Phương Thảo', 'phone': '0901234567', 'coach_id': 'c1', 'status': 'active', 'coach_mode': 'online', 'created_at': '2026-10-01'},
        ],
        'health_intakes': [{
            'id': 'h1', 'client_id': 'a1', 'updated_at': '2026-11-25', 'goal': 'recomp',
            'sex': 'female', 'dob': '1995-05-12', 'height_cm': 164, 'active_days_60min': 4,
            'parq_flag': False, 'return_cleared': True,
            'parq': {}, 'lifestyle': {'experience': 'Trung bình'}, 'diet': {},
        }],
        'exercises': [
            {'id': 'ex1', 'name_en': 'Romanian Deadlift with Dumbbells', 'name_vi': 'Romanian Deadlift with Dumbbells', 'category': 'strength', 'primary_muscles': ['hamstrings', 'glutes'], 'equipment': ['dumbbell'], 'featured': True, 'tags': [], 'image_urls': [], 'cues': 'Giữ lưng trung tính, đẩy hông ra sau hết biên độ.'},
            {'id': 'ex2', 'name_en': 'Barbell Back Squat', 'name_vi': 'Squat tạ đòn sâu chuẩn thi đấu', 'category': 'strength', 'primary_muscles': ['quadriceps', 'glutes'], 'equipment': ['barbell'], 'featured': True, 'tags': [], 'image_urls': []},
            {'id': 'ex3', 'name_en': 'Kettlebell Swing', 'name_vi': 'Vung tạ ấm', 'category': 'conditioning', 'primary_muscles': ['hamstrings', 'glutes'], 'equipment': ['kettlebell'], 'featured': True, 'tags': [], 'image_urls': []},
            {'id': 'ex4', 'name_en': 'Incline Dumbbell Bench Press', 'name_vi': 'Đẩy ngực trên ghế dốc với tạ đơn', 'category': 'strength', 'primary_muscles': ['chest'], 'equipment': ['dumbbell'], 'featured': True, 'tags': [], 'image_urls': []},
        ],
        'programs': [
            {'id': 'pr1', 'client_id': 'a1', 'name': 'Hybrid 2-Week Rotation Nâng Cao', 'model': 'linear', 'status': 'published', 'start_date': MON.isoformat()},
        ],
        'phases': [
            {'id': 'ph1', 'client_id': 'a1', 'program_id': 'pr1', 'order_no': 1, 'name': 'Giai đoạn 1: Nền tảng sức mạnh', 'weeks': 4, 'start_date': MON.isoformat(), 'end_date': D(27), 'status': 'published'},
        ],
        'phase_reviews': [
            {'id': 'rv1', 'client_id': 'a1', 'phase_id': 'ph1', 'status': 'draft', 'summary': 'Tóm tắt'},
        ],
        'sessions': [
            {'id': 'today', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': T.weekday() + 1, 'scheduled_on': D(0), 'title': 'Thân dưới & Sức mạnh bùng nổ', 'session_type': 'strength', 'mode': 'online'},
            {'id': 'circuit', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': ((T.weekday() + 1) % 7) + 1, 'scheduled_on': D(1), 'title': 'Circuit Điều hòa Tim mạch', 'session_type': 'conditioning', 'mode': 'online'},
            {'id': 'done1', 'client_id': 'a1', 'phase_id': 'ph1', 'week_no': 1, 'day_no': 1, 'scheduled_on': D(-2), 'title': 'Thân trên Sức mạnh & Bền cơ', 'session_type': 'strength', 'mode': 'online'},
            {'id': 'adhoc1', 'client_id': 'a1', 'phase_id': None, 'week_no': None, 'day_no': None, 'scheduled_on': D(-1), 'title': 'Buổi tập ngẫu hứng toàn thân', 'session_type': 'strength', 'adhoc': True, 'mode': 'self'},
            {'id': 'adhoc_today_done', 'client_id': 'a1', 'phase_id': None, 'week_no': None, 'day_no': None, 'scheduled_on': D(0), 'title': 'Chạy phục hồi nhẹ 3 km', 'session_type': 'run', 'adhoc': True, 'mode': 'self'},
        ],
        'session_blocks': [
            {'id': 'b1', 'client_id': 'a1', 'session_id': 'today', 'order_no': 1, 'block_type': 'straight'},
            {'id': 'b2', 'client_id': 'a1', 'session_id': 'circuit', 'order_no': 1, 'block_type': 'circuit', 'rounds': 3, 'work_sec': 40, 'rest_sec': 20},
            {'id': 'b3', 'client_id': 'a1', 'session_id': 'done1', 'order_no': 1, 'block_type': 'straight'},
            {'id': 'b4', 'client_id': 'a1', 'session_id': 'adhoc1', 'order_no': 1, 'block_type': 'straight'},
        ],
        'block_items': [
            {'id': 'i1', 'client_id': 'a1', 'block_id': 'b1', 'exercise_id': 'ex1', 'order_no': 1, 'sets': 3, 'reps_min': 8, 'reps_max': 10, 'load_kg': 102.5, 'rest_sec': 90, 'progression_rule': {'type': 'linear', 'step_kg': 2.5}},
            {'id': 'i2', 'client_id': 'a1', 'block_id': 'b1', 'exercise_id': 'ex2', 'order_no': 2, 'sets': 3, 'reps_min': 6, 'reps_max': 8, 'load_kg': 102.5, 'rest_sec': 120, 'progression_rule': {'type': 'none'}},
            {'id': 'i3', 'client_id': 'a1', 'block_id': 'b2', 'exercise_id': 'ex3', 'order_no': 1, 'sets': 3, 'reps_min': 15, 'reps_max': 20, 'rest_sec': 20, 'progression_rule': {'type': 'none'}},
            {'id': 'i4', 'client_id': 'a1', 'block_id': 'b2', 'exercise_id': 'ex4', 'order_no': 2, 'sets': 3, 'reps_min': 10, 'reps_max': 15, 'rest_sec': 20, 'progression_rule': {'type': 'none'}},
            {'id': 'i5', 'client_id': 'a1', 'block_id': 'b3', 'exercise_id': 'ex4', 'order_no': 1, 'sets': 3, 'reps_min': 8, 'reps_max': 10, 'load_kg': 102.5, 'rest_sec': 90, 'progression_rule': {'type': 'none'}},
            {'id': 'i6', 'client_id': 'a1', 'block_id': 'b4', 'exercise_id': 'ex1', 'order_no': 1, 'sets': 3, 'reps_min': 10, 'reps_max': 12, 'load_kg': 45, 'rest_sec': 60, 'progression_rule': {'type': 'none'}},
        ],
        'set_logs': [
            {'id': 'sl1', 'client_id': 'a1', 'block_item_id': 'i1', 'exercise_id': 'ex1', 'set_no': 1, 'reps': 10, 'load_kg': 102.5, 'rpe': 8.5, 'done': True, 'swapped_from': 'ex2', 'logged_at': D(0) + 'T07:20:00Z'},
            {'id': 'sl2', 'client_id': 'a1', 'block_item_id': 'i5', 'exercise_id': 'ex4', 'set_no': 1, 'reps': 10, 'load_kg': 102.5, 'rpe': 8, 'done': True, 'logged_at': D(-2) + 'T09:10:00Z'},
            {'id': 'sl3', 'client_id': 'a1', 'block_item_id': 'i5', 'exercise_id': 'ex4', 'set_no': 2, 'reps': 10, 'load_kg': 102.5, 'rpe': 8.5, 'done': True, 'logged_at': D(-2) + 'T09:15:00Z'},
            {'id': 'sl4', 'client_id': 'a1', 'block_item_id': 'i6', 'exercise_id': 'ex1', 'set_no': 1, 'reps': 12, 'load_kg': 45, 'rpe': 7.5, 'done': True, 'logged_at': D(-1) + 'T17:10:00Z'},
            {'id': 'sl5', 'client_id': 'a1', 'block_item_id': 'i6', 'exercise_id': 'ex1', 'set_no': 2, 'reps': 12, 'load_kg': 45, 'rpe': 8, 'done': True, 'logged_at': D(-1) + 'T17:15:00Z'},
            {'id': 'sl6', 'client_id': 'a1', 'block_item_id': 'i6', 'exercise_id': 'ex1', 'set_no': 3, 'reps': 12, 'load_kg': 45, 'rpe': 8, 'done': True, 'logged_at': D(-1) + 'T17:20:00Z'},
        ],
        'session_feedback': [
            {'id': 'fb1', 'client_id': 'a1', 'session_id': 'done1', 'completed': True, 'duration_min': 65, 'session_rpe': 8, 'notes': 'Tập tốt mức 102,5 kg với Romanian Deadlift with Dumbbells, form ổn định.', 'coach_reviewed': False, 'created_at': D(-2) + 'T10:00:00Z'},
            {'id': 'fb2', 'client_id': 'a1', 'session_id': 'adhoc1', 'completed': True, 'duration_min': 35, 'session_rpe': 7.5, 'notes': 'Tự tập thêm buổi chiều nhẹ nhàng.', 'coach_reviewed': True, 'created_at': D(-1) + 'T17:45:00Z'},
            {'id': 'fb3', 'client_id': 'a1', 'session_id': 'adhoc_today_done', 'completed': True, 'duration_min': 22, 'session_rpe': 6.5, 'notes': 'Chạy nhẹ.', 'coach_reviewed': True, 'created_at': D(0) + 'T06:30:00Z'},
        ],
        'measurements': [
            {'id': 'm1', 'client_id': 'a1', 'measured_on': D(-7), 'weight_kg': 103.4, 'waist_cm': 89.2},
            {'id': 'm2', 'client_id': 'a1', 'measured_on': D(-1), 'weight_kg': 102.5, 'waist_cm': 88.5},
        ],
        'foods': [
            {'id': 'fd1', 'name_vi': 'Ức gà áp chảo sốt tiêu đen mật ong', 'kcal_100g': 250, 'kcal': 1250, 'protein_100g': 31, 'protein_g': 92, 'carb_100g': 12, 'carb_g': 110, 'fat_100g': 4, 'fat_g': 22, 'serving': '1 suất 500g'},
            {'id': 'fd2', 'name_vi': 'Cơm gạo lứt trộn hạt chia', 'kcal_100g': 130, 'kcal': 280, 'protein_100g': 3, 'protein_g': 8, 'carb_100g': 28, 'carb_g': 56, 'fat_100g': 1, 'fat_g': 2, 'serving': '1 chén lớn'},
        ],
        'recipes': [
            {'id': 'r1', 'title': 'Ức gà sốt tiêu đen 1.250 kcal phục hồi cơ', 'category': 'high_protein', 'kcal': 1250, 'protein_g': 92, 'carb_g': 110, 'fat_g': 22, 'prep_min': 20, 'ingredients': ['500g ức gà', '200g gạo lứt'], 'steps': ['Áp chảo ức gà 6 phút mỗi mặt, ăn kèm cơm nóng.']},
        ],
        'nutrition_targets': [
            {'id': 'nt1', 'client_id': 'a1', 'kcal': 2450, 'protein_g': 180, 'carb_g': 250, 'fat_g': 75, 'status': 'approved', 'valid_from': D(-14)},
        ],
        'meal_slots': [
            {'id': 'ms1', 'client_id': 'a1', 'name': 'Bữa sáng phục hồi', 'order_no': 1, 'kcal_pct': 35, 'options': [{'id': 'mo1', 'label': 'Phương án chuẩn 1.250 kcal', 'items': [{'food_id': 'fd1', 'qty': 1}]}]},
            {'id': 'ms2', 'client_id': 'a1', 'name': 'Bữa tối sau tập', 'order_no': 2, 'kcal_pct': 45, 'options': [{'id': 'mo2', 'label': 'Phương án cân bằng', 'items': [{'food_id': 'fd2', 'qty': 2}]}]},
        ],
        'meal_checks': [
            {'id': 'mc1', 'client_id': 'a1', 'check_date': D(0), 'slot_id': 'ms1', 'option_id': 'mo1', 'level': 'on'},
        ],
        'weekly_checkins': [
            {'id': 'ci1', 'client_id': 'a1', 'week_start': (MON - datetime.timedelta(days=7)).isoformat(), 'avg_weight_kg': 102.5, 'sleep_score': 4, 'stress_score': 2, 'energy_score': 4, 'note': 'Tuần này tập bài Romanian Deadlift with Dumbbells 102,5 kg và giữ ăn uống đủ 1.250 kcal mỗi bữa.', 'coach_reply': 'Chị Nguyễn Thị Phương Thảo giữ phong độ rất tốt tuần qua nhé!'},
        ],
        'ai_settings': [
            {'client_id': 'a1', 'enabled': True, 'daily_limit': 10, 'allow_meal_actions': True, 'allow_session_actions': True},
        ],
        'ai_messages': [
            {'id': 'am1', 'client_id': 'a1', 'role': 'user', 'content': 'Tôi nên ăn bao nhiêu sau buổi tập Romanian Deadlift with Dumbbells 102,5 kg?', 'created_at': D(0) + 'T08:00:00Z'},
            {'id': 'am2', 'client_id': 'a1', 'role': 'assistant', 'content': 'Nguyễn Thị Phương Thảo nên bổ sung bữa chính khoảng 1.250 kcal giàu đạm và tinh bột chậm ngay sau buổi tập.', 'created_at': D(0) + 'T08:00:10Z'},
        ],
        'achievements': [
            {'id': 'ach1', 'client_id': 'a1', 'code': 'workouts_1', 'value': 1, 'earned_at': D(-5) + 'T10:00:00Z'},
            {'id': 'ach2', 'client_id': 'a1', 'code': 'prs_1', 'value': 1, 'earned_at': D(-2) + 'T10:00:00Z'},
            {'id': 'ach3', 'client_id': 'a1', 'code': 'running_km_5', 'value': 5, 'earned_at': D(-1) + 'T10:00:00Z'},
            {'id': 'ach4', 'client_id': 'a1', 'code': 'freestyle_1', 'value': 1, 'earned_at': D(0) + 'T09:00:00Z'},
            {'id': 'ach5', 'client_id': 'a1', 'code': 'swap_master_1', 'value': 1, 'earned_at': D(0) + 'T09:05:00Z'},
        ],
        'tracked_lifts': [
            {'id': 'tl1', 'client_id': 'a1', 'exercise_id': 'ex1', 'order_no': 1},
        ],
        'packages': [
            {'id': 'pk1', 'client_id': 'a1', 'name': 'Gói Hybrid Coaching 24 buổi', 'total_sessions': 24, 'start_date': MON.isoformat(), 'end_date': D(3), 'price_vnd': 10000000, 'paid_vnd': 10000000},
        ],
        'messages': [
            {'id': 'mm1', 'client_id': 'a1', 'context_type': 'session', 'context_id': 'today', 'author_id': 'c1', 'body': 'Chị Nguyễn Thị Phương Thảo nhớ khởi động kỹ khớp hông trước khi vào Romanian Deadlift with Dumbbells 102,5 kg nhé!', 'created_at': D(0) + 'T07:00:00Z'},
            {'id': 'mm2', 'client_id': 'a1', 'context_type': 'general', 'context_id': None, 'author_id': 'c1', 'body': 'Tuần này nhớ ăn đủ 1.250 kcal bữa sau tập và ngủ đủ 8 tiếng mỗi đêm để hồi phục.', 'created_at': D(0) + 'T07:30:00Z'},
        ],
        'notifications': [
            {'id': 'nf1', 'user_id': 'c1', 'kind': 'checkin_sent', 'title': 'Khách vừa check-in tuần', 'body': 'Nguyễn Thị Phương Thảo đã gửi số đo tuần mới.', 'link': '#/coach/checkin/ci1', 'ref_id': 'ci1', 'created_at': D(0) + 'T08:00:00Z', 'read_at': None},
        ],
        'coach_broadcasts': [
            {'id': 'bc1', 'coach_id': 'c1', 'title': 'Nhắc lịch nghỉ lễ tuần tới', 'body': 'Thứ Sáu phòng tập nghỉ, thứ Bảy tập bù lúc 8h sáng nhé!', 'recipient_ids': ['a1'], 'recipient_count': 1, 'created_at': D(0) + 'T07:00:00Z'},
        ],
    }

AUDIT_JS = """(checkCenter) => {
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

  function isPainted(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest('[hidden]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest('[hidden], [aria-hidden="true"]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function getLineStrings(el, needEdge = false) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const tNodes = [];
    let tn;
    while ((tn = walker.nextNode())) {
      const parent = tn.parentElement;
      if (!parent || !isVisible(parent)) continue;
      if (parent.closest('.px-only') && getComputedStyle(parent.closest('.px-only')).display === 'none') continue;
      if (!(tn.textContent || '').trim()) continue;
      tNodes.push(tn);
    }
    if (!tNodes.length) return [];
    // O(1) fast path: check if entire element's text fits cleanly on 1 horizontal line
    let minT = 1e9, maxB = -1e9, minL = 1e9, maxR = -1e9, spanCount = 0;
    for (const n of tNodes) {
      const r = document.createRange();
      r.selectNodeContents(n);
      for (const rr of r.getClientRects()) {
        if (rr.width <= 0 || rr.height <= 0) continue;
        spanCount++;
        if (rr.top < minT) minT = rr.top;
        if (rr.bottom > maxB) maxB = rr.bottom;
        if (rr.left < minL) minL = rr.left;
        if (rr.right > maxR) maxR = rr.right;
      }
    }
    if (!spanCount) return [];
    const lineH = Math.max(12, (parseFloat(getComputedStyle(el).fontSize) || 14) * 1.45);
    if ((maxB - minT) <= lineH * 1.35) {
      const txt = tNodes.map(n => n.textContent).join(' ').trim();
      return [{ top: Math.round(minT / 4) * 4, tokens: txt.split(/\\s+/).filter(Boolean), minL, maxR, minT, maxB }];
    }
    const pieces = [];
    for (const n of tNodes) {
      const val = n.textContent || '';
      const re = /\\S+/g;
      let m;
      while ((m = re.exec(val))) {
        const range = document.createRange();
        range.setStart(n, m.index);
        range.setEnd(n, m.index + m[0].length);
        const rects = [...range.getClientRects()].filter(rr => rr.width > 0 && rr.height > 0);
        if (!rects.length) continue;
        const top = Math.round(rects[0].top / 4) * 4;
        pieces.push({ word: m[0], top, rect: rects[0], lastRect: rects[rects.length - 1] });
      }
    }
    if (!pieces.length) return [];
    const lines = [];
    for (const p of pieces) {
      let line = lines.find(l => Math.abs(l.top - p.top) <= 6);
      if (!line) { line = { top: p.top, tokens: [], minL: p.rect.left, maxR: p.lastRect.right, minT: p.rect.top, maxB: p.lastRect.bottom }; lines.push(line); }
      line.tokens.push(p.word);
      line.minL = Math.min(line.minL, p.rect.left);
      line.maxR = Math.max(line.maxR, p.lastRect.right);
      line.minT = Math.min(line.minT, p.rect.top);
      line.maxB = Math.max(line.maxB, p.lastRect.bottom);
    }
    lines.sort((a, b) => a.top - b.top);
    return lines;
  }

  const rawOverlay = document.querySelector('#sharePreviewOverlay, #wrappedOverlay, #toolsSheet, #swapSheet, #fsTimerOverlay, #accountSheet[open], #tourOverlay, .tour-help-overlay, #installGuideOverlay, #watchGuideOverlay, #watchLinkOverlay, #consentGateOverlay, #resendInviteOverlay, #deleteAccountOverlay, #notifSheetOverlay, #coachBroadcastOverlay');
  let activeOverlay = rawOverlay;
  if (rawOverlay && (rawOverlay.id === 'notifSheetOverlay' || rawOverlay.id === 'coachBroadcastOverlay')) {
    const isDet = Boolean(rawOverlay.querySelector('.notif-stage--detail'));
    activeOverlay = rawOverlay.querySelector(isDet ? (rawOverlay.id === 'notifSheetOverlay' ? '#notifDetailPane' : '#bcDetailPane') : (rawOverlay.id === 'notifSheetOverlay' ? '#notifListPane' : '#bcListPane')) || rawOverlay;
  }
  const rootEl = activeOverlay || document;

  const singleLineCandidates = rootEl.querySelectorAll(
    'button, a.btn, .chip, .tab, .tabbar-item, .tabbar a, .seg-btn, .badge, .pill, h1, h2, .card-title, .prog-sec-h'
  );
  const UNIT_RE = /^(kg|km|kcal|g|phút|%|giây|buổi|tuần|ngày|vòng|hiệp|m|cm|rep|lít|bữa|lần|chặng|bao|chiếc|con|đ)[.,!?:)]*$/i;
  const NUM_END_RE = /[\\d/%]$/;

  for (const el of singleLineCandidates) {
    if (!isVisible(el)) continue;
    if (el.closest('[data-wrap-ok]')) continue;
    if (el.classList.contains('skin-opt') || el.classList.contains('tour-help-tile') || el.classList.contains('rec-card') || el.classList.contains('mood-btn') || el.classList.contains('notif-row')) continue;
    if (el.classList.contains('wrapped-title') && (el.textContent || '').trim().length > 26) continue;
    // Allow stacked exercise title H1/H2 only if long > 28 chars without orphan
    const sub = el.querySelector('.btn-sub, .px-btn-sub, .px-btn-tag, .menu-row__sub, .menu-row__right');
    const mainTitle = el.querySelector('.btn-main, .menu-row__title');
    if (sub && mainTitle) {
      const mLines = getLineStrings(mainTitle);
      if (mLines.length >= 2) {
        issues.push({ kind: 'multi_line_cta', sel: selOf(el) + ' .btn-main', text: mLines.map(l => l.tokens.join(' ')).join(' / ') });
      }
      continue;
    }
    const lines = getLineStrings(el);
    if (lines.length >= 2) {
      const txt = lines.map(l => l.tokens.join(' ')).join(' / ');
      if ((el.tagName === 'H1' || el.tagName === 'H2' || el.classList.contains('card-title')) && (el.textContent || '').trim().length > 24) {
        if (lines[lines.length - 1].tokens.length === 1 && lines.reduce((a, b) => a + b.tokens.length, 0) >= 4) {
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
    // Check edge_touch: visible text inside button/chip/tab/seg-btn/badge/pill touching container edge
    if (lines.length === 1 && el.matches('button, a.btn, .chip, .tab, .seg-btn, .badge, .pill') && !el.classList.contains('icon-btn') && !el.classList.contains('bell-btn')) {
      const er = el.getBoundingClientRect();
      const l = lines[0];
      if (er.width >= 28 && er.height >= 20) {
        if (l.minL - er.left < 1.5 || er.right - l.maxR < 1.5 || l.minT - er.top < 1.0 || er.bottom - l.maxB < 1.0) {
          issues.push({
            kind: 'edge_touch', sel: selOf(el),
            text: `pad L=${(l.minL-er.left).toFixed(1)} R=${(er.right-l.maxR).toFixed(1)} T=${(l.minT-er.top).toFixed(1)} B=${(er.bottom-l.maxB).toFixed(1)} (${l.tokens.join(' ').slice(0,30)})`,
          });
        }
      }
    }
  }

  // Ellipsis clipping on important labels/KPIs/headings/controls
  const ellipsisEls = rootEl.querySelectorAll(
    '.kpi, .kpi strong, .kpi-val, .stat strong, h1, h2, h3, .card-title, button, a.btn, .chip, .tab, .seg-btn, .badge, .pill, .tour-title, .client-name, .ex-name, .tabbar a .tab-label'
  );
  for (const el of ellipsisEls) {
    if (!isVisible(el)) continue;
    if (el.closest('[data-wrap-ok]')) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 2) {
      issues.push({ kind: 'ellipsis_cut', sel: selOf(el), text: (el.textContent || '').trim().slice(0, 50) });
    }
  }

  // Sibling overlap on horizontal rows
  const rowContainers = rootEl.querySelectorAll('.row, .chips, .tabs, .client-tabs, .seg, .card__head, .actions, .set-row, .topbar, .tabbar');
  for (const rc of rowContainers) {
    if (!isVisible(rc)) continue;
    const kids = [...rc.children].filter(isVisible);
    for (let i = 0; i < kids.length; i++) {
      const a = kids[i].getBoundingClientRect();
      if (a.width < 4 || a.height < 4) continue;
      for (let j = i + 1; j < kids.length; j++) {
        const b = kids[j].getBoundingClientRect();
        if (b.width < 4 || b.height < 4) continue;
        const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ix >= 2 && iy >= 2) {
          issues.push({ kind: 'sibling_overlap', sel: `${selOf(kids[i])} ~ ${selOf(kids[j])}`, text: `ix=${ix.toFixed(1)} iy=${iy.toFixed(1)}` });
        }
      }
    }
  }

  // Paragraphs & hints
  const blockCandidates = rootEl.querySelectorAll(
    'main p, main .small, main .muted, main .sub, main .card-sub, main li, main li > div, .tour-text, .sheet p, .sheet .small, #wrappedOverlay p, #wrappedOverlay .wrapped-sub, #wrappedOverlay .wrapped-pill, #sharePreviewOverlay .small'
  );
  for (const el of blockCandidates) {
    if (!isVisible(el)) continue;
    if (el.querySelector('p, li, button, .btn, .chip, div')) continue;
    if (el.classList.contains('row') && el.classList.contains('row--between')) continue;
    const raw = (el.textContent || '').trim();
    if (!raw) continue;
    const lines = getLineStrings(el);
    if (lines.length >= 2) {
      const lastTokens = lines[lines.length - 1].tokens;
      const allTokensCount = lines.reduce((a, b) => a + b.tokens.length, 0);
      if (lastTokens.length === 1 && allTokensCount >= 4) {
        issues.push({ kind: 'orphan_word', sel: selOf(el), text: lines.map(l => l.tokens.join(' ')).join(' / ') });
      }
      for (let i = 0; i < lines.length - 1; i++) {
        const prevEnd = lines[i].tokens[lines[i].tokens.length - 1] || '';
        const nextStart = lines[i + 1].tokens[0] || '';
        if (NUM_END_RE.test(prevEnd) && UNIT_RE.test(nextStart)) {
          issues.push({ kind: 'split_num_unit', sel: selOf(el), text: `${prevEnd} / ${nextStart} (${raw.slice(0, 48)})` });
        }
        if (/^(Tuần|Tháng|Tập|Buổi|Hiệp|Vòng|Cấp)$/i.test(prevEnd) && /^\\d/.test(nextStart)) {
          issues.push({ kind: 'split_num_unit', sel: selOf(el), text: `${prevEnd} / ${nextStart} (${raw.slice(0, 48)})` });
        }
      }
    }
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 3 && cs.overflowX !== 'hidden' && cs.overflow !== 'hidden') {
      issues.push({ kind: 'text_overflow', sel: selOf(el), text: raw.slice(0, 60) });
    }
  }

  // FAB overlap
  const fab = activeOverlay ? null : document.getElementById('btnNewAdhoc');
  if (fab && isVisible(fab)) {
    const fr = fab.getBoundingClientRect();
    for (const c of document.querySelectorAll('main .card, main .coach-msg, main .hero-card')) {
      if (!isVisible(c)) continue;
      const cr = c.getBoundingClientRect();
      if (!(fr.right < cr.left || fr.left > cr.right || fr.bottom < cr.top || fr.top > cr.bottom)) {
        issues.push({ kind: 'fab_overlap', sel: selOf(c), text: `#btnNewAdhoc overlaps ${selOf(c)}` });
      }
    }
  }

  // Geometric glyph centering audit (--center)
  if (checkCenter) {
    const centerTargets = rootEl.querySelectorAll(
      'button, a.btn, .chip, .tab, .seg-btn, .tabbar-item, .tabbar a, .badge, .pill, [data-score], [data-rpe], .ring-val, .minibar__clock, .restbar__clock, .fs-timer__clock, .tour-pin, .tour-point-num, .ach-lv'
    );
    for (const el of centerTargets) {
      if (!isVisible(el)) continue;
      if (el.closest('[data-wrap-ok]') || el.classList.contains('skin-opt') || el.classList.contains('tour-help-tile') || el.classList.contains('rec-card') || el.classList.contains('mood-btn')) continue;
      if (el.querySelector('.btn-sub, .px-btn-sub, .px-btn-tag, div, p, li')) continue;
      const cs = getComputedStyle(el);
      if (el.classList.contains('tabbar-item') || el.closest('.tabbar')) {
        const lbl = el.querySelector('.tab-label');
        if (lbl && isVisible(lbl)) continue; // stacked icon + label column
      }
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 26) continue;
      if (cs.textAlign === 'left' || cs.textAlign === 'start' || cs.justifyContent === 'flex-start' || cs.justifyContent === 'space-between') continue;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const tRects = [];
      let tn;
      while ((tn = walker.nextNode())) {
        const p = tn.parentElement;
        if (!p || !isVisible(p)) continue;
        if (p.closest('.px-only') && getComputedStyle(p.closest('.px-only')).display === 'none') continue;
        if (!(tn.textContent || '').trim()) continue;
        const r = document.createRange();
        r.selectNodeContents(tn);
        for (const rr of r.getClientRects()) {
          if (rr.width > 0 && rr.height > 0) tRects.push(rr);
        }
      }
      if (!tRects.length) continue;
      // Combine with direct SVG/IMG icons inside centered flex button (include aria-hidden decorative icons)
      const mediaRects = [...el.querySelectorAll('svg, img')].filter(isPainted).map(m => m.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
      const hasMedia = mediaRects.length > 0;
      const allRects = hasMedia ? [...tRects, ...mediaRects] : tRects;
      const minTop = Math.min(...tRects.map(r => r.top));
      const maxBot = Math.max(...tRects.map(r => r.bottom));
      // Only check vertical centering when single-line glyphs don't wrap across rows
      if (maxBot - minTop > (parseFloat(cs.fontSize) || 14) * 2.1) continue;
      const minL = Math.min(...allRects.map(r => r.left));
      const maxR = Math.max(...allRects.map(r => r.right));
      const er = el.getBoundingClientRect();
      if (er.width < 18 || er.height < 16) continue;
      const dx = Math.abs(((minL + maxR) / 2) - ((er.left + er.right) / 2));
      const dy = Math.abs(((minTop + maxBot) / 2) - ((er.top + er.bottom) / 2));
      if (dx > 1.5 || dy > 1.5) {
        issues.push({ kind: 'center_offset', sel: selOf(el), text: `dx=${dx.toFixed(2)} dy=${dy.toFixed(2)} "${txt}"` });
      }
    }

    // Centering check on log / numeric inputs (compare symmetric padding & box height vs font line)
    for (const inp of rootEl.querySelectorAll('input.set-in, .set-row input[type="number"], .set-row input[type="text"]')) {
      if (!isVisible(inp)) continue;
      const cs = getComputedStyle(inp);
      const pt = parseFloat(cs.paddingTop) || 0;
      const pb = parseFloat(cs.paddingBottom) || 0;
      if (Math.abs(pt - pb) > 1.5) {
        issues.push({ kind: 'center_offset', sel: selOf(inp), text: `input pad T=${pt.toFixed(1)} B=${pb.toFixed(1)}` });
      }
    }
  }

  const seen = new Set();
  return issues.filter(it => {
    const k = it.kind + '|' + it.sel + '|' + it.text;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}"""

def nav(pg, route_hash):
    pg.evaluate("""h => new Promise(res => {
      if (location.hash === h) return setTimeout(res, 15);
      const t = setTimeout(() => { window.removeEventListener('dino:route-done', onDone); res(); }, 600);
      const onDone = () => { clearTimeout(t); requestAnimationFrame(() => setTimeout(res, 20)); };
      window.addEventListener('dino:route-done', onDone, { once: true });
      location.hash = h;
    })""", route_hash)

def login(pg, base, uid, route_hash):
    if not pg.url.startswith('http'):
        pg.goto(base + '#/login')
    pg.evaluate(
        "([u, h]) => { document.getElementById('introSplash')?.remove(); sessionStorage.clear(); sessionStorage.setItem('dcoach_intro_shown', '1'); sessionStorage.setItem('dcoach_ach_checked_at', String(Date.now())); localStorage.setItem('dcoach_onboarded_v1', '1'); localStorage.setItem('dcoach_seen_version', 'v75'); localStorage.setItem('dcoach_tour_legacy_seen_v1', '1'); sessionStorage.setItem('fake_tab_auth', JSON.stringify({ user: { id: u } })); location.hash = h; }",
        [uid, route_hash],
    )
    pg.reload()
    try:
        pg.wait_for_selector('main', timeout=2500)
    except Exception:
        pass
    pg.wait_for_timeout(60)

def settle(pg, sel='main'):
    try:
        pg.wait_for_selector(sel, timeout=250)
    except Exception:
        pass
    pg.wait_for_timeout(15)

def run_audit(mode_arg, port, browser_arg, check_center):
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    base = f'http://localhost:{port}/coach/'
    fake_body = open(FAKE, encoding='utf-8').read()
    all_findings = []
    shots_prefix = '_before_' if mode_arg == 'before' else '_after_'
    shot_pairs = [
        ('1_neon_home', 'chromium', 375, 'neon', 'dark'),
        ('2_neon_eat', 'chromium', 375, 'neon', 'dark'),
        ('3_neon_checkin', 'chromium', 375, 'neon', 'light'),
        ('4_neon_log', 'chromium', 375, 'neon', 'dark'),
        ('5_pixel_home', 'chromium', 375, 'pixel', 'dark'),
        ('6_pixel_achievements', 'chromium', 375, 'pixel', 'dark'),
        ('7_pixel_log', 'chromium', 375, 'pixel', 'light'),
        ('8_pixel_coach_client', 'chromium', 375, 'pixel', 'dark'),
    ]
    captured = set()

    engines = ['webkit', 'chromium'] if browser_arg == 'all' else [browser_arg]
    widths = (320, 360, 375, 390, 430)

    try:
        with sync_playwright() as p:
            for eng in engines:
                b = (p.webkit if eng == 'webkit' else p.chromium).launch()
                ctx = b.new_context(viewport={'width': 375, 'height': 844}, has_touch=(eng == 'webkit'))
                ctx.set_default_timeout(5000)
                ctx.route('**/cdn.jsdelivr.net/**', lambda r: r.fulfill(status=200, content_type='application/javascript', body=fake_body))
                ctx.route('**/fonts.googleapis.com/**', lambda r: r.fulfill(status=200, content_type='text/css', body=''))
                pg = ctx.new_page()
                pg.emulate_media(reduced_motion='reduce')
                pg.goto(base)
                pg.evaluate("d => { localStorage.clear(); localStorage.setItem('fakedb', JSON.stringify(d)); }", make_db())
                pg.reload()
                for width in widths:
                    pg.set_viewport_size({'width': width, 'height': 844})
                    for skin in ('neon', 'pixel'):
                        for theme in ('dark', 'light'):
                            print(f'  [{eng}] auditing {width}px {skin}/{theme}...', flush=True)
                            pg.evaluate("""async ([d, s, t]) => {
                              localStorage.setItem('fakedb', JSON.stringify(d));
                              localStorage.setItem('dcoach_theme_mode', t);
                              document.documentElement.setAttribute('data-theme', t);
                              try { const { setSkin } = await import('/coach/js/lib/skin.js'); setSkin(s); } catch {
                                localStorage.setItem('dcoach_skin', s);
                                document.documentElement.setAttribute('data-skin', s);
                              }
                            }""", [make_db(), skin, theme])
                            login(pg, base, 'a1', '#/client')
                            settle(pg, 'main .card--hi')

                            def dismiss_popups():
                                pg.evaluate("() => { document.getElementById('cmOk')?.click?.(); document.getElementById('achievementCelebrationModal')?.close?.(); document.getElementById('achModal')?.close?.(); document.querySelectorAll('dialog[open]:not(#accountSheet):not(#toolsSheet):not(#swapSheet)').forEach(d => d.close?.()); }")

                            def audit_screen(label):
                                if skin == 'pixel':
                                    pg.evaluate("() => document.fonts && document.fonts.ready")
                                res = pg.evaluate(AUDIT_JS, check_center)
                                for it in res:
                                    all_findings.append({
                                        'engine': eng, 'width': width, 'skin': skin, 'theme': theme,
                                        'screen': label, **it,
                                    })

                            def maybe_shot(shot_id):
                                if shot_id in captured:
                                    return
                                for sid, se, sw, ss, st in shot_pairs:
                                    if sid == shot_id and se == eng and sw == width and ss == skin and st == theme:
                                        os.makedirs(SHOTS_DIR, exist_ok=True)
                                        pg.screenshot(path=os.path.join(SHOTS_DIR, f'{shots_prefix}{sid}.png'))
                                        captured.add(shot_id)

                            pg.evaluate("""dayPrev => {
                              try {
                                const db = JSON.parse(localStorage.getItem('fakedb') || '{}');
                                if (db.weekly_checkins && db.weekly_checkins[0]) {
                                  db.weekly_checkins[0].replied_at = dayPrev + 'T10:00:00Z';
                                  localStorage.setItem('fakedb', JSON.stringify(db));
                                }
                              } catch {}
                            }""", D(-1))
                            pg.reload()
                            settle(pg, '#heroCard')
                            dismiss_popups()
                            pg.evaluate("() => window.scrollTo(0, document.body.scrollHeight)")
                            pg.wait_for_timeout(80)
                            audit_screen('home')
                            if pg.locator('#todayDoneToggle').count() > 0:
                                pg.click('#todayDoneToggle')
                                pg.wait_for_selector('#todayDoneList:not([hidden])', timeout=3000)
                                audit_screen('home_today_expanded')
                                pg.click('#todayDoneToggle')
                            pg.evaluate("""() => {
                              try {
                                const db = JSON.parse(localStorage.getItem('fakedb') || '{}');
                                if (db.weekly_checkins && db.weekly_checkins[0]) {
                                  delete db.weekly_checkins[0].replied_at;
                                  localStorage.setItem('fakedb', JSON.stringify(db));
                                }
                              } catch {}
                            }""")
                            pg.evaluate("() => window.scrollTo(0, 0)")
                            maybe_shot('1_neon_home')
                            maybe_shot('5_pixel_home')

                            client_screens = [
                                ('plan', '#/client/plan', 'main h1'),
                                ('eat', '#/client/eat', '#ev'),
                                ('dash', '#/client/dash', 'main'),
                                ('body', '#/client/body', 'main'),
                                ('achievements', '#/client/achievements', '#badgesGrid'),
                                ('ai', '#/client/ai', 'main'),
                                ('checkin', '#/client/checkin', '#cv'),
                                ('profile', '#/client/profile', '#skinPick'),
                                ('library', '#/client/library', 'main'),
                                ('exercise', '#/exercise/ex1', 'main'),
                                ('recipes', '#/recipes', 'main'),
                                ('intake', '#/client/intake', 'main'),
                                ('privacy', '#/privacy', '#privacyPage'),
                                ('link_error', '#/link-error?code=otp_expired', '#linkErrorCard'),
                                ('phase', '#/phase/ph1', 'main'),
                                ('adhoc_new', '#/client/adhoc/new', 'main'),
                                ('log', '#/client/session/today', '#log'),
                            ]
                            for sname, rhash, sel in client_screens:
                                nav(pg, rhash)
                                settle(pg, sel)
                                dismiss_popups()
                                audit_screen(sname)
                                if sname == 'eat': maybe_shot('2_neon_eat')
                                elif sname == 'checkin': maybe_shot('3_neon_checkin')
                                elif sname == 'achievements': maybe_shot('6_pixel_achievements')
                                elif sname == 'log':
                                    maybe_shot('4_neon_log')
                                    maybe_shot('7_pixel_log')
                                    if pg.locator('#btnLogTools').count() > 0:
                                        dismiss_popups()
                                        pg.click('#btnLogTools')
                                        settle(pg, '#toolsSheetBody #tools')
                                        audit_screen('tools_sheet')
                                        pg.click('#toolsSheetClose')
                                    if pg.locator('[data-swap]').count() > 0:
                                        dismiss_popups()
                                        pg.locator('[data-swap]').first.click()
                                        settle(pg, '#swapSheet')
                                        audit_screen('swap_sheet')
                                        if pg.locator('#closeSwapSheet').count() > 0:
                                            pg.locator('#closeSwapSheet').first.click()
                                        else:
                                            pg.keyboard.press('Escape')

                            nav(pg, '#/client/session/circuit')
                            settle(pg, '[data-fs-timer]')
                            dismiss_popups()
                            if pg.locator('[data-fs-timer]').count() > 0:
                                pg.click('[data-fs-timer]')
                                settle(pg, '#fsTimerOverlay')
                                audit_screen('circuit_fs')
                                pg.click('[data-fs-close]')

                            nav(pg, '#/client/profile')
                            settle(pg, '#btnProfileHelp')
                            dismiss_popups()
                            if pg.locator('#btnProfileInstall').count() > 0:
                                pg.click('#btnProfileInstall')
                                settle(pg, '#installGuideOverlay')
                                audit_screen('install_guide')
                                if pg.locator('#btnInstallClose').count() > 0:
                                    pg.click('#btnInstallClose')
                            if pg.locator('#btnProfileWatchGuide').count() > 0:
                                pg.click('#btnProfileWatchGuide')
                                settle(pg, '#watchGuideOverlay')
                                audit_screen('watch_guide')
                                if pg.locator('#btnWatchGuideConnect').count() > 0:
                                    pg.click('#btnWatchGuideConnect')
                                    settle(pg, '#watchLinkOverlay')
                                    audit_screen('watch_connect')
                                    if pg.locator('#btnWatchClose').count() > 0:
                                        pg.click('#btnWatchClose')
                                elif pg.locator('#btnWatchGuideClose').count() > 0:
                                    pg.click('#btnWatchGuideClose')
                            if pg.locator('#btnProfileHelp').count() > 0:
                                pg.click('#btnProfileHelp')
                                settle(pg, '.tour-help-panel')
                                audit_screen('help_sheet')
                                if pg.locator('#btnHelpOverlayClose').count() > 0:
                                    pg.click('#btnHelpOverlayClose')

                            nav(pg, '#/client')
                            settle(pg, 'main .card--hi')
                            dismiss_popups()
                            pg.evaluate("async () => { await import('/coach/js/lib/tourSteps.js'); const { startTour } = await import('/coach/js/lib/tour.js'); startTour('client_app_tour', { noPersist: true }); }")
                            settle(pg, '#tourCard:not([hidden])')
                            audit_screen('tour')
                            if pg.locator('#tourSkip').count() > 0:
                                pg.click('#tourSkip')

                            pg.evaluate("""async () => {
                              const { openWrappedStory } = await import('/coach/js/views/shared/wrapped.js');
                              openWrappedStory({
                                summary: {
                                  weekStart: '2026-11-30', weekLabel: '30/11 - 06/12', hasActivity: true,
                                  completedCount: 4, plannedCount: 4, totalVolumeKg: 10000, totalKm: 12.5, streak: 5,
                                  prs: [{ exerciseName: 'Romanian Deadlift with Dumbbells', best1RM: 125 }],
                                  badgesEarned: [{ title: 'Khởi hành', group: 'workouts', image: '/coach/img/art/ach/workouts-1.webp' }],
                                  topMuscle: { label: 'Thân dưới', sets: 18, exercises: [{ name: 'Romanian Deadlift', sets: 9 }] },
                                  proteinGoalDays: 5, avgSteps: null,
                                },
                                fullName: 'Nguyễn Thị Phương Thảo',
                                canShare: true,
                              });
                            }""")
                            settle(pg, '#wrappedOverlay')
                            audit_screen('wrapped_s1')
                            for _ in range(4):
                                pg.keyboard.press('ArrowRight')
                                pg.wait_for_timeout(60)
                            audit_screen('wrapped_s5')
                            if pg.locator('#btnWrappedShare').is_visible():
                                pg.evaluate("() => document.getElementById('btnWrappedShare')?.click?.()")
                                settle(pg, '#btnShareClose')
                                audit_screen('share_sheet')
                                pg.evaluate("() => document.getElementById('btnShareClose')?.click?.()")
                            if pg.locator('#btnWrappedClose').is_visible():
                                pg.evaluate("() => document.getElementById('btnWrappedClose')?.click?.()")

                            login(pg, base, 'c1', '#/coach')
                            settle(pg, 'main')
                            audit_screen('coach_home')
                            dismiss_popups()
                            nav(pg, '#/coach')
                            settle(pg, '#btnCoachBroadcast')
                            pg.click('#btnCoachBroadcast')
                            settle(pg, '#coachBroadcastOverlay #bcTitle')
                            audit_screen('coach_broadcast_sheet')
                            pg.click('#btnBcClose')
                            coach_screens = [
                                ('coach_inbox', '#/coach/inbox', 'main'),
                                ('coach_library', '#/coach/library', 'main'),
                                ('coach_foods', '#/coach/foods', 'main'),
                                ('coach_client', '#/coach/client/a1', '.client-tabs'),
                                ('coach_plan', '#/coach/client/a1/plan', 'main'),
                                ('coach_nutrition', '#/coach/client/a1/nutrition', 'main'),
                                ('coach_checkins', '#/coach/client/a1/checkins', 'main'),
                                ('coach_checkin_detail', '#/coach/checkin/ci1', 'main'),
                                ('coach_session', '#/coach/session/today', 'main'),
                                ('coach_review', '#/coach/review/done1', 'main'),
                                ('coach_achievements', '#/coach/client/a1/achievements', '#badgesGrid'),
                            ]
                            for sname, rhash, sel in coach_screens:
                                nav(pg, rhash)
                                settle(pg, sel)
                                dismiss_popups()
                                audit_screen(sname)
                                if sname == 'coach_client':
                                    maybe_shot('8_pixel_coach_client')

                            dismiss_popups()
                            pg.click('#btnBell')
                            settle(pg, '#notifSheetOverlay .notif-row')
                            audit_screen('notif_sheet')
                            pg.click('#notifSheetOverlay .notif-row')
                            settle(pg, '#notifStage.notif-stage--detail #notifDetailCard')
                            audit_screen('notif_detail_pane')
                            pg.click('#btnNotifDetailClose')

                            dismiss_popups()
                            nav(pg, '#/coach')
                            settle(pg, '#btnCoachBroadcast')
                            pg.click('#btnCoachBroadcast')
                            settle(pg, '#bcHistoryCard [data-bc-id]')
                            pg.click('#bcHistoryCard [data-bc-id]')
                            settle(pg, '#bcStage.notif-stage--detail #bcDetailCard')
                            audit_screen('bc_detail_pane')
                            pg.click('#btnBcDetailClose')

                            dismiss_popups()
                            pg.evaluate("""async () => {
                              const { openWhatsNewSheet } = await import('/coach/js/lib/whatsNew.js');
                              await openWhatsNewSheet({ role: 'coach', showHistory: true });
                            }""")
                            settle(pg, '#whatsNewOverlay')
                            audit_screen('whats_new_sheet')
                            pg.click('#btnWhatsNewDone')

                            dismiss_popups()
                            pg.click('#btnAvatar')
                            settle(pg, '#accountSheet #skinPick')
                            audit_screen('account_sheet')
                            pg.click('#actCloseSheet')
                ctx.close()
                b.close()
    finally:
        srv.terminate()

    out_name = '038_wrap_before.md' if mode_arg == 'before' else '038_wrap_after.md'
    os.makedirs(REPORTS_DIR, exist_ok=True)
    out_path = os.path.join(REPORTS_DIR, out_name)

    main_findings = [f for f in all_findings if f['width'] != 320]
    w320_findings = [f for f in all_findings if f['width'] == 320]

    def summary_counts(items):
        by_kind = {}
        for f in items:
            by_kind[f['kind']] = by_kind.get(f['kind'], 0) + 1
        return ', '.join(f'{k}={v}' for k, v in sorted(by_kind.items())) or 'none'

    lines = [
        f'# DINO-038 Wrap & Center Audit ({mode_arg.upper()})',
        '',
        f'- Browsers: **{", ".join(engines)}** · Center check: **{check_center}**',
        f'- Tổng lỗi ở **360–430px**: **{len(main_findings)}** ({summary_counts(main_findings)})',
        f'- Tổng lỗi ở **320px (báo riêng)**: **{len(w320_findings)}** ({summary_counts(w320_findings)})',
        f'- Phân bố width (360–430): 360=**{sum(1 for f in main_findings if f["width"]==360)}**, 375=**{sum(1 for f in main_findings if f["width"]==375)}**, 390=**{sum(1 for f in main_findings if f["width"]==390)}**, 430=**{sum(1 for f in main_findings if f["width"]==430)}**',
        '',
        '## Findings 360–430px',
        '| Engine | Width | Skin | Theme | Screen | Kind | Selector | Detail |',
        '|---|---|---|---|---|---|---|---|',
    ]
    for f in main_findings[:300]:
        txt = f['text'].replace('|', '\\|').replace('\n', ' ')
        lines.append(f"| {f['engine']} | {f['width']} | {f['skin']} | {f['theme']} | {f['screen']} | {f['kind']} | `{f['sel']}` | {txt[:90]} |")

    lines.extend(['', '## Findings 320px (Separate Report)', '| Engine | Skin | Theme | Screen | Kind | Selector | Detail |', '|---|---|---|---|---|---|---|'])
    for f in w320_findings[:120]:
        txt = f['text'].replace('|', '\\|').replace('\n', ' ')
        lines.append(f"| {f['engine']} | {f['skin']} | {f['theme']} | {f['screen']} | {f['kind']} | `{f['sel']}` | {txt[:90]} |")

    with open(out_path, 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(lines) + '\n')

    print(f'Wrap audit ({mode_arg}): w360-430={len(main_findings)}, w320={len(w320_findings)} -> {out_path}')
    if mode_arg == 'after':
        try:
            from PIL import Image, ImageDraw
            for sid, *_ in shot_pairs:
                bp = os.path.join(SHOTS_DIR, f'_before_{sid}.png')
                ap = os.path.join(SHOTS_DIR, f'_after_{sid}.png')
                if os.path.exists(bp) and os.path.exists(ap):
                    ib = Image.open(bp).convert('RGB')
                    ia = Image.open(ap).convert('RGB')
                    w, h = ib.size
                    pad = 12
                    pair = Image.new('RGB', (w * 2 + pad * 3, h + 34), (16, 18, 28))
                    dr = ImageDraw.Draw(pair)
                    dr.text((pad, 8), f'BEFORE ({sid})', fill=(255, 119, 168))
                    dr.text((w + pad * 2, 8), f'AFTER ({sid})', fill=(0, 228, 54))
                    pair.paste(ib, (pad, 28))
                    pair.paste(ia, (w + pad * 2, 28))
                    pair.save(os.path.join(SHOTS_DIR, f'pair_{sid}.png'))
        except Exception as exc:
            print('Pair stitch skip:', exc)
        if len(main_findings) > 0:
            for f in main_findings[:25]:
                print('  FAIL:', f)
            sys.exit(1)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--mode', choices=['before', 'after'], default='after')
    parser.add_argument('--port', type=int, default=8789)
    parser.add_argument('--browser', choices=['chromium', 'webkit', 'all'], default='all')
    parser.add_argument('--center', action='store_true')
    args = parser.parse_args()
    run_audit(args.mode, args.port, args.browser, args.center)
