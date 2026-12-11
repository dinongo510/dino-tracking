// DINO-052 — Màu DINOMET (crimson + bạc), intro gọn, sửa intro Pixel
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DINO_INTRO_ROWS, PX_PALETTE } from '../../coach/js/lib/pixelArt.js';
import { buildPixelIntroMarkSvg, buildIntroGateHtml } from '../../coach/js/lib/intro.js';

test('pixel intro: lưới 34x32 đều cột, chỉ dùng màu có trong bảng, đủ nhiều ô', () => {
  assert.equal(DINO_INTRO_ROWS.length, 32);
  for (const r of DINO_INTRO_ROWS) assert.equal(r.length, 34);
  const used = new Set(DINO_INTRO_ROWS.join('').replace(/\./g, ''));
  for (const c of used) assert.ok(PX_PALETTE[c], `màu ${c}`);
  assert.ok(DINO_INTRO_ROWS.join('').split('R').length - 1 > 300);
  assert.match(buildPixelIntroMarkSvg({ animated: true }), /viewBox="0 0 34 32"/);
  assert.match(buildIntroGateHtml({ skin: 'pixel' }), /intro-px-svg/);
});

test('pixel intro: chữ hiện bằng steps(1, start) (tránh lỗi làm tròn khiến chữ không hiện)', () => {
  const css = readFileSync('coach/css/skin-pixel.css', 'utf8');
  assert.ok(!/introPxStep 1ms steps\(1, end\)/.test(css));
  assert.equal((css.match(/introPxStep 1ms steps\(1, start\)/g) || []).length, 3);
});

test('intro Neon: tap_gate logo nhỏ + tối, video thu nhỏ có viền mờ', () => {
  const css = readFileSync('coach/css/coach.css', 'utf8');
  assert.match(buildIntroGateHtml({ skin: 'neon' }), /intro-poster-stage--gate/);
  assert.match(css, /intro-poster-stage--gate \.intro-poster-img \{[^}]*brightness\(\.62\)/);
  assert.match(css, /introGateBreathe[^}]*scale\(\.56\)/);
  assert.match(css, /#introSplash \.intro-video \{\s*transform: scale\(\.9\)/);
});

test('màu DINOMET: data-accent="dinomet" khi chọn Đỏ DINOMET mặc định, không còn cam', () => {
  const js = readFileSync('coach/js/lib/theme.js', 'utf8');
  assert.match(js, /setAttribute\('data-accent', 'dinomet'\)/);
  const css = readFileSync('coach/css/coach.css', 'utf8');
  const block = css.match(/\[data-accent="dinomet"\] \{([^}]*)\}/)[1];
  assert.match(block, /--a2: #C9CCD3/);
  assert.match(block, /--grad: linear-gradient\(135deg, #E5293D, #8F1526\)/);
});
