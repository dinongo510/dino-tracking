import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  RANGE_MIN,
  RANGE_MAX,
  HUE_KEY,
  MONO_KEY,
  parseRangeValue,
  toRangeValue,
  getHue,
  getMono,
  setAccent,
  contrastRatio,
  getButtonContrastPalette,
} from '../../coach/js/lib/theme.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

test('DINO-030a / DINO-040 Theme: chuyển đổi thanh kéo -30..389 <-> Trắng / nội suy HSL / hue / Đen', () => {
  assert.equal(RANGE_MIN, -30);
  assert.equal(RANGE_MAX, 389);
  const w = parseRangeValue(-30);
  assert.equal(w.mono, 'white');
  assert.equal(w.hue, null);
  const midWhite = parseRangeValue(-15);
  assert.equal(midWhite.mono, '');
  assert.equal(midWhite.hue, 0);
  assert.ok(midWhite.s > 0 && midWhite.s < 92 && midWhite.l > 62 && midWhite.l < 96);
  const h0 = parseRangeValue(0);
  assert.equal(h0.mono, '');
  assert.equal(h0.hue, 0);
  const h359 = parseRangeValue(359);
  assert.equal(h359.mono, '');
  assert.equal(h359.hue, 359);
  const midDark = parseRangeValue(374);
  assert.equal(midDark.mono, '');
  assert.ok(midDark.s > 0 && midDark.s < 92 && midDark.l > 12 && midDark.l < 62);
  const b = parseRangeValue(389);
  assert.equal(b.mono, 'black');
  assert.equal(b.hue, null);

  assert.equal(toRangeValue(217, 'white'), RANGE_MIN);
  assert.equal(toRangeValue(217, 'black'), RANGE_MAX);
  assert.equal(toRangeValue(217, ''), 217);
  assert.equal(toRangeValue(0, '', -15), -15);
});

test('DINO-030a Theme: lưu & đọc lại dcoach_hue và dcoach_accent_mono', () => {
  const store = new Map();
  const prevLS = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    setAccent({ hue: 217, mono: '' });
    assert.equal(store.get(HUE_KEY), '217');
    assert.equal(store.get(MONO_KEY), '');
    assert.equal(getHue(), 217);
    assert.equal(getMono(), '');

    setAccent({ mono: 'white' });
    assert.equal(getMono(), 'white');
    assert.equal(getHue(), 217, 'Giữ nguyên hue khi chọn đơn sắc');

    setAccent({ mono: 'black' });
    assert.equal(getMono(), 'black');

    setAccent(142);
    assert.equal(getMono(), '');
    assert.equal(getHue(), 142);
  } finally {
    globalThis.localStorage = prevLS;
  }
});

test('DINO-030a Theme: tương phản WCAG cho Trắng & Đen ở cả Sáng và Tối (>= 4.5 chữ, >= 3.0 viền)', () => {
  for (const mono of ['white', 'black']) {
    for (const mode of ['dark', 'light']) {
      const p = getButtonContrastPalette(mono, mode);
      assert.ok(p, `Phải có palette cho ${mono}/${mode}`);
      const textCr = contrastRatio(p.bg, p.fg);
      const borderVsHost = contrastRatio(p.border, p.hostBg);
      assert.ok(textCr >= 4.5, `Tương phản chữ ${mono}/${mode} quá thấp: ${textCr.toFixed(2)}`);
      assert.ok(borderVsHost >= 3.0, `Tương phản viền ${mono}/${mode} trên nền trang quá thấp: ${borderVsHost.toFixed(2)}`);
    }
  }
});

test('DINO-030a Checks: bỏ swipe điều hướng, thêm chống rung ngang CSS & bỏ thanh split xanh', () => {
  const appJs = fs.readFileSync(path.join(ROOT, 'coach/js/app.js'), 'utf-8');
  assert.ok(!appJs.includes('initSwipe') && !appJs.includes('swipe.js'));
  assert.equal(fs.existsSync(path.join(ROOT, 'coach/js/lib/swipe.js')), false);

  const css = fs.readFileSync(path.join(ROOT, 'coach/css/coach.css'), 'utf-8');
  assert.ok(css.includes('overscroll-behavior-x: none'));
  assert.ok(css.includes('touch-action: pan-y pinch-zoom'));

  const sc = fs.readFileSync(path.join(ROOT, 'coach/js/lib/shareCard.js'), 'utf-8');
  assert.ok(!sc.includes('120, 150, 255'), 'Không còn thanh split xanh dương cũ');
  assert.ok(sc.includes('#ff3e4f') && sc.includes('#ff8a3c') && sc.includes('#ff9d7a'));
});
