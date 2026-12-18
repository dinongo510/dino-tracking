// DINO-067 — Unit tests: kiểm ảnh thuần (góc vai, luma, beta, toàn thân, căn giữa), chuẩn hóa landmark, tự căn so sánh, SW dcoach-ml-v1
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const {
  computeMeanLuma,
  shoulderTiltDeg,
  isUprightBeta,
  hasFullBody,
  isCentered,
  evaluatePoseQuality,
  extractNormalizedLandmarks,
  computeAlignedCropStyles,
  POSE_MODEL_URL,
  POSE_WASM_URL,
  POSE_BUNDLE_URL,
} = await import('../../coach/js/lib/poseCheck.js');

function makeValidLandmarks({ dxShoulder = 0.2, dyShoulder = 0, centerX = 0.5, armOpen = true } = {}) {
  const arr = Array.from({ length: 33 }, () => ({ x: centerX, y: 0.5, visibility: 0.9 }));
  arr[0] = { x: centerX, y: 0.1, visibility: 0.95 }; // nose
  arr[11] = { x: centerX - dxShoulder / 2, y: 0.25, visibility: 0.95 }; // left shoulder
  arr[12] = { x: centerX + dxShoulder / 2, y: 0.25 + dyShoulder, visibility: 0.95 }; // right shoulder
  arr[15] = { x: centerX - (armOpen ? 0.15 : 0.02), y: 0.52, visibility: 0.9 }; // left wrist
  arr[16] = { x: centerX + (armOpen ? 0.15 : 0.02), y: 0.52, visibility: 0.9 }; // right wrist
  arr[23] = { x: centerX - 0.08, y: 0.55, visibility: 0.95 }; // left hip
  arr[24] = { x: centerX + 0.08, y: 0.55, visibility: 0.95 }; // right hip
  arr[27] = { x: centerX - 0.07, y: 0.9, visibility: 0.92 }; // left ankle
  arr[28] = { x: centerX + 0.07, y: 0.9, visibility: 0.92 }; // right ankle
  return arr;
}

test('DINO-067: computeMeanLuma, shoulderTiltDeg, isUprightBeta', () => {
  const darkPx = new Uint8ClampedArray([20, 20, 20, 255, 20, 20, 20, 255, 20, 20, 20, 255, 20, 20, 20, 255]);
  const midPx = new Uint8ClampedArray([120, 120, 120, 255, 120, 120, 120, 255, 120, 120, 120, 255, 120, 120, 120, 255]);
  assert.equal(computeMeanLuma(darkPx), 20);
  assert.equal(computeMeanLuma(midPx), 120);

  assert.equal(shoulderTiltDeg({ x: 0.4, y: 0.25 }, { x: 0.6, y: 0.25 }), 0);
  assert.ok(shoulderTiltDeg({ x: 0.4, y: 0.25 }, { x: 0.6, y: 0.28 }) > 5);

  assert.equal(isUprightBeta(90), true);
  assert.equal(isUprightBeta(82), true);
  assert.equal(isUprightBeta(98), true);
  assert.equal(isUprightBeta(75), false);
  assert.equal(isUprightBeta(null), true);
});

test('DINO-067: evaluatePoseQuality cảnh báo đúng lỗi và báo đạt chuẩn khi hợp lệ', () => {
  const good = makeValidLandmarks();
  assert.equal(hasFullBody(good), true);
  assert.equal(isCentered(good), true);
  assert.equal(evaluatePoseQuality({ landmarks: good, luma: 120, beta: 90, angle: 'front' }).ok, true);

  assert.equal(evaluatePoseQuality({ landmarks: good, luma: 120, beta: 70 }).message, 'Dựng thẳng máy');
  assert.equal(evaluatePoseQuality({ landmarks: good, luma: 35, beta: 90 }).message, 'Thiếu sáng');

  const croppedBody = makeValidLandmarks();
  croppedBody[27].visibility = 0.2;
  assert.equal(evaluatePoseQuality({ landmarks: croppedBody, luma: 120, beta: 90 }).message, 'Lùi 1 bước');

  const offCenter = makeValidLandmarks({ centerX: 0.15 });
  assert.equal(evaluatePoseQuality({ landmarks: offCenter, luma: 120, beta: 90 }).message, 'Đứng vào giữa');

  const tilted = makeValidLandmarks({ dyShoulder: 0.04 });
  assert.equal(evaluatePoseQuality({ landmarks: tilted, luma: 120, beta: 90 }).message, 'Giữ vai thẳng');
});

test('DINO-067: extractNormalizedLandmarks & computeAlignedCropStyles căn vai/hông chính xác', () => {
  const good = makeValidLandmarks();
  const norm = extractNormalizedLandmarks(good);
  assert.ok(norm.shoulderY > 0 && norm.shoulderY < 1);
  assert.ok(norm.hipY > norm.shoulderY);
  assert.equal(norm.image, undefined);

  const lmA = { shoulderY: 0.22, hipY: 0.54, shoulderX: 0.5 };
  const lmB = { shoulderY: 0.30, hipY: 0.54, shoulderX: 0.5 }; // thân B ngắn hơn A (span 0.24 vs 0.32) -> scale ~1.333
  const aligned = computeAlignedCropStyles(lmA, lmB);
  assert.equal(aligned.canAlign, true);
  assert.ok(aligned.scale > 1.2 && aligned.scale <= 1.5);
  assert.ok(aligned.styleB.includes('scale('));
  assert.equal(computeAlignedCropStyles(lmA, null).canAlign, false);
});

test('DINO-067: MediaPipe self-hosted tồn tại, KHÔNG nằm trong SW SHELL, dùng runtime dcoach-ml-v1', () => {
  for (const u of [POSE_BUNDLE_URL, `${POSE_WASM_URL}/vision_wasm_internal.js`, `${POSE_WASM_URL}/vision_wasm_internal.wasm`, POSE_MODEL_URL]) {
    assert.ok(fs.existsSync(path.join(ROOT, u.slice(1))), `Thiếu file MediaPipe: ${u}`);
  }
  const sw = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  const shellSlice = sw.slice(sw.indexOf('const SHELL ='), sw.indexOf('];'));
  assert.ok(!shellSlice.includes('/coach/vendor/mediapipe/'), 'Không được đưa MediaPipe vào SW SHELL');
  assert.ok(sw.includes('dcoach-ml-v1'));

  const pcSrc = fs.readFileSync(path.join(ROOT, 'coach/js/lib/poseCheck.js'), 'utf8');
  assert.ok(pcSrc.includes('.close?.()'));
  assert.ok(!pcSrc.includes(':has(') && !pcSrc.includes('<dialog'));
});
