// DINO-052 — Màu DINOMET (crimson + bạc), intro gọn, sửa intro Pixel
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIntroGateHtml } from '../../coach/js/lib/intro.js';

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
