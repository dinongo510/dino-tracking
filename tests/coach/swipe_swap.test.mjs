import test from 'node:test';
import assert from 'node:assert/strict';
import { shouldIgnoreSwipe, calcSwipeAction } from '../../coach/js/lib/swipe.js';
import { suggestExerciseSwaps } from '../../coach/js/lib/exercises.js';
import { logRows } from '../../coach/js/lib/dashboard.js';
import { sessionStats } from '../../coach/js/lib/sessionLog.js';

test('calcSwipeAction: bỏ qua khi không đạt ngưỡng khoảng cách, góc hoặc thời gian', () => {
  // Khoảng cách quá ngắn (<= 60px)
  assert.equal(calcSwipeAction({ startX: 100, dx: 50, dy: 5, dt: 200, tabs: [], currentHref: '' }), null);
  // Góc vuốt chéo quá nhiều (|dx| <= 1.5 * |dy|)
  assert.equal(calcSwipeAction({ startX: 100, dx: 70, dy: 60, dt: 200, tabs: [], currentHref: '' }), null);
  // Quá chậm (dt >= 600ms)
  assert.equal(calcSwipeAction({ startX: 100, dx: 80, dy: 5, dt: 700, tabs: [], currentHref: '' }), null);
});

test('calcSwipeAction: vuốt từ mép trái (startX < 24px, dx > 60px) -> back', () => {
  const action = calcSwipeAction({
    startX: 15,
    dx: 80,
    dy: 10,
    dt: 250,
    tabs: [{ href: '#/client' }, { href: '#/client/plan' }],
    currentHref: '#/client/plan',
  });
  assert.deepEqual(action, { type: 'back' });
});

test('calcSwipeAction: chuyển tab trái / phải theo danh sách tab', () => {
  const tabs = [
    { href: '#/client', label: 'Hôm nay' },
    { href: '#/client/plan', label: 'Lịch tập' },
    { href: '#/client/eat', label: 'Ăn' },
    { href: '#/client/body', label: 'Tiến độ' },
    { href: '#/client/profile', label: 'Hồ sơ' },
  ];

  // Vuốt sang trái (dx < -60) ở tab 0 -> chuyển sang tab 1
  const nextAction = calcSwipeAction({
    startX: 120,
    dx: -80,
    dy: 10,
    dt: 200,
    tabs,
    currentHref: '#/client',
  });
  assert.equal(nextAction?.type, 'tab');
  assert.equal(nextAction?.href, '#/client/plan');
  assert.equal(nextAction?.direction, 'next');

  // Vuốt sang phải (dx > 60) ở tab 2 -> chuyển sang tab 1
  const prevAction = calcSwipeAction({
    startX: 120,
    dx: 80,
    dy: 10,
    dt: 200,
    tabs,
    currentHref: '#/client/eat',
  });
  assert.equal(prevAction?.type, 'tab');
  assert.equal(prevAction?.href, '#/client/plan');
  assert.equal(prevAction?.direction, 'prev');

  // Ở tab đầu tiên vuốt phải -> không có tab trước
  const atStart = calcSwipeAction({
    startX: 120,
    dx: 80,
    dy: 10,
    dt: 200,
    tabs,
    currentHref: '#/client',
  });
  assert.equal(atStart, null);

  // Ở tab cuối cùng vuốt trái -> không có tab sau
  const atEnd = calcSwipeAction({
    startX: 120,
    dx: -80,
    dy: 10,
    dt: 200,
    tabs,
    currentHref: '#/client/profile',
  });
  assert.equal(atEnd, null);
});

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
      { set_no: 1, reps: 10, load_kg: 40, done: true, exercise_id: 'ex_swap', swapped_from: 'ex_orig', swap_reason: 'Kẹt máy' },
    ],
  };

  const stats = sessionStats(session, logsByItem, exById);
  assert.equal(stats.best.length, 1);
  assert.equal(stats.best[0].ex?.id, 'ex_swap', 'best lift phải gắn với bài thực tế đã đổi');
  assert.equal(stats.best[0].ex?.name_vi, 'Đẩy ngực tạ đơn');
});
