// DINO-060 — Unit tests: Chi tiết cảnh báo, Inbox vấn đề, Dino Training, Soi ảnh, Nhật ký theo vai trò, Bản đồ tăng tiến
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  analyzeSessionProblems,
  sessionFlagReasons,
  isNormalSession,
  hasSlowProgression,
  computeSlowItemIds,
  formatFlagChips,
  classifyInboxData,
} from '../../coach/js/lib/inboxModel.js';
import { filterNewAlerts } from '../../coach/js/lib/logStore.js';
import { buildRunLoadBreakdown } from '../../coach/js/views/coach/alert.js';
import { photoDownloadName } from '../../coach/js/views/shared/photos.js';
import { selectChangelogForAudience, openWhatsNewSheet } from '../../coach/js/lib/whatsNew.js';
import {
  intensityTone,
  generatePresetScheme,
  presetIntentSuggestion,
  readCustomProgPresets,
  saveCustomProgPreset,
  buildProgressionRows,
  clientWeekFocusLine,
} from '../../coach/js/lib/progMap.js';

function makeMemStore(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m.entries()),
  };
}

test('inboxModel 060: analyzeSessionProblems phát hiện đầy đủ mọi loại vấn đề & bỏ qua buổi bình thường', () => {
  // Buổi bình thường -> không vào danh sách vấn đề
  const cleanFb = { completed: true, session_rpe: 8, pain: [], readiness: { level: 'green' }, note: '' };
  const cleanRes = analyzeSessionProblems({
    fb: cleanFb,
    items: [{ id: 'i1', reps_min: 8, block_id: 'b1' }],
    logsByItem: { i1: [{ set_no: 1, reps: 9, rpe: 8 }, { set_no: 2, reps: 8, rpe: 8 }] },
  });
  assert.deepEqual(cleanRes.flags, []);
  assert.equal(cleanRes.flaggedItemIds.size, 0);
  assert.equal(cleanRes.isNormal, true);

  // Đau sau buổi + tập khi đang đau + đổi bài vì đau + RPE cao
  const painRes = analyzeSessionProblems({
    fb: { completed: true, session_rpe: 9, pain: ['Gối'], readiness: { level: 'yellow', pain: ['Lưng'] } },
    items: [{ id: 'i_sq', reps_min: 8, block_id: 'b1' }, { id: 'i_other', reps_min: 10, block_id: 'b1' }],
    logsByItem: {
      i_sq: [{ set_no: 1, reps: 5, rpe: 9.5, swap_reason: 'Đau/khó chịu' }],
      i_other: [{ set_no: 1, reps: 10, rpe: 7 }],
    },
    painSwap: true,
  });
  for (const label of ['Đau', 'Tập khi đang đau', 'Đổi bài vì đau', 'RPE cao']) {
    assert.ok(painRes.flags.includes(label), `Thiếu cờ ${label}`);
  }
  assert.equal(painRes.flaggedItemIds.has('i_sq'), true);
  assert.equal(painRes.flaggedSetKeys.has('i_sq:1'), true);

  // Hụt reps >= 2 set trên 1 buổi
  const shortRes = analyzeSessionProblems({
    fb: cleanFb,
    items: [{ id: 'i_bench', reps_min: 10, block_id: 'b1' }],
    logsByItem: {
      i_bench: [
        { set_no: 1, reps: 8, rpe: 8 },
        { set_no: 2, reps: 7, rpe: 8.5 },
        { set_no: 3, reps: 10, rpe: 8 },
      ],
    },
  });
  assert.ok(shortRes.flags.includes('Hụt reps'));
  assert.equal(shortRes.flaggedItemIds.has('i_bench'), true);
  assert.equal(shortRes.flaggedSetKeys.has('i_bench:1'), true);
  assert.equal(shortRes.flaggedSetKeys.has('i_bench:2'), true);
  assert.equal(shortRes.flaggedSetKeys.has('i_bench:3'), false);

  // Hụt 1 set duy nhất chưa bật cờ Hụt reps
  const oneShort = analyzeSessionProblems({
    fb: cleanFb,
    items: [{ id: 'i_bench', reps_min: 10, block_id: 'b1' }],
    logsByItem: {
      i_bench: [
        { set_no: 1, reps: 8, rpe: 8 },
        { set_no: 2, reps: 10, rpe: 8 },
      ],
    },
  });
  assert.equal(oneShort.flags.includes('Hụt reps'), false);

  // Bỏ bài, Chưa hoàn thành, Readiness thấp, Có ghi chú/tin nhắn, Tăng tiến chậm
  const miscRes = analyzeSessionProblems({
    fb: { completed: false, session_rpe: 7, pain: [], readiness: { level: 'red' }, note: 'Hơi mệt hôm nay' },
    items: [
      { id: 'i_done', reps_min: 8, block_id: 'b1' },
      { id: 'i_skip', reps_min: 8, block_id: 'b1' },
    ],
    logsByItem: {
      i_done: [{ set_no: 1, reps: 8, rpe: 7 }],
      i_skip: [],
    },
    hasUnread: true,
    hasClientMsg: true,
    slowItemIds: new Set(['i_done']),
  });
  for (const label of ['Chưa hoàn thành', 'Readiness thấp', 'Có ghi chú/tin nhắn', 'Tăng tiến chậm']) {
    assert.ok(miscRes.flags.includes(label), `Thiếu cờ ${label}`);
  }
  assert.equal(miscRes.flaggedItemIds.has('i_done'), true);

  // Bỏ bài khi hoàn thành buổi nhưng có bài 0 set hoàn thành
  const skipDone = analyzeSessionProblems({
    fb: cleanFb,
    items: [
      { id: 'i_done', reps_min: 8, block_id: 'b1' },
      { id: 'i_skip', reps_min: 8, block_id: 'b1' },
    ],
    logsByItem: { i_done: [{ set_no: 1, reps: 8, rpe: 7 }], i_skip: [] },
  });
  assert.ok(skipDone.flags.includes('Bỏ bài'));
  assert.equal(skipDone.flaggedItemIds.has('i_skip'), true);

  // formatFlagChips tối đa 3 chip + +N
  assert.deepEqual(formatFlagChips(['A', 'B', 'C']), { chips: ['A', 'B', 'C'], overflow: 0 });
  assert.deepEqual(formatFlagChips(['A', 'B', 'C', 'D', 'E']), { chips: ['A', 'B', 'C'], overflow: 2 });
});

test('inboxModel 060: hasSlowProgression & computeSlowItemIds phát hiện đứng tải 3 buổi liền', () => {
  // 3 buổi gần nhất cùng số set, không tăng tạ lẫn reps -> true
  assert.equal(hasSlowProgression([
    { date: '2026-12-10', sets: [{ load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }] },
    { date: '2026-12-03', sets: [{ load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }] },
    { date: '2026-11-26', sets: [{ load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }] },
  ]), true);

  // Tăng 1 rep ở buổi mới nhất -> false
  assert.equal(hasSlowProgression([
    { date: '2026-12-10', sets: [{ load_kg: 80, reps: 9 }, { load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }] },
    { date: '2026-12-03', sets: [{ load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }] },
    { date: '2026-11-26', sets: [{ load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }] },
  ]), false);

  // Tăng tạ ở buổi giữa -> false
  assert.equal(hasSlowProgression([
    { date: '2026-12-10', sets: [{ load_kg: 82.5, reps: 8 }, { load_kg: 82.5, reps: 8 }] },
    { date: '2026-12-03', sets: [{ load_kg: 82.5, reps: 8 }, { load_kg: 82.5, reps: 8 }] },
    { date: '2026-11-26', sets: [{ load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }] },
  ]), false);

  // Khác số set -> false; ít hơn 3 buổi -> false
  assert.equal(hasSlowProgression([
    { date: '2026-12-10', sets: [{ load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }] },
    { date: '2026-12-03', sets: [{ load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }] },
    { date: '2026-11-26', sets: [{ load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }, { load_kg: 80, reps: 8 }] },
  ]), false);
  assert.equal(hasSlowProgression([
    { date: '2026-12-10', sets: [{ load_kg: 80, reps: 8 }] },
    { date: '2026-12-03', sets: [{ load_kg: 80, reps: 8 }] },
  ]), false);

  // computeSlowItemIds với dữ liệu nhiều buổi + autoReviewSessionIds trong classifyInboxData
  const slowIds = computeSlowItemIds({
    targetItems: [{ id: 'it3', exercise_id: 'ex_bp', block_id: 'b3', progression_rule: { type: 'double' } }],
    blockToSession: { b1: 's1', b2: 's2', b3: 's3' },
    sessById: {
      s1: { id: 's1', client_id: 'c1', scheduled_on: '2026-11-26' },
      s2: { id: 's2', client_id: 'c1', scheduled_on: '2026-12-03' },
      s3: { id: 's3', client_id: 'c1', scheduled_on: '2026-12-10' },
    },
    allItems: [
      { id: 'it1', exercise_id: 'ex_bp', block_id: 'b1' },
      { id: 'it2', exercise_id: 'ex_bp', block_id: 'b2' },
      { id: 'it3', exercise_id: 'ex_bp', block_id: 'b3', progression_rule: { type: 'double' } },
    ],
    recentLogs: [
      { block_item_id: 'it1', load_kg: 60, reps: 10 },
      { block_item_id: 'it2', load_kg: 60, reps: 10 },
      { block_item_id: 'it3', load_kg: 60, reps: 10 },
    ],
  });
  assert.equal(slowIds.has('it3'), true);

  const cls = classifyInboxData({
    fbs: [
      { session_id: 'snorm', client_id: 'c1', completed: true, session_rpe: 7.5, pain: [], readiness: { level: 'green' }, coach_reviewed: false },
      { session_id: 'spain', client_id: 'c1', completed: true, session_rpe: 8, pain: ['Gối'], readiness: { level: 'green' }, coach_reviewed: false },
    ],
    S: new Map([
      ['snorm', { id: 'snorm', client_id: 'c1', title: 'Upper', scheduled_on: '2026-12-10' }],
      ['spain', { id: 'spain', client_id: 'c1', title: 'Lower', scheduled_on: '2026-12-11' }],
    ]),
    name: () => 'Minh',
    filter: 'all',
    sevenDaysAgo: '2026-12-05',
  });
  assert.deepEqual(cls.autoReviewSessionIds, ['snorm']);
  assert.deepEqual(cls.urgentSessions.map((x) => x.sessionId), ['spain']);
  assert.equal(cls.normalSessions.length, 0);
  assert.equal(cls.counts.all, 1);
  assert.equal(isNormalSession({ completed: true, session_rpe: 7.5, pain: [] }), true);
});

test('alerts & photos 060: filterNewAlerts chống hồi sinh, buildRunLoadBreakdown 5 tuần & photoDownloadName', () => {
  const existing = [
    { client_id: 'c1', kind: 'run_load', ref_key: '2026-12-07', resolved_at: '2026-12-10T08:00:00Z' },
    { client_id: 'c1', kind: 'pain', ref_key: 's1', resolved_at: null },
  ];
  const filtered = filterNewAlerts([
    { client_id: 'c1', kind: 'run_load', ref_key: '2026-12-07', severity: 'warn', title: 'Tải chạy tăng' },
    { client_id: 'c1', kind: 'pain', ref_key: 's1', severity: 'bad', title: 'Đau' },
    { client_id: 'c1', kind: 'run_load', ref_key: '2026-12-14', severity: 'warn', title: 'Tuần sau' },
  ], existing);
  assert.deepEqual(filtered.map((x) => `${x.kind}:${x.ref_key}`), ['run_load:2026-12-14']);

  const bd = buildRunLoadBreakdown([
    { distance_m: 12000, logged_at: '2026-12-09T07:00:00Z' },
    { distance_m: 8000, logged_at: '2026-12-08T07:00:00Z' },
    { distance_m: 10000, logged_at: '2026-12-02T07:00:00Z' },
    { distance_m: 10000, logged_at: '2026-11-25T07:00:00Z' },
  ], '2026-12-07', '2026-12-12');
  assert.equal(bd.rows.length, 5);
  assert.equal(bd.currentKm, 20);
  assert.equal(bd.prev4Avg, 5);
  assert.equal(bd.pctIncrease, 300);

  assert.equal(photoDownloadName('Nguyễn Minh Quân', 'front', '2026-12-12'), 'nguyen-minh-quan_truoc_2026-12-12.jpg');
  assert.equal(photoDownloadName('Đặng Anh', 'side', '2026-12-01'), 'dang-anh_nghieng_2026-12-01.jpg');
  assert.equal(photoDownloadName('Trần Vy', 'back', '2026-11-20'), 'tran-vy_sau_2026-11-20.jpg');
});

test('whatsNew 060 & release v86: lọc nhật ký theo vai trò, client bỏ qua bản coach-only, AGENTS & SW SHELL', async () => {
  const entries = JSON.parse(readFileSync('coach/changelog.json', 'utf8'));
  // v85 chỉ toàn mục coach -> client phải nhận 0 mục
  assert.equal(selectChangelogForAudience(entries, 'client', 'v85').length, 0);
  assert.ok(selectChangelogForAudience(entries, 'coach', 'v85')[0].items.length >= 1);

  // v86 có ít nhất 1 mục client/all và nhiều mục coach
  const coach86 = selectChangelogForAudience(entries, 'coach', 'v86');
  const client86 = selectChangelogForAudience(entries, 'client', 'v86');
  assert.equal(coach86.length, 1);
  assert.equal(client86.length, 1);
  assert.ok(coach86[0].items.length > client86[0].items.length && client86[0].items.length >= 1);

  // Khi client nâng cấp lên bản chỉ có mục coach (0 mục khớp), code đánh dấu seen mà không dựng DOM popup
  const wnSrc = readFileSync('coach/js/lib/whatsNew.js', 'utf8');
  assert.match(wnSrc, /if\s*\(!list\.length\)\s*\{\s*if\s*\(markSeen\)\s*markVersionSeen\(version,\s*store\);\s*return;/);
  assert.equal(openWhatsNewSheet !== undefined, true);

  // Đồng bộ version v87 / dcoach-v87 / 0.55 + AGENTS.md + SW SHELL
  const ver = JSON.parse(readFileSync('coach/version.json', 'utf8'));
  assert.equal(ver.version, 'v87');
  assert.equal(ver.appVersion, '0.55');
  const sw = readFileSync('coach/sw.js', 'utf8');
  assert.ok(sw.includes("const VERSION = 'dcoach-v87'"));
  assert.ok(sw.includes("'/coach/js/views/coach/alert.js'"));
  assert.ok(sw.includes("'/coach/js/lib/progMap.js'"));
  assert.ok(sw.includes("'/coach/js/views/coach/progMapView.js'"));
  const agents = readFileSync('AGENTS.md', 'utf8');
  assert.match(agents, /Changelog Audience/i);
});

test('progMap 060: sinh preset tăng tiến 4/6/8/12 tuần, màu tải, custom preset, bảng ma trận & focus line khách', () => {
  for (const weeks of [4, 6, 8, 12]) {
    const lin = generatePresetScheme('linear', weeks, { baseSets: 3, baseReps: 12, baseRpe: 7 });
    assert.equal(lin.length, weeks);
    assert.ok(lin[weeks - 1][1] <= lin[0][1], `linear ${weeks}w reps phải giảm hoặc bằng tuần đầu`);
    assert.ok(lin[weeks - 1][2] >= lin[0][2], `linear ${weeks}w RPE phải tăng hoặc bằng tuần đầu`);

    const wav = generatePresetScheme('wave', weeks, { baseSets: 4, baseReps: 8, baseRpe: 8 });
    assert.equal(wav.length, weeks);
    if (weeks >= 4) {
      // Tuần 4 là deload: giảm ~40% hiệp so với peak (5 -> 3) và RPE giảm 2 (8.5 -> 6.5)
      assert.ok(wav[3][0] < wav[2][0]);
      assert.ok(wav[3][2] <= wav[2][2] - 2);
    }

    const rpe = generatePresetScheme('rpe_ramp', weeks, { baseSets: 3, baseReps: 8, baseRpe: 7 });
    assert.equal(rpe.length, weeks);
    assert.ok(rpe[weeks - 1][2] >= rpe[0][2]);

    const keep = generatePresetScheme('keep', weeks, { baseSets: 3, baseReps: 10, baseRpe: 7.5 });
    assert.equal(keep.length, weeks);
    assert.ok(keep.every(([s, r, rpeVal]) => s === 3 && r === 10 && rpeVal === 7.5));
  }

  assert.equal(intensityTone(6.5), 'light');
  assert.equal(intensityTone(7.5), 'med');
  assert.equal(intensityTone(8.5), 'heavy');

  const store = makeMemStore();
  const saved = saveCustomProgPreset('Hypertrophy riêng', [[3, 12, 7], [4, 10, 8]], store);
  assert.equal(saved.name, 'Hypertrophy riêng');
  assert.equal(readCustomProgPresets(store)[0].name, 'Hypertrophy riêng');
  assert.equal(generatePresetScheme('custom:Hypertrophy riêng', 4, { customWeeks: saved.weeks }).length, 4);
  assert.ok(presetIntentSuggestion('wave', 6).includes('6 tuần'));

  const scheme = generatePresetScheme('linear', 4, { baseSets: 3, baseReps: 12, baseRpe: 7 });
  const sess1 = {
    id: 's1',
    day_no: 1,
    week_no: 1,
    title: 'Lower A',
    blocks: [{
      id: 'b1',
      order_no: 1,
      items: [{
        id: 'i1',
        exercise_id: 'ex1',
        order_no: 1,
        sets: scheme[0][0],
        reps_min: scheme[0][1],
        reps_max: scheme[0][1],
        target_rpe: scheme[0][2],
        progression_rule: { type: 'scheme', main: true, weeks: scheme },
      }],
    }],
  };
  const sess2 = {
    id: 's2',
    day_no: 1,
    week_no: 2,
    title: 'Lower A',
    blocks: [{
      id: 'b2',
      order_no: 1,
      items: [{
        id: 'i2',
        exercise_id: 'ex1',
        order_no: 1,
        sets: scheme[1][0],
        reps_min: scheme[1][1],
        reps_max: scheme[1][1],
        target_rpe: scheme[1][2],
        progression_rule: { type: 'scheme', main: true, weeks: scheme },
      }],
    }],
  };
  const phase = { id: 'ph1', weeks: 4, sessions: [sess1, sess2] };
  const exById = new Map([['ex1', { id: 'ex1', name: 'Back Squat', movement_pattern: 'squat' }]]);
  const res = buildProgressionRows(phase, exById);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].isMain, true);
  assert.equal(res.rows[0].cells.length, 4);
  assert.equal(res.rows[0].cells[0].sets, scheme[0][0]);

  // clientWeekFocusLine chỉ hiện khi progression_rule.type === 'scheme', ngược lại trả chuỗi rỗng
  assert.ok(clientWeekFocusLine(phase, 2, [sess2]).startsWith('Tuần này: '));
  assert.equal(clientWeekFocusLine({ id: 'ph2', weeks: 4 }, 1, [{ blocks: [{ items: [{ id: 'x', progression_rule: { type: 'manual' } }] }] }]), '');
});
