// DINO-065 — Unit tests: weekRings, ringsSvg, heatmapCellLevel, buildHeatmap12Weeks, computeMainLiftTrend
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const {
  weekRings,
  formatWeekRingsText,
  heatmapCellLevel,
  buildHeatmap12Weeks,
  computeMainLiftTrend,
} = await import('../../coach/js/lib/weekly.js');

const { ringsSvg, ringsSummaryCardHtml, heatmap12Html } = await import('../../coach/js/lib/rings.js');

test('DINO-065: weekRings tính đủ 3 vòng Tập · Ăn · Check-in', () => {
  const ws = '2026-12-14';
  const res = weekRings({
    weekStart: ws,
    sessions: [
      { id: 's1', scheduled_on: '2026-12-14', adhoc: false },
      { id: 's2', scheduled_on: '2026-12-16', adhoc: false },
      { id: 's3', scheduled_on: '2026-12-18', adhoc: false },
    ],
    doneIds: ['s1', 's2', 's3'],
    slotsCount: 2,
    checks: [
      { check_date: '2026-12-14', level: 'on' },
      { check_date: '2026-12-14', level: 'on' },
      { check_date: '2026-12-15', level: 'on' },
      { check_date: '2026-12-15', level: 'on' },
      { check_date: '2026-12-16', level: 'on' },
      { check_date: '2026-12-16', level: 'on' },
      { check_date: '2026-12-17', level: 'on' }, // thiếu 1 bữa -> không tính
    ],
    kcalLogs: [
      { day: '2026-12-18', kcal: 2150, targetKcal: 2200 }, // trong ±10%
      { day: '2026-12-19', kcal: 2300, targetKcal: 2200 }, // +4.5% -> đạt
    ],
    checkins: [{ week_start: '2026-12-14', created_at: '2026-12-18T08:00:00Z' }],
  });

  assert.equal(res.rings.length, 3);
  assert.deepEqual(res.rings[0], { key: 'train', label: 'Tập', done: 3, target: 3, pct: 1, text: '3/3 buổi' });
  assert.equal(res.rings[1].done, 5);
  assert.equal(res.rings[1].text, '5/7 ngày ăn');
  assert.equal(res.rings[2].done, 1);
  assert.equal(res.rings[2].text, 'Check-in xong');
  assert.equal(res.summaryText, '3/3 buổi · 5/7 ngày ăn · Check-in xong');
  assert.equal(formatWeekRingsText(res), '3/3 buổi · 5/7 ngày ăn · Check-in xong');

  // Chế độ chỉ số hằng ngày nếu có
  const daily = weekRings({
    weekStart: ws,
    dailyMetrics: [{ day: '2026-12-14' }, { day: '2026-12-15' }, { day: '2026-12-16' }],
  });
  assert.equal(daily.rings[2].done, 3);
  assert.equal(daily.rings[2].target, 7);
});

test('DINO-065: ringsSvg sinh SVG dùng stroke-dasharray và token màu', () => {
  const { rings } = weekRings({ weekStart: '2026-12-14' });
  const svg = ringsSvg(rings, 44);
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('stroke-dasharray'));
  assert.ok(svg.includes('--ring-train'));
  assert.ok(svg.includes('--ring-eat'));
  assert.ok(svg.includes('--ring-ci'));
  assert.ok(svg.includes('width="44"'));

  const card = ringsSummaryCardHtml({ ringsData: { rings, summaryText: '0 buổi · 0/7 ngày ăn · Chưa check-in' }, size: 104 });
  assert.ok(card.includes('width="104"'));
  assert.ok(card.includes('0/7 ngày ăn'));
});

test('DINO-065: heatmapCellLevel & buildHeatmap12Weeks (84 ô 12x7)', () => {
  assert.equal(heatmapCellLevel({}), 0);
  assert.equal(heatmapCellLevel({ sets: 5, volumeKg: 900 }), 1);
  assert.equal(heatmapCellLevel({ sets: 10, volumeKg: 3500 }), 2);
  assert.equal(heatmapCellLevel({ sets: 18, volumeKg: 7200 }), 3);
  assert.equal(heatmapCellLevel({ km: 14 }), 3);

  const now = new Date('2026-12-18T05:00:00Z'); // Thứ Sáu 18/12/2026 giờ VN
  const grid = buildHeatmap12Weeks({
    sessions: [{ id: 's1', title: 'Leg Heavy', scheduled_on: '2026-12-14' }],
    doneIds: ['s1'],
    logs: [
      ...Array.from({ length: 16 }, (_, i) => ({ block_item_id: 'bi1', set_no: i + 1, load_kg: 100, reps: 5, done: true, logged_at: '2026-12-14T08:00:00Z' })),
      { block_item_id: 'bi2', set_no: 1, load_kg: 40, reps: 10, done: true, logged_at: '2026-12-15T08:00:00Z' },
    ],
    items: [{ id: 'bi1', exercise_id: 'ex1' }, { id: 'bi2', exercise_id: 'ex2' }],
    now,
  });
  assert.equal(grid.cells.length, 84);
  const monCell = grid.cells.find((c) => c.date === '2026-12-14');
  const tueCell = grid.cells.find((c) => c.date === '2026-12-15');
  assert.equal(monCell.level, 3);
  assert.deepEqual(monCell.titles, ['Leg Heavy']);
  assert.equal(tueCell.level, 1);

  const hmHtml = heatmap12Html({ grid });
  assert.ok(hmHtml.includes('data-hm-date="2026-12-14"'));
});

test('DINO-065: computeMainLiftTrend tính e1RM bài chính & mũi tên so với 2 tuần trước', () => {
  const exById = new Map([['sq', { id: 'sq', name_en: 'Back Squat', name_vi: 'Squat' }]]);
  const res = computeMainLiftTrend({
    today: '2026-12-18',
    items: [{ id: 'bi_sq', exercise_id: 'sq', progression_rule: { type: 'scheme', main: true } }],
    logs: [
      { block_item_id: 'bi_sq', load_kg: 80, reps: 5, done: true, logged_at: '2026-12-01T08:00:00Z' }, // 2 tuần trước (~93.3)
      { block_item_id: 'bi_sq', load_kg: 90, reps: 5, done: true, logged_at: '2026-12-16T08:00:00Z' }, // tuần này (~105)
    ],
    exById,
  });
  assert.equal(res.name, 'Back Squat');
  assert.equal(res.arrow, '↑');
  assert.ok(res.latestE1rm > res.prevE1rm);
});

test('DINO-065: Không có :has( hoặc <dialog> trong rings.js', () => {
  const src = fs.readFileSync(path.join(ROOT, 'coach/js/lib/rings.js'), 'utf8');
  assert.ok(!src.includes(':has('));
  assert.ok(!src.includes('<dialog'));
});
