// DINO-047 — Unit tests: Video intro Neon, sửa tap_gate poster, fallback timeout, SW runtime media cache & Range bypass
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  INTRO_DURATION_MS,
  INTRO_FALLBACK_TIMEOUT_MS,
  INTRO_POSTER_HOLD_MS,
  INTRO_FADE_MS,
  INTRO_VIDEO_SRC,
  INTRO_POSTER_SRC,
  buildIntroGateHtml,
  buildIntroStageHtml,
} from '../../coach/js/lib/intro.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('DINO-047 §1: File media tồn tại trong coach/media/, Neon render <video> với playsinline & poster', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'coach/media/dinomet-intro.mp4')));
  assert.ok(fs.existsSync(path.join(ROOT, 'coach/media/dinomet-intro-poster.jpg')));
  assert.equal(INTRO_VIDEO_SRC, '/coach/media/dinomet-intro.mp4');
  assert.equal(INTRO_POSTER_SRC, '/coach/media/dinomet-intro-poster.jpg');
  assert.equal(INTRO_DURATION_MS, 6200);
  assert.equal(INTRO_FALLBACK_TIMEOUT_MS, 7000);
  assert.equal(INTRO_POSTER_HOLD_MS, 1200);
  assert.equal(INTRO_FADE_MS, 350);

  const stageNeon = buildIntroStageHtml({ skin: 'neon', reducedMotion: false, muted: true });
  assert.ok(stageNeon.includes('<video'), 'Neon phải render <video>');
  assert.ok(stageNeon.includes('playsinline'), '<video> phải có playsinline');
  assert.ok(stageNeon.includes('preload="auto"'), '<video> phải có preload="auto"');
  assert.ok(stageNeon.includes(`poster="${INTRO_POSTER_SRC}"`), '<video> phải có poster đúng');
  assert.ok(stageNeon.includes(`src="${INTRO_VIDEO_SRC}"`), '<video> phải có src đúng');
  assert.ok(!stageNeon.includes('<dialog'), 'Không dùng <dialog>');
});

test('DINO-047 §Lỗi tap_gate: tap_gate Neon hiện poster đầy đủ (không còn SVG vẽ dở)', () => {
  const gateNeon = buildIntroGateHtml({ skin: 'neon' });
  assert.ok(gateNeon.includes(INTRO_POSTER_SRC), 'tap_gate phải hiện ảnh poster đầy đủ');
  assert.ok(gateNeon.includes('Chạm để vào'));
  assert.ok(gateNeon.includes('introSkip'));
  assert.ok(!gateNeon.includes('intro-mark-m'), 'tap_gate Neon không được dùng SVG stroke-dashoffset vẽ dở');
  assert.ok(!gateNeon.includes('stroke-dashoffset'), 'tap_gate Neon không được dùng stroke-dashoffset');
});

test('DINO-047 §1: reduced-motion không tạo <video>; skin Pixel vẫn dùng intro pixel; Neon bỏ playSfx(ui-intro)', () => {
  const reducedNeon = buildIntroStageHtml({ skin: 'neon', reducedMotion: true });
  assert.ok(!reducedNeon.includes('<video'), 'prefers-reduced-motion không tạo <video>');
  assert.ok(reducedNeon.includes(INTRO_POSTER_SRC), 'prefers-reduced-motion hiện poster tĩnh');

  const stagePixel = buildIntroStageHtml({ skin: 'pixel', reducedMotion: false });
  assert.ok(!stagePixel.includes('<video'), 'Pixel không dùng video');
  assert.ok(stagePixel.includes('intro-px-svg'), 'Pixel giữ intro pixel 24x24');

  const introSrc = fs.readFileSync(path.join(ROOT, 'coach/js/lib/intro.js'), 'utf8');
  assert.ok(introSrc.includes('INTRO_FALLBACK_TIMEOUT_MS'), 'Phải có fallback timeout');
  assert.ok(introSrc.includes('enterPosterFallback'), 'Phải có hàm fallback khi lỗi/từ chối play');
  // Đảm bảo playSfx('ui-intro') chỉ nằm trong runPixelAnimation (không gọi ở runNeonVideo)
  const neonBlock = introSrc.slice(introSrc.indexOf('const runNeonVideo'), introSrc.indexOf("if (mode === 'tap_gate')"));
  assert.ok(!neonBlock.includes("playSfx('ui-intro')"), 'Neon không gọi playSfx(ui-intro)');
});

test('DINO-047 §2 & §3: SW dcoach-v79 precache poster jpg, KHÔNG precache mp4, giữ dcoach-media-v1 & bỏ qua Range', () => {
  const swText = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  const verNow = JSON.parse(fs.readFileSync(path.join(ROOT, 'coach/version.json'), 'utf8'));
  assert.ok(swText.includes(`const VERSION = '${verNow.swVersion}'`));

  const shellMatch = swText.match(/const SHELL = \[([\s\S]*?)\];/);
  assert.ok(shellMatch);
  const shell = shellMatch[1];
  assert.ok(shell.includes("'/coach/media/dinomet-intro-poster.jpg'"), 'SHELL phải precache poster jpg');
  assert.ok(!shell.includes('dinomet-intro.mp4'), 'SHELL KHÔNG được precache mp4');

  assert.ok(swText.includes("url.pathname.startsWith('/coach/media/')"), 'SW xử lý runtime route /coach/media/');
  assert.ok(swText.includes("e.request.headers.has('range')"), 'SW phải bỏ qua cache khi có header Range');
  assert.ok(swText.includes("'dcoach-media-v1'"), 'SW dùng cache runtime dcoach-media-v1');
  assert.match(swText, /RUNTIME_CACHES[\s\S]*'dcoach-media-v1'/);

  const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'coach/version.json'), 'utf8'));
  assert.ok(Number(ver.version.slice(1)) >= 79, 'version >= v79');
  assert.equal(ver.swVersion, `dcoach-${ver.version}`);
});
