// DINO-035 — Unit tests cho Guided Tour Engine, bố cục tooltip, persistence & quét tĩnh data-tour
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeTooltipPlacement,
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
  assert.ok(pos.top >= pos.hole.top + pos.hole.height, 'tooltip phải nằm dưới hole');
  assert.ok(pos.left >= 12 && pos.left + 320 <= 390 - 12);
});

test('computeTooltipPlacement: lật lên trên khi mục tiêu nằm sát đáy (tabbar / FAB)', () => {
  const pos = computeTooltipPlacement({
    targetRect: { left: 10, top: 760, right: 380, bottom: 820, width: 370, height: 60 },
    tooltipSize: { width: 320, height: 180 },
    viewport: { width: 390, height: 844 },
    safeArea: { top: 47, right: 0, bottom: 34, left: 0 },
  });
  assert.equal(pos.mode, 'target');
  assert.equal(pos.placement, 'top');
  assert.ok(pos.top + 180 <= pos.hole.top, 'tooltip phải nằm trên hole, không đè mục tiêu');
});

test('computeTooltipPlacement: neo giữa màn hình khi không có target hoặc rect rỗng', () => {
  const a = computeTooltipPlacement({ targetRect: null, viewport: { width: 390, height: 844 } });
  const b = computeTooltipPlacement({ targetRect: { left: 0, top: 0, width: 0, height: 0 }, viewport: { width: 390, height: 844 } });
  assert.equal(a.mode, 'center');
  assert.equal(a.hole, null);
  assert.equal(b.mode, 'center');
});

test('computeTooltipPlacement: clamp trong khung nhìn ngang cảnh landscape nhỏ', () => {
  const pos = computeTooltipPlacement({
    targetRect: { left: 720, top: 200, right: 800, bottom: 260, width: 80, height: 60 },
    tooltipSize: { width: 340, height: 160 },
    viewport: { width: 844, height: 390 },
    safeArea: { top: 0, right: 47, bottom: 21, left: 47 },
  });
  assert.ok(pos.left + 340 <= 844 - 47 - 12);
  assert.ok(pos.top >= 12 && pos.top + 160 <= 390 - 21 - 12);
});

test('persistence & reset helpers hoạt động chuẩn trên storage', () => {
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
});

test('gating khách mới / coach mới / khách cũ dcoach_onboarded_v1', () => {
  const fresh = makeStorage();
  assert.equal(shouldShowAutoTour({ role: 'client', store: fresh }), true);
  assert.equal(shouldShowAutoTour({ role: 'coach', store: fresh }), true);
  assert.equal(shouldShowLegacyBanner({ role: 'client', store: fresh }), false);

  const legacy = makeStorage({ dcoach_onboarded_v1: '1' });
  assert.equal(shouldShowAutoTour({ role: 'client', store: legacy }), false);
  assert.equal(shouldShowLegacyBanner({ role: 'client', store: legacy }), true);
  dismissLegacyBanner(legacy);
  assert.equal(shouldShowLegacyBanner({ role: 'client', store: legacy }), false);
});

test('đủ 11 tour khách + 3 tour coach và mọi bước đúng ràng buộc tiêu đề <= 6 chữ, nội dung <= 2 câu', () => {
  assert.equal(CLIENT_TOURS.length, 11);
  assert.equal(COACH_TOURS.length, 3);
  assert.equal(ALL_TOURS.length, 14);

  const seenTourIds = new Set();
  for (const t of ALL_TOURS) {
    assert.ok(!seenTourIds.has(t.id), `Trùng tour id ${t.id}`);
    seenTourIds.add(t.id);
    assert.ok(Array.isArray(t.steps) && t.steps.length >= 3, `${t.id} quá ít bước`);
    const stepIds = new Set();
    for (const s of t.steps) {
      assert.ok(s.id && !stepIds.has(s.id), `${t.id}: trùng/thiếu step id ${s.id}`);
      stepIds.add(s.id);
      const wc = wordCount(s.title);
      const sc = sentenceCount(s.text);
      assert.ok(wc >= 2 && wc <= 6, `${t.id}/${s.id} tiêu đề "${s.title}" có ${wc} chữ (> 6)`);
      assert.ok(sc >= 1 && sc <= 2, `${t.id}/${s.id} nội dung "${s.text}" có ${sc} câu (> 2)`);
    }
  }
});

test('mọi selector [data-tour="..."] trong ALL_TOURS đều tồn tại thật trong mã view /coach/', () => {
  const coachDir = path.join(ROOT, 'coach', 'js');
  const htmlPath = path.join(ROOT, 'coach', 'index.html');
  const contents = [
    fs.readFileSync(htmlPath, 'utf8'),
    ...collectJsFiles(coachDir).map((f) => fs.readFileSync(f, 'utf8')),
  ].join('\n');

  const refs = [];
  for (const t of ALL_TOURS) {
    for (const s of t.steps) {
      if (!s.target) continue;
      const m = s.target.match(/^\[data-tour="([^"]+)"\]$/);
      assert.ok(m, `${t.id}/${s.id} target "${s.target}" phải dùng dạng [data-tour="..."]`);
      refs.push({ tour: t.id, step: s.id, key: m[1] });
    }
  }
  assert.ok(refs.length >= 40);

  for (const r of refs) {
    const hasAttr = contents.includes(`data-tour="${r.key}"`) || contents.includes(`tour: '${r.key}'`);
    assert.ok(hasAttr, `Thiếu element thật mang data-tour="${r.key}" cho ${r.tour}/${r.step}`);
  }
});
