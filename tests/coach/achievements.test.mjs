import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TIERS,
  GROUPS,
  BADGES,
  getUserTier,
  evaluateMetrics,
  evaluateBadges,
  svgBadgeIcon,
  getSoundEnabled,
  setSoundEnabled,
} from '../../coach/js/lib/achievements.js';

test('Achievements: Danh sách TIERS gồm đúng 6 cấp theo văn hóa Việt Nam', () => {
  assert.equal(TIERS.length, 6);
  assert.equal(TIERS[0].name, 'Ly cà phê sữa đá');
  assert.equal(TIERS[1].name, 'Ổ bánh mì');
  assert.equal(TIERS[2].name, 'Chiếc xe máy');
  assert.equal(TIERS[3].name, 'Đèn lồng Hội An');
  assert.equal(TIERS[4].name, 'Đỉnh Fansipan');
  assert.equal(TIERS[5].name, 'Trống đồng');
});

test('Achievements: getUserTier tính đúng cấp và tiến độ', () => {
  // 0 huy hiệu -> Cấp 1, tiến độ 0% tới cấp 2
  const t0 = getUserTier(0);
  assert.equal(t0.current.level, 1);
  assert.equal(t0.current.name, 'Ly cà phê sữa đá');
  assert.equal(t0.next.name, 'Ổ bánh mì');

  // 1 huy hiệu -> Cấp 1
  const t1 = getUserTier(1);
  assert.equal(t1.current.level, 1);

  // 5 huy hiệu -> Cấp 2
  const t5 = getUserTier(5);
  assert.equal(t5.current.level, 2);
  assert.equal(t5.current.name, 'Ổ bánh mì');

  // 12 huy hiệu -> Cấp 3 (Chiếc xe máy)
  const t12 = getUserTier(12);
  assert.equal(t12.current.level, 3);
  assert.equal(t12.current.name, 'Chiếc xe máy');
  assert.equal(t12.next.name, 'Đèn lồng Hội An');

  // 42 huy hiệu -> Cấp 6 (Trống đồng), không còn cấp kế tiếp
  const t42 = getUserTier(42);
  assert.equal(t42.current.level, 6);
  assert.equal(t42.current.name, 'Trống đồng');
  assert.equal(t42.next, null);
  assert.equal(t42.progress, 100);
});

test('Achievements: Danh sách 54 huy hiệu đủ 9 nhóm x 6 cấp và đúng mốc theo brief', () => {
  assert.equal(BADGES.length, 54);

  const byGroup = {};
  for (const b of BADGES) {
    (byGroup[b.group] ||= []).push(b);
  }

  // Buổi tập: 1, 10, 25, 50, 100, 200
  assert.deepEqual(byGroup.workouts.map((b) => b.threshold), [1, 10, 25, 50, 100, 200]);

  // Nồi cơm nhà: 3, 7, 14, 30, 60, 100 ngày
  assert.deepEqual(byGroup.meal_streak.map((b) => b.threshold), [3, 7, 14, 30, 60, 100]);

  // Giảm cân: 1, 3, 5, 10, 15, 20 kg
  assert.deepEqual(byGroup.weight_loss.map((b) => b.threshold), [1, 3, 5, 10, 15, 20]);

  // Tăng cơ: 0.5, 1, 2, 3, 5, 8 kg
  assert.deepEqual(byGroup.muscle_gain.map((b) => b.threshold), [0.5, 1, 2, 3, 5, 8]);

  // PRs: 1, 5, 10, 25, 50, 100
  assert.deepEqual(byGroup.prs.map((b) => b.threshold), [1, 5, 10, 25, 50, 100]);

  // Running km: 5, 21, 42, 100, 500, 1700
  assert.deepEqual(byGroup.running_km.map((b) => b.threshold), [5, 21, 42, 100, 500, 1700]);

  // Checkin streak: 2, 4, 8, 12, 26, 52 tuần
  assert.deepEqual(byGroup.checkin_streak.map((b) => b.threshold), [2, 4, 8, 12, 26, 52]);

  // Thần Ngẫu Hứng: 1, 5, 15, 30, 60, 100 buổi tự do
  assert.deepEqual(byGroup.freestyle.map((b) => b.threshold), [1, 5, 15, 30, 60, 100]);

  // Vua Đổi Bài: 1, 5, 15, 40, 80, 150 lần đổi bài (tối đa 3/buổi)
  assert.deepEqual(byGroup.swap_master.map((b) => b.threshold), [1, 5, 15, 40, 80, 150]);
});

test('Achievements: evaluateMetrics tính toán chính xác số liệu tổng hợp (kể cả Thần Ngẫu Hứng & Vua Đổi Bài chống cày)', () => {
  const sessions = [
    { id: 's1', status: 'completed', swap_count: 5 }, // bị giới hạn tối đa 3 lần đổi/buổi
    { id: 's2', completed_at: '2026-11-20T10:00:00Z', adhoc: true, done_sets: 4, swap_count: 2 }, // adhoc đạt >=3 hiệp
    { id: 's3', completed_at: '2026-11-21T10:00:00Z', adhoc: true, duration_min: 12 }, // adhoc đạt >=10 phút
    { id: 's4', completed_at: '2026-11-22T10:00:00Z', adhoc: true, duration_min: 5, done_sets: 1 }, // adhoc quá ngắn -> không tính freestyle
    { id: 's5', status: 'pending', swap_count: 3 }, // chưa hoàn thành -> không tính workouts hay swap_master
  ];

  const mealChecks = [
    { check_date: '2026-11-21', level: 1 },
    { check_date: '2026-11-22', level: 2 },
    { check_date: '2026-11-23', level: 1 },
    { check_date: '2026-11-25', level: 1 }, // ngắt quãng
  ];

  const measurements = [
    { measured_on: '2026-11-01', weight_kg: 80, muscle_mass_kg: 32 },
    { measured_on: '2026-11-15', weight_kg: 76.5, muscle_mass_kg: 33.2 },
  ];

  const checkins = [
    { week_start: '2026-11-02' },
    { week_start: '2026-11-09' },
    { week_start: '2026-11-16' },
  ];

  const personalRecords = [
    { exercise_id: 'e1', e1rm: 120 },
    { exercise_id: 'e2', e1rm: 90 },
  ];

  const metrics = evaluateMetrics({
    sessions,
    mealChecks,
    measurements,
    checkins,
    personalRecords,
    initialWeight: 80,
    initialMuscle: 32,
    runningKm: 25.5,
  });

  assert.equal(metrics.workouts, 4);
  assert.equal(metrics.meal_streak, 3);
  assert.equal(metrics.weight_loss, 3.5);
  assert.equal(metrics.muscle_gain, 1.2);
  assert.equal(metrics.prs, 2);
  assert.equal(metrics.running_km, 25.5);
  assert.equal(metrics.checkin_streak, 3);
  assert.equal(metrics.freestyle, 2);
  assert.equal(metrics.swap_master, 5);
  assert.equal(metrics.steps_day, undefined);
  assert.equal(metrics.steps_total, undefined);
});

test('Achievements: evaluateBadges tính trạng thái mở khóa, nhãn còn lại & không tụt cấp khi bỏ steps', () => {
  const metrics = {
    workouts: 7,
    meal_streak: 5,
    weight_loss: 4,
    muscle_gain: 0,
    prs: 1,
    running_km: 10,
    checkin_streak: 1,
    freestyle: 6,
    swap_master: 5,
  };

  const existingCodes = new Set(['workout_1']);
  const evaluated = evaluateBadges(metrics, existingCodes);

  // workout_1: unlocked và không new vì đã có trong DB
  const w1 = evaluated.find((b) => b.code === 'workout_1');
  assert.equal(w1.unlocked, true);
  assert.equal(w1.isNew, false);
  assert.equal(w1.progress, 100);

  // workout_10: chưa đạt (7/10), remaining = 3, remainingLabel = 'còn 3 buổi nữa'
  const w10 = evaluated.find((b) => b.code === 'workout_10');
  assert.equal(w10.unlocked, false);
  assert.equal(w10.isNew, false);
  assert.equal(w10.progress, 70);
  assert.equal(w10.remaining, 3);
  assert.equal(w10.remainingLabel, 'còn 3 buổi nữa');

  // meal_streak_3: đạt (5 >= 3), chưa có trong DB -> isNew = true
  const m3 = evaluated.find((b) => b.code === 'meal_streak_3');
  assert.equal(m3.unlocked, true);
  assert.equal(m3.isNew, true);

  // freestyle_1 & freestyle_5 đạt; swap_1 & swap_5 đạt; swap_15 còn 10
  const f5 = evaluated.find((b) => b.code === 'freestyle_5');
  const sw5 = evaluated.find((b) => b.code === 'swap_5');
  const sw15 = evaluated.find((b) => b.code === 'swap_15');
  assert.equal(f5.unlocked, true);
  assert.equal(sw5.unlocked, true);
  assert.equal(sw15.unlocked, false);
  assert.equal(sw15.remaining, 10);

  // Khách trước đây đạt 10 huy hiệu (cấp 3 Xe máy) nay còn 6 huy hiệu active -> không bị tụt xuống cấp 2
  const heldTier = getUserTier(6, 10);
  assert.equal(heldTier.current.level, 3);
  assert.equal(heldTier.current.name, 'Chiếc xe máy');
});

test('Achievements: svgBadgeIcon sinh SVG hợp lệ cho tất cả icon', () => {
  const icons = ['coffee', 'banhmi', 'motorbike', 'lantern', 'mountain', 'drum', 'dumbbell', 'rice', 'scale', 'bicep', 'trophy', 'running', 'calendar', 'dice', 'swap', 'lock'];
  for (const name of icons) {
    const svg = svgBadgeIcon(name);
    assert.match(svg, /<svg/);
    assert.match(svg, /<\/svg>/);
  }
});

test('DINO-029d / DINO-038: achievementInputsFromRows đọc đúng bảng thật — chạy đồng hồ, freestyle (adhoc >=3 hiệp) & swap chống cày <=3/buổi', async () => {
  const { achievementInputsFromRows, evaluateMetrics: em, evaluateBadges: eb } = await import('../../coach/js/lib/achievements.js');
  const inputs = achievementInputsFromRows({
    sessions: [
      { id: 's1', adhoc: false },
      { id: 's2', adhoc: true },
      { id: 's3', adhoc: true },
    ],
    blocks: [
      { id: 'b1', session_id: 's1' },
      { id: 'b2', session_id: 's2' },
    ],
    feedback: [{ session_id: 's1', completed: true }, { session_id: 's2', completed: true }, { session_id: 's3', completed: false }],
    items: [
      { id: 'i1', block_id: 'b1', exercise_id: 'e_run' },
      { id: 'i2', block_id: 'b1', exercise_id: 'e_bench' },
      { id: 'i3', block_id: 'b1', exercise_id: 'e_sled' },
      { id: 'i4', block_id: 'b1', exercise_id: 'e_squat' },
      { id: 'i5', block_id: 'b1', exercise_id: 'e_row' },
      { id: 'i6', block_id: 'b2', exercise_id: 'e_bench' },
    ],
    logs: [
      { block_item_id: 'i1', distance_m: 8020.53, duration_sec: 3164, done: true, logged_at: '2026-12-03T10:00:00Z' },
      { block_item_id: 'i2', reps: 5, load_kg: 80, done: true, swapped_from: 'e_incline', logged_at: '2026-12-01T10:00:00Z' },
      { block_item_id: 'i3', distance_m: 50, done: true, swapped_from: 'e_run', logged_at: '2026-12-01T10:00:00Z' },
      { block_item_id: 'i4', reps: 5, load_kg: 100, done: true, swapped_from: 'e_legpress', logged_at: '2026-12-01T10:00:00Z' },
      { block_item_id: 'i5', reps: 8, load_kg: 60, done: true, swapped_from: 'e_pulldown', logged_at: '2026-12-01T10:00:00Z' }, // đổi bài thứ 4 trong buổi s1 -> bị chặn ở mức 3!
      { block_item_id: 'i6', set_no: 1, reps: 10, load_kg: 50, done: true, logged_at: '2026-12-02T10:00:00Z' },
      { block_item_id: 'i6', set_no: 2, reps: 10, load_kg: 50, done: true, logged_at: '2026-12-02T10:00:00Z' },
      { block_item_id: 'i6', set_no: 3, reps: 10, load_kg: 50, done: true, logged_at: '2026-12-02T10:00:00Z' },
    ],
    exercises: [{ id: 'e_run', category: 'run', name_en: 'Easy Run' }, { id: 'e_bench', category: 'strength', name_en: 'Bench' }, { id: 'e_sled', category: 'hyrox', name_en: 'Sled Push' }],
    measurements: [{ measured_on: '2026-11-01', weight_kg: '78' }, { measured_on: '2026-12-01', weight_kg: '75.5' }],
    scans: [{ scanned_on: '2026-11-02', weight_kg: 77, smm_kg: 30 }, { scanned_on: '2026-12-02', weight_kg: 75, smm_kg: 31.2 }],
    checkins: [{ week_start: '2026-11-23' }, { week_start: '2026-11-30' }],
    today: '2026-12-04',
  });
  const m = em(inputs);
  assert.equal(m.workouts, 2, 'chỉ đếm buổi completed');
  assert.equal(m.running_km, 8.02, 'chỉ cộng bài chạy, không cộng sled');
  assert.equal(m.weight_loss, 3);
  assert.equal(m.muscle_gain, 1.2);
  assert.equal(m.checkin_streak, 2);
  assert.equal(m.freestyle, 1, 'buổi adhoc completed có 3 hiệp được tính Thần Ngẫu Hứng');
  assert.equal(m.swap_master, 3, '4 lần đổi trong 1 buổi bị giới hạn tối đa 3 chống cày');
  assert.ok(m.prs >= 1);
  const run5 = eb(m, []).find((b) => b.code === 'run_5');
  assert.equal(run5.unlocked, true);
  assert.equal(run5.isNew, true);
});

test('DINO-029d: huy hiệu đã lưu trong DB luôn hiện Đã đạt', async () => {
  const { evaluateBadges: eb } = await import('../../coach/js/lib/achievements.js');
  const w10 = eb({ workouts: 3 }, ['workout_10']).find((b) => b.code === 'workout_10');
  assert.equal(w10.unlocked, true);
  assert.equal(w10.isNew, false);
  assert.equal(w10.progress, 100);
  assert.equal(w10.remainingLabel, '');
});
