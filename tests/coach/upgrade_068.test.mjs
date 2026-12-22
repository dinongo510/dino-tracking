// DINO-068 — Unit tests: timeline milestones + pagination (20/page), appBadge, View Transitions feature-detect, haptics
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const {
  buildTimelineMilestones,
  paginateMilestones,
  TIMELINE_PAGE_SIZE,
} = await import('../../coach/js/lib/timeline.js');

const { computeBadgeCount, updateAppBadge } = await import('../../coach/js/lib/appBadge.js');
const { supportsViewTransition, isMainTransitionPath } = await import('../../coach/js/router.js');

test('DINO-068: buildTimelineMilestones gom đủ 6 loại mốc theo thứ tự mới -> cũ & paginate 6/lần', () => {
  assert.equal(TIMELINE_PAGE_SIZE, 6);
  const ms = buildTimelineMilestones({
    phases: [{ id: 'p1', name: 'GĐ 1', weeks: 4, start_date: '2026-12-01', end_date: '2026-12-28', status: 'published' }],
    photos: [{ id: 'ph1', angle: 'front', taken_on: '2026-12-10', storage_path: 'a1/f.webp' }],
    prs: [{ exercise_id: 'sq', name_en: 'Back Squat', day: '2026-12-12', value: 120, unit: 'kg', detail: '100×6' }],
    // m0: lần cân lẻ sớm hơn trong cùng tháng → gộp vào m1; mã huy hiệu lạ → bỏ
    measurements: [{ id: 'm0', measured_on: '2026-12-11', weight_kg: 70.9 }, { id: 'm1', measured_on: '2026-12-14', weight_kg: 70.5 }],
    scans: [{ id: 'sc1', scanned_on: '2026-12-15', weight_kg: 70.4, pbf_pct: 16.2 }],
    checkins: [{ id: 'ci1', week_start: '2026-12-07', created_at: '2026-12-13T08:00:00Z', coach_reply: 'Tốt' }],
    achievements: [{ code: 'swap_1', earned_at: '2026-12-16T08:00:00Z' }, { code: 'ma_cu_khong_con', earned_at: '2026-12-16T09:00:00Z' }],
    photoUrls: { 'a1/f.webp': 'https://cdn.test/f.webp' },
  });

  assert.equal(ms.length, 7);
  assert.equal(ms[0].kind, 'achievement');
  assert.equal(ms[0].date, '2026-12-16');
  const photo = ms.find((x) => x.kind === 'photo');
  assert.equal(photo.thumbUrl, 'https://cdn.test/f.webp');

  const many = Array.from({ length: 45 }, (_, i) => ({ id: `x_${i}`, date: '2026-12-01', title: `Mốc ${i}` }));
  const p1 = paginateMilestones(many, 1, 20);
  assert.equal(p1.items.length, 20);
  assert.equal(p1.hasMore, true);
  assert.equal(p1.remaining, 25);

  const p2 = paginateMilestones(many, 2, 20);
  assert.equal(p2.items.length, 40);
  assert.equal(p2.remaining, 5);

  const p3 = paginateMilestones(many, 3, 20);
  assert.equal(p3.items.length, 45);
  assert.equal(p3.hasMore, false);
});

test('DINO-068: computeBadgeCount & updateAppBadge gọi đúng setAppBadge/clearAppBadge', () => {
  assert.equal(computeBadgeCount({ role: 'coach', inboxCount: 4 }), 4);
  assert.equal(computeBadgeCount({ role: 'coach', inboxCount: 0 }), 0);
  assert.equal(computeBadgeCount({ role: 'client', hasTodayUnfinishedSession: true, hasUnreadMessages: false }), 1);
  assert.equal(computeBadgeCount({ role: 'client', hasTodayUnfinishedSession: false, hasUnreadMessages: true }), 1);
  assert.equal(computeBadgeCount({ role: 'client', hasTodayUnfinishedSession: false, hasUnreadMessages: false }), 0);

  const calls = [];
  const fakeNav = {
    setAppBadge: (n) => { calls.push(['set', n]); return Promise.resolve(); },
    clearAppBadge: () => { calls.push(['clear']); return Promise.resolve(); },
  };
  updateAppBadge(3, fakeNav);
  updateAppBadge(0, fakeNav);
  assert.deepEqual(calls, [['set', 3], ['clear']]);

  // Trình duyệt không hỗ trợ -> im lặng không lỗi
  assert.equal(updateAppBadge(3, {}).supported, false);
});

test('DINO-068: supportsViewTransition tôn trọng feature-detect & prefers-reduced-motion', () => {
  const docYes = { startViewTransition: () => {} };
  const docNo = {};
  const winNormal = { matchMedia: () => ({ matches: false }) };
  const winReduce = { matchMedia: () => ({ matches: true }) };

  assert.equal(supportsViewTransition(docYes, winNormal), true);
  assert.equal(supportsViewTransition(docNo, winNormal), false);
  assert.equal(supportsViewTransition(docYes, winReduce), false);

  assert.equal(isMainTransitionPath('/coach'), true);
  assert.equal(isMainTransitionPath('/coach/client/a1'), true);
  assert.equal(isMainTransitionPath('/client/dash'), true);
  assert.equal(isMainTransitionPath('/login'), false);
});

test('DINO-068: Haptics hiện diện ở xong hiệp, hết giờ nghỉ, chụp ảnh & không có :has(/<dialog>', () => {
  const logSrc = fs.readFileSync(path.join(ROOT, 'coach/js/views/client/log.js'), 'utf8');
  const camSrc = fs.readFileSync(path.join(ROOT, 'coach/js/lib/photoCamera.js'), 'utf8');
  assert.ok(logSrc.includes("haptic('light')"));
  assert.ok(logSrc.includes("haptic('warning')"));
  assert.ok(camSrc.includes("haptic('medium')"));

  for (const rel of ['coach/js/lib/appBadge.js', 'coach/js/lib/timeline.js']) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!src.includes(':has('), `${rel} không được dùng :has(`);
    assert.ok(!src.includes('<dialog'), `${rel} không được dùng <dialog>`);
  }
});
