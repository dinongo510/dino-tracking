// DINO-072c — Unit tests: tính % slider từ pointer, lưu/đọc chế độ so sánh ảnh, CSS pan-y & handle >= 32px
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

const {
  PHOTO_CMP_MODE_KEY,
  readPhotoCmpMode,
  writePhotoCmpMode,
  calcSliderPercentFromClientX,
} = await import('../../coach/js/views/shared/photos.js');

test('DINO-072c: calcSliderPercentFromClientX tính đúng % và kẹp 0..100', () => {
  const rect = { left: 100, width: 300 };
  assert.equal(calcSliderPercentFromClientX(250, rect), 50);
  assert.equal(calcSliderPercentFromClientX(100, rect), 0);
  assert.equal(calcSliderPercentFromClientX(20, rect), 0);
  assert.equal(calcSliderPercentFromClientX(400, rect), 100);
  assert.equal(calcSliderPercentFromClientX(520, rect), 100);
  assert.equal(calcSliderPercentFromClientX(175, rect), 25);
  assert.equal(calcSliderPercentFromClientX(325, rect), 75);
  assert.equal(calcSliderPercentFromClientX(200, { left: 0, width: 0 }), 50);
  assert.equal(calcSliderPercentFromClientX('bad', rect), 50);
});

test('DINO-072c: readPhotoCmpMode & writePhotoCmpMode mặc định "side" và nhớ vào dcoach_photo_cmp_mode', () => {
  assert.equal(PHOTO_CMP_MODE_KEY, 'dcoach_photo_cmp_mode');
  const map = new Map();
  const mem = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
  assert.equal(readPhotoCmpMode(mem), 'side');
  assert.equal(writePhotoCmpMode('slider', mem), 'slider');
  assert.equal(map.get('dcoach_photo_cmp_mode'), 'slider');
  assert.equal(readPhotoCmpMode(mem), 'slider');
  assert.equal(writePhotoCmpMode('invalid', mem), 'side');
  assert.equal(readPhotoCmpMode(mem), 'side');
});

test('DINO-072c: CSS có touch-action: pan-y, tay nắm >= 32px & báo cáo tháng luôn cạnh nhau', () => {
  const css = fs.readFileSync(path.join(ROOT, 'coach/css/coach.css'), 'utf8');
  assert.ok(css.includes('touch-action: pan-y'), 'photo-cmp-slider phải có touch-action: pan-y');
  assert.ok(css.includes('.photo-cmp-handle') && /width:\s*3[2-9]px/.test(css), 'Phải có nút tay nắm tròn >= 32px');
  const mrSrc = fs.readFileSync(path.join(ROOT, 'coach/js/views/shared/monthlyReport.js'), 'utf8');
  assert.ok(!mrSrc.includes('photo-cmp-slider'), 'Báo cáo tháng chỉ dùng Cạnh nhau');
  assert.ok(mrSrc.includes('photo-cmp-side-date'), 'Báo cáo tháng có nhãn ngày dưới mỗi ảnh');
});
