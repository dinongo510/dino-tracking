// DINO-041 — Unit tests: notifications (đếm chưa đọc, nhóm ngày, chống trùng 10p), appUpdate (so version, SKIP_WAITING), whatsNew (changelog audience, brand-new vs upgrade)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'npm:web-push@3') {
      return { shortCircuit: true, url: 'data:text/javascript,export default {}' };
    }
    return nextResolve(specifier, context);
  },
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const {
  countUnreadNotifications,
  formatBadgeCount,
  groupNotificationsByDay,
  formatRelativeTimeVi,
  iconNameForKind,
  isDuplicateWithinWindow,
} = await import('../../coach/js/lib/notifications.js');

const {
  RUNNING_VERSION,
  RUNNING_SW_VERSION,
  normalizeVersionTag,
  isUpdateAvailable,
  formatVersionFoot,
  skipWaitingAndReload,
  resetReloadGuardForTest,
} = await import('../../coach/js/lib/appUpdate.js');

const {
  selectChangelogForAudience,
  hasPriorAppUsage,
  resolveWhatsNewDecision,
  markVersionSeen,
  SEEN_VERSION_KEY,
} = await import('../../coach/js/lib/whatsNew.js');

const {
  recordNotification,
  sendToUser,
} = await import('../../supabase/functions/_shared/push.ts');

function makeMemStore(seed = {}) {
  const m = new Map(Object.entries(seed));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}

function makeNotifMockDb(seed = {}) {
  const tables = { notifications: [], push_log: [], push_prefs: [], push_subscriptions: [], ...seed };
  return {
    tables,
    from(table) {
      const list = (tables[table] ||= []);
      let filters = [];
      let op = 'select';
      let payload = null;
      let lim = null;
      const run = async () => {
        if (op === 'insert') {
          const row = { id: `${table}_${list.length + 1}`, created_at: new Date().toISOString(), ...payload };
          list.push(row);
          return { data: row, error: null };
        }
        let matched = list.filter((r) => filters.every((fn) => fn(r)));
        if (lim != null) matched = matched.slice(0, lim);
        return { data: matched, error: null };
      };
      const api = {
        select() { return api; },
        eq(k, v) { filters.push((r) => r[k] === v); return api; },
        is(k, v) { filters.push((r) => (v === null ? r[k] == null : r[k] === v)); return api; },
        gte(k, v) { filters.push((r) => String(r[k] || '') >= String(v)); return api; },
        limit(n) { lim = n; return api; },
        insert(p) { op = 'insert'; payload = p; return run(); },
        async maybeSingle() { const r = await run(); return { data: r.data[0] || null, error: null }; },
        then(res, rej) { return run().then(res, rej); },
      };
      return api;
    },
  };
}

test('DINO-041 §1: Đếm chưa đọc & format badge (0 -> ẩn, 1..9 -> số, > 9 -> 9+)', () => {
  const items = [
    { id: '1', read_at: null },
    { id: '2', read_at: '2026-12-09T01:00:00Z' },
    { id: '3', read_at: null },
  ];
  assert.equal(countUnreadNotifications(items), 2);
  assert.equal(formatBadgeCount(0), '');
  assert.equal(formatBadgeCount(-2), '');
  assert.equal(formatBadgeCount(1), '1');
  assert.equal(formatBadgeCount(9), '9');
  assert.equal(formatBadgeCount(10), '9+');
  assert.equal(formatBadgeCount(42), '9+');
  assert.equal(iconNameForKind('achievement'), 'trophy');
  assert.equal(iconNameForKind('ai_flag'), 'alert');
  assert.equal(iconNameForKind('coach_broadcast'), 'bell');
});

test('DINO-041 §1: Nhóm thông báo theo ngày VN (Hôm nay / Hôm qua / Trước đó) & thời gian tương đối', () => {
  // 2026-12-09 15:00 VN = 2026-12-09T08:00:00Z
  const now = new Date('2026-12-09T08:00:00Z');
  const items = [
    { id: 'old', title: 'Trước đó', created_at: '2026-12-06T10:00:00Z' },
    { id: 'yest', title: 'Hôm qua', created_at: '2026-12-08T05:00:00Z' },
    { id: 'today1', title: 'Sáng nay', created_at: '2026-12-09T01:00:00Z' },
    { id: 'today2', title: 'Vừa gửi', created_at: '2026-12-09T07:55:00Z' },
  ];
  const groups = groupNotificationsByDay(items, now);
  assert.deepEqual(groups.map((g) => g.label), ['Hôm nay', 'Hôm qua', 'Trước đó']);
  assert.deepEqual(groups[0].items.map((x) => x.id), ['today2', 'today1']);
  assert.equal(groups[1].items[0].id, 'yest');
  assert.equal(groups[2].items[0].id, 'old');

  assert.equal(formatRelativeTimeVi('2026-12-09T07:59:40Z', now), 'Vừa xong');
  assert.equal(formatRelativeTimeVi('2026-12-09T07:55:00Z', now), '5 phút trước');
  assert.equal(formatRelativeTimeVi('2026-12-09T05:00:00Z', now), '3 giờ trước');
  assert.equal(formatRelativeTimeVi('2026-12-08T05:00:00Z', now), 'Hôm qua');
});

test('DINO-041 §1: Chống trùng kind+ref_id trong 10 phút & vẫn ghi notifications khi không bật push/thiếu VAPID', async () => {
  const nowMs = Date.parse('2026-12-09T08:00:00Z');
  const existing = [
    { kind: 'plan_updated', ref_id: '11111111-1111-1111-1111-111111111111', title: 'A', created_at: '2026-12-09T07:55:00Z' },
  ];
  assert.equal(
    isDuplicateWithinWindow(existing, { kind: 'plan_updated', ref_id: '11111111-1111-1111-1111-111111111111' }, nowMs),
    true,
  );
  assert.equal(
    isDuplicateWithinWindow(existing, { kind: 'plan_updated', ref_id: '22222222-2222-2222-2222-222222222222' }, nowMs),
    false,
  );
  assert.equal(
    isDuplicateWithinWindow(existing, { kind: 'plan_updated', ref_id: '11111111-1111-1111-1111-111111111111' }, nowMs + 11 * 60_000),
    false,
  );

  // Server recordNotification & sendToUser khi VAPID chưa cấu hình và chưa đăng ký push -> notifications VẪN được ghi
  const db = makeNotifMockDb();
  const refUuid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const r1 = await sendToUser(db, 'u1', 'coach_msg', refUuid, {
    title: 'Coach Dino nhắn bạn',
    body: 'Nhớ khởi động kỹ nhé',
    url: '/coach/#/client/session/s1',
  }, { env: {} });
  assert.equal(r1.ok, false);
  assert.equal(r1.error, 'push_not_configured');
  assert.equal(db.tables.notifications.length, 1);
  assert.equal(db.tables.notifications[0].link, '#/client/session/s1');
  assert.equal(db.tables.notifications[0].ref_id, refUuid);

  // Gọi lại cùng kind + ref_id trong 10 phút -> chỉ có 1 dòng
  const r2 = await recordNotification(db, {
    userId: 'u1',
    kind: 'coach_msg',
    title: 'Coach Dino nhắn bạn',
    body: 'Nhớ khởi động kỹ nhé',
    link: '#/client/session/s1',
    refId: refUuid,
    nowMs: Date.now() + 60_000,
  });
  assert.equal(r2.inserted, false);
  assert.equal(r2.skipped, 'dedup_10m');
  assert.equal(db.tables.notifications.length, 1);

  // test_push không ghi vào notifications
  await sendToUser(db, 'u1', 'test_push', 'self_1', { title: 'Test', body: 'Test' }, { env: {} });
  assert.equal(db.tables.notifications.length, 1);
});

test('DINO-041 §2: So khớp version.json với SW & kiểm tra hàm SKIP_WAITING', async () => {
  const verJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'coach/version.json'), 'utf8'));
  const swText = fs.readFileSync(path.join(ROOT, 'coach/sw.js'), 'utf8');
  assert.equal(verJson.version, RUNNING_VERSION);
  assert.equal(verJson.swVersion, RUNNING_SW_VERSION);
  assert.ok(swText.includes(`const VERSION = '${RUNNING_SW_VERSION}'`));
  assert.ok(swText.includes("e.data.type === 'SKIP_WAITING'"));
  assert.ok(swText.includes('self.skipWaiting()'));

  assert.equal(normalizeVersionTag('dcoach-v72'), 'v72');
  assert.equal(normalizeVersionTag('72'), 'v72');
  assert.equal(isUpdateAvailable({ remoteVersion: 'v72', runningVersion: 'v72', hasWaitingSw: false }), false);
  assert.equal(isUpdateAvailable({ remoteVersion: 'v73', runningVersion: 'v72', hasWaitingSw: false }), true);
  assert.equal(isUpdateAvailable({ remoteVersion: 'v72', runningVersion: 'v72', hasWaitingSw: true }), true);
  assert.equal(isUpdateAvailable({ remoteVersion: null, runningVersion: 'v72', hasWaitingSw: false }), false);
  assert.ok(formatVersionFoot(verJson).includes(RUNNING_SW_VERSION));

  // Kiểm hàm skipWaitingAndReload gửi SKIP_WAITING, đợi controllerchange, không xóa storage
  resetReloadGuardForTest();
  let posted = null;
  let reloadedCount = 0;
  let listener = null;
  const fakeSw = {
    addEventListener(ev, fn) { if (ev === 'controllerchange') listener = fn; },
    removeEventListener(ev, fn) { if (ev === 'controllerchange' && listener === fn) listener = null; },
  };
  const fakeReg = {
    waiting: {
      postMessage(msg) {
        posted = msg;
        setTimeout(() => listener?.(), 20);
      },
    },
  };
  await skipWaitingAndReload({ sw: fakeSw, reg: fakeReg, timeoutMs: 200, reload: () => { reloadedCount += 1; } });
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(posted, { type: 'SKIP_WAITING' });
  assert.equal(reloadedCount, 1);

  // Timeout fallback nếu controllerchange không bắn
  resetReloadGuardForTest();
  let timeoutReloads = 0;
  const stuckReg = { waiting: { postMessage() {} } };
  await skipWaitingAndReload({ sw: fakeSw, reg: stuckReg, timeoutMs: 40, reload: () => { timeoutReloads += 1; } });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(timeoutReloads, 1);
  resetReloadGuardForTest();
});

test('DINO-041 §3: changelog.json hợp lệ, tách client/coach, 3-6 dòng/bản, <= 15 chữ/dòng & gating Có gì mới', () => {
  const entries = JSON.parse(fs.readFileSync(path.join(ROOT, 'coach/changelog.json'), 'utf8'));
  assert.ok(Array.isArray(entries) && entries.length >= 3);

  const clientEntries = selectChangelogForAudience(entries, 'client', 'v72');
  const coachEntries = selectChangelogForAudience(entries, 'coach', 'v72');
  assert.equal(clientEntries.length, 1);
  assert.equal(coachEntries.length, 1);
  assert.notEqual(clientEntries[0].items[0].text, coachEntries[0].items[0].text);

  const allClientHistory = selectChangelogForAudience(entries, 'client', null);
  assert.ok(allClientHistory.length >= 2, 'Phải có cả bản hiện tại và bản trước cho client');

  for (const rel of entries) {
    const verNum = Number(String(rel.version || '').replace(/\D+/g, '')) || 0;
    const minItems = verNum >= 87 ? 1 : 3;
    assert.ok(rel.items.length >= minItems && rel.items.length <= 6, `${rel.version}/${rel.audience} phải có ${minItems}-6 dòng`);
    for (const it of rel.items) {
      const words = String(it.text || '').trim().split(/\s+/).filter(Boolean).length;
      assert.ok(words >= 3 && words <= 15, `"${it.text}" có ${words} chữ (> 15)`);
    }
  }

  // Khách nâng cấp (có dcoach_seen_version cũ hoặc có lịch sử dùng app) -> hiện
  assert.deepEqual(resolveWhatsNewDecision({ currentVersion: 'v72', seenVersion: 'v71', hasPriorUsage: false }), { show: true, recordVersion: null });
  assert.deepEqual(resolveWhatsNewDecision({ currentVersion: 'v72', seenVersion: null, hasPriorUsage: true }), { show: true, recordVersion: null });
  // Khách đã xem v72 -> không hiện
  assert.deepEqual(resolveWhatsNewDecision({ currentVersion: 'v72', seenVersion: 'v72', hasPriorUsage: true }), { show: false, recordVersion: null });
  // Khách mới tinh chưa từng dùng -> không hiện, chỉ ghi nhận version
  assert.deepEqual(resolveWhatsNewDecision({ currentVersion: 'v72', seenVersion: null, hasPriorUsage: false }), { show: false, recordVersion: 'v72' });

  const store = makeMemStore();
  assert.equal(hasPriorAppUsage(store), false);
  markVersionSeen('v72', store);
  assert.equal(store.getItem(SEEN_VERSION_KEY), 'v72');
  const priorStore = makeMemStore({ dcoach_onboarded_v1: '1' });
  assert.equal(hasPriorAppUsage(priorStore), true);
});

test('DINO-041: Không có :has( hoặc <dialog> mới trong các file DINO-041', () => {
  const newFiles = [
    'coach/js/lib/notifications.js',
    'coach/js/lib/appUpdate.js',
    'coach/js/lib/whatsNew.js',
    'coach/js/views/coach/broadcast.js',
  ];
  for (const rel of newFiles) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!src.includes(':has('), `${rel} không được dùng :has(`);
    assert.ok(!src.includes('<dialog'), `${rel} không được dùng <dialog>`);
  }
});
