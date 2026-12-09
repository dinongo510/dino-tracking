// DINO-040 — Unit tests: logoutEverywhere, push SW timeouts, watchGuide, seamless Neon HSL slider & swatches
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { logoutEverywhere, JUST_LOGGED_OUT_KEY } from '../../coach/js/auth.js';
import { getSwRegistration, getSubscriptionStatus } from '../../coach/js/lib/push.js';
import { WATCH_GUIDE_STEPS } from '../../coach/js/lib/watchGuide.js';
import {
  RANGE_MIN,
  RANGE_MAX,
  QUICK_SWATCHES,
  parseRangeValue,
  computeLightAccentTokens,
  contrastRatio,
  hslToHex,
} from '../../coach/js/lib/theme.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function makeMemStore(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
    _map: m,
  };
}

test('DINO-040 §1: logoutEverywhere không kẹt khi push treo, gọi local signOut, xoá token phiên & giữ cài đặt UI/âm thanh/tour', async () => {
  const localStore = makeMemStore({
    'dcoach_auth': '{"access_token":"tok"}',
    'sb-dxstzdjesigffmfrtfgf-auth-token': '{"access_token":"tok2"}',
    'dcoach_self': '1',
    'dcoach_self_mode': 'true',
    'dcoach_active_session': '{"id":"s1"}',
    'dcoach_hue': '175',
    'dcoach_skin': 'neon',
    'dcoach_sound': 'off',
    'dcoach_tour_done_client_app_tour': '2026-12-08',
  });
  const sessionStore = makeMemStore({
    'fake_tab_auth': '{"user":{"id":"a1"}}',
    'dcoach_avatar_cache': '{"a":"b"}',
    'dcoach_client_tab_a1': 'plan',
  });
  const calls = [];
  let navigatedTo = null;
  const t0 = Date.now();
  await logoutEverywhere({
    pushTimeoutMs: 60,
    unsubscribePush: () => new Promise(() => {}), // treo vĩnh viễn
    signOutClient: async () => ({
      auth: {
        signOut: async ({ scope } = {}) => {
          calls.push(scope);
          if (scope === 'global') throw new Error('network error');
          return { error: null };
        },
      },
    }),
    localStore,
    sessionStore,
    navigate: (url) => { navigatedTo = url; },
  });
  const elapsed = Date.now() - t0;
  assert.ok(elapsed < 1000, `logoutEverywhere phải vượt qua push treo nhanh (${elapsed}ms)`);
  assert.ok(calls.includes('local'), 'Phải gọi signOut({ scope: "local" })');
  assert.equal(navigatedTo, '/coach/#/login');
  assert.equal(localStore.getItem('dcoach_auth'), null);
  assert.equal(localStore.getItem('sb-dxstzdjesigffmfrtfgf-auth-token'), null);
  assert.equal(localStore.getItem('dcoach_self'), null);
  assert.equal(localStore.getItem('dcoach_self_mode'), null);
  assert.equal(localStore.getItem('dcoach_active_session'), null);
  assert.equal(sessionStore.getItem('fake_tab_auth'), null);
  assert.equal(sessionStore.getItem('dcoach_avatar_cache'), null);
  assert.equal(sessionStore.getItem('dcoach_client_tab_a1'), null);
  assert.equal(sessionStore.getItem(JUST_LOGGED_OUT_KEY), '1');
  // Cài đặt giao diện / âm thanh / tour phải được giữ nguyên
  assert.equal(localStore.getItem('dcoach_hue'), '175');
  assert.equal(localStore.getItem('dcoach_skin'), 'neon');
  assert.equal(localStore.getItem('dcoach_sound'), 'off');
  assert.equal(localStore.getItem('dcoach_tour_done_client_app_tour'), '2026-12-08');
});

test('DINO-040 §2: getSwRegistration & getSubscriptionStatus thoát nhanh khi serviceWorker.ready treo', async () => {
  const mockReg = { pushManager: { getSubscription: async () => ({ endpoint: 'https://push.test/1' }) } };
  let registeredUrl = null;
  const hangingSw = {
    ready: new Promise(() => {}), // treo vĩnh viễn
    getRegistration: async () => null,
    register: async (url) => {
      registeredUrl = url;
      return mockReg;
    },
  };
  const reg = await getSwRegistration({ timeoutMs: 40, registerTimeoutMs: 80, sw: hangingSw });
  assert.equal(reg, mockReg);
  assert.equal(registeredUrl, '/coach/sw.js');

  const st = await getSubscriptionStatus({
    timeoutMs: 40,
    registerTimeoutMs: 80,
    sw: hangingSw,
    supported: true,
    iosNotInstalled: false,
    permission: 'granted',
  });
  assert.equal(st.subscribed, true);
  assert.equal(st.swError, false);

  const deadSw = {
    ready: new Promise(() => {}),
    getRegistration: async () => null,
    register: async () => null,
  };
  const stErr = await getSubscriptionStatus({
    timeoutMs: 30,
    registerTimeoutMs: 40,
    sw: deadSw,
    supported: true,
    iosNotInstalled: false,
    permission: 'default',
  });
  assert.equal(stErr.subscribed, false);
  assert.equal(stErr.swError, true);
});

test('DINO-040 §3: watchGuide có đủ 5 bước (Intervals, Zepp OS 5, Apple Watch, Athlete ID/API Key, sync) và SW là dcoach-v71', () => {
  assert.equal(WATCH_GUIDE_STEPS.length, 5);
  const fullText = WATCH_GUIDE_STEPS.map((s) => `${s.title} ${s.body}`).join('\n');
  assert.match(fullText, /intervals\.icu/i);
  assert.match(fullText, /Zepp.*OS\s*5/i);
  assert.match(fullText, /Apple Watch/i);
  assert.match(fullText, /HealthFit|RunGap/);
  assert.match(fullText, /Athlete ID/);
  assert.match(fullText, /API Key/);

  const swSrc = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  const m = swSrc.match(/const VERSION = 'dcoach-v(\d+)'/);
  assert.ok(m && Number(m[1]) >= 71, 'SW VERSION phải từ dcoach-v71 trở lên');
  assert.ok(swSrc.includes('/coach/js/lib/watchGuide.js'));
});

test('DINO-040 §4: dải màu HSL liên tục mọi điểm, quick swatches đúng thứ tự & độ tương phản Light mode >= 4.5:1', () => {
  assert.equal(QUICK_SWATCHES.length, 8);
  assert.equal(QUICK_SWATCHES[0].hue, 355);
  assert.equal(QUICK_SWATCHES[1].mono, 'white');
  assert.equal(QUICK_SWATCHES[2].mono, 'black');
  for (const sw of QUICK_SWATCHES) {
    assert.match(sw.hex, /^#[0-9a-f]{6}$/i);
  }
  // Nội suy liên tục không có khối phẳng giữa -30 và 0, hay 359 và 389
  const sValues = [-30, -20, -10, 0].map((v) => parseRangeValue(v).s);
  assert.ok(sValues[0] < sValues[1] && sValues[1] < sValues[2] && sValues[2] < sValues[3]);
  const lDark = [359, 369, 379, 389].map((v) => parseRangeValue(v).l);
  assert.ok(lDark[0] > lDark[1] && lDark[1] > lDark[2] && lDark[2] > lDark[3]);

  // Mọi điểm trên dải giữ độ tương phản chữ >= 4.5:1 trên nền sáng
  for (let v = RANGE_MIN; v <= RANGE_MAX; v += 15) {
    const p = parseRangeValue(v);
    const tok = computeLightAccentTokens(p.hue ?? 355, p.mono, p.s, p.l);
    assert.ok(contrastRatio(tok.tint, '#f0eeec') >= 4.5, `v=${v} tint contrast < 4.5`);
    assert.ok(contrastRatio(tok.btnFg, tok.btn1) >= 4.5, `v=${v} btn contrast < 4.5`);
    if (!p.mono) {
      assert.match(hslToHex(p.hue, p.s, p.l), /^#[0-9a-f]{6}$/);
    }
  }
});
