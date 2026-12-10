// DINO-046 — Unit tests: Intro SVG dinomet-mark, Pixel 24x24, Reduced motion, modes & Auth background
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  INTRO_KEY,
  INTRO_DURATION_MS,
  DINOMET_MARK_PATHS,
  resolveIntroMode,
  shouldShowIntro,
  buildIntroMarkSvg,
  buildPixelIntroMarkSvg,
  buildIntroStageHtml,
} from '../../coach/js/lib/intro.js';
import { LOGIN_BG_VIDEO, authBgHtml } from '../../coach/js/views/auth.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('DINO-046 §1: intro markup có SVG path lấy đúng từ dinomet-mark.svg và bỏ hiệu ứng glitch cũ', () => {
  const srcSvg = fs.readFileSync(path.join(ROOT, 'coach/icons/source/dinomet-mark.svg'), 'utf8');
  assert.ok(srcSvg.includes(DINOMET_MARK_PATHS.d), 'Path D phải khớp dinomet-mark.svg');
  assert.ok(srcSvg.includes(DINOMET_MARK_PATHS.m), 'Path M phải khớp dinomet-mark.svg');

  const stageNeon = buildIntroStageHtml({ skin: 'neon', reducedMotion: false });
  assert.ok(stageNeon.includes('<svg'), 'Phải có SVG logo inline');
  assert.ok(stageNeon.includes(DINOMET_MARK_PATHS.d));
  assert.ok(stageNeon.includes(DINOMET_MARK_PATHS.m));
  assert.ok(stageNeon.includes('intro-sheen'));
  assert.ok(stageNeon.includes('METRIC-DRIVEN COACHING'));

  for (const oldCls of ['intro-slice', 'intro-metrics', 'intro-grid', 'intro-scan', 'intro-ring', 'intro-shake']) {
    assert.ok(!stageNeon.includes(oldCls), `Không còn class cũ ${oldCls}`);
  }

  const stagePixel = buildIntroStageHtml({ skin: 'pixel', reducedMotion: false });
  assert.ok(stagePixel.includes('intro-px-svg'));
  assert.ok(stagePixel.includes('intro-px-cell'));
  assert.ok(!stagePixel.includes('intro-slice'));
  assert.ok(buildPixelIntroMarkSvg({ animated: true }).includes('viewBox="0 0 24 24"'));
  assert.ok(buildIntroMarkSvg({ animated: true }).includes('pathLength="100"'));
});

test('DINO-046 §1: có nhánh prefers-reduced-motion trong intro.js & coach.css và giữ nguyên skip/silent/tap_gate', () => {
  const reducedHtml = buildIntroStageHtml({ skin: 'neon', reducedMotion: true });
  assert.ok(reducedHtml.includes('intro-core--reduced'));
  assert.ok(!reducedHtml.includes('intro-sheen'));
  assert.ok(reducedHtml.includes('intro-mark--static'));

  const css = fs.readFileSync(path.join(ROOT, 'coach/css/coach.css'), 'utf8');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*#introSplash/);
  assert.match(css, /#introSplash\.intro-reduced/);

  const mem = { v: null, getItem: (k) => (k === INTRO_KEY ? mem.v : null), setItem: (k, v) => { mem.v = v; } };
  assert.equal(INTRO_DURATION_MS, 2800);
  assert.equal(resolveIntroMode({ soundEnabled: true, reducedMotion: false, sessionStore: mem }), 'tap_gate');
  assert.equal(resolveIntroMode({ soundEnabled: false, reducedMotion: false, sessionStore: mem }), 'silent');
  assert.equal(resolveIntroMode({ soundEnabled: true, reducedMotion: true, sessionStore: mem }), 'skip');
  assert.equal(shouldShowIntro({ soundEnabled: false, reducedMotion: false, sessionStore: mem }), true);
  mem.v = '1';
  assert.equal(resolveIntroMode({ soundEnabled: true, reducedMotion: false, sessionStore: mem }), 'skip');
});

test('DINO-046 §2: LOGIN_BG_VIDEO mặc định null, authBgHtml hỗ trợ SVG biểu đồ & video fallback', () => {
  assert.equal(LOGIN_BG_VIDEO, null);
  const svgBg = authBgHtml();
  assert.ok(svgBg.includes('auth-bg__chart'));
  assert.ok(svgBg.includes('auth-chart-dot'));
  assert.ok(svgBg.includes('auth-bg__wm'));
  assert.ok(svgBg.includes(DINOMET_MARK_PATHS.d));
  assert.ok(!svgBg.includes('<video'));

  const vidBg = authBgHtml({ videoSrc: '/coach/video/demo.mp4' });
  assert.ok(vidBg.includes('<video'));
  assert.ok(vidBg.includes('muted playsinline loop autoplay'));
  assert.ok(vidBg.includes('auth-bg__scrim'));
});
