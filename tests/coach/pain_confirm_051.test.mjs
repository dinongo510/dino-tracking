// DINO-051 — Cờ "Tập khi đang đau" + bỏ window.confirm phía coach
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { prePainAreas, trainedInPain, trainInPainReason } from '../../coach/js/lib/painSafety.js';
import { computeAttentionItems } from '../../coach/js/lib/attention.js';

const now = new Date('2026-12-11T10:00:00+07:00');
const client = { id: 'a1', full_name: 'Khách', status: 'active', created_at: '2026-10-01' };

test('painSafety: chỉ tính đau TRƯỚC buổi + đã tập', () => {
  assert.deepEqual(prePainAreas({ readiness: { pain: ['Gối trái', ''] } }), ['Gối trái']);
  assert.deepEqual(prePainAreas({ readiness: { level: 'green' } }), []);
  const fb = { completed: false, readiness: { pain: ['Vai phải'] }, created_at: '2026-12-10T02:00:00Z' };
  assert.equal(trainedInPain(fb, []), false);
  assert.equal(trainedInPain(fb, [{ done: true, logged_at: '2026-12-10T03:00:00Z' }]), true);
  assert.equal(trainedInPain(fb, [{ done: true, logged_at: '2026-12-08T03:00:00Z' }]), false);
  assert.equal(trainedInPain({ ...fb, completed: true }, []), true);
  assert.equal(trainedInPain({ completed: true, pain: [{ area: 'Gối', level: 5 }] }, []), false);
  assert.match(trainInPainReason({ readiness: { pain: ['Vai phải'] }, pain: [{ area: 'Vai phải', level: 3 }] }), /Vai phải.*vẫn tập.*3\/5/);
});

test('attention: có mục train_in_pain xếp trên báo đau, hết hạn sau 7 ngày', () => {
  const items = computeAttentionItems({
    now, snoozeMap: {}, clients: [client],
    feedback: [{ session_id: 's1', client_id: 'a1', completed: true, readiness: { pain: ['Gối trái'] }, pain: [{ area: 'Gối trái', level: 3 }], created_at: '2026-12-10T02:00:00Z' }],
  });
  assert.equal(items[0].rule, 'train_in_pain');
  assert.equal(items[0].sessionId, 's1');
  assert.ok(items.some((i) => i.rule === 'pain'));
  const old = computeAttentionItems({
    now, snoozeMap: {}, clients: [client],
    feedback: [{ session_id: 's0', client_id: 'a1', completed: true, readiness: { pain: ['Gối trái'] }, created_at: '2026-11-20T02:00:00Z' }],
  });
  assert.ok(!old.some((i) => i.rule === 'train_in_pain'));
  const snoozed = computeAttentionItems({
    now, snoozeMap: { 'a1:train_in_pain': now.getTime() + 1000 }, clients: [client],
    feedback: [{ session_id: 's1', client_id: 'a1', completed: true, readiness: { pain: ['Gối trái'] }, created_at: '2026-12-10T02:00:00Z' }],
  });
  assert.ok(!snoozed.some((i) => i.rule === 'train_in_pain'));
});

test('coach views: không còn window.confirm gốc', () => {
  const dirs = ['coach/js/views/coach', 'coach/js/views/shared'];
  for (const d of dirs) {
    for (const f of readdirSync(d).filter((x) => x.endsWith('.js'))) {
      const src = readFileSync(`${d}/${f}`, 'utf8');
      assert.ok(!/(^|[^.\w])confirm\(/m.test(src), `${d}/${f} còn confirm()`);
    }
  }
});

test('client log: nhắc an toàn khi báo đau; review/inbox có nhãn; SW precache', () => {
  assert.match(readFileSync('coach/js/views/client/log.js', 'utf8'), /id="painSafety"/);
  assert.match(readFileSync('coach/js/views/coach/review.js', 'utf8'), /rvTrainInPain/);
  assert.match(readFileSync('coach/js/views/coach/inbox.js', 'utf8'), /Tập khi đang đau/);
  assert.match(readFileSync('coach/sw.js', 'utf8'), /\/coach\/js\/lib\/painSafety\.js/);
});
