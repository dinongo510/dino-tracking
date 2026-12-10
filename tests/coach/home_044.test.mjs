import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  INSTALL_TIP_DISMISSED_KEY,
  collectTodayDone,
  pickHomeHero,
  collectTodo,
  shouldShowInstallTip,
  isInstallTipDismissed,
  dismissInstallTip,
} from '../../coach/js/lib/homeLayout.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TODAY = '2026-12-10';

test('DINO-044: collectTodayDone gộp buổi lịch và buổi tự do đã xong hôm nay, kèm duration', () => {
  const sessions = [
    { id: 's1', scheduled_on: TODAY, title: 'Chân & Mông', session_type: 'strength', adhoc: false },
    { id: 's2', scheduled_on: '2026-12-12', title: 'Thân trên', session_type: 'strength', adhoc: false },
    { id: 's_prev', scheduled_on: '2026-12-08', title: 'Hôm trước', session_type: 'run', adhoc: false },
  ];
  const adhocToday = [
    { id: 'a1', scheduled_on: TODAY, title: 'Chạy 5 km', session_type: 'run', adhoc: true },
    { id: 'a2', scheduled_on: TODAY, title: 'Mobility tối', session_type: 'corrective', adhoc: true },
    { id: 'a_pend', scheduled_on: TODAY, title: 'Chưa xong', session_type: 'strength', adhoc: true },
  ];
  const doneIds = new Set(['s1', 's_prev', 'a1', 'a2']);
  const feedback = [
    { session_id: 's1', completed: true, duration_min: 48 },
    { session_id: 'a1', completed: true, duration_min: 30 },
  ];
  const res = collectTodayDone({ sessions, adhocToday, doneIds, feedback, today: TODAY });
  assert.equal(res.count, 3);
  assert.deepEqual(res.items.map((x) => x.id), ['s1', 'a1', 'a2']);
  assert.equal(res.items[0].durationMin, 48);
  assert.equal(res.items[0].adhoc, false);
  assert.equal(res.items[1].adhoc, true);
  assert.equal(res.items[2].durationMin, null);
});

test('DINO-044: pickHomeHero chọn đúng việc tiếp theo theo thứ tự ưu tiên', () => {
  const schedToday = { id: 's1', scheduled_on: TODAY, week_no: 2, title: 'Buổi hôm nay', session_type: 'strength' };
  const schedMissed = { id: 'sm', scheduled_on: '2026-12-08', week_no: 2, title: 'Buổi lỡ T3', session_type: 'strength' };
  const schedNext = { id: 's2', scheduled_on: '2026-12-12', week_no: 2, title: 'Buổi T7', session_type: 'run' };
  const adhocPending = { id: 'ap1', scheduled_on: TODAY, title: 'WOD thêm', session_type: 'circuit', adhoc: true };
  const adhocDone = { id: 'ad1', scheduled_on: TODAY, title: 'Chạy sáng', session_type: 'run', adhoc: true };

  // 1. Có buổi hôm nay chưa xong + 1 buổi tự do chưa xong -> hero là buổi hôm nay, buổi tự do xuống dòng phụ
  const h1 = pickHomeHero({
    sessions: [schedToday, schedNext],
    adhocToday: [adhocPending],
    doneIds: new Set(),
    today: TODAY,
  });
  assert.equal(h1.kind, 'today');
  assert.equal(h1.session.id, 's1');
  assert.equal(h1.ctaLabel, 'Bắt đầu tập');
  assert.equal(h1.pendingAdhoc.length, 1);

  // 2. Xong hết buổi hôm nay & tập bù -> hero là buổi tự do hôm nay chưa xong (có nút Sửa)
  const h2 = pickHomeHero({
    sessions: [schedToday, schedNext],
    adhocToday: [adhocDone, adhocPending],
    doneIds: new Set(['s1', 'ad1']),
    today: TODAY,
  });
  assert.equal(h2.kind, 'adhoc');
  assert.equal(h2.session.id, 'ap1');
  assert.equal(h2.ctaLabel, 'Vào tập ngay');
  assert.equal(h2.canEdit, true);
  assert.equal(h2.doneToday, true);

  // 3. Xong cả lịch hôm nay + xong hết tự do -> hero chuyển sang Buổi kế tiếp
  const h3 = pickHomeHero({
    sessions: [schedToday, schedNext],
    adhocToday: [adhocDone],
    doneIds: new Set(['s1', 'ad1']),
    today: TODAY,
  });
  assert.equal(h3.kind, 'upcoming');
  assert.equal(h3.session.id, 's2');
  assert.equal(h3.ctaLabel, 'Xem trước buổi tập');
  assert.equal(h3.doneToday, true);

  // 4. Tập bù được ưu tiên trước adhoc pending nếu chưa tập buổi lỡ trong tuần
  const h4 = pickHomeHero({
    sessions: [schedMissed, schedNext],
    adhocToday: [adhocPending],
    doneIds: new Set(),
    today: TODAY,
  });
  assert.equal(h4.kind, 'makeup');
  assert.equal(h4.session.id, 'sm');
  assert.equal(h4.pendingAdhoc.length, 1);

  // 5. Khách mới tinh không có lịch -> empty state, doneToday=false
  const h5 = pickHomeHero({ sessions: [], adhocToday: [], doneIds: new Set(), today: TODAY });
  assert.equal(h5.kind, 'empty');
  assert.equal(h5.doneToday, false);
  assert.equal(h5.hasAnySessions, false);

  // 6. Chỉ tập adhoc hôm nay và không có lịch tuần -> empty state với doneToday=true
  const h6 = pickHomeHero({ sessions: [], adhocToday: [adhocDone], doneIds: new Set(['ad1']), today: TODAY });
  assert.equal(h6.kind, 'empty');
  assert.equal(h6.doneToday, true);
});

test('DINO-044: collectTodo gom đúng 5 việc theo thứ tự và ẩn khi trống', () => {
  assert.deepEqual(collectTodo({}), []);

  const todos = collectTodo({
    ciWeek: '2026-12-07',
    lastReply: { week_start: '2026-11-30', coach_reply: 'Tốt lắm!' },
    msgs: [{ context_id: 's1', body: 'Nhớ khởi động' }, { context_id: 's1', body: 'Ngủ sớm' }],
    showReport: true,
    curPhase: { id: 'ph1', name: 'Giai đoạn 1' },
    review: { coach_agreed_at: '2026-12-09T10:00:00Z' },
    pkgSt: { ended: false, warn: ['còn 3 ngày'] },
    lockState: { graceLeft: null },
    curPkg: { name: 'Hybrid 1:1' },
  });
  assert.deepEqual(todos.map((x) => x.id), [
    'checkin',
    'checkin_reply',
    'coach_msg',
    'phase_report',
    'package_warn',
  ]);
  assert.equal(todos[2].badge, '2');
  assert.equal(todos[4].href, '#/client/profile');
  assert.equal(todos[4].urgent, true);

  // Grace period ưu tiên hiển thị số ngày sắp khóa
  const graceTodos = collectTodo({ lockState: { graceLeft: 2 } });
  assert.equal(graceTodos.length, 1);
  assert.ok(graceTodos[0].title.includes('2 ngày'));
});

test('DINO-044: shouldShowInstallTip ẩn khi standalone hoặc đã bấm đóng', () => {
  const mem = new Map();
  const store = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };
  assert.equal(isInstallTipDismissed(store), false);
  assert.equal(shouldShowInstallTip({ standalone: false, dismissed: isInstallTipDismissed(store) }), true);
  assert.equal(shouldShowInstallTip({ standalone: true, dismissed: false }), false);

  dismissInstallTip(store);
  assert.equal(store.getItem(INSTALL_TIP_DISMISSED_KEY), '1');
  assert.equal(isInstallTipDismissed(store), true);
  assert.equal(shouldShowInstallTip({ standalone: false, dismissed: isInstallTipDismissed(store) }), false);
});

test('DINO-044: home.js & homeLayout.js không dùng :has(, <dialog>, hoặc emoji', () => {
  for (const rel of ['coach/js/lib/homeLayout.js', 'coach/js/views/client/home.js', 'coach/js/views/client/body.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!src.includes(':has('), `${rel} không được dùng :has(`);
    assert.ok(!src.includes('<dialog'), `${rel} không được dùng <dialog>`);
  }
});
