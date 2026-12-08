// DINO-035 fix — Unit tests cho Guided Tour nhóm điểm đánh số, tách bước tràn, renumber, & giới hạn độ dài
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeTooltipPlacement,
  computeMultiHolePlacement,
  filterVisiblePoints,
  partitionOverflowPoints,
  wordCount,
  sentenceCount,
  isTourDone,
  markTourDone,
  clearTourDone,
  isScreenHintDismissed,
  dismissScreenHint,
  resetAllTours,
  resetScreenHints,
  shouldShowAutoTour,
  shouldShowLegacyBanner,
  dismissLegacyBanner,
  selectTourText,
  DONE_KEY_PREFIX,
  SEEN_SCREEN_PREFIX,
} from '../../coach/js/lib/tour.js';
import { CLIENT_TOURS, COACH_TOURS, ALL_TOURS } from '../../coach/js/lib/tourSteps.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function makeStorage(seed = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}

function collectJsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collectJsFiles(p));
    else if (entry.name.endsWith('.js')) out.push(p);
  }
  return out;
}

test('computeTooltipPlacement: đặt dưới khi còn nhiều chỗ bên dưới', () => {
  const pos = computeTooltipPlacement({
    targetRect: { left: 20, top: 80, right: 370, bottom: 160, width: 350, height: 80 },
    tooltipSize: { width: 320, height: 180 },
    viewport: { width: 390, height: 844 },
    safeArea: { top: 47, right: 0, bottom: 34, left: 0 },
  });
  assert.equal(pos.mode, 'target');
  assert.equal(pos.placement, 'bottom');
  assert.ok(pos.top >= pos.hole.top + pos.hole.height);
});

test('computeMultiHolePlacement: chuyển thành bottom-sheet nếu cụm lỗ che gần hết màn', () => {
  const pos = computeMultiHolePlacement({
    holes: [
      { left: 16, top: 80, width: 358, height: 220 },
      { left: 16, top: 480, width: 358, height: 220 },
    ],
    tooltipSize: { width: 350, height: 220 },
    viewport: { width: 390, height: 844 },
    safeArea: { top: 20, right: 0, bottom: 20, left: 0 },
  });
  assert.equal(pos.mode, 'bottom-sheet');
  assert.equal(pos.placement, 'bottom-sheet');
});

test('filterVisiblePoints: bỏ point optional thiếu và đánh số lại 1..N liên tục', () => {
  const pts = [
    { target: 'a', label: 'Mot', text: 'Mot.' },
    { target: 'b', label: 'Hai', text: 'Hai.', optional: true },
    { target: 'c', label: 'Ba', text: 'Ba.' },
  ];
  const kept = filterVisiblePoints(pts, (pt) => pt.target !== 'b');
  assert.equal(kept.length, 2);
  assert.equal(kept[0].target, 'a');
  assert.equal(kept[0].pinNo, 1);
  assert.equal(kept[1].target, 'c');
  assert.equal(kept[1].pinNo, 2);

  // DINO-036 §7: chọn emptyText khi phần tử đang là empty state
  const emptyPts = [
    { target: 'x', label: 'Buổi tập', text: 'Bấm Bắt đầu tập.', emptyText: 'Khi Coach giao lịch, buổi tập sẽ hiện ở đây.' },
  ];
  const emptyKept = filterVisiblePoints(emptyPts, () => ({ visible: true, isEmpty: true }));
  assert.equal(emptyKept[0].text, 'Khi Coach giao lịch, buổi tập sẽ hiện ở đây.');
  const realKept = filterVisiblePoints(emptyPts, () => ({ visible: true, isEmpty: false }));
  assert.equal(realKept[0].text, 'Bấm Bắt đầu tập.');
  assert.equal(selectTourText(emptyPts[0], true), 'Khi Coach giao lịch, buổi tập sẽ hiện ở đây.');
  assert.equal(selectTourText(emptyPts[0], false), 'Bấm Bắt đầu tập.');
});

test('partitionOverflowPoints: tách các point nằm ngoài viewport sang bước kế tiếp', () => {
  const pts = [
    { target: 'p1', label: 'D1', text: 'D1.' },
    { target: 'p2', label: 'D2', text: 'D2.' },
    { target: 'p3', label: 'D3', text: 'D3.' },
  ];
  const rects = [
    { top: 120, bottom: 260, height: 140 },
    { top: 280, bottom: 440, height: 160 },
    { top: 760, bottom: 920, height: 160 }, // tràn dưới viewport 844
  ];
  const { currentPoints, overflowPoints } = partitionOverflowPoints(pts, rects, 844);
  assert.equal(currentPoints.length, 2);
  assert.equal(overflowPoints.length, 1);
  assert.equal(overflowPoints[0].target, 'p3');
});

test('persistence, gating & reset helpers hoạt động chuẩn trên storage', () => {
  const store = makeStorage();
  assert.equal(isTourDone('client_app_tour', store), false);
  markTourDone('client_app_tour', store, '2026-12-06');
  assert.equal(isTourDone('client_app_tour', store), true);
  assert.equal(store.getItem(`${DONE_KEY_PREFIX}client_app_tour`), '2026-12-06');

  dismissScreenHint('eat', store, '2026-12-06');
  assert.equal(isScreenHintDismissed('eat', store), true);
  assert.equal(store.getItem(`${SEEN_SCREEN_PREFIX}eat`), '2026-12-06');

  clearTourDone('client_app_tour', store);
  assert.equal(isTourDone('client_app_tour', store), false);

  markTourDone('client_eat', store, '2026-12-06');
  resetScreenHints(store);
  assert.equal(isScreenHintDismissed('eat', store), false);
  assert.equal(isTourDone('client_eat', store), true);

  resetAllTours(store);
  assert.equal(isTourDone('client_eat', store), false);

  const legacy = makeStorage({ dcoach_onboarded_v1: '1' });
  assert.equal(shouldShowAutoTour({ role: 'client', store: legacy }), false);
  assert.equal(shouldShowLegacyBanner({ role: 'client', store: legacy }), true);
  dismissLegacyBanner(legacy);
  assert.equal(shouldShowLegacyBanner({ role: 'client', store: legacy }), false);
});

test('đủ 14 tour, shortTitle <= 18 ký tự, số bước đúng giới hạn bảng và mọi bước/point đạt chuẩn độ dài', () => {
  assert.equal(CLIENT_TOURS.length, 11);
  assert.equal(COACH_TOURS.length, 3);
  assert.equal(ALL_TOURS.length, 14);

  const MAX_STEPS = {
    client_app_tour: 5,
    client_session: 5,
    client_progress: 3,
    client_eat: 3,
    client_plan: 3,
    client_ai: 3,
    client_settings: 3,
    coach_app_tour: 3,
    coach_client_manage: 3,
    client_checkin: 2,
    client_watch: 2,
    client_share: 2,
    client_library: 2,
    coach_library_food: 2,
  };

  for (const t of ALL_TOURS) {
    assert.ok(t.shortTitle && t.shortTitle.length <= 18, `${t.id} shortTitle "${t.shortTitle}" > 18 ký tự`);
    assert.ok(t.duration, `${t.id} thiếu duration`);
    assert.ok(t.steps.length >= 1 && t.steps.length <= MAX_STEPS[t.id], `${t.id} có ${t.steps.length} bước (tối đa ${MAX_STEPS[t.id]})`);

    const stepIds = new Set();
    for (const s of t.steps) {
      assert.ok(s.id && !stepIds.has(s.id), `${t.id}: trùng step id ${s.id}`);
      stepIds.add(s.id);
      const wc = wordCount(s.title);
      assert.ok(wc >= 2 && wc <= 6, `${t.id}/${s.id} tiêu đề "${s.title}" có ${wc} chữ (> 6)`);

      if (s.points) {
        assert.ok(s.points.length >= 1 && s.points.length <= 4, `${t.id}/${s.id} có ${s.points.length} point (tối đa 4)`);
        for (const p of s.points) {
          const lwc = wordCount(p.label);
          const psc = sentenceCount(p.text);
          const pwc = wordCount(p.text);
          assert.ok(lwc >= 1 && lwc <= 5, `${t.id}/${s.id} label "${p.label}" có ${lwc} chữ (> 5)`);
          assert.ok(psc === 1, `${t.id}/${s.id} point text "${p.text}" phải tối đa 1 câu (${psc})`);
          assert.ok(pwc >= 2 && pwc <= 14, `${t.id}/${s.id} point text "${p.text}" có ${pwc} chữ (> 14)`);
        }
      } else {
        const sc = sentenceCount(s.text);
        assert.ok(sc >= 1 && sc <= 2, `${t.id}/${s.id} text "${s.text}" có ${sc} câu (> 2)`);
      }
    }
  }
});

test('mọi selector [data-tour="..."] trong bước đơn & bước nhóm đều tồn tại thật trong view', () => {
  const coachDir = path.join(ROOT, 'coach', 'js');
  const htmlPath = path.join(ROOT, 'coach', 'index.html');
  const contents = [
    fs.readFileSync(htmlPath, 'utf8'),
    ...collectJsFiles(coachDir).map((f) => fs.readFileSync(f, 'utf8')),
  ].join('\n');

  const refs = [];
  for (const t of ALL_TOURS) {
    for (const s of t.steps) {
      if (s.target) refs.push({ tour: t.id, step: s.id, target: s.target });
      if (s.emptyTarget) refs.push({ tour: t.id, step: s.id, target: s.emptyTarget });
      for (const p of (s.points || [])) {
        if (p.target) refs.push({ tour: t.id, step: s.id, target: p.target });
        if (p.emptyTarget) refs.push({ tour: t.id, step: s.id, target: p.emptyTarget });
      }
    }
  }
  assert.ok(refs.length >= 40);

  for (const r of refs) {
    const m = r.target.match(/^\[data-tour="([^"]+)"\]$/);
    assert.ok(m, `${r.tour}/${r.step} target "${r.target}" phải là [data-tour="..."]`);
    const key = m[1];
    const hasAttr = contents.includes(`data-tour="${key}"`) || contents.includes(`tour: '${key}'`);
    assert.ok(hasAttr, `Thiếu element thật mang data-tour="${key}" cho ${r.tour}/${r.step}`);
  }
});
