import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  detectIntent,
  formatCandidatesContext,
  isWorkoutSafetyBlocked,
  parseActions,
  pickExerciseCandidates,
  pickMealCandidates,
  validateActions,
} from '../../supabase/functions/ai-coach/actions.ts';
import { SYSTEM_INSTRUCTION } from '../../supabase/functions/ai-coach/context.ts';
import {
  findLoggedAction,
  parseRepsSpec,
  pickDefaultMealSlot,
} from '../../coach/js/lib/aiCoach.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

test('DINO-032: migration 0026, sw dcoach-v56, SYSTEM_INSTRUCTION cập nhật', () => {
  const mig = fs.readFileSync(path.join(ROOT, 'supabase/migrations/0026_ai_actions.sql'), 'utf8');
  assert.ok(mig.includes('add column if not exists actions jsonb'));
  assert.ok(mig.includes('allow_meal_actions'));
  assert.ok(mig.includes('allow_session_actions'));
  assert.ok(mig.includes('create table if not exists public.ai_action_log'));
  assert.ok(mig.includes('private.can_access(client_id)'));

  const sw = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  const mVer = sw.match(/const VERSION = 'dcoach-v(\d+)'/);
  assert.ok(mVer && Number(mVer[1]) >= 56, 'sw.js must be >= dcoach-v56');
  assert.ok(sw.includes('/coach/js/views/shared/aiActions.js'));

  assert.match(SYSTEM_INSTRUCTION, /<actions>/);
  assert.match(SYSTEM_INSTRUCTION, /Coach Dino/);
});

test('DINO-032: detectIntent nhận diện tiếng Việt có dấu & không dấu', () => {
  assert.deepEqual(detectIntent('an gi cho du dam?'), {
    intent: 'meal',
    mealFilter: { category: null, veg: false },
    tired: false,
    safetyReport: false,
  });

  assert.deepEqual(detectIntent('Gợi ý giúp mình một món bò nhé'), {
    intent: 'meal',
    mealFilter: { category: 'bo', veg: false },
    tired: false,
    safetyReport: false,
  });

  assert.deepEqual(detectIntent('mon bo'), {
    intent: 'meal',
    mealFilter: { category: 'bo', veg: false },
    tired: false,
    safetyReport: false,
  });

  assert.deepEqual(detectIntent('nui chay'), {
    intent: 'meal',
    mealFilter: { category: 'nui', veg: true },
    tired: false,
    safetyReport: false,
  });

  assert.deepEqual(detectIntent('met qua tap gi bay gio'), {
    intent: 'workout',
    mealFilter: { category: null, veg: false },
    tired: true,
    safetyReport: false,
  });

  assert.equal(detectIntent('Hôm nay mình còn thiếu bao nhiêu protein?').intent, 'meal');
  assert.equal(detectIntent('Món chay đủ đạm').mealFilter.veg, true);
  assert.equal(detectIntent('Hôm nay mình đau gối, tập gì?').safetyReport, true);
  assert.equal(detectIntent('Tuần này mình tập thế nào?').intent, 'chat');
  assert.equal(detectIntent('Ăn đậu hũ bắt đầu buổi sáng').safetyReport, false);
});

test('DINO-032: pickMealCandidates đúng loại, <= 10% kcal dư, ưu tiên protein, qty bước 0.5, thiếu target -> rỗng', () => {
  const recipes = [
    { id: 'r1', name_vi: 'Ức gà áp chảo', category: 'ga', is_veg: false, kcal: 300, protein_g: 42, carb_g: 10, fat_g: 8, published: true },
    { id: 'r2', name_vi: 'Cơm gà chiên mắm', category: 'ga', is_veg: false, kcal: 540, protein_g: 15, carb_g: 70, fat_g: 20, published: true },
    { id: 'r3', name_vi: 'Thịt bò xào hành tây', category: 'bo', is_veg: false, kcal: 350, protein_g: 32, carb_g: 12, fat_g: 18, published: true },
    { id: 'r4', name_vi: 'Nui chay đậu hũ nấm', category: 'nui', is_veg: true, kcal: 320, protein_g: 22, carb_g: 44, fat_g: 6, published: true },
    { id: 'r5', name_vi: 'Món gà siêu calo', category: 'ga', is_veg: false, kcal: 1400, protein_g: 80, carb_g: 100, fat_g: 50, published: true },
    { id: 'r6', name_vi: 'Gà chưa đăng', category: 'ga', is_veg: false, kcal: 280, protein_g: 40, carb_g: 5, fat_g: 5, published: false },
  ];

  // Chưa có mục tiêu đã duyệt -> rỗng
  assert.deepEqual(pickMealCandidates(null, recipes), []);
  assert.deepEqual(pickMealCandidates({ kcal: null }, recipes), []);
  assert.deepEqual(pickMealCandidates({ kcal: 0, protein_g: 30 }, recipes), []);

  // Lọc món gà, còn lại 600 kcal, thiếu 45g P
  const gaCands = pickMealCandidates({ kcal: 600, protein_g: 45, carb_g: 60, fat_g: 20 }, recipes, { category: 'ga' });
  assert.ok(gaCands.length >= 2);
  assert.ok(gaCands.every((c) => c.category === 'ga' && c.id !== 'r5' && c.id !== 'r6'));
  assert.equal(gaCands[0].id, 'r1', 'Ưu tiên ức gà giàu đạm hơn món nhiều carb/ít đạm');
  assert.ok(gaCands.every((c) => c.kcal <= 600 * 1.1));
  assert.ok(gaCands.every((c) => [0.5, 1, 1.5, 2].includes(c.qty)));

  // Lọc nui chay
  const nuiChay = pickMealCandidates({ kcal: 500, protein_g: 30 }, recipes, { category: 'nui', veg: true });
  assert.deepEqual(nuiChay.map((c) => c.id), ['r4']);
});

test('DINO-032: parseActions & validateActions loại mọi action lỗi, quá giới hạn và gắn lại số liệu DB', () => {
  const broken = parseActions('Bạn thử món này nhé!\n<actions>{bad json...</actions>');
  assert.equal(broken.text, 'Bạn thử món này nhé!');
  assert.deepEqual(broken.rawActions, []);

  const unclosed = parseActions('Gợi ý cho bạn:\n<actions>[{"t":"meal"');
  assert.equal(unclosed.text, 'Gợi ý cho bạn:');
  assert.deepEqual(unclosed.rawActions, []);

  const mealsByRef = {
    M1: { id: 'rec1', name: 'Ức gà DB', category: 'ga', is_veg: false, qty: 1, kcal: 300, protein_g: 40, carb_g: 10, fat_g: 8, per_kcal: 300, per_protein_g: 40, per_carb_g: 10, per_fat_g: 8, score: 90 },
    M2: { id: 'rec2', name: 'Bò xào DB', category: 'bo', is_veg: false, qty: 1, kcal: 360, protein_g: 32, carb_g: 12, fat_g: 18, per_kcal: 360, per_protein_g: 32, per_carb_g: 12, per_fat_g: 18, score: 85 },
    M3: { id: 'rec3', name: 'Cá hồi DB', category: 'ca_haisan', is_veg: false, qty: 1, kcal: 400, protein_g: 35, carb_g: 10, fat_g: 22, per_kcal: 400, per_protein_g: 35, per_carb_g: 10, per_fat_g: 22, score: 80 },
    M4: { id: 'rec4', name: 'Trứng luộc DB', category: 'trung', is_veg: false, qty: 1, kcal: 150, protein_g: 13, carb_g: 1, fat_g: 10, per_kcal: 150, per_protein_g: 13, per_carb_g: 1, per_fat_g: 10, score: 75 },
  };
  const exercisesByRef = Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [
      `E${i + 1}`,
      { id: `ex${i + 1}`, name_en: `Real Exercise ${i + 1}`, name_vi: `Bài ${i + 1}`, category: 'strength' },
    ]),
  );

  const rawActions = [
    { t: 'meal', ref: 'M99', qty: 1 }, // ref lạ -> loại
    { t: 'meal', ref: 'M1', qty: 0.7 }, // qty lạ -> loại
    { t: 'meal', ref: 'M1', qty: 1.5, name: 'Tên AI bịa', kcal: 9999 }, // hợp lệ -> lấy lại số DB
    { t: 'meal', ref: 'M2', qty: 1 },
    { t: 'meal', ref: 'M3', qty: 0.5 },
    { t: 'meal', ref: 'M4', qty: 1 }, // món thứ 4 -> loại (tối đa 3 món)
    {
      t: 'session',
      title: 'Buổi sức mạnh thêm',
      items: [
        { ref: 'E99', sets: 3, reps: '10' }, // ref lạ -> loại
        { ref: 'E1', sets: 0, reps: '10' }, // sets < 1 -> loại
        { ref: 'E1', sets: 7, reps: '10' }, // sets > 6 -> loại
        { ref: 'E1', sets: 3, reps: '50' }, // reps > 30 -> loại
        { ref: 'E1', sets: 3, reps: '10s' }, // < 30s -> loại
        { ref: 'E1', sets: 3, reps: '200s' }, // > 120s -> loại
        { ref: 'E1', sets: 3, reps: '8-12', name: 'Tên giả' },
        { ref: 'E2', sets: 3, reps: '45s' },
        { ref: 'E3', sets: 3, reps: '10' },
        { ref: 'E4', sets: 3, reps: '10' },
        { ref: 'E5', sets: 3, reps: '10' },
        { ref: 'E6', sets: 3, reps: '10' },
        { ref: 'E7', sets: 3, reps: '10' },
        { ref: 'E8', sets: 3, reps: '10' },
        { ref: 'E9', sets: 3, reps: '10' }, // bài thứ 9 -> loại (tối đa 8 bài)
      ],
    },
  ];

  const valid = validateActions(rawActions, { mealsByRef, exercisesByRef, allowMeal: true, allowSession: true });
  const mealActs = valid.filter((a) => a.t === 'meal');
  const sessActs = valid.filter((a) => a.t === 'session');

  assert.equal(mealActs.length, 3);
  assert.equal(mealActs[0].recipe_id, 'rec1');
  assert.equal(mealActs[0].name, 'Ức gà DB');
  assert.equal(mealActs[0].kcal, 450, 'kcal tính lại = 300 * 1.5');
  assert.equal(mealActs[0].protein_g, 60);

  assert.equal(sessActs.length, 1);
  assert.equal(sessActs[0].items.length, 8);
  assert.equal(sessActs[0].items[0].name, 'Real Exercise 1');
  assert.equal(sessActs[0].items[1].duration_sec, 45);
});

test('DINO-032: luật an toàn (parq_flag / return_cleared=false / báo đau) chặn action session', () => {
  const exList = [
    { id: 'ex1', name_en: 'Cat-Cow', category: 'mobility', primary_muscles: ['lower back'] },
    { id: 'ex2', name_en: 'Barbell Squat', category: 'strength', primary_muscles: ['quadriceps'] },
  ];

  assert.equal(isWorkoutSafetyBlocked({ intake: { parq_flag: true }, userMessage: 'hôm nay tập gì' }).blocked, true);
  assert.equal(isWorkoutSafetyBlocked({ intake: { return_cleared: false }, userMessage: 'tập gì' }).blocked, true);
  assert.equal(isWorkoutSafetyBlocked({ intake: { return_cleared: null }, userMessage: 'tập gì' }).blocked, false);
  assert.equal(isWorkoutSafetyBlocked({ intake: {}, userMessage: 'Hôm nay mình bị đau gối quá' }).blocked, true);
  assert.equal(isWorkoutSafetyBlocked({ intake: {}, userMessage: 'Chóng mặt quá tập gì không?' }).blocked, true);

  assert.deepEqual(pickExerciseCandidates(exList, { safetyBlocked: true }), []);

  // Readiness thấp / mệt -> mobility lên trước strength; ưu tiên cơ ít tập gần đây
  const pickedLow = pickExerciseCandidates(exList, {
    safetyBlocked: false,
    tired: true,
    recentMuscles: ['quadriceps'],
  });
  assert.equal(pickedLow[0].id, 'ex1');

  // validateActions khi allowSession = false phải loại action session
  const blockedActions = validateActions(
    [{ t: 'session', title: 'Should Drop', items: [{ ref: 'E1', sets: 3, reps: '10' }] }],
    { exercisesByRef: { E1: exList[0] }, allowSession: false },
  );
  assert.deepEqual(blockedActions, []);

  // injuries cắt <= 150 ký tự
  const longInj = 'A'.repeat(220);
  const ctx = formatCandidatesContext({
    intent: 'workout',
    injuries: longInj,
    safetyBlocked: { blocked: true, reason: 'parq_flag' },
  });
  assert.equal(ctx.includes('A'.repeat(151)), false);
  assert.ok(ctx.includes('CẢNH BÁO AN TOÀN'));
});

test('DINO-032: client helpers pickDefaultMealSlot, parseRepsSpec, findLoggedAction', () => {
  const slots = [
    { id: 's1', name: 'Bữa sáng', order_no: 1 },
    { id: 's2', name: 'Bữa trưa', order_no: 2 },
    { id: 's3', name: 'Bữa tối', order_no: 3 },
  ];
  // 08:00 VN = 01:00 UTC -> Bữa sáng
  assert.equal(pickDefaultMealSlot(slots, new Date('2026-12-05T01:00:00Z')), 's1');
  // 12:00 VN = 05:00 UTC -> Bữa trưa
  assert.equal(pickDefaultMealSlot(slots, new Date('2026-12-05T05:00:00Z')), 's2');
  // 19:00 VN = 12:00 UTC -> Bữa tối
  assert.equal(pickDefaultMealSlot(slots, new Date('2026-12-05T12:00:00Z')), 's3');

  assert.deepEqual(parseRepsSpec('8-12'), { reps_min: 8, reps_max: 12, duration_sec: null });
  assert.deepEqual(parseRepsSpec('45s'), { reps_min: null, reps_max: null, duration_sec: 45 });

  const hit = findLoggedAction(
    { t: 'meal', recipe_id: 'r1' },
    0,
    { id: 'msg1', created_at: '2026-12-05T05:00:00Z' },
    [{ kind: 'meal', ref_id: 'extra1', payload: { message_id: 'msg1', action_index: 0, recipe_id: 'r1', qty: 1.5 } }],
  );
  assert.equal(hit?.ref_id, 'extra1');
});
