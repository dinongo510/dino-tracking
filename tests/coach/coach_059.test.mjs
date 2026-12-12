// DINO-059 — Unit tests: "Tập của tôi", Hộp việc thông minh, UI sạch mobile & desktop
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  INBOX_FILTER_KEY,
  readInboxFilter,
  saveInboxFilter,
  sessionFlagReasons,
  isNormalSession,
  isOlderThan7Days,
  groupSessionsByClient,
  classifyInboxData,
} from '../../coach/js/lib/inboxModel.js';
import { selfMode, setSelfMode, SELF_KEY, LEGACY_SELF_KEY } from '../../coach/js/lib/packages.js';

function makeMemStore(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m.entries()),
  };
}

test('inboxModel: phân loại buổi Bình thường vs Bất thường & lý do gắn cờ', () => {
  const normalFb = { completed: true, session_rpe: 7.5, pain: [], readiness: { level: 'green' } };
  assert.equal(isNormalSession(normalFb), true);
  assert.deepEqual(sessionFlagReasons(normalFb), []);

  // RPE <= 8 vẫn bình thường; RPE > 8 là bất thường
  assert.equal(isNormalSession({ ...normalFb, session_rpe: 8 }), true);
  assert.equal(isNormalSession({ ...normalFb, session_rpe: 8.5 }), false);
  assert.deepEqual(sessionFlagReasons({ ...normalFb, session_rpe: 8.5 }), ['RPE 8,5']);

  // Đau trước buổi vẫn tập xong -> Tập khi đang đau
  const painPre = { ...normalFb, readiness: { level: 'yellow', pain: ['Vai'] } };
  assert.equal(isNormalSession(painPre), false);
  assert.ok(sessionFlagReasons(painPre).includes('Tập khi đang đau'));

  // Đau sau buổi -> Có đau
  const painPost = { ...normalFb, pain: ['Khớp gối'] };
  assert.equal(isNormalSession(painPost), false);
  assert.ok(sessionFlagReasons(painPost).includes('Có đau'));

  // Readiness đỏ -> bất thường
  assert.equal(isNormalSession({ ...normalFb, readiness: { level: 'red' } }), false);
  assert.ok(sessionFlagReasons({ ...normalFb, readiness: { level: 'red' } }).includes('Readiness thấp'));

  // Đổi bài vì đau -> bất thường
  assert.equal(isNormalSession(normalFb, { painSwap: true }), false);
  assert.ok(sessionFlagReasons(normalFb, { painSwap: true }).includes('Đổi bài vì đau'));

  // Có tin chưa đọc gắn buổi -> không tính bình thường
  assert.equal(isNormalSession(normalFb, { hasUnread: true }), false);
});

test('inboxModel: 10 khách x 3 buổi (2 bất thường), gom theo khách, cũ >7 ngày & badge', () => {
  const clients = Array.from({ length: 10 }, (_, i) => ({ id: `c${i + 1}`, full_name: `Khách ${i + 1}` }));
  const name = (id) => clients.find((c) => c.id === id)?.full_name || 'Khách';
  const S = new Map();
  const fbs = [];
  const sevenDaysAgo = '2026-12-05';

  for (let ci = 1; ci <= 10; ci++) {
    for (let si = 1; si <= 3; si++) {
      const sid = `s-${ci}-${si}`;
      // Cho buổi si=3 của Khách 10 cũ >7 ngày (2026-12-01), các buổi khác trong 7 ngày
      const scheduled_on = (ci === 10 && si === 3) ? '2026-12-01' : `2026-12-0${6 + si}`;
      S.set(sid, { id: sid, title: `Buổi ${si}`, day_no: si, scheduled_on });
      const isPain = ci === 1 && si === 1;
      const isHighRpe = ci === 2 && si === 2;
      fbs.push({
        session_id: sid,
        client_id: `c${ci}`,
        completed: true,
        session_rpe: isHighRpe ? 9 : 7,
        pain: isPain ? ['Lưng dưới'] : [],
        readiness: { level: 'green' },
        created_at: `${scheduled_on}T10:00:00Z`,
      });
    }
  }

  const out = classifyInboxData({
    clients,
    fbs,
    S,
    name,
    unread: { 's-3-1': 2 },
    cks: [{ id: 'ck1', client_id: 'c4' }],
    alerts: [],
    aiFlagged: [],
    backupDue: false,
    painSwapSessions: new Set(),
    other: [],
    sevenDaysAgo,
  });

  // Tổng 30 buổi: 2 bất thường trong 7 ngày (c1 đau, c2 RPE 9), 1 bình thường gắn tin chưa đọc (c3 s-3-1) -> 3 urgentSessions
  // 1 buổi cũ >7 ngày (c10 s-3-3) -> olderSessions (1)
  // Còn lại 26 buổi bình thường trong 7 ngày -> normalSessions
  assert.equal(out.sessionRecords.length, 30);
  assert.equal(out.urgentSessions.length, 3);
  assert.equal(out.olderSessions.length, 1);
  assert.equal(out.normalSessions.length, 26);

  // Badge chỉ đếm: msg (1) + checkin (1) + buổi bất thường (2) = 4; KHÔNG đếm trùng tin chưa đọc và KHÔNG cộng 26 buổi bình thường
  assert.equal(out.badgeCount, 4);

  // Khách 4 (3 buổi bình thường trong 7 ngày) gom 1 nhóm với summaryText chứa "3 buổi chưa xem · RPE TB 7"
  const c4Group = out.normalClientGroups.find((g) => g.clientId === 'c4');
  assert.ok(c4Group);
  assert.equal(c4Group.count, 3);
  assert.equal(c4Group.avgRpe, 7);
  assert.match(c4Group.summaryText, /3 buổi chưa xem · RPE TB 7/);

  // isOlderThan7Days check
  assert.equal(isOlderThan7Days('2026-12-01', sevenDaysAgo), true);
  assert.equal(isOlderThan7Days('2026-12-05', sevenDaysAgo), false);
});

test('inboxModel: lưu/đọc bộ lọc nhanh dcoach_inbox_filter', () => {
  const store = makeMemStore();
  assert.equal(readInboxFilter(store), 'all');
  assert.equal(saveInboxFilter('checkin', store), 'checkin');
  assert.equal(store.getItem(INBOX_FILTER_KEY), 'checkin');
  assert.equal(readInboxFilter(store), 'checkin');
  assert.equal(saveInboxFilter('invalid', store), 'all');
});

test('inboxModel: groupSessionsByClient sắp xếp khách bất thường lên đầu', () => {
  const recs = [
    { sessionId: 'a', clientId: 'c1', date: '2026-12-10', rpe: 7, flags: [], normal: true },
    { sessionId: 'b', clientId: 'c2', date: '2026-12-09', rpe: 9.5, flags: ['RPE 9,5'], normal: false },
  ];
  const grps = groupSessionsByClient(recs, (id) => (id === 'c1' ? 'An' : 'Bình'));
  assert.equal(grps[0].clientId, 'c2');
});

test('packages: selfMode đọc cả khóa mới dcoach_self lẫn khóa cũ dcoach_self_mode & setSelfMode đồng bộ', () => {
  const s1 = makeMemStore({ [SELF_KEY]: '1' });
  assert.equal(selfMode(s1), true);

  const s2 = makeMemStore({ [LEGACY_SELF_KEY]: 'true' });
  assert.equal(selfMode(s2), true);

  const s3 = makeMemStore({ [SELF_KEY]: '1', [LEGACY_SELF_KEY]: 'true' });
  setSelfMode(false, s3);
  assert.equal(selfMode(s3), false);
  assert.equal(s3.getItem(SELF_KEY), null);
  assert.equal(s3.getItem(LEGACY_SELF_KEY), null);

  setSelfMode(true, s3);
  assert.equal(selfMode(s3), true);
  assert.equal(s3.getItem(SELF_KEY), '1');
});

test('Tập của tôi: home, deskHome, inbox, broadcast loại trừ profile.id; client.js ẩn mục không áp dụng', () => {
  const home = readFileSync('coach/js/views/coach/home.js', 'utf8');
  const deskHome = readFileSync('coach/js/views/coach/deskHome.js', 'utf8');
  const inbox = readFileSync('coach/js/views/coach/inbox.js', 'utf8');
  const broadcast = readFileSync('coach/js/views/coach/broadcast.js', 'utf8');
  const clientView = readFileSync('coach/js/views/coach/client.js', 'utf8');

  assert.match(home, /selfPinnedCard/);
  assert.match(home, /c\.id !== profile\.id/);
  assert.match(deskHome, /dkSelfBody/);
  assert.match(deskHome, /pinnedSelfRowHtml/);
  assert.match(inbox, /c\.id !== profile\.id/);
  assert.match(broadcast, /c\.id !== profile\.id/);

  assert.match(clientView, /const isSelfProfile = id === profile\.id/);
  assert.match(clientView, /btnEnterSelfMode/);
  assert.match(clientView, /!isSelfProfile/);
  assert.match(clientView, /hscroll-wrap/);
});

test('ui.js, desktop.js, cmdk.js & client/home.js dùng selfMode() thay vì đọc trực tiếp khóa cũ', () => {
  for (const f of [
    'coach/js/ui.js',
    'coach/js/lib/desktop.js',
    'coach/js/lib/cmdk.js',
    'coach/js/views/client/home.js',
  ]) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /selfMode\(/, `${f} phải gọi selfMode()`);
    assert.doesNotMatch(src, /dcoach_self_mode/, `${f} không được đọc trực tiếp khóa cũ dcoach_self_mode`);
  }
});

test('UI Coach sạch: plan rút gọn nút, session accordion + bảng desktop, không :has(, không <dialog>', () => {
  const plan = readFileSync('coach/js/views/coach/plan.js', 'utf8');
  const session = readFileSync('coach/js/views/coach/session.js', 'utf8');
  const deskCss = readFileSync('coach/css/desktop.css', 'utf8');
  const ver = JSON.parse(readFileSync('coach/version.json', 'utf8'));
  const sw = readFileSync('coach/sw.js', 'utf8');
  const log = JSON.parse(readFileSync('coach/changelog.json', 'utf8'));

  assert.match(plan, /more-menu/);
  assert.match(plan, /week-empty-row/);
  assert.match(plan, /plan-week-grid/);
  assert.match(session, /session-item-card/);
  assert.match(session, /class="item-advanced"/);
  assert.match(session, /ses-tbl/);
  assert.match(session, /session-save-bar/);
  assert.match(deskCss, /\.plan-week-grid/);
  assert.match(deskCss, /\.ses-tbl/);

  for (const f of ['coach/js/views/coach/inbox.js', 'coach/js/views/coach/deskInbox.js', 'coach/js/views/coach/deskHome.js', 'coach/js/lib/inboxModel.js']) {
    const s = readFileSync(f, 'utf8');
    assert.doesNotMatch(s, /:has\(/, `${f} không dùng CSS :has() trong JS`);
    assert.doesNotMatch(s, /<dialog/, `${f} không dùng <dialog>`);
  }
  assert.doesNotMatch(plan, /:has\(/, 'plan.js không dùng CSS :has() trong JS');
  assert.doesNotMatch(session, /:has\(/, 'session.js không dùng CSS :has() trong JS');
  assert.doesNotMatch(readFileSync('coach/js/views/coach/client.js', 'utf8'), /:has\(/, 'client.js không dùng CSS :has() trong JS');

  assert.equal(ver.version, 'v85');
  assert.equal(ver.appVersion, '0.53');
  assert.match(sw, /VERSION = 'dcoach-v85'/);
  assert.match(sw, /\/coach\/js\/lib\/inboxModel\.js/);
  assert.match(readFileSync('coach/js/lib/appUpdate.js', 'utf8'), /RUNNING_VERSION = 'v85'/);
  assert.equal(log[0].version, 'v85');
});
