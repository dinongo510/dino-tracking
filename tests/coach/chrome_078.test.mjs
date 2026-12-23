// DINO-078 — Chrome phủ các màn còn lại
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mealRowHtml } from '../../coach/js/views/client/eatChrome.js';
const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const s = { id: 'm1', name: 'Bữa <b>', options: [{ id: 1 }, { id: 2 }] };
const base = { s, label: 'Phở', tot: { kcal: 508, proteinG: 34.5 }, items: [], extra: 1 };

test('Bữa ăn: chưa ghi thì đồng xu trống, không ghi sẵn là đã ăn', () => {
  const h = mealRowHtml(base);
  assert.match(h, /data-lvl=""/); assert.ok(!h.includes('is-done')); assert.match(h, /chưa ghi/);
  assert.ok(!h.includes('Bữa <b>') && h.includes('Bữa &lt;b&gt;')); assert.match(h, /34,5 g đạm/); assert.match(h, /thêm 1 món/);
});
test('Bữa ăn: đúng thì sáng, gần đúng và lệch nói rõ bằng chữ', () => {
  assert.match(mealRowHtml({ ...base, c: { level: 'on' } }), /is-done/);
  assert.match(mealRowHtml({ ...base, c: { level: 'near' } }), /, gần đúng</);
  assert.match(mealRowHtml({ ...base, c: { level: 'off' } }), /, lệch</);
});
test('eatChrome.js nằm trong SHELL và không dùng dialog lớn', () => {
  assert.ok(read('coach/sw.js').includes("'/coach/js/views/client/eatChrome.js'"));
  assert.ok(!read('coach/js/views/client/eatChrome.js').includes('<dialog'));
});
test('Thẻ chia sẻ: không còn màu đỏ cứng ngoài bảng màu Cổ điển', () => {
  const src = read('coach/js/lib/shareCard.js').split('\n').filter((l) => !l.startsWith('const PAL_NEON')).join('\n');
  for (const c of ['#ff4d5e', '#ff9d7a', '#ff3e4f', '255, 77, 94']) assert.ok(!src.includes(c), c);
});
