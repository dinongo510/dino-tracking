// DINO-062 — Unit tests: dọn SW registration lệch phạm vi, giới hạn reload controllerchange, phát hiện lệch phiên bản & cấu hình reset.html / sw.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  RUNNING_VERSION,
  RUNNING_SW_VERSION,
  RUNNING_APP_VERSION,
  TARGET_SW_SCOPE,
  SW_RELOAD_AT_KEY,
  SW_RELOAD_COOLDOWN_MS,
  AUTO_RESET_COOLDOWN_MS,
  isTargetSwScope,
  staleSwRegistrations,
  canReloadOnControllerChange,
  markSwReloadAttempt,
  isRunningCodeStale,
  decideMismatchRecovery,
  ensureCoachSwRegistration,
} from '../../coach/js/lib/appUpdate.js';

function makeMemStore(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m.entries()),
  };
}

test('DINO-062: lọc registration sai phạm vi & đảm bảo chỉ đăng ký /coach', async () => {
  const origin = 'https://dino-tracking-six.vercel.app';
  assert.equal(isTargetSwScope(`${origin}/coach`, origin), true);
  assert.equal(isTargetSwScope(`${origin}/coach/`, origin), false);
  assert.equal(isTargetSwScope(`${origin}/`, origin), false);

  const rKeep = { scope: `${origin}/coach`, unregistered: false, async unregister() { this.unregistered = true; return true; } };
  const rSlash = { scope: `${origin}/coach/`, unregistered: false, async unregister() { this.unregistered = true; return true; } };
  const rRoot = { scope: `${origin}/`, unregistered: false, async unregister() { this.unregistered = true; return true; } };

  const stale = staleSwRegistrations([rKeep, rSlash, rRoot], origin);
  assert.deepEqual(stale.map((r) => r.scope), [`${origin}/coach/`, `${origin}/`]);

  const cleaningLog = [];
  const registeredCalls = [];
  const mockSw = {
    async getRegistrations() { return [rKeep, rSlash, rRoot]; },
    async register(scriptUrl, opts) { registeredCalls.push({ scriptUrl, opts }); return rKeep; },
  };
  await ensureCoachSwRegistration({
    sw: mockSw,
    origin,
    onCleaningChange: (v) => cleaningLog.push(v),
  });
  assert.equal(rKeep.unregistered, false);
  assert.equal(rSlash.unregistered, true);
  assert.equal(rRoot.unregistered, true);
  assert.deepEqual(cleaningLog, [true, false]);
  assert.deepEqual(registeredCalls, [{ scriptUrl: '/coach/sw.js', opts: { scope: TARGET_SW_SCOPE } }]);
});

test('DINO-062: giới hạn reload controllerchange (chỉ tối đa 1 lần / 30 giây, bỏ qua lúc đang dọn)', () => {
  const store = makeMemStore();
  const t0 = 1_700_000_000_000;

  assert.equal(canReloadOnControllerChange({ hadController: false, store, now: t0 }), false);
  assert.equal(canReloadOnControllerChange({ hadController: true, alreadyReloaded: true, store, now: t0 }), false);
  assert.equal(canReloadOnControllerChange({ hadController: true, cleaning: true, store, now: t0 }), false);
  assert.equal(canReloadOnControllerChange({ hadController: true, store, now: t0 }), true);

  markSwReloadAttempt(store, t0);
  assert.equal(store.getItem(SW_RELOAD_AT_KEY), String(t0));
  assert.equal(canReloadOnControllerChange({ hadController: true, store, now: t0 + 1000 }), false);
  assert.equal(canReloadOnControllerChange({ hadController: true, store, now: t0 + SW_RELOAD_COOLDOWN_MS - 1 }), false);
  assert.equal(canReloadOnControllerChange({ hadController: true, store, now: t0 + SW_RELOAD_COOLDOWN_MS }), true);
});

test('DINO-062: tự phát hiện lệch phiên bản & chuỗi update -> reset.html tối đa 1 lần/ngày', () => {
  assert.equal(isRunningCodeStale({ remote: { version: 'v88', appVersion: '0.56' }, runningVersion: 'v88', runningAppVersion: '0.56' }), false);
  assert.equal(isRunningCodeStale({ remote: { version: 'v87', appVersion: '0.55' }, runningVersion: 'v88', runningAppVersion: '0.56' }), false);
  assert.equal(isRunningCodeStale({ remote: { version: 'v89', appVersion: '0.57' }, runningVersion: 'v88', runningAppVersion: '0.56' }), true);
  assert.equal(isRunningCodeStale({ remote: { version: 'v88', appVersion: '0.57' }, runningVersion: 'v88', runningAppVersion: '0.56' }), true);

  const retry = makeMemStore();
  const auto = makeMemStore();
  const t0 = 1_700_000_000_000;

  // Khớp -> xóa cờ retry và không làm gì
  assert.equal(decideMismatchRecovery({ stale: false, targetTag: 'v88:0.56', retryStore: retry, autoResetStore: auto, now: t0 }), 'none');

  // Lần đầu lệch -> thử luồng cập nhật thường ('update')
  assert.equal(decideMismatchRecovery({ stale: true, targetTag: 'v89:0.57', retryStore: retry, autoResetStore: auto, now: t0 }), 'update');
  // Sau 1 lần reload vẫn lệch -> chuyển tới /coach/reset.html ('reset')
  assert.equal(decideMismatchRecovery({ stale: true, targetTag: 'v89:0.57', retryStore: retry, autoResetStore: auto, now: t0 + 2000 }), 'reset');
  // Trong 24h tiếp theo không tự reset lại nữa
  assert.equal(decideMismatchRecovery({ stale: true, targetTag: 'v89:0.57', retryStore: retry, autoResetStore: auto, now: t0 + 3600_000 }), 'update');
  assert.equal(decideMismatchRecovery({ stale: true, targetTag: 'v89:0.57', retryStore: retry, autoResetStore: auto, now: t0 + 3600_000 }), 'none');
  // Qua 24h kể từ lần reset cuối (t0 + 2000) -> cho phép reset lại
  assert.equal(decideMismatchRecovery({ stale: true, targetTag: 'v89:0.57', retryStore: retry, autoResetStore: auto, now: t0 + 2000 + AUTO_RESET_COOLDOWN_MS + 10 }), 'reset');
});

test('DINO-062: sw.js bền vững, reset.html tĩnh, vercel.json no-store & v88/0.56 đồng bộ', () => {
  assert.equal(existsSync('coach/reset.html'), true);
  const resetHtml = readFileSync('coach/reset.html', 'utf8');
  assert.doesNotMatch(resetHtml, /type=["']module["']/i);
  assert.match(resetHtml, /getRegistrations/);
  assert.match(resetHtml, /caches\.delete/);
  assert.match(resetHtml, /Đã làm mới app/);

  const sw = readFileSync('coach/sw.js', 'utf8');
  assert.ok(sw.includes("const VERSION = 'dcoach-v92'"));
  assert.match(sw, /Promise\.allSettled/);
  const shellSlice = sw.slice(sw.indexOf('const SHELL ='), sw.indexOf('];'));
  assert.ok(!shellSlice.includes('/coach/reset.html'), 'reset.html không được đưa vào SHELL');
  assert.match(sw, /url\.pathname === '\/coach\/reset\.html'/);
  assert.doesNotMatch(sw, /\bcaches\.match\(/, 'Không dùng caches.match() toàn cục trong coach/sw.js');

  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const resetHdr = (vercel.headers || []).find((h) => h.source === '/coach/reset.html');
  assert.ok(resetHdr && resetHdr.headers.some((x) => x.key === 'Cache-Control' && x.value.includes('no-store')));

  const ver = JSON.parse(readFileSync('coach/version.json', 'utf8'));
  assert.equal(ver.version, 'v92');
  assert.equal(ver.swVersion, RUNNING_SW_VERSION);
  assert.equal(ver.appVersion, RUNNING_APP_VERSION);
  assert.equal(RUNNING_VERSION, 'v92');

  // DINO-063: manifest.json đồng bộ scope/start_url/id = '/coach', bỏ orientation; push.js & inbox.js dùng '/coach'
  const mf = JSON.parse(readFileSync('coach/manifest.json', 'utf8'));
  assert.equal(mf.id, '/coach');
  assert.equal(mf.start_url, '/coach');
  assert.equal(mf.scope, '/coach');
  assert.equal('orientation' in mf, false);

  const pushSrc = readFileSync('coach/js/lib/push.js', 'utf8');
  assert.equal(pushSrc.includes("getRegistration('/coach/')"), false);
  assert.equal(pushSrc.includes("scope: '/coach/'"), false);
  const inboxSrc = readFileSync('coach/js/views/coach/inbox.js', 'utf8');
  assert.equal(inboxSrc.includes("getRegistration('/coach/')"), false);
});
