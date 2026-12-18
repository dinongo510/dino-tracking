// DINO-066 — Unit tests: bodymap 2D smooth SVG, silhouette, file size <= 80KB, suggestExercisesForMuscle
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const {
  ANTERIOR_DATA,
  POSTERIOR_DATA,
  ANTERIOR_SILHOUETTE,
  POSTERIOR_SILHOUETTE,
  pointsToSmoothPath,
  bodymapSvgHtml,
} = await import('../../coach/js/lib/bodymap.js');

const { suggestExercisesForMuscle, countSetsByMuscle } = await import('../../coach/js/lib/muscles.js');

test('DINO-066: bodymap.js <= 80KB, giữ API cũ, sinh <path> cong + silhouette + gradient 4 mức', () => {
  const bytes = fs.statSync(path.join(ROOT, 'coach/js/lib/bodymap.js')).size;
  assert.ok(bytes <= 80 * 1024, `bodymap.js = ${bytes} bytes phải <= 80 KB`);
  assert.ok(ANTERIOR_DATA.length >= 10 && POSTERIOR_DATA.length >= 10);
  assert.ok(ANTERIOR_SILHOUETTE.startsWith('M ') && POSTERIOR_SILHOUETTE.startsWith('M '));

  const d = pointsToSmoothPath('100 100 200 100 200 200 100 200');
  assert.ok(d.startsWith('M ') && d.includes(' Q ') && d.endsWith(' Z'));

  const exById = new Map([['bp', { id: 'bp', name_en: 'Bench Press', primary_muscles: ['chest'] }]]);
  const stats = countSetsByMuscle({
    logs: Array.from({ length: 7 }, () => ({ block_item_id: 'bi1', reps: 8, load_kg: 60, done: true })),
    items: [{ id: 'bi1', exercise_id: 'bp' }],
    exById,
  });

  const frontNeon = bodymapSvgHtml({ side: 'front', byMuscle: stats.byMuscle, skin: 'neon' });
  assert.ok(frontNeon.includes('class="bm-silhouette"'));
  assert.ok(frontNeon.includes('<linearGradient'));
  assert.ok(frontNeon.includes('<path class="muscle-path'));
  assert.ok(!frontNeon.includes('<polygon'));
  assert.ok(frontNeon.includes('m-lvl-2'));

  const backPixel = bodymapSvgHtml({ side: 'back', byMuscle: stats.byMuscle, skin: 'pixel' });
  assert.ok(backPixel.includes('<polygon'));
});

test('DINO-066: suggestExercisesForMuscle gợi ý tối đa 3 bài đúng nhóm cơ', () => {
  const exList = [
    { id: 'e1', name_en: 'Barbell Bench Press', primary_muscles: ['chest'], featured: true },
    { id: 'e2', name_en: 'Incline Dumbbell Press', primary_muscles: ['chest'] },
    { id: 'e3', name_en: 'Cable Fly', primary_muscles: ['chest'] },
    { id: 'e4', name_en: 'Push-up', primary_muscles: ['chest'] },
    { id: 'e5', name_en: 'Back Squat', primary_muscles: ['quadriceps'] },
  ];
  const res = suggestExercisesForMuscle('chest', exList, 3, new Set(['e2']));
  assert.equal(res.length, 3);
  assert.ok(res.every((e) => e.primary_muscles.includes('chest')));
  // e2 đang nằm trong excludeIds nên xếp sau các bài chưa tập
  assert.equal(res[0].id, 'e1');
  assert.ok(!res.slice(0, 2).some((e) => e.id === 'e2'));
});
