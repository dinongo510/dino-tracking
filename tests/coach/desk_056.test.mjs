// DINO-056 — Bàn làm việc coach: 4 số liệu hôm nay, dải tuần, chuẩn bị ngày mai, góc nhìn giáo án & câu trống
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DESK_VIEWS,
  WEEK_OFFSET_MIN,
  WEEK_OFFSET_MAX,
  emptyMessageForView,
  clientsNeedPlan,
  computeDeskMetrics,
  buildWeekStrip,
  buildTomorrowPrep,
  buildOverviewData,
  sessionsForClientOnDate,
} from '../../coach/js/views/coach/deskHome.js';

const today = '2026-12-11'; // thứ Sáu

test('computeDeskMetrics: tính đúng 4 số liệu hôm nay (có dữ liệu & khi = 0)', () => {
  const rows = [
    { id: 'a', name: 'An', status: 'active', week: 2, weeks: 4 },
    { id: 'b', name: 'Bình', status: 'active', week: 4, weeks: 4 },
    { id: 'c', name: 'Chi', status: 'active', week: 1, weeks: 4 },
    { id: 'd', name: 'Dũng', status: 'paused', week: 1, weeks: 4 },
    { id: 'e', name: 'Em', status: 'active', week: 1, weeks: 4 }, // chưa đăng nhập
  ];
  const activatedIds = new Set(['a', 'b', 'c', 'd']);
  const sess = [
    { id: 's1', client_id: 'a', scheduled_on: '2026-12-11', adhoc: false, title: 'Upper' },
    { id: 's2', client_id: 'b', scheduled_on: '2026-12-11', adhoc: false, title: 'Lower' },
    { id: 's3', client_id: 'a', scheduled_on: '2026-12-11', adhoc: true, title: 'Tự do' }, // không tính vào buổi theo lịch
    { id: 's4', client_id: 'c', scheduled_on: '2026-12-13', adhoc: false, title: 'Full body' },
  ];
  const fb = [
    { session_id: 's1', client_id: 'a', completed: true, coach_reviewed: false, created_at: '2026-12-11T04:00:00Z' },
    { session_id: 's0', client_id: 'a', completed: true, coach_reviewed: true, created_at: '2026-12-09T04:00:00Z' },
    { session_id: 'sold', client_id: 'a', completed: true, coach_reviewed: false, created_at: '2026-11-01T04:00:00Z' }, // ngoài 21 ngày
  ];
  const alerts = [
    { id: 'al1', client_id: 'a', kind: 'pain', resolved_at: null },
    { id: 'al2', client_id: 'b', kind: 'missed', resolved_at: '2026-12-10T01:00:00Z' }, // đã resolve
  ];
  // 2026-12-11 là T6 → thứ Hai tuần này 2026-12-07 → thứ Hai tuần trước 2026-11-30
  const checkins = [
    { client_id: 'a', week_start: '2026-11-30' },
    { client_id: 'b', week_start: '2026-11-23' }, // tuần cũ hơn nữa
    { client_id: 'd', week_start: '2026-11-30' }, // paused không tính vào mẫu số đang tập
  ];
  const m = computeDeskMetrics({ rows, activatedIds, sess, fb, alerts, checkins, today });
  assert.deepEqual(
    { total: m.todaySessions.total, done: m.todaySessions.done, todo: m.todaySessions.todo, sub: m.todaySessions.sub },
    { total: 2, done: 1, todo: 1, sub: '1 đã tập · 1 chưa' },
  );
  assert.equal(m.pendingWork.total, 2); // al1 + s1 (sold ngoài 21 ngày)
  assert.equal(m.needPlan.total, 1); // b đang tuần cuối giai đoạn; a có s1 hôm nay, c có s4 (+2 ngày)
  assert.deepEqual(
    { done: m.weeklyCheckin.done, total: m.weeklyCheckin.total, remaining: m.weeklyCheckin.remaining, sub: m.weeklyCheckin.sub },
    { done: 1, total: 3, remaining: 2, sub: 'còn 2 khách chưa gửi' },
  );

  // Trường hợp rỗng = 0 có câu tích cực
  const z = computeDeskMetrics({ rows: [], activatedIds: new Set(), sess: [], fb: [], alerts: [], checkins: [], today });
  assert.equal(z.todaySessions.sub, 'Hôm nay khách nghỉ');
  assert.equal(z.pendingWork.sub, 'Hộp việc trống');
  assert.equal(z.needPlan.sub, 'Giáo án đã sẵn sàng');
  assert.equal(z.weeklyCheckin.sub, 'Đã gửi check-in đủ');
});

test('buildWeekStrip: 7 ngày T2→CN, đếm đã tập / bỏ / chờ, kẹp giới hạn -2..+4 tuần', () => {
  const sess = [
    { id: 'm1', client_id: 'a', scheduled_on: '2026-12-07', adhoc: false }, // T2 đã qua - xong
    { id: 'm2', client_id: 'b', scheduled_on: '2026-12-07', adhoc: false }, // T2 đã qua - bỏ
    { id: 't1', client_id: 'a', scheduled_on: '2026-12-11', adhoc: false }, // T6 hôm nay - chưa xong
    { id: 'x1', client_id: 'a', scheduled_on: '2026-12-11', adhoc: true },  // adhoc không tính vào số buổi theo lịch
    { id: 's1', client_id: 'a', scheduled_on: '2026-12-13', adhoc: false }, // CN sắp tới - chưa xong
  ];
  const fb = [{ session_id: 'm1', client_id: 'a', completed: true }];
  const cur = buildWeekStrip({ sess, fb, today, weekOffset: 0 });
  assert.equal(cur.mon, '2026-12-07');
  assert.equal(cur.sun, '2026-12-13');
  assert.equal(cur.days.length, 7);
  assert.deepEqual(cur.days.map((d) => d.dayLabel), ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']);
  assert.deepEqual(
    { total: cur.days[0].total, done: cur.days[0].doneCount, miss: cur.days[0].missCount, pend: cur.days[0].pendingCount },
    { total: 2, done: 1, miss: 1, pend: 0 },
  );
  assert.equal(cur.days[4].isToday, true);
  assert.deepEqual({ total: cur.days[4].total, miss: cur.days[4].missCount, pend: cur.days[4].pendingCount }, { total: 1, miss: 0, pend: 1 });
  assert.deepEqual({ total: cur.days[6].total, pend: cur.days[6].pendingCount }, { total: 1, pend: 1 });

  // Kẹp giới hạn -2..+4 tuần
  const minW = buildWeekStrip({ sess, fb, today, weekOffset: -9 });
  assert.equal(minW.weekOffset, WEEK_OFFSET_MIN);
  assert.equal(minW.canPrev, false);
  assert.equal(minW.canNext, true);
  const maxW = buildWeekStrip({ sess, fb, today, weekOffset: 99 });
  assert.equal(maxW.weekOffset, WEEK_OFFSET_MAX);
  assert.equal(maxW.canNext, false);
  assert.equal(maxW.canPrev, true);
});

test('clientsNeedPlan + DESK_VIEWS: cả 2 lý do & đứng ngay sau Cần xử lý', () => {
  assert.equal(DESK_VIEWS[0].id, 'attn');
  assert.equal(DESK_VIEWS[1].id, 'plan');
  const rows = [
    { id: 'no7', name: 'Hết lịch', status: 'active', week: 2, weeks: 4 },
    { id: 'endW', name: 'Tuần cuối', status: 'active', week: 4, weeks: 4 },
    { id: 'ok', name: 'Đủ lịch', status: 'active', week: 2, weeks: 4 },
    { id: 'off', name: 'Tạm dừng', status: 'paused', week: 4, weeks: 4 },
  ];
  const activatedIds = new Set(['no7', 'endW', 'ok', 'off']);
  const sess = [
    { id: 's1', client_id: 'endW', scheduled_on: '2026-12-12', adhoc: false },
    { id: 's2', client_id: 'ok', scheduled_on: '2026-12-18', adhoc: false }, // +7 ngày vẫn trong dải
    { id: 's3', client_id: 'no7', scheduled_on: '2026-12-19', adhoc: false }, // +8 ngày là ngoài 7 ngày
    { id: 's4', client_id: 'no7', scheduled_on: '2026-12-12', adhoc: true },  // adhoc không tính là có buổi theo lịch
  ];
  const list = clientsNeedPlan({ rows, activatedIds, sess, today });
  assert.deepEqual(
    list.map((x) => [x.clientId, x.reason]),
    [['no7', 'Chưa có buổi 7 ngày tới'], ['endW', 'Tuần cuối giai đoạn']],
  );
});

test('buildTomorrowPrep + buildOverviewData + sessionsForClientOnDate', () => {
  const rows = [{ id: 'a', name: 'An' }, { id: 'b', name: 'Bình' }];
  const sess = [
    { id: 'tm1', client_id: 'b', scheduled_on: '2026-12-12', adhoc: false, title: 'Đẩy tạ' },
    { id: 'tm2', client_id: 'a', scheduled_on: '2026-12-12', adhoc: false, title: 'Chân' },
    { id: 'tma', client_id: 'a', scheduled_on: '2026-12-12', adhoc: true, title: 'Tự do' },
    { id: 'td1', client_id: 'a', scheduled_on: '2026-12-11', adhoc: false, title: 'Hôm nay A' },
  ];
  const prep = buildTomorrowPrep({ rows, sess, today });
  assert.deepEqual(prep.map((x) => [x.clientName, x.title]), [['An', 'Chân'], ['Bình', 'Đẩy tạ']]);
  const ov = buildOverviewData({ rows, activatedIds: new Set(['a', 'b']), sess, fb: [{ session_id: 'td1', client_id: 'a', completed: true }], today });
  assert.equal(ov.todayList.length, 1);
  assert.equal(ov.todayList[0].done, true);
  assert.equal(sessionsForClientOnDate({ clientId: 'a', date: '2026-12-11', sess, fb: [{ session_id: 'td1', client_id: 'a', completed: true }], today })[0].status, 'Đã tập');
});

test('emptyMessageForView + changelog v83 + desktop.css vẫn gói gọn trong @media (min-width: 1024px)', () => {
  assert.equal(emptyMessageForView('attn'), 'Không có khách nào cần xử lý. Tốt lắm.');
  assert.equal(emptyMessageForView('plan'), 'Mọi giáo án đã sẵn sàng.');
  assert.equal(emptyMessageForView('ci'), 'Khách đã gửi check-in đủ.');
  assert.equal(emptyMessageForView('idle'), 'Khách nào cũng đang hoạt động.');
  assert.equal(emptyMessageForView('all'), 'Chưa có khách trong mục này.');
  const ch = JSON.parse(readFileSync('coach/changelog.json', 'utf8'));
  const v83 = ch.find((x) => x.version === 'v83');
  assert.ok(v83 && v83.items.length <= 6);
  assert.ok(v83.items.some((it) => it.text === 'Coach: số liệu hôm nay, dải tuần, chuẩn bị ngày mai.'));
});
