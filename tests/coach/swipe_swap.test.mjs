import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestExerciseSwaps } from '../../coach/js/lib/exercises.js';
import { logRows } from '../../coach/js/lib/dashboard.js';
import { sessionStats } from '../../coach/js/lib/sessionLog.js';

test('suggestExerciseSwaps: cùng nhóm cơ chính + cùng chuyển động + ưu tiên khác dụng cụ', () => {
  const benchBarbell = {
    id: 'ex_bench_bb',
    name_vi: 'Đẩy ngực tạ đòn',
    primary_muscles: ['chest'],
    equipment: ['barbell'],
    tags: ['strength', 'pattern:push_h'],
    featured: true,
  };

  const benchDb = {
    id: 'ex_bench_db',
    name_vi: 'Đẩy ngực tạ đơn',
    primary_muscles: ['chest'],
    equipment: ['dumbbell'],
    tags: ['strength', 'pattern:push_h'],
    featured: true,
  };

  const pushup = {
    id: 'ex_pushup',
    name_vi: 'Hít đất',
    primary_muscles: ['chest'],
    equipment: ['body only'],
    tags: ['strength', 'pattern:push_h'],
    featured: false,
  };

  const inclineBb = {
    id: 'ex_incline_bb',
    name_vi: 'Đẩy ngực dốc lên tạ đòn',
    primary_muscles: ['chest'],
    equipment: ['barbell'],
    tags: ['strength', 'pattern:push_h'],
    featured: false,
  };

  const squatBb = {
    id: 'ex_squat',
    name_vi: 'Squat tạ đòn',
    primary_muscles: ['quadriceps'],
    equipment: ['barbell'],
    tags: ['strength', 'pattern:squat'],
    featured: true,
  };

  const list = [benchBarbell, benchDb, pushup, inclineBb, squatBb];

  const suggestions = suggestExerciseSwaps(benchBarbell, list);

  // Không chứa chính bài gốc
  assert.ok(!suggestions.some((e) => e.id === benchBarbell.id));
  // Không chứa squat vì không cùng nhóm cơ
  assert.ok(!suggestions.some((e) => e.id === squatBb.id));
  // Bài khác dụng cụ (dumbbell / body only) được xếp trên bài cùng barbell
  assert.equal(suggestions[0].id, 'ex_bench_db');
  assert.ok(suggestions.findIndex((e) => e.id === 'ex_bench_db') < suggestions.findIndex((e) => e.id === 'ex_incline_bb'));
});

test('dashboard.js: logRows dùng l.exercise_id khi bài đã đổi', () => {
  const items = [
    { id: 'it_1', exercise_id: 'ex_bench_orig', hr_zone: null },
  ];
  const logs = [
    { block_item_id: 'it_1', exercise_id: 'ex_bench_swapped', reps: 10, load_kg: 80, done: true, logged_at: '2026-11-29T10:00:00Z' },
  ];

  const rows = logRows(logs, items);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].exercise_id, 'ex_bench_swapped', 'exercise_id phải là bài đã đổi');
  assert.equal(rows[0].load_kg, 80);
});

test('sessionLog.js: sessionStats tính bài e1RM tốt nhất theo bài thực tế đã đổi', () => {
  const exById = new Map([
    ['ex_orig', { id: 'ex_orig', name_vi: 'Đẩy ngực tạ đòn' }],
    ['ex_swap', { id: 'ex_swap', name_vi: 'Đẩy ngực tạ đơn' }],
  ]);

  const session = {
    blocks: [
      {
        items: [{ id: 'it_1', exercise_id: 'ex_orig' }],
      },
    ],
  };

  const logsByItem = {
    it_1: [
      { set_no: 1, reps: 10, load_kg: 40, done: true, exercise_id: 'ex_swap', swapped_from: 'ex_orig', swap_reason: 'busy' },
    ],
  };

  const stats = sessionStats(session, logsByItem, exById);
  assert.equal(stats.best.length, 1);
  assert.equal(stats.best[0].ex?.id, 'ex_swap', 'best lift phải gắn với bài thực tế đã đổi');
  assert.equal(stats.best[0].ex?.name_vi, 'Đẩy ngực tạ đơn');
});
