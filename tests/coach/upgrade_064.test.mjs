// DINO-064 — Unit tests: camera helpers, photo guide, lastSessionSet quick copy
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const {
  clampGhostOpacity,
  guideLinesFromLandmarks,
  computeCenterCrop34,
  hasCameraSupport,
  PHOTO_ANGLES,
  TIMER_OPTIONS,
} = await import('../../coach/js/lib/photoCamera.js');

const {
  PHOTO_GUIDE_KEY,
  PHOTO_GUIDE_STEPS,
  hasSeenPhotoGuide,
  markPhotoGuideSeen,
} = await import('../../coach/js/lib/photoGuide.js');

const { lastSessionSet } = await import('../../coach/js/lib/progression.js');

test('DINO-064: photoCamera pure helpers (opacity, guide lines, 3:4 crop, camera support)', () => {
  assert.equal(PHOTO_ANGLES.length, 3);
  assert.deepEqual(TIMER_OPTIONS, [0, 3, 5, 10]);
  assert.equal(clampGhostOpacity(-5), 0);
  assert.equal(clampGhostOpacity(30), 30);
  assert.equal(clampGhostOpacity(90), 60);
  assert.equal(clampGhostOpacity('abc'), 30);

  assert.equal(guideLinesFromLandmarks(null), null);
  assert.deepEqual(
    guideLinesFromLandmarks({ leftShoulderY: 0.2, rightShoulderY: 0.24, leftHipY: 0.5, rightHipY: 0.52 }),
    { shoulderPct: 22, hipPct: 51 },
  );

  // Landscape 16:9 -> 3:4 center crop
  const c1 = computeCenterCrop34(1920, 1080);
  assert.equal(c1.sw, 810);
  assert.equal(c1.sh, 1080);
  assert.equal(c1.sx, 555);
  assert.equal(c1.outW, 810);
  assert.equal(c1.outH, 1080);

  // Portrait 9:16 -> 3:4 center crop
  const c2 = computeCenterCrop34(1080, 1920);
  assert.equal(c2.sw, 1080);
  assert.equal(c2.sh, 1440);
  assert.equal(c2.sy, 240);

  assert.equal(hasCameraSupport({}), false);
  assert.equal(hasCameraSupport({ mediaDevices: { getUserMedia: () => {} } }), true);
});

test('DINO-064: photoGuide 5 bước không emoji, nhớ dcoach_photo_guide_seen', () => {
  assert.equal(PHOTO_GUIDE_KEY, 'dcoach_photo_guide_seen');
  assert.equal(PHOTO_GUIDE_STEPS.length, 5);
  for (const st of PHOTO_GUIDE_STEPS) {
    assert.ok(st.svg.includes('<svg') && st.svg.includes('</svg>'));
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(st.title + st.desc + st.svg));
  }
  const mem = new Map();
  const store = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  assert.equal(hasSeenPhotoGuide(store), false);
  markPhotoGuideSeen(store);
  assert.equal(hasSeenPhotoGuide(store), true);
});

test('DINO-064: lastSessionSet lấy đúng tạ + rep hiệp tương ứng buổi gần nhất', () => {
  const hist = [
    {
      sessionId: 's_prev',
      sets: [
        { set_no: 1, load_kg: 60, reps: 10, done: true },
        { set_no: 2, load_kg: 70, reps: 8, done: true },
        { set_no: 3, load_kg: 75, reps: 6, done: false },
      ],
    },
  ];
  assert.deepEqual(lastSessionSet(hist, 1), { set_no: 1, load_kg: 60, reps: 10 });
  assert.deepEqual(lastSessionSet(hist, 2), { set_no: 2, load_kg: 70, reps: 8 });
  assert.equal(lastSessionSet(hist, 3), null);
  assert.equal(lastSessionSet([], 1), null);
});

test('DINO-064: Không dùng :has( hoặc <dialog> trong file mới, có track.stop()', () => {
  for (const rel of ['coach/js/lib/photoCamera.js', 'coach/js/lib/photoGuide.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!src.includes(':has('), `${rel} không được dùng :has(`);
    assert.ok(!src.includes('<dialog'), `${rel} không được dùng <dialog>`);
  }
  const camSrc = fs.readFileSync(path.join(ROOT, 'coach/js/lib/photoCamera.js'), 'utf8');
  assert.ok(camSrc.includes('track.stop()') || camSrc.includes('t.stop()'));
});
