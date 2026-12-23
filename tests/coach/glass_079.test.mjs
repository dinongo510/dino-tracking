// DINO-079 — Màn tập kính
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { nudge, cascadeIdx, nextItem } from '../../coach/js/views/client/logGlass.js';
import { glassNum, artOf, isBodyweight } from '../../coach/js/lib/glass.js';
const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

test('Lăn: kg nhảy 0,5 và giữ số lẻ; lần nhảy 1, không dưới 1; tạ không âm', () => {
  assert.equal(nudge('43.25', 0.5, 'kg'), 43.75); assert.equal(nudge('', 0.5, 'kg'), 0.5); assert.equal(nudge('0', -0.5, 'kg'), 0);
  assert.equal(nudge('12', 1, 'reps'), 13); assert.equal(nudge('1', -1, 'reps'), 1);
});
test('Đổi tạ hiệp này thì hiệp sau cùng số cũ đi theo, không đụng hiệp đã xong hay khác số', () => {
  const r = (kg, done = false) => ({ kg, done });
  assert.deepEqual(cascadeIdx([r('80'), r('80'), r('90'), r('80')], 0, 'kg', '85'), [0, 1]);
  assert.deepEqual(cascadeIdx([r('80'), r('80', true), r('80')], 0, 'kg', '85'), [0]);
  assert.deepEqual(cascadeIdx([r('80')], 0, 'kg', '80'), []);
});
test('Bài kế tiếp: tập hết bài rồi qua bài sau; superset thì xoay vòng; hết thì null', () => {
  const L = (id, done, left, group = null) => ({ id, done, left, group });
  assert.equal(nextItem([L('a', 1, 2), L('b', 0, 3)], 'a'), 'a');
  assert.equal(nextItem([L('a', 3, 0), L('b', 0, 3)], 'a'), 'b');
  assert.equal(nextItem([L('a', 1, 2), L('b', 3, 0)], 'b'), 'a');
  assert.equal(nextItem([L('a', 1, 2, 'g'), L('b', 0, 3, 'g'), L('c', 0, 3)], 'a'), 'b');
  assert.equal(nextItem([L('a', 1, 2, 'g'), L('b', 1, 2, 'g'), L('c', 0, 3)], 'b'), 'a');
  assert.equal(nextItem([L('a', 3, 0, 'g'), L('b', 3, 0, 'g'), L('c', 0, 3)], 'b'), 'c');
  assert.equal(nextItem([L('a', 3, 0)], 'a'), null);
});
test('Số kính đọc được bằng trình đọc màn hình, dấu phẩy kiểu Việt', () => {
  const h = glassNum(82.5); assert.match(h, /aria-label="82,5"/); assert.equal((h.match(/<img/g) || []).length, 4); assert.match(h, /dc\.webp/);
});
test('Hình dụng cụ theo bài, hình nào cũng có tệp và nằm trong SHELL', () => {
  const ex = (name_en, ...equipment) => ({ name_en, equipment });
  assert.equal(artOf(ex('Bench Press', 'barbell')), 'barbell'); assert.equal(artOf(ex('Goblet Squat', 'dumbbell')), 'kettlebell');
  assert.equal(artOf(ex('Leg Press', 'machine')), 'plates'); assert.equal(artOf(ex('Leg Curl', 'machine')), 'stack');
  assert.equal(artOf(ex('Lat Pulldown', 'cable')), 'cable'); assert.equal(artOf(ex('Pull-up')), 'rings');
  assert.ok(isBodyweight(ex('Pull-up'))); assert.ok(!isBodyweight(ex('Row', 'cable')));
  const sw = read('coach/sw.js');
  for (const f of readdirSync(new URL('../../coach/img/glass/', import.meta.url)).filter((x) => x.endsWith('.webp'))) assert.ok(sw.includes(`'/coach/img/glass/${f}'`), f);
  for (const f of ['/coach/js/lib/glass.js', '/coach/js/views/client/logGlass.js', '/coach/fonts/saira-latin.woff2']) assert.ok(sw.includes(`'${f}'`), f);
});

test('DINO-080: hình cũ đổi sang vật thể kính, không trỏ vào tệp thiếu; Cổ điển giữ nguyên', async () => {
  const { glassPath, ACH_GLASS } = await import('../../coach/js/lib/glassArt.js');
  assert.equal(glassPath('/coach/img/art/ach/prs-5.light.webp'), '/coach/img/glass/ach/prs-5.webp');
  assert.equal(glassPath('/coach/img/art/tool/pace.webp'), '/coach/img/glass/stopwatch.webp');
  assert.equal(glassPath('/coach/img/art/food/ga.webp'), '/coach/img/art/food/ga.webp');
  const files = new Set(readdirSync(new URL('../../coach/img/glass/ach/', import.meta.url)).map((f) => f.replace('.webp', '')));
  for (const k of ACH_GLASS) assert.ok(files.has(k), k);
  for (const k of files) assert.ok(ACH_GLASS.has(k), `thiếu trong danh sách: ${k}`);
});
test('DINO-080: đủ bộ tiếng kính, Cổ điển dùng tiếng cũ', async () => {
  const { GLASS_SFX, sfxUrl, SFX_FILES } = await import('../../coach/js/lib/sfx.js');
  const files = new Set(readdirSync(new URL('../../coach/sfx/glass/', import.meta.url)));
  for (const n of GLASS_SFX) { assert.ok(files.has(`${n}.mp3`), n); assert.ok(SFX_FILES.includes(n), n); }
  assert.equal(sfxUrl('ui-pr', true), '/coach/sfx/glass/ui-pr.mp3'); assert.equal(sfxUrl('ui-pr', false), '/coach/sfx/ui-pr.mp3'); assert.equal(sfxUrl('eq-bus', true), '/coach/sfx/eq-bus.mp3');
});
