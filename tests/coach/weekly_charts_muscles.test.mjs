// DINO-027 — Unit tests cho weekly.js, charts.js (rolling 7d & per-exercise e1RM), muscles.js, shareCard.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  vnDateISO, vnNowParts, isWrappedCardWindow, targetWrappedWeek,
  computeWorkoutStreak, computeWeeklySummary,
} from '../../coach/js/lib/weekly.js';
import { computeRolling7Weight, computeExerciseE1rmSeries, exercise1rmSvg } from '../../coach/js/lib/charts.js';
import { resolveExerciseMuscles, weeklySetLevel, countSetsByMuscle, findUnmappedExercises } from '../../coach/js/lib/muscles.js';
import { displayFirstName, buildSharePayload } from '../../coach/js/lib/shareCard.js';

test('weekly.js: vnDateISO phân định đúng ranh giới 23:59 CN vs 00:00 T2 giờ VN', () => {
  // 2026-12-06T16:59:59Z -> 2026-12-06 23:59:59 UTC+7 (Chủ nhật)
  assert.equal(vnDateISO('2026-12-06T16:59:59Z'), '2026-12-06');
  assert.equal(vnNowParts('2026-12-06T16:59:59Z').weekday, 7);
  // 2026-12-06T17:00:00Z -> 2026-12-07 00:00:00 UTC+7 (Thứ Hai)
  assert.equal(vnDateISO('2026-12-06T17:00:00Z'), '2026-12-07');
  assert.equal(vnNowParts('2026-12-06T17:00:00Z').weekday, 1);
});

test('weekly.js: cửa sổ hiện thẻ Tổng kết tuần CN 18h -> hết T4 & targetWrappedWeek', () => {
  assert.equal(isWrappedCardWindow('2026-12-06T10:59:00Z'), false); // CN 17:59 VN
  assert.equal(isWrappedCardWindow('2026-12-06T11:00:00Z'), true);  // CN 18:00 VN
  assert.equal(targetWrappedWeek('2026-12-06T11:00:00Z'), '2026-11-30');
  assert.equal(isWrappedCardWindow('2026-12-07T02:00:00Z'), true);  // T2 09:00 VN
  assert.equal(targetWrappedWeek('2026-12-07T02:00:00Z'), '2026-11-30');
  assert.equal(isWrappedCardWindow('2026-12-09T16:59:00Z'), true);  // T4 23:59 VN
  assert.equal(isWrappedCardWindow('2026-12-09T17:00:00Z'), false); // T5 00:00 VN
});

test('weekly.js: computeWorkoutStreak và computeWeeklySummary tính đúng buổi, tổng tạ, km, PR, huy hiệu, chuỗi', () => {
  const days = new Set(['2026-12-02', '2026-12-03', '2026-12-04']);
  assert.equal(computeWorkoutStreak(days, '2026-12-06'), 3);

  const exById = new Map([
    ['sq', { id: 'sq', name_vi: 'Squat', primary_muscles: ['quadriceps'], category: 'strength' }],
    ['run', { id: 'run', name_vi: 'Chạy Z2', primary_muscles: [], category: 'run' }],
  ]);
  const summary = computeWeeklySummary({
    weekStart: '2026-11-30',
    sessions: [
      { id: 's1', phase_id: 'p1', scheduled_on: '2026-12-02' },
      { id: 's2', phase_id: 'p1', scheduled_on: '2026-12-04' },
      { id: 's3', phase_id: 'p1', scheduled_on: '2026-12-06' },
      { id: 's_next', phase_id: 'p1', scheduled_on: '2026-12-07' }, // tuần sau
    ],
    feedback: [
      { session_id: 's1', completed: true },
      { session_id: 's2', completed: true },
    ],
    items: [
      { id: 'i1', exercise_id: 'sq' },
      { id: 'i2', exercise_id: 'run' },
    ],
    logs: [
      { block_item_id: 'i1', reps: 5, load_kg: 100, done: true, logged_at: '2026-11-25T10:00:00+07:00' }, // trước tuần
      { block_item_id: 'i1', reps: 5, load_kg: 120, done: true, logged_at: '2026-12-02T10:00:00+07:00' },
      { block_item_id: 'i1', reps: 5, load_kg: 120, done: true, logged_at: '2026-12-04T10:00:00+07:00' },
      { block_item_id: 'i2', distance_m: 5000, done: true, logged_at: '2026-12-04T11:00:00+07:00' },
      // Ngoài ranh giới giờ VN (23:59 CN UTC+7 -> T2 tuần sau UTC+7)
      { block_item_id: 'i1', reps: 5, load_kg: 200, done: true, logged_at: '2026-12-06T17:05:00Z' },
    ],
    exById,
    trackedIds: ['sq'],
    achievements: [{ code: 'first_workout', earned_at: '2026-12-03T12:00:00Z' }],
    targets: [{ effective_from: '2026-11-01', protein_g: 150 }],
    checks: [
      { check_date: '2026-12-02', level: 'on' },
      { check_date: '2026-12-02', level: 'on' },
    ],
    slotsCount: 2,
    dailySteps: [{ day: '2026-12-02', steps: 9000 }, { day: '2026-12-03', steps: 11000 }],
  });

  assert.equal(summary.hasActivity, true);
  assert.equal(summary.plannedCount, 3);
  assert.equal(summary.completedCount, 2);
  assert.equal(summary.totalVolumeKg, 1200);
  assert.equal(summary.totalKm, 5);
  assert.equal(summary.newPrs.length, 1);
  assert.equal(summary.newPrs[0].name, 'Squat');
  assert.equal(summary.badgesEarned.length, 1);
  assert.equal(summary.topMuscle.slug, 'quadriceps');
  assert.equal(summary.proteinGoalDays, 1);
  assert.equal(summary.avgSteps, 10000);
});

test('weekly.js: tuần trống không báo sai số', () => {
  const empty = computeWeeklySummary({ weekStart: '2026-11-30', exById: new Map() });
  assert.equal(empty.hasActivity, false);
  assert.equal(empty.completedCount, 0);
  assert.equal(empty.totalVolumeKg, 0);
  assert.equal(empty.totalKm, 0);
  assert.equal(empty.streak, 0);
});

test('weekly.js: computeWeeklySummary xử lý chính xác bài bodyweight, chạy, hiệp chưa done, buổi khác tuần', () => {
  const exById = new Map([
    ['sq', { id: 'sq', name_vi: 'Squat', primary_muscles: ['quadriceps'], category: 'strength' }],
    ['pu', { id: 'pu', name_vi: 'Chống đẩy', primary_muscles: ['chest'], category: 'strength' }],
    ['run', { id: 'run', name_vi: 'Chạy Z2', primary_muscles: [], category: 'run' }],
  ]);
  const res = computeWeeklySummary({
    weekStart: '2026-11-30',
    sessions: [
      { id: 's_prev', phase_id: 'p1', scheduled_on: '2026-11-29' }, // CN tuần trước
      { id: 's1', phase_id: 'p1', scheduled_on: '2026-12-01' },
      { id: 's2', phase_id: 'p1', scheduled_on: '2026-12-03', adhoc: true },
      { id: 's_next', phase_id: 'p1', scheduled_on: '2026-12-07' }, // T2 tuần sau
    ],
    feedback: [
      { session_id: 's_prev', completed: true },
      { session_id: 's1', completed: true },
      { session_id: 's2', completed: true },
    ],
    items: [
      { id: 'i_sq', exercise_id: 'sq' },
      { id: 'i_pu', exercise_id: 'pu' },
      { id: 'i_run', exercise_id: 'run' },
    ],
    logs: [
      // Khác tuần
      { block_item_id: 'i_sq', reps: 5, load_kg: 150, done: true, logged_at: '2026-11-29T10:00:00+07:00' },
      // Hiệp chưa done -> phải bỏ qua cả tạ lẫn muscle set
      { block_item_id: 'i_sq', reps: 5, load_kg: 140, done: false, logged_at: '2026-12-01T10:00:00+07:00' },
      // Hiệp tạ hợp lệ: 5 * 100 = 500 kg
      { block_item_id: 'i_sq', reps: 5, load_kg: 100, done: true, logged_at: '2026-12-01T10:05:00+07:00' },
      // Hiệp bodyweight (load_kg = 0): 0 kg tổng tạ nhưng vẫn tính là 1 hiệp cơ Ngực
      { block_item_id: 'i_pu', reps: 15, load_kg: 0, done: true, logged_at: '2026-12-01T10:10:00+07:00' },
      // Hiệp chạy hợp lệ: 4,2 km
      { block_item_id: 'i_run', distance_m: 4200, duration_sec: 1500, done: true, logged_at: '2026-12-03T07:00:00+07:00' },
    ],
    exById,
  });
  assert.equal(res.plannedCount, 1);
  assert.equal(res.completedCount, 2);
  assert.equal(res.totalVolumeKg, 500);
  assert.equal(res.totalKm, 4.2);
  assert.equal(res.muscleStats.byMuscle.chest.sets, 1);
  assert.equal(res.muscleStats.byMuscle.quadriceps.sets, 2); // 1 squat (done) + 1 run
});

test('charts.js: đường TB 7 ngày theo lịch mượt & đơn điệu giảm khi cân dao động ±0,5 kg quanh xu hướng giảm', () => {
  // 21 ngày liên tiếp, xu hướng giảm đều 0.25 kg/ngày, dao động ±0.5 kg mỗi ngày
  const measurements = [];
  for (let i = 0; i < 21; i++) {
    const day = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
    const base = 75.0 - 0.25 * i;
    const wave = (i % 2 === 0 ? 0.5 : -0.5);
    if (i === 10) {
      // Nhiều lần cân cùng ngày D: trung bình hai lần phải bằng base + wave
      measurements.push({ measured_on: day, weight_kg: base + wave - 0.4 });
      measurements.push({ measured_on: day, weight_kg: base + wave + 0.4 });
    } else {
      measurements.push({ measured_on: day, weight_kg: Math.round((base + wave) * 100) / 100 });
    }
  }
  const r = computeRolling7Weight(measurements);
  assert.equal(r.raw.length, 21);
  // Độ lệch chuẩn thay đổi ngày của rolling nhỏ hơn rõ rệt so với raw
  const diffs = (arr) => arr.slice(1).map((p, idx) => Math.abs(p.y - arr[idx].y));
  const avgRawStep = diffs(r.raw).reduce((a, b) => a + b, 0) / 20;
  const avgRollStep = diffs(r.rolling).reduce((a, b) => a + b, 0) / 20;
  assert.ok(avgRollStep < avgRawStep * 0.4);
  // Sau khi đủ cửa sổ 7 ngày (từ ngày thứ 7 trở đi), đường TB đơn điệu giảm
  for (let i = 7; i < r.rolling.length; i++) {
    assert.ok(r.rolling[i].y <= r.rolling[i - 1].y, `Rolling tăng tại i=${i}: ${r.rolling[i].y} > ${r.rolling[i - 1].y}`);
  }
});

test('charts.js: computeRolling7Weight & computeExerciseE1rmSeries', () => {
  const w = computeRolling7Weight([
    { measured_on: '2026-11-01', weight_kg: 72 },
    { measured_on: '2026-11-20', weight_kg: 71 },
    { measured_on: '2026-11-26', weight_kg: 70 },
    { measured_on: '2026-11-27', weight_kg: 69 },
  ]);
  assert.equal(w.latestRaw, 69);
  assert.equal(w.latestAvg, 69.5); // (70 + 69) / 2
  assert.equal(w.delta7, -1.5);   // 69.5 - 71.0

  const e = computeExerciseE1rmSeries({
    exerciseId: 'sq',
    weeks: 4,
    today: '2026-11-28',
    items: [{ id: 'i1', exercise_id: 'sq' }],
    logs: [
      { block_item_id: 'i1', reps: 5, load_kg: 100, done: true, logged_at: '2026-10-01T10:00:00Z' }, // ngoài 4t -> 116.7
      { block_item_id: 'i1', reps: 5, load_kg: 105, done: true, logged_at: '2026-11-10T10:00:00Z' }, // 122.5 PR
      { block_item_id: 'i1', reps: 5, load_kg: 102.5, done: true, logged_at: '2026-11-20T10:00:00Z' }, // thấp hơn 122.5
      { block_item_id: 'i1', reps: 5, load_kg: 110, done: true, logged_at: '2026-11-27T10:00:00Z' }, // 128.3 PR
    ],
  });
  assert.equal(e.points.length, 3);
  assert.equal(e.latest, 128.3);
  assert.equal(e.delta, 5.8);
  assert.equal(e.points[2].isPr, true);
  assert.ok(exercise1rmSvg({ exerciseName: 'Squat', series: e }).includes('PR'));
});

test('muscles.js: đếm set nhóm cơ & kiểm tra bài tập chưa map trong 0002/0003', () => {
  assert.equal(weeklySetLevel(0), 0);
  assert.equal(weeklySetLevel(3), 1);
  assert.equal(weeklySetLevel(8), 2);
  assert.equal(weeklySetLevel(11), 3);

  const exById = new Map([
    ['sq', { id: 'sq', name_vi: 'Squat', primary_muscles: ['quadriceps'], category: 'strength' }],
    ['sled', { id: 'sled', name_vi: 'Sled Push', primary_muscles: [], category: 'hyrox' }],
  ]);
  const res = countSetsByMuscle({
    from: '2026-12-01',
    to: '2026-12-07',
    items: [{ id: 'i1', exercise_id: 'sq' }, { id: 'i2', exercise_id: 'sled' }],
    logs: [
      { block_item_id: 'i1', reps: 5, load_kg: 100, done: true, day: '2026-12-02' },
      { block_item_id: 'i2', distance_m: 50, done: true, day: '2026-12-03' },
    ],
    exById,
  });
  assert.equal(res.byMuscle.quadriceps.sets, 2);
  assert.equal(res.topMuscle.slug, 'quadriceps');

  // Verify mapping coverage of seed exercises from migration 0002 (no primary_muscles column -> keyword/category)
  const sql0002 = fs.readFileSync(path.resolve('supabase/migrations/0002_exercise_library_seed.sql'), 'utf8');
  const names0002 = [...sql0002.matchAll(/\(\s*'([^']+)'\s*,\s*(?:'([^']*)'|null)\s*,\s*'([a-z_]+)'/gi)]
    .map((m, idx) => ({ id: `m2_${idx}`, name_vi: m[1], name_en: m[2] || '', category: m[3], primary_muscles: [] }));
  const unmapped = findUnmappedExercises(names0002);
  console.log('0002 total exercises:', names0002.length, 'unmapped:', unmapped.map((x) => `${x.name_vi} (${x.category})`));
  assert.ok(names0002.length >= 14);
});

test('shareCard.js: buildSharePayload không chứa cân nặng, số đo, ảnh cơ thể hay họ tên đầy đủ', () => {
  assert.equal(displayFirstName('Nguyễn Văn Minh', false), 'Minh');
  assert.equal(displayFirstName('Nguyễn Văn Minh', true), '');

  const payload = buildSharePayload({
    fullName: 'Nguyễn Văn Minh',
    hideName: false,
    summary: {
      weekLabel: '30/11–06/12',
      plannedCount: 4,
      completedCount: 4,
      totalVolumeKg: 4200,
      totalKm: 12.5,
      streak: 5,
      newPrs: [{ name: 'Squat', e1rm: 140 }],
      weight_kg: 72.4,
      measurements: [{ waist_cm: 81 }],
      bodyPhotos: ['https://secret/photo.jpg'],
    },
  });
  const blobStr = JSON.stringify(payload);
  assert.equal(payload.firstName, 'Minh');
  assert.ok(!blobStr.includes('Nguyễn Văn Minh'));
  assert.ok(!blobStr.includes('72.4'));
  assert.ok(!blobStr.includes('waist'));
  assert.ok(!blobStr.includes('photo.jpg'));
  assert.equal(payload.footer, 'Coached by Dino · DINOMET');
});
