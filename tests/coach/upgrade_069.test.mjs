// DINO-069 — Unit tests: badge payload trên push server, SW push handler & app visibility/ui note
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'npm:web-push@3') {
      return { shortCircuit: true, url: 'data:text/javascript,export default {}' };
    }
    return nextResolve(specifier, context);
  },
});

const ROOT = path.resolve(import.meta.dirname, '..', '..');

const {
  buildPushPayload,
  computePushBadgeForRecipient,
  sendToUser,
} = await import('../../supabase/functions/_shared/push.ts');

const { VAPID_PUBLIC_KEY } = await import('../../coach/js/config.js');

function makeDb(tables = {}) {
  const store = structuredClone(tables);
  const query = (table) => {
    const ops = [];
    const exec = async () => {
      const rows = (store[table] || []).filter((r) => ops.every((fn) => fn(r)));
      return { data: rows, error: null };
    };
    const q = {
      select: () => q,
      eq: (k, v) => { ops.push((r) => r?.[k] === v); return q; },
      neq: (k, v) => { ops.push((r) => r?.[k] !== v); return q; },
      is: (k, v) => { ops.push((r) => (v === null ? r?.[k] == null : r?.[k] === v)); return q; },
      in: (k, vs) => { ops.push((r) => vs.includes(r?.[k])); return q; },
      gte: (k, v) => { ops.push((r) => String(r?.[k] || '') >= String(v)); return q; },
      limit: () => q,
      maybeSingle: async () => {
        const res = await exec();
        return { data: res.data[0] || null, error: null };
      },
      insert: async (row) => {
        const arr = (store[table] ||= []);
        const list = Array.isArray(row) ? row : [row];
        arr.push(...list);
        return { data: list, error: null };
      },
      update: (patch) => {
        const uOps = [...ops];
        return {
          eq: (k, v) => {
            uOps.push((r) => r?.[k] === v);
            for (const r of store[table] || []) {
              if (uOps.every((fn) => fn(r))) Object.assign(r, patch);
            }
            return Promise.resolve({ error: null });
          },
        };
      },
      delete: () => ({
        eq: (k, v) => {
          store[table] = (store[table] || []).filter((r) => r?.[k] !== v);
          return Promise.resolve({ error: null });
        },
      }),
      then: (resolve, reject) => exec().then(resolve, reject),
    };
    return q;
  };
  return { from: query };
}

test('DINO-069: buildPushPayload & computePushBadgeForRecipient tính badge / badge_delta đúng vai trò', async () => {
  const pNum = buildPushPayload({ title: 'T', body: 'B', badge: 5 });
  assert.equal(pNum.badge, 5);
  assert.equal(pNum.badge_delta, undefined);

  const pDelta = buildPushPayload({ title: 'T', body: 'B', badgeDelta: 1 });
  assert.equal(pDelta.badge_delta, 1);
  assert.equal(pDelta.badge, undefined);

  const db = makeDb({
    alerts: [{ id: 'al1', client_id: 'a1', resolved_at: null }],
    weekly_checkins: [{ id: 'ci1', client_id: 'a1', coach_reply: null }],
    messages: [{ id: 'm1', client_id: 'a1', context_id: 's1', author_id: 'a1', read_at: null }],
    session_feedback: [{ session_id: 's1', client_id: 'a1', coach_reviewed: false }],
    profiles: [{ id: 'c1', role: 'coach' }, { id: 'a1', role: 'client' }],
    sessions: [],
    push_subscriptions: [{ id: 'sub1', user_id: 'c1', endpoint: 'https://push.test/c1', p256dh: 'p', auth: 'a' }],
    push_log: [],
    push_prefs: [],
  });

  const coachBadge = await computePushBadgeForRecipient(db, 'c1', 'session_done');
  assert.equal(coachBadge.badge, 4);

  const clientBadge = await computePushBadgeForRecipient(db, 'a1', 'coach_msg');
  assert.equal(clientBadge.badge, 1);

  const fallbackBadge = await computePushBadgeForRecipient(makeDb({}), 'c1', 'session_done');
  assert.equal(fallbackBadge.badgeDelta, 1);

  const sentPayloads = [];
  const mockWp = {
    setVapidDetails() {},
    async sendNotification(_sub, str) { sentPayloads.push(JSON.parse(str)); },
  };
  await sendToUser(db, 'c1', 'session_done', 's1', { title: 'Xong buổi', body: 'Khách A vừa tập xong' }, {
    env: { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: 'priv' },
    webpush: mockWp,
    skipNotification: true,
  });
  assert.equal(sentPayloads.length, 1);
  assert.equal(sentPayloads[0].badge, 4);
});

test('DINO-069: sw.js handler push cập nhật setAppBadge(n) TRƯỚC showNotification và hỗ trợ badge_delta + clear', async () => {
  const swSrc = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  const calls = [];
  const listeners = {};
  const ctx = {
    URL,
    Promise,
    console,
    navigator: {},
    location: { origin: 'https://dinomet.test', pathname: '/coach/sw.js' },
    self: null,
    caches: { open: async () => ({ match: async () => null, add: async () => {}, put: async () => {} }), keys: async () => [] },
    addEventListener: (ev, fn) => { listeners[ev] = fn; },
    registration: {
      setAppBadge: async (n) => { calls.push(['setAppBadge', n]); },
      clearAppBadge: async () => { calls.push(['clearAppBadge']); },
      showNotification: async (title) => { calls.push(['showNotification', title]); },
    },
    clients: { matchAll: async () => [] },
  };
  ctx.self = ctx;
  vm.runInNewContext(swSrc, ctx);
  assert.equal(typeof listeners.push, 'function');

  // 1) Có badge = 3
  let p1 = null;
  listeners.push({
    data: { json: () => ({ title: 'Việc mới', body: '3 việc chờ', badge: 3 }) },
    waitUntil: (p) => { p1 = p; },
  });
  await p1;
  assert.deepEqual(calls, [['setAppBadge', 3], ['showNotification', 'Việc mới']]);

  // 2) Fallback badge_delta = 1
  calls.length = 0;
  let p2 = null;
  listeners.push({
    data: { json: () => ({ title: 'Tin mới', body: 'Coach nhắn', badge_delta: 1 }) },
    waitUntil: (p) => { p2 = p; },
  });
  await p2;
  assert.deepEqual(calls, [['setAppBadge', 1], ['showNotification', 'Tin mới']]);

  // 3) badge = 0 -> clearAppBadge
  calls.length = 0;
  let p3 = null;
  listeners.push({
    data: { json: () => ({ title: 'Đã xem', body: 'Trống', badge: 0 }) },
    waitUntil: (p) => { p3 = p; },
  });
  await p3;
  assert.deepEqual(calls, [['clearAppBadge'], ['showNotification', 'Đã xem']]);
});

test('DINO-069: app.js bắt visibilitychange & ui.js có dòng giải thích Badge cài app', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'coach/js/app.js'), 'utf8');
  const uiSrc = fs.readFileSync(path.join(ROOT, 'coach/js/ui.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');

  assert.ok(appSrc.includes('visibilitychange') && appSrc.includes('hidden') && appSrc.includes('visible'));
  assert.ok(appSrc.includes('refreshAppBadgeForProfile'));
  assert.ok(uiSrc.includes('Số trên biểu tượng cần cài app ra màn hình chính và bật thông báo; Android có thể chỉ hiện chấm.'));
  assert.ok(swSrc.includes('refreshBadge: true'));
});
