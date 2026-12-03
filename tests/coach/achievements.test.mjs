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

test('Achievements: Danh sách 48 huy hiệu đủ 9 nhóm và đúng mốc theo brief', () => {
  assert.equal(BADGES.length, 48);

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

  // Steps day: 5000, 8000, 10000, 15000
  assert.deepEqual(byGroup.steps_day.map((b) => b.threshold), [5000, 8000, 10000, 15000]);

  // Steps total: 100000, 1000000
  assert.deepEqual(byGroup.steps_total.map((b) => b.threshold), [100000, 1000000]);
});

test('Achievements: evaluateMetrics tính toán chính xác số liệu tổng hợp', () => {
  const sessions = [
    { id: 's1', status: 'completed' },
    { id: 's2', completed_at: '2026-11-20T10:00:00Z' },
    { id: 's3', status: 'pending' },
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

  const dailySteps = [
    { day: '2026-11-20', steps: 8500 },
    { day: '2026-11-21', steps: 12000 },
  ];

  const metrics = evaluateMetrics({
    sessions,
    mealChecks,
    measurements,
    checkins,
    personalRecords,
    dailySteps,
    initialWeight: 80,
    initialMuscle: 32,
    runningKm: 25.5,
  });

  assert.equal(metrics.workouts, 2);
  assert.equal(metrics.meal_streak, 3);
  assert.equal(metrics.weight_loss, 3.5);
  assert.equal(metrics.muscle_gain, 1.2);
  assert.equal(metrics.prs, 2);
  assert.equal(metrics.running_km, 25.5);
  assert.equal(metrics.checkin_streak, 3);
  assert.equal(metrics.steps_day, 12000);
  assert.equal(metrics.steps_total, 20500);
});

test('Achievements: evaluateBadges tính trạng thái mở khóa và nhãn còn lại', () => {
  const metrics = {
    workouts: 7,
    meal_streak: 5,
    weight_loss: 4,
    muscle_gain: 0,
    prs: 1,
    running_km: 10,
    checkin_streak: 1,
    steps_day: 8200,
    steps_total: 8200,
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

  // steps_5k và steps_8k: đạt -> unlocked
  const s5k = evaluated.find((b) => b.code === 'steps_5k');
  const s8k = evaluated.find((b) => b.code === 'steps_8k');
  assert.equal(s5k.unlocked, true);
  assert.equal(s8k.unlocked, true);

  // steps_10k: chưa đạt (8200 / 10000)
  const s10k = evaluated.find((b) => b.code === 'steps_10k');
  assert.equal(s10k.unlocked, false);
  assert.equal(s10k.remaining, 1800);
});

test('Achievements: svgBadgeIcon sinh SVG hợp lệ cho tất cả icon', () => {
  const icons = ['coffee', 'banhmi', 'motorbike', 'lantern', 'mountain', 'drum', 'dumbbell', 'rice', 'scale', 'bicep', 'trophy', 'running', 'calendar', 'footsteps', 'map', 'lock'];
  for (const name of icons) {
    const svg = svgBadgeIcon(name);
    assert.match(svg, /<svg/);
    assert.match(svg, /<\/svg>/);
  }
});

test('DINO-029d: achievementInputsFromRows đọc đúng bảng thật — buổi chạy từ đồng hồ được tính km + buổi tập', async () => {
  const { achievementInputsFromRows, evaluateMetrics: em, evaluateBadges: eb } = await import('../../coach/js/lib/achievements.js');
  const inputs = achievementInputsFromRows({
    feedback: [{ session_id: 's1', completed: true }, { session_id: 's2', completed: true }, { session_id: 's3', completed: false }],
    items: [{ id: 'i1', exercise_id: 'e_run' }, { id: 'i2', exercise_id: 'e_bench' }, { id: 'i3', exercise_id: 'e_sled' }],
    logs: [
      { block_item_id: 'i1', distance_m: 8020.53, duration_sec: 3164, done: true, logged_at: '2026-12-03T10:00:00Z' },
      { block_item_id: 'i2', reps: 5, load_kg: 80, done: true, logged_at: '2026-12-01T10:00:00Z' },
      { block_item_id: 'i3', distance_m: 50, done: true, logged_at: '2026-12-01T10:00:00Z' },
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
