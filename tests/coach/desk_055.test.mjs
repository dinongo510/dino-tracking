// DINO-055 — Bàn làm việc coach + Hộp việc chia đôi (chỉ máy tính)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { weekDots, classify, buildDeskRows, readSeen, toggleSeen, DESK_VIEWS, deskHomeHtml } from '../../coach/js/views/coach/deskHome.js';
import { inboxItems } from '../../coach/js/views/coach/deskInbox.js';

const today = '2026-12-11';
const mem = () => { const m = {}; return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } }; };

test('weekDots: 7 ô cũ → mới; đã tập / bỏ buổi / hôm nay / ngoài lịch / nghỉ', () => {
  const sess = [
    { id: 's1', client_id: 'a', scheduled_on: '2026-12-07', adhoc: false },
    { id: 's2', client_id: 'a', scheduled_on: '2026-12-09', adhoc: false },
    { id: 's3', client_id: 'a', scheduled_on: '2026-12-11', adhoc: false },
  ];
  const fb = [{ session_id: 's1', client_id: 'a', completed: true }];
  const logs = [{ client_id: 'a', done: true, logged_at: '2026-12-10T03:00:00Z' }];
  const d = weekDots({ clientId: 'a', sess, fb, logs, today });
  assert.equal(d.length, 7);
  assert.equal(d[0].date, '2026-12-05');
  assert.deepEqual(d.map((x) => x.st), ['rest', 'rest', 'ok', 'rest', 'miss', 'extra', 'today']);
});

test('classify + buildDeskRows: góc nhìn đúng, khách có cảnh báo điểm cao hơn', () => {
  const rows = [
    { id: 'a', name: 'A', status: 'active', since: 3, pkgWarn: false },
    { id: 'b', name: 'B', status: 'active', since: null, pkgWarn: true },
    { id: 'c', name: 'C', status: 'active', since: 2 },
  ];
  const groups = [{ clientId: 'b', level: 'high', reasons: [{}, {}], topItem: { label: 'Báo đau', score: 100 } }];
  const data = buildDeskRows({ rows, clients: [], activatedIds: new Set(['a', 'b']), groups, sess: [], fb: [], logs: [{ client_id: 'a', logged_at: '2026-12-10T01:00:00Z' }], today });
  const by = Object.fromEntries(data.map((d) => [d.row.id, d]));
  assert.equal(by.b.views.attn, true);
  assert.equal(by.b.views.pkg, true);
  assert.equal(by.b.views.ci, true);
  assert.equal(by.a.views.ok, true);
  assert.equal(by.a.views.idle, false);
  assert.equal(by.c.views.invite, true);
  assert.ok(by.b.score > by.a.score);
  assert.equal(classify({ row: { id: 'z', status: 'paused' }, group: null, activated: true, logs: [], today }).ok, false);
});

test('đánh dấu "đã xem tuần này": bật/tắt, chỉ giữ tuần hiện tại', () => {
  const st = mem();
  assert.equal(toggleSeen(today, 'a', st), true);
  assert.equal(readSeen(today, st).has('a'), true);
  assert.equal(readSeen('2026-12-15', st).has('a'), false); // tuần sau tự sạch
  assert.equal(toggleSeen(today, 'a', st), false);
  assert.equal(readSeen(today, st).size, 0);
});

test('deskHomeHtml: có đủ góc nhìn kèm số, bảng, khung phải, giữ id nút dùng chung', () => {
  const html = deskHomeHtml({ rows: [{ id: 'a', name: 'A', status: 'active', since: 1, trend: {} }], clients: [{ id: 'a' }], activatedIds: new Set(['a']), active: 1, needAttention: 0, groups: [], sess: [], fb: [], logs: [], avatarMap: {}, today });
  for (const v of DESK_VIEWS) assert.ok(html.includes(`data-dk-view="${v.id}"`), v.id);
  for (const id of ['deskHome', 'dkBody', 'dkPanel', 'dkSearch', 'btnInvite', 'btnCoachBroadcast', 'self', 'out']) assert.ok(html.includes(`id="${id}"`), id);
});

test('inboxItems: phẳng, đúng thứ tự ưu tiên, bỏ trùng theo đường dẫn', () => {
  const D = {
    name: (id) => ({ a: 'A', b: 'B' }[id] || 'Khách'),
    S: new Map([['s1', { title: 'Full body A', scheduled_on: '2026-12-10' }]]),
    aiFlagged: [], alerts: [{ id: 'al1', client_id: 'a', kind: 'missed', message: 'Bỏ 2/3 buổi', ref_id: null }],
    unreviewedAdhoc: [], adhocFbMap: new Map(),
    unread: { s1: [{ client_id: 'b', body: 'Em đau gối' }] },
    other: [], cks: [{ id: 'ck1', client_id: 'a', week_start: '2026-11-30', sessions_pct: 50, eat_pct: 40 }],
    fbs: [{ session_id: 's1', client_id: 'b', completed: true, session_rpe: 8, readiness: { pain: ['Gối'] } }],
    painSwapSessions: new Set(),
  };
  const it = inboxItems(D);
  assert.deepEqual(it.map((x) => x.group), ['Cảnh báo', 'Tin chưa đọc', 'Check-in chờ trả lời']);
  assert.equal(it[0].alertId, 'al1');
  assert.equal(it[1].href, '#/coach/review/s1');
  assert.equal(it[1].count, 1);
});

test('điện thoại không đi qua bàn làm việc: home/inbox chỉ gọi khi isDesktop()', () => {
  const home = readFileSync('coach/js/views/coach/home.js', 'utf8');
  assert.match(home, /const desk = isDesktop\(\);/);
  assert.match(home, /render\(desk \? deskHomeHtml\(/);
  const inbox = readFileSync('coach/js/views/coach/inbox.js', 'utf8');
  assert.match(inbox, /if \(isDesktop\(\)\) \{\r?\n    try \{ const \{ deskInboxView \} = await import/);
  const sw = readFileSync('coach/sw.js', 'utf8');
  for (const f of ['deskHome.js', 'deskInbox.js']) assert.ok(sw.includes(`/coach/js/views/coach/${f}`), f);
});
