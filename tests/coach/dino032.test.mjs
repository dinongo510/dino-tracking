import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeMealTarget,
  countRemainingMeals,
  detectIntent,
  finalizeAiReply,
  formatCandidatesContext,
  isCarbRichRecipe,
  isWorkoutSafetyBlocked,
  parseActions,
  pickExerciseCandidates,
  pickMealCandidates,
  pickMealCombos,
  sanitizeInternalRefs,
  splitTodaySessions,
  validateActions,
} from '../../supabase/functions/ai-coach/actions.ts';
import { buildClientContext, SYSTEM_INSTRUCTION } from '../../supabase/functions/ai-coach/context.ts';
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

test('DINO-032: pickMealCandidates đúng loại, <= 10% kcal dư, chấm đủ 4 macro, qty bước 0.5, thiếu target -> rỗng', () => {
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

  // Lọc món gà, còn lại cân đối 4 macro (600/45/60/20) -> r2 khớp tổng thể tốt hơn
  const gaCands = pickMealCandidates({ kcal: 600, protein_g: 45, carb_g: 60, fat_g: 20 }, recipes, { category: 'ga' });
  assert.ok(gaCands.length >= 2);
  assert.ok(gaCands.every((c) => c.category === 'ga' && c.id !== 'r5' && c.id !== 'r6'));
  assert.equal(gaCands[0].id, 'r2');
  assert.ok(gaCands.every((c) => c.kcal <= 600 * 1.1));
  assert.ok(gaCands.every((c) => [0.5, 1, 1.5, 2].includes(c.qty)));

  // Khi phần còn lại thiên về đạm & ít carb -> ức gà (r1) đứng đầu
  const gaProt = pickMealCandidates({ kcal: 320, protein_g: 42, carb_g: 10, fat_g: 8 }, recipes, { category: 'ga' });
  assert.equal(gaProt[0].id, 'r1');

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

test('DINO-032 fix (a): remaining 1456/58/198/48 với 3 bữa còn lại -> đa dạng ứng viên, combo có món carb và tổng kcal +-15%', () => {
  // Kiểm tra countRemainingMeals trước & sau 20:00 VN
  // 14:00 VN = 07:00 UTC
  assert.equal(countRemainingMeals({ totalSlots: 4, checkedSlots: 1, now: new Date('2026-12-05T07:00:00Z') }), 3);
  // 20:00 VN = 13:00 UTC -> bữa cuối = 1
  assert.equal(countRemainingMeals({ totalSlots: 4, checkedSlots: 1, now: new Date('2026-12-05T13:00:00Z') }), 1);

  const rem = { kcal: 1456, protein_g: 58, carb_g: 198, fat_g: 48 };
  const mealTarget = computeMealTarget(rem, 3);
  assert.deepEqual(mealTarget, { kcal: 485, protein_g: 19.3, carb_g: 66, fat_g: 16 });

  const library = [
    { id: 'g1', name_vi: 'Ức gà áp chảo tiêu đen', category: 'ga', is_veg: false, kcal: 212, protein_g: 35, carb_g: 3, fat_g: 6, published: true },
    { id: 'g2', name_vi: 'Ức gà hấp gừng sả', category: 'ga', is_veg: false, kcal: 188, protein_g: 37, carb_g: 3, fat_g: 3, published: true },
    { id: 'g3', name_vi: 'Gà kho gừng ít dầu', category: 'ga', is_veg: false, kcal: 244, protein_g: 31, carb_g: 6, fat_g: 10, published: true },
    { id: 'b1', name_vi: 'Bò xào bông cải xanh', category: 'bo', is_veg: false, kcal: 270, protein_g: 36, carb_g: 11, fat_g: 9, published: true },
    { id: 'b2', name_vi: 'Bò áp chảo tiêu đen', category: 'bo', is_veg: false, kcal: 265, protein_g: 33, carb_g: 3, fat_g: 13, published: true },
    { id: 'c1', name_vi: 'Cơm gạo lứt ức gà xé phay', category: 'com', is_veg: false, kcal: 400, protein_g: 40, carb_g: 41, fat_g: 8, published: true },
    { id: 'c2', name_vi: 'Cơm trắng cá basa nướng', category: 'com', is_veg: false, kcal: 370, protein_g: 34, carb_g: 45, fat_g: 6, published: true },
    { id: 'm1', name_vi: 'Phở bò tái ít bánh', category: 'mi_bun_pho', is_veg: false, kcal: 430, protein_g: 26, carb_g: 58, fat_g: 9, published: true },
    { id: 'm2', name_vi: 'Bún gạo lứt thịt nạc', category: 'mi_bun_pho', is_veg: false, kcal: 410, protein_g: 22, carb_g: 60, fat_g: 8, published: true },
    { id: 'bm1', name_vi: 'Bánh mì trứng ốp la rau xanh', category: 'banhmi', is_veg: false, kcal: 360, protein_g: 16, carb_g: 48, fat_g: 11, published: true },
    { id: 'n1', name_vi: 'Nui xào thịt bằm cà chua', category: 'nui', is_veg: false, kcal: 420, protein_g: 20, carb_g: 56, fat_g: 12, published: true },
  ];

  const cands = pickMealCandidates(rem, library, { remainingMeals: 3, limit: 8 });
  assert.equal(cands.length, 8);

  const carbCount = cands.filter(isCarbRichRecipe).length;
  assert.ok(carbCount >= 2, `Phải có >= 2 món giàu carb, thực tế: ${carbCount}`);

  // Tối đa 2 món cùng category
  const byCat = new Map();
  for (const c of cands) byCat.set(c.category, (byCat.get(c.category) || 0) + 1);
  assert.ok([...byCat.values()].every((n) => n <= 2), 'Không vượt quá 2 món cùng category');

  // Không toàn món đạm
  assert.ok(cands.some((c) => ['com', 'mi_bun_pho', 'banhmi', 'nui'].includes(c.category)));

  const combos = pickMealCombos(mealTarget, cands);
  assert.ok(combos.length >= 1);
  const best = combos[0];
  assert.ok(best.items.some((it) => isCarbRichRecipe({ category: it.category, per_kcal: it.kcal / it.qty, per_carb_g: it.carb_g / it.qty })));
  assert.ok(
    best.total.kcal >= mealTarget.kcal * 0.85 && best.total.kcal <= mealTarget.kcal * 1.15,
    `Tổng kcal combo (${best.total.kcal}) phải nằm trong +-15% mục tiêu bữa (${mealTarget.kcal})`,
  );

  // Kiểm tra context chứa cả còn lại cả ngày, mục tiêu bữa này và gợi ý chính
  const mealsByRef = Object.fromEntries(cands.map((c, idx) => [`M${idx + 1}`, c]));
  const ctx = formatCandidatesContext({
    intent: 'meal',
    remaining: rem,
    mealTarget,
    remainingMeals: 3,
    hasApprovedTarget: true,
    mealCandidates: cands,
    mealsByRef,
    bestCombo: best,
  });
  assert.ok(ctx.includes('1456 kcal'));
  assert.ok(ctx.includes('485 kcal'));
  assert.ok(ctx.includes('Gợi ý chính'));
});

test('DINO-032 fix (b): lọc món gà vẫn có combo gà + món carb khi thiếu nhiều carb và ghi rõ ngoài nhóm', () => {
  const rem = { kcal: 1456, protein_g: 58, carb_g: 198, fat_g: 48 };
  const mealTarget = computeMealTarget(rem, 3);
  const recipes = [
    { id: 'ga1', name_vi: 'Ức gà áp chảo', category: 'ga', is_veg: false, kcal: 212, protein_g: 35, carb_g: 3, fat_g: 6, published: true },
    { id: 'ga2', name_vi: 'Ức gà hấp gừng sả', category: 'ga', is_veg: false, kcal: 188, protein_g: 37, carb_g: 3, fat_g: 3, published: true },
    { id: 'com1', name_vi: 'Cơm gạo lứt hấp', category: 'com', is_veg: true, kcal: 220, protein_g: 5, carb_g: 46, fat_g: 2, published: true },
    { id: 'bun1', name_vi: 'Bún gạo lứt', category: 'mi_bun_pho', is_veg: true, kcal: 240, protein_g: 5, carb_g: 52, fat_g: 1, published: true },
  ];

  const gaWithCarb = pickMealCandidates(rem, recipes, { category: 'ga', remainingMeals: 3, limit: 8 });
  assert.ok(gaWithCarb.some((c) => c.category === 'ga'));
  const companion = gaWithCarb.find((c) => c.crossCategory);
  assert.ok(companion, 'Cho phép 1 món carb ngoài nhóm gà khi nhóm gà toàn món ít carb');
  assert.match(String(companion.note || ''), /ngoài nhóm ga/);

  const combos = pickMealCombos(mealTarget, gaWithCarb);
  const best = combos[0];
  assert.ok(best.items.some((it) => it.category === 'ga'), 'Combo vẫn có món gà khách yêu cầu');
  assert.ok(best.items.some((it) => it.crossCategory), 'Combo ghép thêm món carb đi kèm');

  const mealsByRef = Object.fromEntries(gaWithCarb.map((c, idx) => [`M${idx + 1}`, c]));
  const ctx = formatCandidatesContext({
    intent: 'meal',
    remaining: rem,
    mealTarget,
    remainingMeals: 3,
    hasApprovedTarget: true,
    mealCandidates: gaWithCarb,
    mealsByRef,
    bestCombo: best,
  });
  assert.ok(ctx.includes('ngoài nhóm ga'));
});

test('DINO-032 fix (c): sanitizeInternalRefs & finalizeAiReply xóa/thay mọi mã M1-M8, E3 còn sót', () => {
  const mealsByRef = {
    M1: { id: 'r1', name: 'Ức gà áp chảo', category: 'ga', is_veg: false, qty: 1, kcal: 212, protein_g: 35, carb_g: 3, fat_g: 6, per_kcal: 212, per_protein_g: 35, per_carb_g: 3, per_fat_g: 6, score: 80 },
    M2: { id: 'r2', name: 'Cơm gạo lứt', category: 'com', is_veg: true, qty: 1, kcal: 220, protein_g: 5, carb_g: 46, fat_g: 2, per_kcal: 220, per_protein_g: 5, per_carb_g: 46, per_fat_g: 2, score: 85 },
  };
  const exercisesByRef = {
    E3: { id: 'ex3', name_en: 'Cat-Cow', category: 'mobility' },
  };

  assert.match(SYSTEM_INSTRUCTION, /TUYỆT ĐỐI không viết mã M1\/E1/);

  const cleanedMeal = sanitizeInternalRefs('Các món M1‑M8 đều nhiều đạm, bạn thử M1 và Cơm gạo lứt (M2) nhé.', { mealsByRef });
  assert.equal(/\bM\d+\b/.test(cleanedMeal), false);
  assert.ok(cleanedMeal.includes('Ức gà áp chảo'));
  assert.ok(cleanedMeal.includes('Cơm gạo lứt'));
  assert.equal(cleanedMeal.includes('Cơm gạo lứt (Cơm gạo lứt)'), false);

  const cleanedEx = finalizeAiReply('Bạn tập E3 3 hiệp nhé, tham khảo danh sách E1–E40.', { exercisesByRef });
  assert.equal(/\bE\d+\b/.test(cleanedEx), false);
  assert.ok(cleanedEx.includes('Cat-Cow'));
});

test('DINO-032 fix (d): parq_flag trả lời an toàn nhẹ nhàng và không chứa "dừng tập ngay"', () => {
  const safety = isWorkoutSafetyBlocked({ intake: { parq_flag: true }, userMessage: 'Hôm nay mệt, tập gì?' });
  assert.deepEqual(safety, { blocked: true, reason: 'parq_flag' });

  const ctx = formatCandidatesContext({
    intent: 'workout',
    safetyBlocked: safety,
  });
  assert.equal(ctx.includes('dừng tập ngay'), false, 'Ngữ cảnh parq_flag không được mớm cụm "dừng tập ngay"');
  assert.ok(ctx.includes('xác nhận trước'));

  // Kể cả nếu model lỡ sinh câu "dừng tập ngay", finalizeAiReply chặn và thay bằng mẫu chuẩn
  const reply = finalizeAiReply('Bạn nên dừng tập ngay và liên hệ Coach.', { safetyBlocked: safety });
  assert.equal(reply.includes('dừng tập ngay'), false);
  assert.ok(reply.includes('Coach Dino cần xác nhận trước'));

  // Còn user_symptom thật vẫn giữ cảnh báo dừng tập
  const sympSafety = isWorkoutSafetyBlocked({ intake: {}, userMessage: 'Mình bị chóng mặt khó thở' });
  assert.equal(sympSafety.reason, 'user_symptom');
  const sympCtx = formatCandidatesContext({ intent: 'workout', safetyBlocked: sympSafety });
  assert.ok(sympCtx.includes('dừng tập ngay'));
});

test('DINO-032 fix (e): "mệt" / DOMS / thiếu ngủ không bị chặn -> intent workout với bài mobility/conditioning nhẹ', () => {
  for (const msg of ['Hôm nay mệt, tập gì?', 'Đau nhức cơ bắp sau buổi hôm qua, tập gì nhẹ?', 'Thiếu ngủ quá, hôm nay tập gì?']) {
    const intent = detectIntent(msg);
    assert.equal(intent.intent, 'workout', `Expected workout for: ${msg}`);
    assert.equal(intent.tired, true, `Expected tired=true for: ${msg}`);
    assert.equal(intent.safetyReport, false, `DOMS/mệt/thiếu ngủ không phải triệu chứng chặn: ${msg}`);
    assert.equal(isWorkoutSafetyBlocked({ intake: { parq_flag: false }, userMessage: msg }).blocked, false);
  }

  const exPool = [
    { id: 's1', name_en: 'Barbell Deadlift', category: 'strength', primary_muscles: ['hamstrings'] },
    { id: 'c1', name_en: 'Zone 2 Bike', category: 'conditioning', primary_muscles: ['quadriceps'] },
    { id: 'm1', name_en: 'Cat-Cow', category: 'mobility', primary_muscles: ['spine'] },
  ];
  const picked = pickExerciseCandidates(exPool, { safetyBlocked: false, tired: true });
  assert.equal(picked[0].id, 'm1');
  assert.equal(picked[1].id, 'c1');
});

test('DINO-032 fix (f): buổi adhoc self hôm nay không chặn gợi ý buổi tập', () => {
  const todaySessions = [
    { id: 'adh1', title: 'Tự đi bộ buổi sáng', session_type: 'run', scheduled_on: '2026-12-05', adhoc: true, items: [] },
  ];
  const { coachSession, adhocSessions } = splitTodaySessions(todaySessions);
  assert.equal(coachSession, null, 'adhoc=true không tính là buổi coach xếp');
  assert.equal(adhocSessions.length, 1);

  const clientCtx = buildClientContext({ today: '2026-12-05', todaySessions });
  assert.ok(clientCtx.includes('(tự tạo)'));

  const exList = [{ id: 'ex1', name_en: 'Cat-Cow', category: 'mobility', primary_muscles: ['spine'] }];
  const candCtx = formatCandidatesContext({
    intent: 'workout',
    todayCoachSession: coachSession,
    todayAdhocSessions: adhocSessions.map((s) => ({ title: s.title, items: [] })),
    exercisesByRef: { E1: exList[0] },
    safetyBlocked: { blocked: false, reason: null },
  });
  assert.ok(candCtx.includes('Buổi khách tự tạo hôm nay'));
  assert.ok(candCtx.includes('KHÔNG chặn gợi ý'));
  assert.ok(candCtx.includes('E1: Cat-Cow'));

  const acts = validateActions(
    [{ t: 'session', title: 'Phục hồi nhẹ', items: [{ ref: 'E1', sets: 2, reps: '30s' }] }],
    { exercisesByRef: { E1: exList[0] }, allowSession: !coachSession },
  );
  assert.equal(acts.length, 1);
});

test('DINO-032 fix2: reps/sets kiểu AI hay viết, dựng buổi dự phòng, làm sạch markdown', async () => {
  const m = await import('../../supabase/functions/ai-coach/actions.ts');
  assert.equal(m.parseRepsSpec('8-12 reps').reps, '8-12');
  assert.equal(m.parseRepsSpec('30-45s').duration_sec, 45);
  assert.equal(m.parseRepsSpec('45 giây').duration_sec, 45);
  assert.equal(m.parseRepsSpec('1 phút').duration_sec, 60);
  assert.equal(m.parseRepsSpec('10 lần').reps, '10');
  assert.equal(m.parseRepsSpec('500'), null);
  assert.equal(m.parseSetsSpec('1-2'), 2);
  assert.equal(m.parseSetsSpec('9'), null);
  const exs = {
    E1: { id: 'a', name_en: "World's Greatest Stretch", category: 'mobility' },
    E2: { id: 'b', name_en: '90/90 Hip Switch', category: 'mobility' },
    E3: { id: 'c', name_en: 'Band Pull Apart', category: 'corrective' },
    E4: { id: 'd', name_en: 'Goblet Squat', category: 'strength' },
  };
  const fb = m.fallbackSessionAction(exs, "Gợi ý: Band Pull Apart, World's Greatest Stretch và 90/90 Hip Switch", { tired: true });
  assert.deepEqual(fb.items.map((i) => i.exercise_id), ['c', 'a', 'b']);
  assert.equal(fb.title, 'Buổi nhẹ phục hồi');
  const v = m.validateActions([{ t: 'session', title: 'x', items: [{ name: 'Goblet Squat', sets: '2-3', reps: '8-12 reps' }] }], { exercisesByRef: exs });
  assert.equal(v[0].items[0].exercise_id, 'd');
  assert.equal(v[0].items[0].sets, 3);
  assert.equal(m.tidyReplyText('Gợi ý **mobility**, P 14.5 g'), 'Gợi ý mobility, P 14,5 g');
});
