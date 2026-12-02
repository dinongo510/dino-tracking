import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';

// Stub npm:web-push@3 để node --test import trực tiếp supabase/functions/_shared/push.ts không cần mạng/Deno
const wpCalls = { vapid: null, sent: [], nextError: null };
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
  prefColumnForKind,
  vnDateISO,
  vnMondayISO,
  vnIsoWeekKey,
  shortDisplayName,
  parseVapidEnv,
  sendToUser,
} = await import('../../supabase/functions/_shared/push.ts');

const { resolveNotification } = await import('../../supabase/functions/push-notify/logic.ts');
const { buildMorningTargets, buildCheckinTargets } = await import('../../supabase/functions/push-cron/logic.ts');
const {
  urlBase64ToUint8Array,
  isIosNotInstalled,
  shouldShowPushPrompt,
  PUSH_PROMPTED_KEY,
} = await import('../../coach/js/lib/push.js');
const { VAPID_PUBLIC_KEY } = await import('../../coach/js/config.js');

test('DINO-025b: _shared/push.ts, push-notify/push.ts và push-cron/push.ts giống hệt nhau & không import ../_shared', () => {
  const shared = fs.readFileSync(path.join(ROOT, 'supabase/functions/_shared/push.ts'), 'utf8');
  const notifyPush = fs.readFileSync(path.join(ROOT, 'supabase/functions/push-notify/push.ts'), 'utf8');
  const cronPush = fs.readFileSync(path.join(ROOT, 'supabase/functions/push-cron/push.ts'), 'utf8');
  assert.equal(notifyPush, shared);
  assert.equal(cronPush, shared);

  for (const fnDir of ['push-notify', 'push-cron']) {
    for (const file of fs.readdirSync(path.join(ROOT, 'supabase/functions', fnDir))) {
      const txt = fs.readFileSync(path.join(ROOT, 'supabase/functions', fnDir, file), 'utf8');
      assert.ok(!txt.includes('../_shared'), `${fnDir}/${file} không được import ../_shared`);
    }
  }
});

test('DINO-025b: buildPushPayload giới hạn body <= 100 ký tự, JSON <= 2KB, chuẩn URL /coach/#/', () => {
  const longText = 'A'.repeat(250);
  const p = buildPushPayload({ title: 'Thông báo test', body: longText, url: '#/client/plan', tag: 't1' });
  assert.ok(p.body.length <= 100);
  assert.equal(p.url, '/coach/#/client/plan');
  assert.ok(new TextEncoder().encode(JSON.stringify(p)).length <= 2048);

  const bigUtf8 = buildPushPayload({ title: 'Xin chào '.repeat(40), body: 'Cố lên '.repeat(80), url: '/coach/#/client' });
  assert.ok(new TextEncoder().encode(JSON.stringify(bigUtf8)).length <= 2048);
  assert.ok(bigUtf8.body.length <= 100);
});

test('DINO-025b: ngày VN (UTC+7), thứ Hai & tuần ISO không lệch múi giờ', () => {
  // 2026-12-06 16:59:59 UTC = 2026-12-06 23:59:59 VN (Chủ nhật)
  const beforeMid = new Date('2026-12-06T16:59:59Z');
  assert.equal(vnDateISO(beforeMid), '2026-12-06');
  assert.equal(vnMondayISO(beforeMid), '2026-11-30');
  assert.equal(vnIsoWeekKey(beforeMid), '2026-W49');

  // 2026-12-06 17:00:00 UTC = 2026-12-07 00:00:00 VN (Thứ 2 tuần W50)
  const afterMid = new Date('2026-12-06T17:00:00Z');
  assert.equal(vnDateISO(afterMid), '2026-12-07');
  assert.equal(vnMondayISO(afterMid), '2026-12-07');
  assert.equal(vnIsoWeekKey(afterMid), '2026-W50');
});

test('DINO-025b: prefColumnForKind map đúng vai trò & VAPID_PUBLIC_KEY hợp lệ 65 bytes uncompressed', () => {
  assert.equal(prefColumnForKind('coach_msg'), 'coach_msg');
  assert.equal(prefColumnForKind('new_plan'), 'new_plan');
  assert.equal(prefColumnForKind('morning'), 'workout_reminder');
  assert.equal(prefColumnForKind('checkin'), 'checkin_reminder');
  assert.equal(prefColumnForKind('client_msg'), 'client_activity');
  assert.equal(prefColumnForKind('session_done'), 'client_activity');
  assert.equal(prefColumnForKind('checkin_sent'), 'client_activity');
  assert.equal(shortDisplayName('Nguyễn Hoàng Khách A'), 'Khách A');
  assert.equal(parseVapidEnv({}).ok, false);

  const rawKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
  assert.equal(rawKey.length, 65);
  assert.equal(rawKey[0], 0x04);
});

function makeMockDb(tables) {
  return {
    from(table) {
      let filters = [];
      let op = 'select';
      let payload = null;
      const run = async () => {
        const list = (tables[table] ||= []);
        if (op === 'insert') {
          if (table === 'push_log' && list.some((r) => r.user_id === payload.user_id && r.kind === payload.kind && r.ref_key === payload.ref_key)) {
            return { data: null, error: { code: '23505', message: 'duplicate key value' } };
          }
          const row = { id: `${table}_${list.length + 1}`, ...payload };
          list.push(row);
          return { data: row, error: null };
        }
        const matched = list.filter((r) => filters.every((fn) => fn(r)));
        if (op === 'update') {
          matched.forEach((r) => Object.assign(r, payload));
          return { data: matched, error: null };
        }
        if (op === 'delete') {
          tables[table] = list.filter((r) => !matched.includes(r));
          return { data: matched, error: null };
        }
        return { data: matched, error: null };
      };
      const api = {
        select() { return api; },
        eq(k, v) { filters.push((r) => r[k] === v); return api; },
        or(expr) {
          const parts = expr.split(',').map((p) => p.split('.eq.'));
          filters.push((r) => parts.some(([k, v]) => r[k] === v));
          return api;
        },
        insert(p) { op = 'insert'; payload = p; return run(); },
        update(p) { op = 'update'; payload = p; return api; },
        delete() { op = 'delete'; return api; },
        async maybeSingle() {
          const r = await run();
          return { data: (r.data || [])[0] || null, error: r.error };
        },
        then(res, rej) { return run().then(res, rej); },
      };
      return api;
    },
  };
}

test('DINO-025b: sendToUser kiểm tra pref tắt, dedupe 23505, xóa 410 và cập nhật last_ok_at', async () => {
  const db = makeMockDb({
    push_prefs: [{ user_id: 'u1', coach_msg: false }],
    push_log: [],
    push_subscriptions: [
      { id: 's1', user_id: 'u1', endpoint: 'https://push.test/ok', p256dh: 'p1', auth: 'a1' },
      { id: 's2', user_id: 'u1', endpoint: 'https://push.test/gone', p256dh: 'p2', auth: 'a2' },
    ],
  });
  const env = { VAPID_PUBLIC_KEY: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY: 'priv-test-only' };
  const mockWp = {
    setVapidDetails(subj, pub, priv) { wpCalls.vapid = { subj, pub, priv }; },
    async sendNotification(sub, str, opts) {
      if (sub.endpoint.endsWith('/gone')) throw { statusCode: 410 };
      wpCalls.sent.push({ endpoint: sub.endpoint, payload: JSON.parse(str), opts });
    },
  };

  // Pref off -> skip
  const rOff = await sendToUser(db, 'u1', 'coach_msg', 'm1', { title: 'T', body: 'B' }, { env, webpush: mockWp });
  assert.equal(rOff.skipped, 'pref_disabled');

  // Pref on -> gửi ok tới s1, xóa s2 (410)
  const rOk = await sendToUser(db, 'u1', 'new_plan', 'p1', { title: 'Giáo án mới', body: 'Đã sẵn sàng', url: '/coach/#/client/plan' }, { env, webpush: mockWp });
  assert.equal(rOk.sent, 1);
  assert.equal(wpCalls.sent.length, 1);
  assert.equal(wpCalls.sent[0].opts.TTL, 43200);
  assert.equal(db._raw ? db._raw.length : undefined, undefined);
  const subsAfter = await db.from('push_subscriptions').select('*').eq('user_id', 'u1');
  assert.equal(subsAfter.data.length, 1);
  assert.ok(subsAfter.data[0].last_ok_at);

  // Dedupe cùng kind + refKey
  const rDup = await sendToUser(db, 'u1', 'new_plan', 'p1', { title: 'X', body: 'Y' }, { env, webpush: mockWp });
  assert.equal(rDup.skipped, 'duplicate');
});

test('DINO-025b: resolveNotification chọn người nhận server-side & không rò rỉ số đo', async () => {
  const tables = {
    profiles: [
      { id: 'c1', role: 'coach', full_name: 'Ngô Đức Anh', coach_id: null },
      { id: 'a1', role: 'client', full_name: 'Nguyễn Văn An', coach_id: 'c1' },
    ],
    messages: [
      { id: 'm1', client_id: 'a1', context_type: 'session', context_id: 's1', author_id: 'c1', body: 'Hôm nay giữ tải 60kg nhé em!' },
      { id: 'm2', client_id: 'a1', context_type: 'checkin', context_id: 'ci1', author_id: 'a1', body: 'Em gửi check-in rồi ạ' },
    ],
    programs: [
      { id: 'pr1', client_id: 'a1', name: 'Tăng sức mạnh', status: 'published' },
      { id: 'pr2', client_id: 'a1', name: 'Nháp', status: 'draft' },
    ],
    sessions: [{ id: 's1', title: 'Buổi Squat nặng' }],
    session_feedback: [{ id: 'fb1', client_id: 'a1', session_id: 's1', completed: true, session_rpe: 9.5, pain: [{ area: 'Gối', level: 4 }] }],
    weekly_checkins: [{ id: 'ci1', client_id: 'a1', week_start: '2026-11-30', avg_weight_kg: 72.5, sleep_score: 2 }],
  };
  const clientDb = makeMockDb(tables);

  // Coach gửi tin -> client nhận
  const r1 = await resolveNotification(clientDb, 'c1', 'coach_msg', 'm1');
  assert.equal(r1.ok, true);
  assert.equal(r1.recipientId, 'a1');
  assert.equal(r1.payload.url, '/coach/#/client/session/s1');

  // Client mạo danh gọi coach_msg -> 403
  const rBad = await resolveNotification(clientDb, 'a1', 'coach_msg', 'm1');
  assert.equal(rBad.ok, false);
  assert.equal(rBad.status, 403);

  // Coach publish draft program -> 403
  const rDraft = await resolveNotification(clientDb, 'c1', 'new_plan', 'pr2');
  assert.equal(rDraft.ok, false);

  // Coach publish published program -> client nhận
  const rPlan = await resolveNotification(clientDb, 'c1', 'new_plan', 'pr1');
  assert.equal(rPlan.ok, true);
  assert.equal(rPlan.recipientId, 'a1');

  // Client hoàn thành buổi -> coach nhận, KHÔNG chứa RPE / đau
  const rSess = await resolveNotification(clientDb, 'a1', 'session_done', 'fb1');
  assert.equal(rSess.ok, true);
  assert.equal(rSess.recipientId, 'c1');
  assert.ok(rSess.payload.body.includes('Văn An vừa hoàn thành Buổi Squat nặng'));
  assert.ok(!rSess.payload.body.includes('9.5') && !rSess.payload.body.includes('Gối'));

  // Client gửi check-in -> coach nhận, KHÔNG chứa cân nặng / điểm ngủ
  const rCi = await resolveNotification(clientDb, 'a1', 'checkin_sent', 'ci1');
  assert.equal(rCi.ok, true);
  assert.equal(rCi.recipientId, 'c1');
  assert.ok(!rCi.payload.body.includes('72.5') && !rCi.payload.body.includes('sleep'));

  // Bad refId
  const rInj = await resolveNotification(clientDb, 'a1', 'session_done', 'x,or(1=1)');
  assert.equal(rInj.status, 400);
});

test('DINO-025b: cron morning & checkin chỉ chọn đúng người chưa làm / chưa nộp', () => {
  const morning = buildMorningTargets(
    '2026-12-02',
    [
      { id: 's1', client_id: 'a1', phase_id: 'ph1', title: 'Upper A' },
      { id: 's2', client_id: 'a2', phase_id: 'ph1', title: 'Lower A' },
      { id: 's3', client_id: 'a3', phase_id: 'ph_draft', title: 'Draft session' },
    ],
    [{ id: 'ph1', status: 'published' }, { id: 'ph_draft', status: 'draft' }],
    [{ session_id: 's2', completed: true }],
    [
      { id: 'a1', role: 'client', status: 'active' },
      { id: 'a2', role: 'client', status: 'active' },
      { id: 'a3', role: 'client', status: 'active' },
    ],
  );
  assert.equal(morning.length, 1);
  assert.equal(morning[0].userId, 'a1');
  assert.equal(morning[0].refKey, '2026-12-02');
  assert.ok(morning[0].payload.body.includes('Upper A'));

  const ci = buildCheckinTargets(
    '2026-W49',
    [
      { id: 'a1', role: 'client', status: 'active', coach_id: 'c1' },
      { id: 'a2', role: 'client', status: 'active', coach_id: 'c1' },
      { id: 'a3', role: 'client', status: 'paused', coach_id: 'c1' },
    ],
    [{ client_id: 'a2', week_start: '2026-11-30' }],
  );
  assert.equal(ci.length, 1);
  assert.equal(ci[0].userId, 'a1');
  assert.equal(ci[0].refKey, '2026-W49');
  assert.equal(ci[0].payload.url, '/coach/#/client/checkin');
});

test('DINO-025b: isIosNotInstalled và shouldShowPushPrompt hoạt động đúng', () => {
  const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15';
  assert.equal(isIosNotInstalled({ userAgent: iosUa, standalone: false }), true);
  assert.equal(isIosNotInstalled({ userAgent: iosUa, standalone: true }), false);
  assert.equal(isIosNotInstalled({ userAgent: 'Mozilla/5.0', platform: 'MacIntel', maxTouchPoints: 5, standalone: false }), true);
  assert.equal(isIosNotInstalled({ userAgent: 'Mozilla/5.0 Chrome/120', standalone: false }), false);

  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(shouldShowPushPrompt({ isClient: true, completed: true, supported: true, permission: 'default', subscribed: false, store }), true);
  assert.equal(shouldShowPushPrompt({ isClient: false, completed: true, supported: true, permission: 'default', subscribed: false, store }), false);
  assert.equal(shouldShowPushPrompt({ isClient: true, completed: true, supported: true, permission: 'denied', subscribed: false, store }), false);
  mem.set(PUSH_PROMPTED_KEY, '1');
  assert.equal(shouldShowPushPrompt({ isClient: true, completed: true, supported: true, permission: 'default', subscribed: false, store }), false);
});
