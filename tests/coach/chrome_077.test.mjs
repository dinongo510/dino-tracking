// DINO-077 — Ghi hiệp bằng đồng xu: số hiển thị, gõ phím, hiệp sau tự theo
import test from 'node:test';
import assert from 'node:assert/strict';
import { coinState, typeKey, cascade, mainHtml } from '../../coach/js/views/client/logChrome.js';
import { chromeHeroHtml, titleLen } from '../../coach/js/views/client/homeChrome.js';

test('số tạ chính là hiệp kế tiếp chưa xong; hiệp khác tạ ghi số nhỏ dưới đồng xu', () => {
  const st = coinState([{ no: 1, kg: '80', reps: '12', done: true }, { no: 2, kg: '82.5', reps: '12', done: false }, { no: 3, kg: '82.5', reps: '10', done: false }]);
  assert.equal(st.kg, '82.5');
  assert.deepEqual(st.coins.map((c) => c.kg), ['80', '', '']);
  assert.deepEqual(st.coins.map((c) => c.done), [true, false, false]);
});
test('xong hết thì giữ số của hiệp cuối', () => assert.equal(coinState([{ no: 1, kg: '16', reps: '12', done: true }, { no: 2, kg: '18', reps: '12', done: true }]).kg, '18'));
test('chưa có tạ thì mời nhập, không hiện số bịa', () => {
  const h = mainHtml([{ no: 1, kg: '', reps: '15', done: false }], '');
  assert.match(h, /Nhập tạ/); assert.ok(!/<i>kg<\/i>/.test(h));
});
test('gõ phím: lần đầu thay số cũ, có dấu phẩy, xóa, chặn quá dài', () => {
  assert.equal(typeKey('80', '8', true), '8');
  assert.equal(typeKey('8', '5', false), '85');
  assert.equal(typeKey('82', ',', false), '82.');
  assert.equal(typeKey('82.', ',', false), '82.');
  assert.equal(typeKey('82.', '5', false), '82.5');
  assert.equal(typeKey('82.25', '5', false), '82.25');
  assert.equal(typeKey('', ',', true), '0.');
  assert.equal(typeKey('82', 'back', true), '');
  assert.equal(typeKey('82', 'back', false), '8');
});
test('sửa hiệp 1 thì hiệp sau cùng số đổi theo; hiệp đã xong và số riêng giữ nguyên; RPE không lan', () => {
  const mk = () => [{ load_kg: '80', reps: '12', rpe: '', done: false }, { load_kg: '80', reps: '12', rpe: '', done: false }, { load_kg: '90', reps: '12', rpe: '', done: false }, { load_kg: '80', reps: '12', rpe: '', done: false }];
  assert.deepEqual(cascade(mk(), 0, 'load_kg', '85').map((r) => r.load_kg), ['85', '85', '90', '80']);
  const d = mk(); d[1].done = true;
  assert.deepEqual(cascade(d, 0, 'load_kg', '85').map((r) => r.load_kg), ['85', '80', '90', '80']);
  assert.deepEqual(cascade(mk(), 0, 'rpe', '8').map((r) => r.rpe), ['8', '', '', '']);
});
test('đầu trang Hôm nay: tên khách nhập được thoát ký tự; ngày nghỉ không có nút bắt đầu', () => {
  const base = { dateLabel: 'T3 22/12', whenLabel: 'Hôm nay', itemsCount: 5, eaten: 1, slotsCount: 4, weightNow: 56.6, weekDone: 1, weekTotal: 3, dm: (x) => x };
  const h = chromeHeroHtml({ ...base, hero: { kind: 'today', session: { id: 's', title: '<b>Chân</b>' }, ctaLabel: 'Bắt đầu tập', otherMissed: [] } });
  assert.ok(h.includes('&lt;b&gt;Chân') && h.includes('56,6') && h.includes('1/4'));
  assert.ok(!chromeHeroHtml({ ...base, hero: { kind: 'empty', session: null, doneToday: true } }).includes('px-start-btn'));
  assert.equal(titleLen('Thân dưới'), 's');
});
