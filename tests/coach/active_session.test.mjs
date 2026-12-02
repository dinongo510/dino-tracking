import test from 'node:test';
import assert from 'node:assert/strict';
import {
  saveActiveSession, loadActiveSession, clearActiveSession,
  restRemainingSec, formatClock, formatActiveMeta, shouldShowMiniBar,
  ACTIVE_SESSION_KEY, ACTIVE_SESSION_EXPIRE_MS, MINIBAR_HIDDEN_KEY,
} from '../../coach/js/lib/activeSession.js';

function makeStore(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
    _raw: m,
  };
}

test('activeSession: lưu & đọc lại trạng thái buổi tập', () => {
  const ls = makeStore();
  const saved = saveActiveSession({
    sessionId: 's1',
    route: '#/client/session/s1',
    exName: 'Squat tạ đòn',
    setNo: 2,
    setTotal: 4,
    lastLoad: 80,
    restEndsAt: 1000000,
    updatedAt: 900000,
  }, ls);
  assert.equal(saved.sessionId, 's1');
  const loaded = loadActiveSession(905000, ls);
  assert.deepEqual(loaded, saved);
});

test('activeSession: tự hết hạn và xóa sau 6 giờ', () => {
  const ls = makeStore();
  saveActiveSession({
    sessionId: 's1',
    route: '#/client/session/s1',
    exName: 'Bench Press',
    updatedAt: 1000,
  }, ls);
  assert.ok(loadActiveSession(1000 + ACTIVE_SESSION_EXPIRE_MS - 1, ls));
  assert.equal(loadActiveSession(1000 + ACTIVE_SESSION_EXPIRE_MS + 1, ls), null);
  assert.equal(ls.getItem(ACTIVE_SESSION_KEY), null);
});

test('activeSession: clearActiveSession xóa cả trạng thái mini-bar đã ẩn', () => {
  const ls = makeStore();
  const ss = makeStore({ [MINIBAR_HIDDEN_KEY]: '1' });
  saveActiveSession({ sessionId: 's1', route: '#/client/session/s1', exName: 'Squat' }, ls);
  clearActiveSession(ls, ss);
  assert.equal(ls.getItem(ACTIVE_SESSION_KEY), null);
  assert.equal(ss.getItem(MINIBAR_HIDDEN_KEY), null);
});

test('activeSession: tính thời gian nghỉ còn lại & format mm:ss', () => {
  assert.equal(restRemainingSec(null, 1000), null);
  assert.equal(restRemainingSec(1000 + 75000, 1000), 75);
  assert.equal(restRemainingSec(1000 - 2000, 1000), 0);
  assert.equal(formatClock(75), '1:15');
  assert.equal(formatClock(5), '0:05');
  assert.equal(formatClock(0), '0:00');
});

test('activeSession: formatActiveMeta ghép hiệp và mức tạ', () => {
  assert.equal(formatActiveMeta({ setNo: 2, setTotal: 4, lastLoad: 80 }), 'Hiệp 2/4 · 80kg');
  assert.equal(formatActiveMeta({ setNo: 3, setTotal: null, lastLoad: null }), 'Hiệp 3');
  assert.equal(formatActiveMeta({}), 'Đang tập');
});

test('activeSession: quy tắc ẩn/hiện mini-bar theo route & session', () => {
  const active = { sessionId: 's1', route: '#/client/session/s1', exName: 'Squat' };
  assert.equal(shouldShowMiniBar('#/client', active), true);
  assert.equal(shouldShowMiniBar('#/client/eat', active), true);
  assert.equal(shouldShowMiniBar('#/client/ai', active), true);
  assert.equal(shouldShowMiniBar('#/client/session/s1', active), false);
  assert.equal(shouldShowMiniBar('#/login', active), false);
  assert.equal(shouldShowMiniBar('#/forgot', active), false);
  assert.equal(shouldShowMiniBar('#/set-password', active), false);
  assert.equal(shouldShowMiniBar('#/coach', active), false);
  assert.equal(shouldShowMiniBar('#/client', active, { hiddenInSession: true }), false);
  assert.equal(shouldShowMiniBar('#/client', null), false);
});
