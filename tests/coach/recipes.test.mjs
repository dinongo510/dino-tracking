// DINO-023 — công thức & món tự thêm
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RECIPE_CATS, searchRecipes, recipeMacros, scaleIngredients, extraFromRecipe, extraFromFood, extraCustom,
  customError, dayTotals, pctOf, recipeArt, catVi,
} from '../../coach/js/lib/recipes.js';
import { validate } from '../../scripts/recipes_to_sql.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const R = [
  { id: 'a', name_vi: 'Ức gà áp chảo sốt tiêu đen', category: 'ga', is_veg: false, servings: 2, kcal: 260, protein_g: 40, carb_g: 8, fat_g: 7, tags: ['giam-mo'], ingredients: [{ name: 'Ức gà bỏ da', grams: 300 }, { name: 'Tỏi', grams: 10 }] },
  { id: 'b', name_vi: 'Bò xào bông cải', category: 'bo', is_veg: false, servings: 2, kcal: 320, protein_g: 30, carb_g: 12, fat_g: 16, tags: [], ingredients: [{ name: 'Thăn bò', grams: 250 }] },
  { id: 'c', name_vi: 'Đậu hũ sốt cà chua', category: 'chay', is_veg: true, servings: 2, kcal: 220, protein_g: 16, carb_g: 14, fat_g: 11, tags: [], ingredients: [{ name: 'Đậu hũ non', grams: 300 }] },
  { id: 'd', name_vi: 'Phở gà ít béo', category: 'mi_bun_pho', is_veg: false, servings: 1, kcal: 420, protein_g: 32, carb_g: 55, fat_g: 8, tags: ['an-sang'], ingredients: [{ name: 'Bánh phở', grams: 200 }, { name: 'Ức gà', grams: 120 }] },
];

test('searchRecipes: không dấu, theo nguyên liệu, lọc nhóm, món mặn trước món chay', () => {
  assert.equal(searchRecipes(R, { q: 'uc ga' })[0].id, 'a');
  assert.equal(searchRecipes(R, { q: 'pho' })[0].id, 'd');
  assert.ok(searchRecipes(R, { q: 'thăn bò' }).some((r) => r.id === 'b'));
  assert.deepEqual(searchRecipes(R, { cat: 'chay' }).map((r) => r.id), ['c']);
  const all = searchRecipes(R, {});
  assert.equal(all[all.length - 1].id, 'c'); // chay cuối
  assert.equal(searchRecipes(R, { q: 'khong co mon nay' }).length, 0);
  assert.equal(searchRecipes(R, { tag: 'an-sang' })[0].id, 'd');
});

test('recipeMacros + scaleIngredients', () => {
  assert.deepEqual(recipeMacros(R[0], 1.5), { kcal: 390, protein_g: 60, carb_g: 12, fat_g: 10.5 });
  assert.deepEqual(scaleIngredients(R[0], 4).map((i) => i.grams), [600, 20]);
  assert.deepEqual(scaleIngredients(R[0], 1).map((i) => i.grams), [150, 5]);
});

test('extra rows: công thức / thực phẩm / tự nhập — kcal là TỔNG đã nhân số phần', () => {
  const ctx = { clientId: 'u1', date: '2026-12-01', slotId: 's1', qty: 2 };
  const a = extraFromRecipe(R[0], ctx);
  assert.equal(a.source, 'recipe'); assert.equal(a.ref_id, 'a'); assert.equal(a.kcal, 520); assert.equal(a.protein_g, 80);
  const f = extraFromFood({ id: 'f', name_vi: 'Chuối', kcal: 90, protein_g: 1.1, carb_g: 23, fat_g: 0.3 }, { ...ctx, qty: 0.5 });
  assert.equal(f.kcal, 45); assert.equal(f.carb_g, 11.5);
  const c = extraCustom({ name: '  Trà sữa  ', kcal: '350', protein_g: '', carb_g: '60', fat_g: '9' }, { clientId: 'u1', date: '2026-12-01' });
  assert.equal(c.name, 'Trà sữa'); assert.equal(c.kcal, 350); assert.equal(c.protein_g, null); assert.equal(c.slot_id, null);
});

test('customError: bắt tên trống, số âm, calo quá lớn; macro trống vẫn hợp lệ', () => {
  assert.ok(customError({ name: '' }));
  assert.ok(customError({ name: 'x', kcal: '-5' }));
  assert.ok(customError({ name: 'x', kcal: '20000' }));
  assert.ok(customError({ name: 'x', protein_g: 'abc' }));
  assert.equal(customError({ name: 'Bún bò', kcal: '', protein_g: '' }), '');
});

test('dayTotals: cộng phương án Đúng/Gần đúng + món tự thêm; Lệch không tính', () => {
  const slots = [{ id: 's1', options: [{ id: 'o1' }] }, { id: 's2', options: [{ id: 'o2' }] }];
  const optionTotalsFn = (o) => ({ o1: { kcal: 500, proteinG: 40, carbG: 50, fatG: 10 }, o2: { kcal: 600, proteinG: 45, carbG: 60, fatG: 15 } })[o.id];
  const checks = [{ slot_id: 's1', option_id: 'o1', level: 'on' }, { slot_id: 's2', option_id: 'o2', level: 'off' }];
  const extras = [{ kcal: 350, protein_g: 5, carb_g: 60, fat_g: 9 }, { kcal: null, protein_g: null }];
  assert.deepEqual(dayTotals({ checks, slots, extras, optionTotalsFn }), { kcal: 850, protein_g: 45, carb_g: 110, fat_g: 19 });
  assert.equal(pctOf(850, 1700), 50); assert.equal(pctOf(1, 0), null);
});

test('mỗi nhóm có hình & tên Việt; hình tồn tại (nếu thư mục ảnh có mặt)', () => {
  assert.equal(RECIPE_CATS.length, 10);
  for (const c of RECIPE_CATS) {
    assert.ok(catVi(c.key));
    const p = path.join(ROOT, recipeArt(c.key));
    if (fs.existsSync(path.join(ROOT, 'coach/img/art/food'))) assert.ok(fs.existsSync(p), p);
  }
});

test('recipes_to_sql.validate: bắt kcal lệch macro, category lạ, thiếu bước', () => {
  const ok = { name_vi: 'A', category: 'ga', servings: 1, ingredients: [{ name: 'x', grams: 10 }], steps: ['a'], kcal: 100, protein_g: 10, carb_g: 10, fat_g: 2.2 };
  assert.deepEqual(validate(ok), []);
  assert.ok(validate({ ...ok, kcal: 300 }).some((e) => e.includes('lệch')));
  assert.ok(validate({ ...ok, category: 'xx' }).length);
  assert.ok(validate({ ...ok, steps: [] }).length);
});

test('dữ liệu công thức thật (nếu có): 0 lỗi, ≥ 300 món, đủ 10 nhóm', () => {
  const dir = path.join(ROOT, 'docs/dino-coach/recipes');
  if (!fs.existsSync(dir)) return;
  const all = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^﻿/, '')));
  assert.ok(all.length >= 300);
  assert.deepEqual(all.filter((r) => validate(r).length), []);
  assert.equal(new Set(all.map((r) => r.category)).size, 10);
});
