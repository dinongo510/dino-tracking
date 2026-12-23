// DINO-077 — Ghi hiệp bằng đồng xu: số hiển thị, gõ phím, hiệp sau tự theo
import test from 'node:test';
import assert from 'node:assert/strict';
import { typeKey } from '../../coach/js/views/client/logChrome.js';
import { chromeHeroHtml, titleLen } from '../../coach/js/views/client/homeChrome.js';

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
test('đầu trang Hôm nay: tên khách nhập được thoát ký tự; ngày nghỉ không có nút bắt đầu', () => {
  const base = { dateLabel: 'T3 22/12', whenLabel: 'Hôm nay', itemsCount: 5, eaten: 1, slotsCount: 4, weightNow: 56.6, weekDone: 1, weekTotal: 3, dm: (x) => x };
  const h = chromeHeroHtml({ ...base, hero: { kind: 'today', session: { id: 's', title: '<b>Chân</b>' }, ctaLabel: 'Bắt đầu tập', otherMissed: [] } });
  assert.ok(h.includes('&lt;b&gt;Chân') && h.includes('56,6') && h.includes('1/4'));
  assert.ok(!chromeHeroHtml({ ...base, hero: { kind: 'empty', session: null, doneToday: true } }).includes('px-start-btn'));
  assert.equal(titleLen('Thân dưới'), 's');
});
