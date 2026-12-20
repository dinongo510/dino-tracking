// DINO-072 — Unit tests: gom số liệu báo cáo tháng, nhắc ngày 1 đầu tháng, RLS & @media print A4
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

const {
  monthDateRange,
  previousMonthKeyFromNow,
  computeMonthlyReminder,
  buildMonthlyReportSummary,
} = await import('../../coach/js/lib/monthlyReport.js');

test('DINO-072: monthDateRange & computeMonthlyReminder tính đúng khoảng tháng & chỉ nhắc ngày 1', () => {
  const r = monthDateRange('2026-12');
  assert.equal(r.monthStart, '2026-12-01');
  assert.equal(r.monthEnd, '2026-12-31');
  assert.equal(r.prevMonthKey, '2026-11');
  assert.equal(r.labelVi, 'Tháng 12/2026');

  // 2026-12-01 09:00 VN = 2026-12-01T02:00:00Z -> ngày 1 -> nhắc tháng 11 cho 2 khách chưa gửi
  const dec1 = new Date('2026-12-01T02:00:00Z');
  assert.equal(previousMonthKeyFromNow(dec1), '2026-11');
  const rem = computeMonthlyReminder({
    now: dec1,
    clients: [{ id: 'a1', status: 'active' }, { id: 'a2', status: 'active' }, { id: 'a3', status: 'paused' }],
    sentReports: [{ client_id: 'a1', month_key: '2026-11', status: 'sent' }],
  });
  assert.ok(rem);
  assert.equal(rem.count, 1);
  assert.equal(rem.monthKey, '2026-11');
  assert.equal(rem.message, 'Soạn báo cáo tháng cho 1 khách');

  // Ngày 2 -> null
  assert.equal(computeMonthlyReminder({ now: new Date('2026-12-02T02:00:00Z'), clients: [{ id: 'a2', status: 'active' }], sentReports: [] }), null);
});

test('DINO-072: buildMonthlyReportSummary gom đủ số buổi, e1RM, PR, cân nặng, 3 vòng, lịch nhiệt & cặp ảnh', () => {
  const sum = buildMonthlyReportSummary({
    monthKey: '2026-12',
    exercises: [{ id: 'ex_sq', name_en: 'Back Squat', name_vi: 'Squat' }],
    trackedLifts: [{ exercise_id: 'ex_sq' }],
    sessions: [
      { id: 's0', scheduled_on: '2026-11-25', adhoc: false },
      { id: 's1', scheduled_on: '2026-12-02', adhoc: false },
      { id: 's2', scheduled_on: '2026-12-20', adhoc: false },
      { id: 's3', scheduled_on: '2026-12-27', adhoc: false },
    ],
    feedbacks: [
      { session_id: 's0', completed: true },
      { session_id: 's1', completed: true },
      { session_id: 's2', completed: true },
    ],
    blocks: [
      { id: 'b0', session_id: 's0' },
      { id: 'b1', session_id: 's1' },
      { id: 'b2', session_id: 's2' },
    ],
    items: [
      { id: 'i0', block_id: 'b0', exercise_id: 'ex_sq' },
      { id: 'i1', block_id: 'b1', exercise_id: 'ex_sq' },
      { id: 'i2', block_id: 'b2', exercise_id: 'ex_sq' },
    ],
    logs: [
      { block_item_id: 'i0', exercise_id: 'ex_sq', reps: 5, load_kg: 80, done: true, logged_at: '2026-11-25T08:00:00Z' },
      { block_item_id: 'i1', exercise_id: 'ex_sq', reps: 5, load_kg: 85, done: true, logged_at: '2026-12-02T08:00:00Z' },
      { block_item_id: 'i2', exercise_id: 'ex_sq', reps: 5, load_kg: 100, done: true, logged_at: '2026-12-20T08:00:00Z' },
    ],
    measurements: [
      { measured_on: '2026-12-03', weight_kg: 72.0, waist_cm: 82 },
      { measured_on: '2026-12-26', weight_kg: 70.5, waist_cm: 80 },
    ],
    scans: [{ scanned_on: '2026-12-26', weight_kg: 70.5, smm_kg: 33.2, pbf_pct: 15.8 }],
    checkins: [{ week_start: '2026-12-07', avg_weight_kg: 71.5, sleep_hrs: 7.5, client_note: 'Tốt' }],
    mealSlots: [{ id: 'ms1' }, { id: 'ms2' }],
    mealChecks: [{ check_date: '2026-12-02', slot_id: 'ms1', done: true }, { check_date: '2026-12-02', slot_id: 'ms2', done: true }],
    photos: [
      { id: 'p1', angle: 'front', taken_on: '2026-12-02', storage_path: 'a1/f1.webp', pose_landmarks: { shoulderY: 0.25 } },
      { id: 'p2', angle: 'front', taken_on: '2026-12-28', storage_path: 'a1/f2.webp', pose_landmarks: { shoulderY: 0.24 } },
    ],
  });

  assert.equal(sum.sessionsPlanned, 3);
  assert.equal(sum.sessionsCompleted, 2);
  assert.equal(sum.adherencePct, 67);
  assert.equal(sum.totalSets, 2);
  assert.equal(sum.totalTonnageKg, 5 * 85 + 5 * 100);
  assert.equal(sum.prs.length, 1);
  assert.equal(sum.prs[0].name, 'Back Squat');
  assert.ok(sum.mainLift.endKg > sum.mainLift.startKg);
  assert.equal(sum.weightStartKg, 72);
  assert.equal(sum.weightEndKg, 70.5);
  assert.equal(sum.weightDeltaKg, -1.5);
  assert.equal(sum.calendarDays.length, 31);
  assert.equal(sum.photoPairs.front.a.id, 'p1');
  assert.equal(sum.photoPairs.front.b.id, 'p2');
  assert.equal(sum.avgRings.length, 3);
});

test('DINO-072: Migration 0035 RLS chỉ cho khách đọc bản sent & coach.css có @media print A4', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'supabase/migrations/0035_monthly_reports.sql'), 'utf8');
  assert.ok(sql.includes("status = 'sent'"));
  assert.ok(sql.includes('monthly_reports_coach_all'));

  const css = fs.readFileSync(path.join(ROOT, 'coach/css/coach.css'), 'utf8');
  assert.ok(css.includes('@media print'));
  assert.ok(css.includes('size: A4 portrait'));
  assert.ok(css.includes('#tabbar'));

  const viewSrc = fs.readFileSync(path.join(ROOT, 'coach/js/views/shared/monthlyReport.js'), 'utf8');
  assert.ok(!viewSrc.includes('shareCard') && !viewSrc.includes('navigator.share'), 'Must NOT allow external sharing of photos');
  assert.ok(viewSrc.includes('window.print()'));
});
