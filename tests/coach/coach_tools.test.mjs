// DINO-028 — Unit tests cho attention.js, templates.js, exercises.js (exName) & ai-coach-summary
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeAttentionItems, groupAttentionByClient, snoozeAttention, getSnoozeMap,
} from '../../coach/js/lib/attention.js';
import { DEFAULT_TEMPLATES, fillTemplate } from '../../coach/js/lib/templates.js';
import { exName } from '../../coach/js/lib/exercises.js';
import { buildSummaryContext } from '../../supabase/functions/ai-coach-summary/context.ts';
import { handleSummaryRequest } from '../../supabase/functions/ai-coach-summary/handler.ts';

function memStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

test('attention.js: phát hiện đủ quy tắc, xếp hạng theo mức độ và snooze 7 ngày', () => {
  const now = new Date('2026-12-03T10:00:00+07:00');
  const store = memStorage();
  const items = computeAttentionItems({
    now,
    snoozeMap: getSnoozeMap(store, now.getTime()),
    clients: [
      { id: 'c_high', full_name: 'Khách Đau', status: 'active', created_at: '2026-10-01' },
      { id: 'c_med', full_name: 'Khách Gói', status: 'active', created_at: '2026-10-01' },
    ],
    alerts: [],
    sessions: [
      { id: 's1', client_id: 'c_high', scheduled_on: '2026-11-30' },
      { id: 's2', client_id: 'c_high', scheduled_on: '2026-12-01' },
      { id: 's3', client_id: 'c_high', scheduled_on: '2026-12-02' },
    ],
    feedback: [
      { session_id: 's1', client_id: 'c_high', completed: true, session_rpe: 9.5, pain: [{ area: 'Gối', level: 4 }], readiness: { level: 'red' }, created_at: '2026-11-30T10:00:00Z' },
      { session_id: 's_old', client_id: 'c_high', completed: true, session_rpe: 9.2, readiness: { level: 'red' }, created_at: '2026-11-28T10:00:00Z' },
    ],
    messages: [
      { client_id: 'c_high', author_id: 'c_high', created_at: '2026-12-01T01:00:00Z', context_type: 'general' },
    ],
    packages: [
      { id: 'pk1', client_id: 'c_med', start_date: '2026-11-01', end_date: '2026-12-30', total_sessions: 10 },
    ],
    pkgUsesById: { pk1: 9 }, // còn 1 buổi <= 2
    slotsByClient: { c_med: 2 },
    checks: [
      { client_id: 'c_med', check_date: '2026-12-02', level: 'off' }, // 0% < 40%
    ],
    measurements: [
      { client_id: 'c_med', measured_on: '2026-11-24', weight_kg: 70.0 },
      { client_id: 'c_med', measured_on: '2026-12-02', weight_kg: 68.0 }, // đổi > 1.5%
    ],
    checkins: [],
  });

  const rulesHigh = items.filter((i) => i.clientId === 'c_high').map((i) => i.rule);
  assert.ok(rulesHigh.includes('pain'));
  assert.ok(rulesHigh.includes('unreplied_msg'));
  assert.ok(rulesHigh.includes('missed'));
  assert.ok(rulesHigh.includes('high_rpe'));

  const rulesMed = items.filter((i) => i.clientId === 'c_med').map((i) => i.rule);
  assert.ok(rulesMed.includes('package_low'));
  assert.ok(rulesMed.includes('low_eat'));
  assert.ok(rulesMed.includes('weight_swing'));
  assert.ok(rulesMed.includes('no_checkin'));
  assert.ok(items[0].score >= items[items.length - 1].score);
  assert.equal(items[0].rule, 'pain');

  // Gộp theo từng khách: c_high đứng trước c_med, đủ lý do và hành động chính/phụ
  const groups = groupAttentionByClient(items);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].clientId, 'c_high');
  assert.equal(groups[0].topItem.rule, 'pain');
  assert.ok(groups[0].reasons.length >= 4);
  assert.equal(groups[0].primary.kind, 'chat');
  assert.equal(groups[1].clientId, 'c_med');
  assert.equal(groups[1].topItem.rule, 'no_checkin');
  assert.equal(groups[1].secondary.kind, 'package');

  // Snooze 7 ngày ẩn đúng cặp khách + quy tắc
  snoozeAttention('c_high', 'pain', store, now.getTime());
  const after = computeAttentionItems({
    now,
    snoozeMap: getSnoozeMap(store, now.getTime()),
    clients: [{ id: 'c_high', full_name: 'Khách Đau', status: 'active', created_at: '2026-10-01' }],
    feedback: [{ session_id: 's1', client_id: 'c_high', completed: true, pain: [{ area: 'Gối', level: 4 }] }],
  });
  assert.ok(!after.some((i) => i.clientId === 'c_high' && i.rule === 'pain'));
});

test('templates.js: đủ 8 mẫu mặc định và thay biến sạch sẽ khi thiếu dữ liệu', () => {
  assert.equal(DEFAULT_TEMPLATES.length, 8);
  const full = fillTemplate('Chào {ten}, chúc mừng PR {pr} ở {buoi}! Còn {conlai}.', {
    ten: 'Minh', pr: 'Squat 120kg', buoi: 'Leg Day', conlai: '3 buổi',
  });
  assert.equal(full, 'Chào Minh, chúc mừng PR Squat 120kg ở Leg Day! Còn 3 buổi.');

  const partial = fillTemplate('Chào {ten}, chúc mừng ở {buoi}!', { ten: 'Minh', buoi: '' });
  assert.ok(!partial.includes('{'));
  assert.ok(!partial.includes('  '));
});

test('exercises.js: exName ưu tiên name_en mọi nơi và fallback name_vi', () => {
  assert.equal(exName({ name_en: 'Barbell Squat', name_vi: 'Squat tạ đòn' }), 'Barbell Squat');
  assert.equal(exName({ name_en: '', name_vi: 'Squat tạ đòn' }), 'Squat tạ đòn');
  assert.equal(exName(null), '');
});

test('ai-coach-summary context.ts: ẩn danh tuyệt đối (không tên, sđt, email, ghi chú coach)', () => {
  const txt = buildSummaryContext({
    weekStart: '2026-11-23',
    weekEnd: '2026-11-29',
    completedSessions: 3,
    plannedSessions: 4,
    totalVolumeKg: 4200,
    totalKm: 10.5,
    newPrs: ['Barbell Squat (140kg)'],
    eatPct: 85,
    weightRollingNow: 71.2,
    weightDelta7: -0.4,
    avgSteps: 9200,
    avgRpe: 7.5,
    redReadinessCount: 0,
    painNotes: [],
    checkin: { sleep_score: 4, stress_score: 2, energy_score: 4 },
  });
  assert.ok(txt.includes('Tập luyện: 3/4'));
  assert.ok(!txt.includes('@'));
  assert.ok(!txt.includes('09'));
});

test('ai-coach-summary handler.ts: phân quyền coach, cache, force, quota 429, refund khi lỗi provider', async () => {
  const providerEnv = {
    AI_PROVIDER: 'openai_compat',
    AI_BASE_URL: 'https://api.example/v1',
    AI_API_KEY: 'test-key',
    AI_MODEL: 'gpt-oss-120b',
  };
  const baseInput = {
    weekStart: '2026-11-23',
    weekEnd: '2026-11-29',
    completedSessions: 3,
    plannedSessions: 4,
    totalVolumeKg: 3500,
    totalKm: 5,
    newPrs: [],
  };

  // 1. Caller không phải coach -> 403
  const rNonCoach = await handleSummaryRequest(
    { callerId: 'a1', body: { client_id: 'a1' }, providerEnv },
    {
      getCallerProfile: async () => ({ role: 'client' }),
      canAccessClient: async () => true,
      getCachedSummary: async () => null,
      takeQuota: async () => 29,
      refundQuota: async () => {},
      loadContextInput: async () => baseInput,
      upsertSummary: async () => ({ content: '', week_start: '2026-11-23', model: '', created_at: '' }),
    },
  );
  assert.equal(rNonCoach.status, 403);

  // 2. Cached (!force) -> trả bản cũ, KHÔNG trừ quota, KHÔNG gọi provider
  let quotaCalls = 0;
  let providerCalls = 0;
  const rCached = await handleSummaryRequest(
    { callerId: 'c1', body: { client_id: 'a1', week_start: '2026-11-23', force: false }, providerEnv },
    {
      getCallerProfile: async () => ({ role: 'coach' }),
      canAccessClient: async () => true,
      getCachedSummary: async () => ({ content: 'Bản cũ', week_start: '2026-11-23', model: 'm1', created_at: '2026-12-01' }),
      takeQuota: async () => { quotaCalls += 1; return 29; },
      refundQuota: async () => {},
      loadContextInput: async () => baseInput,
      upsertSummary: async () => ({ content: '', week_start: '', model: '', created_at: '' }),
      callProvider: async () => { providerCalls += 1; return { ok: true, reply: 'x', model: 'm' }; },
    },
  );
  assert.equal(rCached.status, 200);
  assert.equal(rCached.body.cached, true);
  assert.equal(quotaCalls, 0);
  assert.equal(providerCalls, 0);

  // 3. Force = true -> trừ quota, gọi provider, upsert
  let upserted = 0;
  const rForce = await handleSummaryRequest(
    { callerId: 'c1', body: { client_id: 'a1', week_start: '2026-11-23', force: true }, providerEnv },
    {
      getCallerProfile: async () => ({ role: 'coach' }),
      canAccessClient: async () => true,
      getCachedSummary: async () => ({ content: 'Bản cũ', week_start: '2026-11-23' }),
      takeQuota: async () => 28,
      refundQuota: async () => {},
      loadContextInput: async () => baseInput,
      upsertSummary: async (row) => { upserted += 1; return { ...row, created_at: '2026-12-03' }; },
      callProvider: async () => ({ ok: true, reply: 'Tập luyện: Tốt', model: 'gpt-oss-120b' }),
    },
  );
  assert.equal(rForce.status, 200);
  assert.equal(rForce.body.cached, false);
  assert.equal(upserted, 1);

  // 4. Hết quota -> 429
  const rQuota = await handleSummaryRequest(
    { callerId: 'c1', body: { client_id: 'a1', force: true }, providerEnv },
    {
      getCallerProfile: async () => ({ role: 'coach' }),
      canAccessClient: async () => true,
      getCachedSummary: async () => null,
      takeQuota: async () => -1,
      refundQuota: async () => {},
      loadContextInput: async () => baseInput,
      upsertSummary: async () => ({ content: '', week_start: '', model: '', created_at: '' }),
    },
  );
  assert.equal(rQuota.status, 429);

  // 5. Lỗi provider -> hoàn quota + 502
  let refunded = 0;
  const rErr = await handleSummaryRequest(
    { callerId: 'c1', body: { client_id: 'a1' }, providerEnv },
    {
      getCallerProfile: async () => ({ role: 'coach' }),
      canAccessClient: async () => true,
      getCachedSummary: async () => null,
      takeQuota: async () => 27,
      refundQuota: async () => { refunded += 1; },
      loadContextInput: async () => baseInput,
      upsertSummary: async () => ({ content: '', week_start: '', model: '', created_at: '' }),
      callProvider: async () => ({ ok: false, status: 502, error: 'ai_unavailable', reason: 'timeout' }),
    },
  );
  assert.equal(rErr.status, 502);
  assert.equal(refunded, 1);
});
