// DINO-048/050 — haptics, wake lock, PR, âm Neon, hướng dẫn màn hỏi 1 lần
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
globalThis.localStorage = mem();

test('haptics: Android dùng navigator.vibrate theo mẫu, tắt được', async () => {
  const { haptic, setHaptics, PATTERNS } = await import('../../coach/js/lib/haptics.js');
  const calls = [];
  const env = { navigator: { vibrate: (p) => { calls.push(p); return true; }, userAgent: 'Android' } };
  setHaptics(true);
  assert.equal(haptic('success', env), true);
  assert.deepEqual(calls[0], PATTERNS.success);
  setHaptics(false);
  assert.equal(haptic('light', env), false);
  assert.equal(calls.length, 1);
  setHaptics(true);
});

test('haptics: trình duyệt không hỗ trợ thì im lặng', async () => {
  const { haptic } = await import('../../coach/js/lib/haptics.js');
  assert.equal(haptic('light', { navigator: { userAgent: 'Desktop' } }), false);
  assert.equal(haptic('light', null), false);
});

test('wakeLock: xin khi bật, không xin khi người dùng tắt, nhả được', async () => {
  const wl = await import('../../coach/js/lib/wakeLock.js');
  let req = 0, rel = 0;
  const nav = { wakeLock: { request: async () => { req++; return { release: async () => { rel++; }, addEventListener() {} }; } } };
  wl.setWakeLockPref(false);
  assert.equal(await wl.keepAwake(nav), false);
  assert.equal(req, 0);
  wl.setWakeLockPref(true);
  assert.equal(await wl.keepAwake(nav), true);
  assert.equal(wl.isAwake(), true);
  await wl.releaseAwake();
  assert.equal(rel, 1);
  assert.equal(wl.isAwake(), false);
  assert.equal(await wl.keepAwake({}), false); // không hỗ trợ
  await wl.releaseAwake();
});

test('PR: chỉ tính khi có lịch sử và vượt mức cũ', async () => {
  const { isPR } = await import('../../coach/js/lib/prBite.js');
  assert.equal(isPR(120, 0), false);
  assert.equal(isPR(120, 120), false);
  assert.equal(isPR(120.5, 120), true);
  assert.equal(isPR(100, 120), false);
});

test('âm Neon ui-* có trong SFX_FILES và file tồn tại', async () => {
  const src = fs.readFileSync('coach/js/lib/sfx.js', 'utf8');
  for (const n of ['ui-set-done', 'ui-ex-done', 'ui-rest-end', 'ui-session-done', 'ui-pr', 'ui-tap']) {
    assert.ok(src.includes(`'${n}'`), n);
    assert.ok(fs.existsSync(path.join('coach/sfx', n + '.mp3')), n + '.mp3');
  }
});

test('SW precache có haptics/wakeLock/prBite và version khớp', () => {
  const sw = fs.readFileSync('coach/sw.js', 'utf8');
  for (const f of ['haptics.js', 'wakeLock.js', 'prBite.js']) assert.ok(sw.includes(`/coach/js/lib/${f}`), f);
  const v = JSON.parse(fs.readFileSync('coach/version.json', 'utf8'));
  assert.ok(sw.includes(`'${v.swVersion}'`));
});

test('màn log: readiness có nút "Ổn, vào tập", RPE cuối buổi là hàng nút, không await flushPending trước khi vẽ', () => {
  const src = fs.readFileSync('coach/js/views/client/log.js', 'utf8');
  assert.ok(src.includes('id="rdOk"'));
  assert.ok(src.includes('data-fin-rpe'));
  assert.ok(!/<select name="rpe">/.test(src));
  assert.ok(!/render\(skeleton\('session'\)\);\s*await flushPending\(\)/.test(src));
  assert.ok(src.includes('keepAwake()') && src.includes('releaseAwake()'));
});

test('readiness "Ổn" ra mức Xanh', async () => {
  const { readinessScore, readinessLevel } = await import('../../coach/js/lib/readiness.js');
  const sc = readinessScore({ sleep: 4, soreness: 2, stress: 2, energy: 4 });
  assert.equal(readinessLevel(sc, []), 'green');
  assert.ok(fs.readFileSync('coach/js/views/client/log.js', 'utf8').includes('sleep: 4, soreness: 2, stress: 2, energy: 4'));
});

test('hướng dẫn màn: mỗi màn hỏi 1 lần, tối đa 1 lần/ngày, không hỏi ở màn ghi buổi', async () => {
  globalThis.window = globalThis.window || {};
  const { screenHintAllowed, markScreenHintShown } = await import('../../coach/js/lib/tour.js');
  const st = mem(); const d = new Date(2026, 11, 11);
  assert.equal(screenHintAllowed('client_log', st, d), false);
  assert.equal(screenHintAllowed('client_home', st, d), true);
  markScreenHintShown('client_home', st, d);
  assert.equal(screenHintAllowed('client_home', st, new Date(2026, 11, 20)), false);
  assert.equal(screenHintAllowed('client_eat', st, d), false); // cùng ngày
  assert.equal(screenHintAllowed('client_eat', st, new Date(2026, 11, 12)), true);
});
