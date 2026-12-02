import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fmtKgVi, stepForEquipment, roundToStep, formatLastSession, computeProgression,
} from '../../coach/js/lib/progression.js';

test('stepForEquipment chooses equipment-specific increments and <10kg rule', () => {
  assert.equal(stepForEquipment(['barbell'], 60), 2.5);
  assert.equal(stepForEquipment(['dumbbell'], 16), 2);
  assert.equal(stepForEquipment(['kettlebell'], 20), 2);
  assert.equal(stepForEquipment(['machine'], 50), 5);
  assert.equal(stepForEquipment(['dumbbell'], 8), 1);
  assert.equal(stepForEquipment([], 20), 2.5);
});

test('computeProgression handles all double-progression rules', () => {
  const item = { reps_min: 6, reps_max: 8, load_kg: null };
  const bb = { equipment: ['barbell'] };

  // 1. No history -> none
  const none = computeProgression({ item, exercise: bb, historySessions: [] });
  assert.equal(none.kind, 'none');

  // 2. Coach prescribed load_kg -> prescribed, never override
  const prescribed = computeProgression({
    item: { ...item, load_kg: 60 },
    exercise: bb,
    historySessions: [{ sets: [{ reps: 8, load_kg: 60, rpe: 7, done: true }] }],
  });
  assert.equal(prescribed.kind, 'prescribed');
  assert.equal(prescribed.chipText, 'Coach kê: 60 kg');
  assert.match(prescribed.historySummary, /^Lần trước: 60 × 8$/);

  // 3. Hit reps_max on all sets, rpe < 9.5 -> increase by +2.5kg
  const inc = computeProgression({
    item,
    exercise: bb,
    historySessions: [{
      sets: [
        { reps: 8, load_kg: 60, rpe: 8, done: true },
        { reps: 8, load_kg: 60, rpe: 8.5, done: true },
        { reps: 8, load_kg: 60, rpe: 9, done: true },
      ],
    }],
  });
  assert.equal(inc.kind, 'weight');
  assert.equal(inc.action, 'increase');
  assert.equal(inc.suggestedKg, 62.5);
  assert.equal(inc.chipText, 'Gợi ý: 62,5 kg × 6');
  assert.equal(inc.historySummary, 'Lần trước: 60 × 8, 8, 8');

  // 4. Hit reps_max but rpe >= 9.5 -> hold
  const highRpe = computeProgression({
    item,
    exercise: bb,
    historySessions: [{
      sets: [
        { reps: 8, load_kg: 60, rpe: 8, done: true },
        { reps: 8, load_kg: 60, rpe: 9.5, done: true },
      ],
    }],
  });
  assert.equal(highRpe.action, 'hold');
  assert.equal(highRpe.suggestedKg, 60);

  // 5. Missed reps_min once -> hold
  const missOnce = computeProgression({
    item,
    exercise: bb,
    historySessions: [
      { sets: [{ reps: 5, load_kg: 60, rpe: 8, done: true }, { reps: 6, load_kg: 60, rpe: 8, done: true }] },
      { sets: [{ reps: 7, load_kg: 60, rpe: 8, done: true }] },
    ],
  });
  assert.equal(missOnce.action, 'hold');
  assert.equal(missOnce.suggestedKg, 60);

  // 6. Missed reps_min twice consecutively -> deload -5% rounded to equipment step
  const missTwice = computeProgression({
    item,
    exercise: bb,
    historySessions: [
      { sets: [{ reps: 5, load_kg: 80, rpe: 9, done: true }] },
      { sets: [{ reps: 4, load_kg: 80, rpe: 9, done: true }] },
    ],
  });
  assert.equal(missTwice.action, 'deload');
  assert.equal(missTwice.suggestedKg, roundToStep(80 * 0.95, 2.5));
  assert.equal(missTwice.suggestedKg, 75);

  // 7. Dumbbell step (+2 kg) & <10 kg step (+1 kg)
  const dbInc = computeProgression({
    item,
    exercise: { equipment: ['dumbbell'] },
    historySessions: [{ sets: [{ reps: 8, load_kg: 16, rpe: 8, done: true }] }],
  });
  assert.equal(dbInc.suggestedKg, 18);

  const lightInc = computeProgression({
    item,
    exercise: { equipment: ['dumbbell'] },
    historySessions: [{ sets: [{ reps: 8, load_kg: 7.5, rpe: 8, done: true }] }],
  });
  assert.equal(lightInc.suggestedKg, 8.5);
  assert.equal(fmtKgVi(lightInc.suggestedKg), '8,5');

  // 8. Bodyweight progression -> +1 rep capped at reps_max
  const bw = computeProgression({
    item: { reps_min: 8, reps_max: 12 },
    exercise: { equipment: ['body only'] },
    historySessions: [{ sets: [{ reps: 10, load_kg: null, done: true }, { reps: 9, load_kg: null, done: true }] }],
  });
  assert.equal(bw.kind, 'bodyweight');
  assert.equal(bw.suggestedReps, 10);
  assert.equal(bw.chipText, 'Gợi ý: 10 rep');
  assert.equal(formatLastSession([{ reps: 10 }, { reps: 9 }], true), 'Lần trước: 10, 9 rep');
});
