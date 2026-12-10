// DINO-035 — Hướng dẫn từng bước kiểu cụm điểm đánh số (SVG Mask + Pin + Swipe + Safari 16.4+)
import { esc, icon, toast } from '../ui.js';
import { ONBOARD_KEY, markOnboarded } from '../views/client/onboarding.js';

export const DONE_KEY_PREFIX = 'dcoach_tour_done_';
export const SEEN_SCREEN_PREFIX = 'dcoach_tour_seen_screen_';
export const LEGACY_CARD_KEY = 'dcoach_tour_legacy_seen_v1';

const TOUR_REGISTRY = new Map();
let activeSession = null;

// -------------------- Pure helpers (Node-testable) --------------------

export function wordCount(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  return s.split(/\s+/).filter(Boolean).length;
}

export function sentenceCount(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  const parts = s
    .split(/(?<![0-9])[.!?…]+(?=\s|$)|[.!?…]+$/g)
    .map((x) => x.trim())
    .filter((x) => x.length > 0 && /[A-Za-zÀ-ỹ0-9]/.test(x));
  return Math.max(parts.length, 1);
}

export function isElementEmptyState(el) {
  if (!el) return false;
  return Boolean(el.hasAttribute?.('data-tour-empty') || el.dataset?.tourEmpty === '1' || el.closest?.('[data-tour-empty="1"]'));
}

export function selectTourText(spec, isEmpty = false) {
  if (isEmpty && spec?.emptyText) return spec.emptyText;
  return spec?.text || '';
}

export function resolveTourTarget(spec, root = typeof document !== 'undefined' ? document : null) {
  if (!spec || !root) return { el: null, isEmpty: false };
  const primary = spec.target ? root.querySelector(spec.target) : null;
  if (primary && isVisibleEl(primary)) {
    const emptySelf = isElementEmptyState(primary);
    if (!emptySelf) return { el: primary, isEmpty: false };
    const alt = spec.emptyTarget ? root.querySelector(spec.emptyTarget) : null;
    if (alt && isVisibleEl(alt)) return { el: alt, isEmpty: true };
    return { el: primary, isEmpty: true };
  }
  const emptyEl = spec.emptyTarget ? root.querySelector(spec.emptyTarget) : null;
  if (emptyEl && isVisibleEl(emptyEl)) return { el: emptyEl, isEmpty: true };
  return { el: null, isEmpty: false };
}

/**
 * Lọc danh sách point giữ thứ tự, bỏ các point optional không hiển thị, và đánh số lại 1..N.
 */
export function filterVisiblePoints(points = [], isVisibleFn = () => true) {
  const kept = [];
  for (const pt of (points || [])) {
    if (!pt) continue;
    const raw = isVisibleFn(pt);
    const isObj = raw && typeof raw === 'object';
    const vis = isObj ? Boolean(raw.visible) : Boolean(raw);
    if (!vis && pt.optional) continue;
    if (vis) {
      if (isObj) {
        const isEmpty = Boolean(raw.isEmpty);
        kept.push({
          ...pt,
          _el: raw.el || null,
          _isEmpty: isEmpty,
          text: selectTourText(pt, isEmpty),
          pinNo: kept.length + 1,
        });
      } else {
        kept.push({ ...pt, pinNo: kept.length + 1 });
      }
    }
  }
  return kept;
}

/**
 * Tách các point bị tràn khỏi viewport sau khi cuộn point đầu lên ~15% từ trên.
 * Giữ ít nhất point đầu tiên trong currentPoints để tránh vòng lặp vô hạn.
 */
export function partitionOverflowPoints(
  points = [],
  rects = [],
  viewportHeight = 844,
  { topMargin = 4, bottomMargin = 16 } = {},
) {
  const currentPoints = [];
  const overflowPoints = [];
  const limitBottom = Math.max(120, Number(viewportHeight) || 844) - bottomMargin;
  const limitTop = Number(topMargin) || 0;

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    const r = rects[i];
    if (i === 0 || !r) {
      currentPoints.push(pt);
      continue;
    }
    const rTop = Number(r.top);
    const rBottom = r.bottom != null ? Number(r.bottom) : rTop + (Number(r.height) || 0);
    if (rBottom > limitBottom || rTop < limitTop) {
      overflowPoints.push(pt);
    } else {
      currentPoints.push(pt);
    }
  }
  return { currentPoints, overflowPoints };
}

export function padHoleRect(targetRect, viewport = { width: 390, height: 844 }, holePad = 8) {
  if (!targetRect || !(Number(targetRect.width) > 0 && Number(targetRect.height) > 0)) return null;
  const vw = Math.max(240, Number(viewport?.width) || 390);
  const vh = Math.max(320, Number(viewport?.height) || 844);
  const rawLeft = Number(targetRect.left);
  const rawTop = Number(targetRect.top);
  const rawRight = targetRect.right != null ? Number(targetRect.right) : rawLeft + Number(targetRect.width);
  const rawBottom = targetRect.bottom != null ? Number(targetRect.bottom) : rawTop + Number(targetRect.height);

  if (rawBottom <= 0 || rawTop >= vh || rawRight <= 0 || rawLeft >= vw) return null;

  const hLeft = Math.max(4, Math.round(rawLeft - holePad));
  const hTop = Math.max(4, Math.round(rawTop - holePad));
  const hRight = Math.min(vw - 4, Math.round(rawRight + holePad));
  const hBottom = Math.min(vh - 4, Math.round(rawBottom + holePad));
  return {
    left: hLeft,
    top: hTop,
    width: Math.max(24, hRight - hLeft),
    height: Math.max(20, hBottom - hTop),
  };
}

function computeCleanBands(rangeStart, rangeEnd, holes, gap = 8) {
  if (rangeEnd <= rangeStart) return [];
  const blocked = (holes || [])
    .filter((h) => h && h.width > 0 && h.height > 0)
    .map((h) => [h.top - gap, h.top + h.height + gap])
    .filter(([a, b]) => b > rangeStart && a < rangeEnd)
    .sort((a, b) => a[0] - b[0]);

  const merged = [];
  for (const [a, b] of blocked) {
    if (!merged.length || a > merged[merged.length - 1][1]) merged.push([a, b]);
    else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], b);
  }

  const bands = [];
  let cursor = rangeStart;
  for (const [a, b] of merged) {
    if (a > cursor) bands.push({ y0: cursor, y1: a, h: a - cursor });
    cursor = Math.max(cursor, b);
  }
  if (cursor < rangeEnd) bands.push({ y0: cursor, y1: rangeEnd, h: rangeEnd - cursor });
  return bands;
}

/**
 * Tính vị trí thẻ giải thích cho nhiều lỗ sáng cùng lúc, bảo đảm KHÔNG che bất kỳ lỗ nào.
 * Nếu không đủ khoảng trống cho thẻ đầy đủ -> chuyển thành bottom sheet gọn đặt đúng vùng trống lớn nhất.
 */
export function computeMultiHolePlacement({
  holes = [],
  tooltipSize = { width: 340, height: 200 },
  viewport = { width: 390, height: 844 },
  safeArea = { top: 0, right: 0, bottom: 0, left: 0 },
  preferred = 'auto',
  gap = 12,
  chromeTop = 0,
  chromeBottom = 0,
} = {}) {
  const vw = Math.max(240, Number(viewport?.width) || 390);
  const vh = Math.max(320, Number(viewport?.height) || 844);
  const sa = {
    top: Math.max(0, Number(safeArea?.top) || 0),
    right: Math.max(0, Number(safeArea?.right) || 0),
    bottom: Math.max(0, Number(safeArea?.bottom) || 0),
    left: Math.max(0, Number(safeArea?.left) || 0),
  };

  const padX = 12;
  const padY = 12;
  const maxW = Math.min(400, Math.max(220, vw - sa.left - sa.right - padX * 2));
  const tipW = Math.min(maxW, Math.max(220, Number(tooltipSize?.width) || maxW));
  const tipH = Math.min(vh - sa.top - sa.bottom - padY * 2, Math.max(96, Number(tooltipSize?.height) || 190));

  const minX = sa.left + padX;
  const maxX = Math.max(minX, vw - sa.right - padX - tipW);
  const minY = sa.top + Math.max(padY, (Number(chromeTop) || 0) + 6);
  const fullBotY = vh - sa.bottom - 8;
  const cleanBotY = Math.max(minY + 40, vh - sa.bottom - Math.max(padY, (Number(chromeBottom) || 0) + 6));
  const maxY = Math.max(minY, fullBotY - tipH);

  const validHoles = (holes || []).filter((h) => h && h.width > 0 && h.height > 0);
  if (!validHoles.length) {
    return {
      mode: 'center',
      placement: 'center',
      holes: [],
      left: Math.round(Math.max(minX, Math.min(maxX, (vw - tipW) / 2))),
      top: Math.round(Math.max(minY, Math.min(maxY, (vh - tipH) / 2))),
      bottom: null,
      maxWidth: Math.round(maxW),
      availHeight: Math.round(fullBotY - minY),
    };
  }

  let unionLeft = Infinity;
  let unionRight = -Infinity;
  let unionTop = Infinity;
  let unionBottom = -Infinity;
  for (const h of validHoles) {
    if (h.left < unionLeft) unionLeft = h.left;
    if (h.left + h.width > unionRight) unionRight = h.left + h.width;
    if (h.top < unionTop) unionTop = h.top;
    if (h.top + h.height > unionBottom) unionBottom = h.top + h.height;
  }

  const cx = (unionLeft + unionRight) / 2;
  const left = Math.round(Math.max(minX, Math.min(maxX, cx - tipW / 2)));

  // Tìm vùng trống sạch: ưu tiên tránh thanh cố định (cleanBotY), sau đó mới dùng tới sát mép dưới (fullBotY)
  const cleanBands = computeCleanBands(minY, cleanBotY, validHoles, gap);
  const fullBands = computeCleanBands(minY, fullBotY, validHoles, gap);

  const pickFit = (bands) => {
    const fitting = bands.filter((b) => b.h >= tipH);
    if (!fitting.length) return null;
    if (preferred === 'top' || preferred === 'above') {
      const topFit = fitting.find((b) => b.y1 <= unionTop);
      if (topFit) return { band: topFit, place: 'top' };
    }
    if (preferred === 'bottom' || preferred === 'below') {
      const botFit = [...fitting].reverse().find((b) => b.y0 >= unionBottom);
      if (botFit) return { band: botFit, place: 'bottom' };
    }
    fitting.sort((a, b) => b.h - a.h);
    const best = fitting[0];
    const place = best.y0 >= unionBottom ? 'bottom' : best.y1 <= unionTop ? 'top' : 'between';
    return { band: best, place };
  };

  const fit = pickFit(cleanBands) || pickFit(fullBands);
  if (fit) {
    const { band, place } = fit;
    let rawTop;
    if (place === 'bottom') rawTop = band.y0;
    else if (place === 'top') rawTop = band.y1 - tipH;
    else rawTop = band.y0 + Math.round((band.h - tipH) / 2);
    const top = Math.round(Math.max(band.y0, Math.min(band.y1 - tipH, rawTop)));
    return {
      mode: 'target',
      placement: place === 'between' ? 'bottom' : place,
      holes: validHoles,
      left,
      top,
      bottom: null,
      maxWidth: Math.round(maxW),
      availHeight: Math.round(band.h),
    };
  }

  const tightBands = computeCleanBands(sa.top + 6, vh - sa.bottom - 6, validHoles, Math.min(gap, 8));
  const fullWithTop = fullBands.filter((b) => b.h >= 54);
  const candidates = fullWithTop.length ? fullWithTop : tightBands;
  const bestBand = candidates.length
    ? [...candidates].sort((a, b) => b.h - a.h)[0]
    : { y0: sa.top + 6, y1: vh - sa.bottom - 6, h: Math.max(44, vh - sa.top - sa.bottom - 12) };

  const atBottom = bestBand.y1 >= fullBotY - 12 && bestBand.y0 >= unionBottom;
  return {
    mode: 'bottom-sheet',
    placement: 'bottom-sheet',
    holes: validHoles,
    left: Math.round(Math.max(minX, (vw - tipW) / 2)),
    top: atBottom ? null : Math.round(bestBand.y0),
    bottom: atBottom ? Math.round(Math.max(sa.bottom + 8, vh - bestBand.y1)) : null,
    maxWidth: Math.round(maxW),
    availHeight: Math.max(44, Math.floor(bestBand.h)),
  };
}

/** Bao bọc tương thích ngược cho unit test đơn mục tiêu */
export function computeTooltipPlacement({
  targetRect = null,
  tooltipSize = { width: 320, height: 170 },
  viewport = { width: 390, height: 844 },
  safeArea = { top: 0, right: 0, bottom: 0, left: 0 },
  preferred = 'auto',
  gap = 12,
  holePad = 8,
} = {}) {
  const hole = padHoleRect(targetRect, viewport, holePad);
  const res = computeMultiHolePlacement({
    holes: hole ? [hole] : [],
    tooltipSize,
    viewport,
    safeArea,
    preferred,
    gap,
  });
  return {
    mode: res.mode === 'bottom-sheet' ? 'target' : res.mode,
    placement: res.placement,
    hole,
    left: res.left,
    top: res.top != null ? res.top : Math.max(12, viewport.height - (safeArea?.bottom || 0) - tooltipSize.height - 12),
    maxWidth: res.maxWidth,
  };
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function todayIsoLocal(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDoneDate(tourId, store = defaultStorage()) {
  if (!store || !tourId) return null;
  try {
    return store.getItem(`${DONE_KEY_PREFIX}${tourId}`) || null;
  } catch {
    return null;
  }
}

export function isTourDone(tourId, store = defaultStorage()) {
  return Boolean(getDoneDate(tourId, store));
}

export function markTourDone(tourId, store = defaultStorage(), dateStr = todayIsoLocal()) {
  if (!store || !tourId) return;
  try {
    store.setItem(`${DONE_KEY_PREFIX}${tourId}`, dateStr);
  } catch { /* */ }
}

export function clearTourDone(tourId, store = defaultStorage()) {
  if (!store || !tourId) return;
  try {
    store.removeItem(`${DONE_KEY_PREFIX}${tourId}`);
  } catch { /* */ }
}

export function isScreenHintDismissed(screen, store = defaultStorage()) {
  if (!store || !screen) return false;
  try {
    return Boolean(store.getItem(`${SEEN_SCREEN_PREFIX}${screen}`));
  } catch {
    return false;
  }
}

export function dismissScreenHint(screen, store = defaultStorage(), dateStr = todayIsoLocal()) {
  if (!store || !screen) return;
  try {
    store.setItem(`${SEEN_SCREEN_PREFIX}${screen}`, dateStr);
  } catch { /* */ }
}

export function resetAllTours(store = defaultStorage()) {
  if (!store) return;
  try {
    const keys = [];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && (k.startsWith(DONE_KEY_PREFIX) || k.startsWith(SEEN_SCREEN_PREFIX))) keys.push(k);
    }
    keys.forEach((k) => store.removeItem(k));
  } catch { /* */ }
}

export function resetScreenHints(store = defaultStorage()) {
  if (!store) return;
  try {
    const keys = [];
    for (let i = 0; i < store.length; i += 1) {
      const k = store.key(i);
      if (k && k.startsWith(SEEN_SCREEN_PREFIX)) keys.push(k);
    }
    keys.forEach((k) => store.removeItem(k));
  } catch { /* */ }
}

export function shouldShowAutoTour({ role = null, store = defaultStorage() } = {}) {
  if (!store) return false;
  if (role !== 'client' && role !== 'coach') return false;
  try {
    if (store.getItem(ONBOARD_KEY) === '1') return false;
    const tourId = role === 'coach' ? 'coach_app_tour' : 'client_app_tour';
    return !isTourDone(tourId, store);
  } catch {
    return false;
  }
}

export function shouldShowLegacyBanner({ role = null, store = defaultStorage() } = {}) {
  if (role !== 'client' || !store) return false;
  try {
    if (store.getItem(ONBOARD_KEY) !== '1') return false;
    if (isTourDone('client_app_tour', store)) return false;
    return store.getItem(LEGACY_CARD_KEY) !== '1';
  } catch {
    return false;
  }
}

export function dismissLegacyBanner(store = defaultStorage()) {
  if (!store) return;
  try {
    store.setItem(LEGACY_CARD_KEY, '1');
  } catch { /* */ }
}

export function hasRunningTimer(doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc) return false;
  if (doc.getElementById('restbar') || doc.getElementById('fsTimerOverlay')) return true;
  return [...doc.querySelectorAll('[data-tpanel]:not([hidden]) [data-tgo]')].some(
    (b) => /tạm dừng/i.test(b.textContent || ''),
  );
}

// -------------------- Registry --------------------

export function registerTours(tours) {
  const list = Array.isArray(tours) ? tours : Object.values(tours || {});
  for (const t of list) {
    if (t && t.id) TOUR_REGISTRY.set(t.id, t);
  }
}

export function getRegisteredTour(id) {
  return TOUR_REGISTRY.get(id) || null;
}

export function listToursForRole(role = 'client') {
  return [...TOUR_REGISTRY.values()].filter((t) => !t.role || t.role === role);
}

// -------------------- DOM Runtime helpers --------------------

export function isTourActive() {
  return Boolean(activeSession);
}

function isReducedMotion() {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function readSafeAreaInsets() {
  if (typeof document === 'undefined' || !document.body) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  let probe = document.getElementById('tourSafeProbe');
  if (!probe) {
    probe = document.createElement('div');
    probe.id = 'tourSafeProbe';
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  return {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
}

function isVisibleEl(el) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return false;
  if (el.hidden) return false;
  const st = getComputedStyle(el);
  if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
  const r = el.getBoundingClientRect();
  return r.width > 1 && r.height > 1;
}

function waitForRouteSettle(route) {
  return new Promise((resolve) => {
    const clean = (h) => String(h || '').split('?')[0];
    const targetFull = route.startsWith('#') ? route : `#${route}`;
    const targetBase = clean(targetFull);
    const curFull = location.hash || '#/';
    const curBase = clean(curFull);
    const sameRoute = targetFull.includes('?') ? curFull === targetFull : curBase === targetBase;
    if (sameRoute) {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
      return;
    }

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.removeEventListener('dino:route-done', onRoute);
      clearTimeout(tid);
      requestAnimationFrame(() => setTimeout(resolve, 40));
    };
    const onRoute = () => finish();
    const tid = setTimeout(finish, 1800);
    window.addEventListener('dino:route-done', onRoute, { once: true });
    location.hash = targetFull;
  });
}

function waitForAnyTarget(selectors, timeoutMs = 2500, isAborted = () => false) {
  return new Promise((resolve) => {
    const list = (selectors || []).filter((x) => (Array.isArray(x) ? x.filter(Boolean).length : Boolean(x)));
    if (!list.length) return resolve(false);
    const vis = (sel) => {
      const el = sel ? document.querySelector(sel) : null;
      return Boolean(el && isVisibleEl(el));
    };
    const matchItem = (item) => (Array.isArray(item) ? item.some((sel) => vis(sel)) : vis(item));
    const hasOne = () => list.some(matchItem);
    const allPresent = () => list.every(matchItem);

    if (allPresent()) return resolve(true);

    let done = false;
    let obs = null;
    let iv = null;
    let to = null;

    const finish = (ok) => {
      if (done) return;
      done = true;
      obs?.disconnect();
      clearInterval(iv);
      clearTimeout(to);
      resolve(ok);
    };

    const poll = () => {
      if (isAborted()) return finish(false);
      if (allPresent()) return finish(true);
    };

    if (typeof MutationObserver !== 'undefined') {
      obs = new MutationObserver(poll);
      obs.observe(document.body, { childList: true, subtree: true, attributes: true });
    }
    iv = setInterval(poll, 80);
    to = setTimeout(() => finish(hasOne()), timeoutMs);
  });
}

function measureChromeInsets(activeElements = [], vh = 844) {
  let chromeTop = 0;
  let chromeBottom = 0;
  const hasTargetInside = (el) => activeElements.some((t) => t && (t === el || el.contains(t) || t.contains(el)));

  const topbar = document.getElementById('topbar');
  if (topbar && isVisibleEl(topbar) && !hasTargetInside(topbar)) {
    const r = topbar.getBoundingClientRect();
    if (r.top < 40 && r.bottom > 0 && r.bottom < vh * 0.35) chromeTop = Math.max(chromeTop, Math.round(r.bottom));
  }
  for (const sel of ['#tabbar', '#restbar']) {
    const bar = document.querySelector(sel);
    if (!bar || !isVisibleEl(bar) || hasTargetInside(bar)) continue;
    const r = bar.getBoundingClientRect();
    if (r.bottom >= vh - 30 && r.top > vh * 0.5) {
      chromeBottom = Math.max(chromeBottom, Math.round(vh - r.top));
    }
  }
  return { chromeTop, chromeBottom };
}

function scrollElementNearTopRatio(el, ratio = 0.15, chromeTop = 0) {
  if (!el) return;
  try {
    const rect = el.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;
    const curY = window.scrollY || document.documentElement.scrollTop || 0;
    const desiredTop = Math.max(chromeTop + 10, Math.round(vh * ratio));
    const maxScroll = Math.max(0, (document.documentElement.scrollHeight || 0) - vh);
    const nextY = Math.max(0, Math.min(maxScroll, curY + rect.top - desiredTop));
    if (Math.abs(nextY - curY) > 6) {
      window.scrollTo({ top: nextY, behavior: 'auto' });
    }
  } catch {
    try { el.scrollIntoView({ block: 'start', behavior: 'auto' }); } catch { /* */ }
  }
}

function normalizeSteps(tourOrId) {
  const def = typeof tourOrId === 'string' ? getRegisteredTour(tourOrId) : tourOrId;
  if (!def) return null;
  const rawSteps = typeof def.steps === 'function' ? def.steps() : def.steps;
  if (!Array.isArray(rawSteps) || !rawSteps.length) return null;
  return {
    id: def.id || 'custom_tour',
    role: def.role || 'client',
    title: def.title || 'Hướng dẫn sử dụng',
    onClose: typeof def.onClose === 'function' ? def.onClose : null,
    steps: rawSteps.map((s) => ({ ...s })),
  };
}

/**
 * Bắt đầu tour hướng dẫn (hỗ trợ bước nhóm nhiều điểm đánh số, bước đơn và bước giữa màn).
 */
export async function startTour(tourOrId, opts = {}) {
  if (typeof document === 'undefined') return false;
  const resolved = normalizeSteps(tourOrId);
  if (!resolved) return false;

  if (activeSession) {
    await activeSession.close({ persist: false, silent: true });
  }

  const accDlg = document.getElementById('accountSheet');
  if (accDlg && accDlg.open) {
    try { accDlg.close(); } catch { /* */ }
  }
  document.getElementById('tourHelpOverlay')?.remove();

  const steps = resolved.steps;
  const skippedIds = new Set();
  let curIndex = Math.max(0, Math.min(steps.length - 1, Number(opts.fromStep) || 0));
  let aborted = false;
  let transitioning = false;
  let lastCleanup = null;
  let activePoints = []; // [{ pt, el, pinNo }]
  let selectedPinIdx = null;
  let userCollapsed = null; // null = auto khi chật, true/false = người dùng tự bật/tắt ▾
  let prevHoles = [];
  let rafSync = null;
  let morphRaf = null;

  const ov = document.createElement('div');
  ov.id = 'tourOverlay';
  ov.className = 'tour-overlay';
  ov.setAttribute('role', 'presentation');
  ov.innerHTML = `
    <svg class="tour-mask-svg" id="tourMaskSvg" aria-hidden="true">
      <defs>
        <mask id="tourSpotlightMask">
          <rect id="tourMaskBase" x="0" y="0" width="100%" height="100%" fill="white"></rect>
          <g id="tourMaskHoles"></g>
        </mask>
      </defs>
      <rect class="tour-mask-shade" x="0" y="0" width="100%" height="100%" mask="url(#tourSpotlightMask)"></rect>
    </svg>
    <div class="tour-backdrop" id="tourBackdrop"></div>
    <div class="tour-pins-layer" id="tourPinsLayer"></div>
    <div class="tour-card" id="tourCard" role="dialog" aria-modal="true" aria-labelledby="tourTitle" tabindex="-1" hidden>
      <div class="tour-card__head">
        <div class="tour-progress-wrap">
          <div class="tour-dots" id="tourDots" aria-hidden="true"></div>
          <span class="tour-step-badge" id="tourStepBadge">1/${steps.length}</span>
        </div>
        <div class="tour-head-btns">
          <button type="button" class="btn btn--ghost small tour-collapse-btn" id="tourCollapseBtn" aria-expanded="true" aria-label="Thu gọn hoặc mở rộng hướng dẫn" hidden>▾</button>
          <button type="button" class="btn btn--ghost small tour-skip-btn" id="tourSkip">Bỏ qua</button>
        </div>
      </div>
      <div class="px-only" id="tourPxLogo" hidden><img src="/coach/img/logo-pixel.svg" alt="DINOMET" style="height:24px;width:auto;margin-bottom:4px"></div>
      <h3 class="tour-title" id="tourTitle"></h3>
      <p class="tour-text" id="tourText" hidden></p>
      <div class="tour-points" id="tourPoints" hidden></div>
      <div class="tour-card__actions">
        <button type="button" class="btn btn--ghost small" id="tourPrev">Quay lại</button>
        <button type="button" class="btn btn--primary small" id="tourNext" style="flex:1">Tiếp</button>
      </div>
    </div>
  `;

  document.body.appendChild(ov);
  document.body.classList.add('has-tour-active');

  const svg = ov.querySelector('#tourMaskSvg');
  const maskHolesGroup = ov.querySelector('#tourMaskHoles');
  const pinsLayer = ov.querySelector('#tourPinsLayer');
  const card = ov.querySelector('#tourCard');
  const badge = ov.querySelector('#tourStepBadge');
  const dotsBox = ov.querySelector('#tourDots');
  const titleEl = ov.querySelector('#tourTitle');
  const textEl = ov.querySelector('#tourText');
  const pointsBox = ov.querySelector('#tourPoints');
  const prevBtn = ov.querySelector('#tourPrev');
  const nextBtn = ov.querySelector('#tourNext');
  const skipBtn = ov.querySelector('#tourSkip');
  const collapseBtn = ov.querySelector('#tourCollapseBtn');

  const runAfter = async () => {
    if (typeof lastCleanup === 'function') {
      try { await lastCleanup(); } catch { /* */ }
    }
    lastCleanup = null;
  };

  const drawSvgHoles = (holes) => {
    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;
    svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
    maskHolesGroup.innerHTML = holes
      .map((h) => `<rect x="${h.left}" y="${h.top}" width="${h.width}" height="${h.height}" rx="14" ry="14" fill="black"></rect>`)
      .join('');
  };

  const animateSvgHoles = (targetHoles) => {
    if (morphRaf) { cancelAnimationFrame(morphRaf); morphRaf = null; }
    if (isReducedMotion() || !prevHoles.length || !targetHoles.length) {
      drawSvgHoles(targetHoles);
      prevHoles = targetHoles.map((h) => ({ ...h }));
      return;
    }
    const startHoles = targetHoles.map((th, i) => prevHoles[i] || prevHoles[0] || th);
    const startAt = performance.now();
    const DUR = 250;
    const tick = (now) => {
      if (aborted) return;
      const rawT = Math.min(1, (now - startAt) / DUR);
      const t = 1 - (1 - rawT) ** 3;
      const interp = targetHoles.map((th, i) => {
        const sh = startHoles[i];
        return {
          left: Math.round(sh.left + (th.left - sh.left) * t),
          top: Math.round(sh.top + (th.top - sh.top) * t),
          width: Math.round(sh.width + (th.width - sh.width) * t),
          height: Math.round(sh.height + (th.height - sh.height) * t),
        };
      });
      drawSvgHoles(interp);
      if (rawT < 1) {
        morphRaf = requestAnimationFrame(tick);
      } else {
        morphRaf = null;
        prevHoles = targetHoles.map((h) => ({ ...h }));
      }
    };
    morphRaf = requestAnimationFrame(tick);
  };

  const syncSelectionStyles = () => {
    pinsLayer.querySelectorAll('.tour-hole-ring').forEach((el) => {
      const idx = Number(el.dataset.pinIdx);
      const isSel = selectedPinIdx === idx;
      el.classList.toggle('is-active', isSel);
      el.classList.toggle('is-dim', selectedPinIdx != null && !isSel);
      if (!isSel) el.classList.remove('tour-hole-ring--pulse');
    });
    pinsLayer.querySelectorAll('.tour-pin').forEach((el) => {
      const idx = Number(el.dataset.pinIdx);
      const isSel = selectedPinIdx === idx;
      el.classList.toggle('is-active', isSel);
      el.classList.toggle('is-dim', selectedPinIdx != null && !isSel);
    });
    pointsBox.querySelectorAll('.tour-point-row').forEach((el) => {
      const idx = Number(el.dataset.pinIdx);
      const isSel = selectedPinIdx === idx;
      el.classList.toggle('is-active', isSel);
      el.setAttribute('aria-pressed', String(isSel));
    });
  };

  const toggleSelectPin = (idx) => {
    const next = selectedPinIdx === idx ? null : idx;
    selectedPinIdx = next;
    syncSelectionStyles();
    if (next != null) {
      const ring = pinsLayer.querySelector(`.tour-hole-ring[data-pin-idx="${next}"]`);
      if (ring) {
        ring.classList.remove('tour-hole-ring--pulse');
        void ring.offsetWidth;
        ring.classList.add('tour-hole-ring--pulse');
      }
    }
  };

  const renderPinsAndRings = (holes, showNumbers = true) => {
    pinsLayer.innerHTML = holes.map((h, i) => `
      <div class="tour-hole-ring" data-pin-idx="${i}" style="left:${h.left}px;top:${h.top}px;width:${h.width}px;height:${h.height}px"></div>
      ${showNumbers ? `<button type="button" class="tour-pin" data-pin-idx="${i}" aria-label="Điểm ${i + 1}" style="left:${Math.max(4, h.left - 8)}px;top:${Math.max(4, h.top - 8)}px">${i + 1}</button>` : ''}
    `).join('');
    pinsLayer.querySelectorAll('.tour-pin').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        toggleSelectPin(Number(btn.dataset.pinIdx));
      };
    });
    syncSelectionStyles();
  };

  const collectHoles = (vw, vh) => {
    const holes = [];
    for (const item of activePoints) {
      if (!item.el || !document.contains(item.el) || !isVisibleEl(item.el)) continue;
      const hole = padHoleRect(item.el.getBoundingClientRect(), { width: vw, height: vh }, 8);
      if (hole) holes.push(hole);
    }
    return holes;
  };

  const adjustScrollForClearance = () => {
    if (aborted || !activePoints.length) return;
    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;
    const scrollableItems = activePoints.filter((it) => {
      if (!it.el || !document.contains(it.el)) return false;
      if (it.el.closest('#tabbar, #topbar, #btnNewAdhoc, .fab, #accountSheet, #sharePreviewOverlay')) return false;
      return true;
    });
    if (!scrollableItems.length) return;
    const { chromeTop, chromeBottom } = measureChromeInsets(activePoints.map((x) => x.el), vh);
    const holes = collectHoles(vw, vh);
    if (!holes.length) return;

    const uTop = Math.min(...holes.map((h) => h.top));
    const uBot = Math.max(...holes.map((h) => h.top + h.height));
    const curY = window.scrollY || document.documentElement.scrollTop || 0;
    const maxScroll = Math.max(0, (document.documentElement.scrollHeight || 0) - vh);
    if (maxScroll <= 4) return;

    // 1. Khối đơn cao gần bằng hoặc hơn màn hình (vd form check-in, readiness) -> đặt đỉnh tại >= 68px để chừa dải trên [6..52] cho thanh thu gọn
    const spanH = uBot - uTop;
    if (holes.length === 1 && spanH >= vh - 165) {
      const targetTop = Math.max(68, chromeTop + 8);
      const nextY = Math.max(0, Math.min(maxScroll, curY + (uTop + 8) - targetTop));
      window.scrollTo({ top: nextY, behavior: 'auto' });
      return;
    }

    // 2. Đưa vùng soi ra khỏi thanh header trên nếu đang bị lẹm
    if (uTop < chromeTop + 8) {
      const up = Math.min(curY, (chromeTop + 10) - uTop);
      if (up > 4) window.scrollTo({ top: curY - up, behavior: 'auto' });
      return;
    }

    // 3. Nếu phần dưới vùng soi gần đáy (dễ đè bottom-sheet), kéo trang xuống sao cho vùng soi lên nửa trên
    const needRoom = Math.min(210, Math.round(vh * 0.28));
    const maxSafeBot = vh - needRoom - 12;
    if (uBot > maxSafeBot && uTop - (uBot - maxSafeBot) >= chromeTop + 8) {
      const shift = Math.min(maxScroll - curY, uBot - maxSafeBot);
      if (shift > 6) {
        window.scrollTo({ top: curY + shift, behavior: 'auto' });
        return;
      }
    }

    // 4. Nếu lỗ quá cao khiến cả trên lẫn dưới đều < 58px, dồn nhẹ xuống/lên để mở >= 58px một phía
    const aboveGap = uTop - 8;
    const belowGap = (vh - 10) - uBot;
    if (aboveGap < 58 && belowGap < 58) {
      const shiftUpForBelow = Math.min(maxScroll - curY, 62 - belowGap);
      if (shiftUpForBelow > 6) {
        window.scrollTo({ top: curY + shiftUpForBelow, behavior: 'auto' });
      } else {
        const shiftDownForAbove = Math.min(curY, 62 - aboveGap);
        if (shiftDownForAbove > 6) window.scrollTo({ top: curY - shiftDownForAbove, behavior: 'auto' });
      }
    }
  };

  const positionCurrent = (animateMorph = false) => {
    if (aborted) return;
    const step = steps[curIndex];
    if (!step) return;
    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;
    const safeArea = readSafeAreaInsets();
    const { chromeTop, chromeBottom } = measureChromeInsets(activePoints.map((x) => x.el), vh);

    const holes = collectHoles(vw, vh);

    if (animateMorph) animateSvgHoles(holes);
    else {
      drawSvgHoles(holes);
      prevHoles = holes.map((h) => ({ ...h }));
    }

    const showPins = Boolean(step.points?.length);
    renderPinsAndRings(holes, showPins);

    card.classList.remove('tour-card--sheet', 'is-collapsed');
    card.style.bottom = '';
    card.style.top = '';
    card.style.maxHeight = '';
    if (collapseBtn) collapseBtn.hidden = true;

    const tipRect = card.getBoundingClientRect();
    let layout = computeMultiHolePlacement({
      holes,
      tooltipSize: {
        width: Math.max(240, tipRect.width || Math.min(360, vw - 24)),
        height: Math.max(110, tipRect.height || 180),
      },
      viewport: { width: vw, height: vh },
      safeArea,
      preferred: step.placement || 'auto',
      gap: 8,
      chromeTop,
      chromeBottom,
    });

    if (layout.mode === 'bottom-sheet') {
      card.classList.add('tour-card--sheet');
      const compactRect = card.getBoundingClientRect();
      const shouldCollapse = userCollapsed === true
        ? true
        : (userCollapsed === false ? false : (layout.availHeight < Math.min(compactRect.height || 160, 136)));

      if (collapseBtn) {
        collapseBtn.hidden = false;
        collapseBtn.textContent = shouldCollapse ? '▴' : '▾';
        collapseBtn.setAttribute('aria-expanded', String(!shouldCollapse));
      }

      if (shouldCollapse) {
        card.classList.add('is-collapsed');
      } else {
        card.style.maxHeight = `${Math.max(88, layout.availHeight)}px`;
      }
      card.dataset.placement = layout.placement;
      card.style.maxWidth = `${layout.maxWidth}px`;
      card.style.left = `${layout.left}px`;
      if (layout.top != null) {
        card.style.top = `${layout.top}px`;
        card.style.bottom = '';
      } else {
        card.style.bottom = `${layout.bottom ?? (safeArea.bottom + 8)}px`;
        card.style.top = '';
      }
    } else {
      if (userCollapsed === true) {
        card.classList.add('is-collapsed');
        if (collapseBtn) {
          collapseBtn.hidden = false;
          collapseBtn.textContent = '▴';
          collapseBtn.setAttribute('aria-expanded', 'false');
        }
      }
      card.dataset.placement = layout.placement;
      card.style.maxWidth = `${layout.maxWidth}px`;
      card.style.left = `${layout.left}px`;
      card.style.top = `${layout.top}px`;
    }
  };

  const scheduleReposition = () => {
    if (aborted) return;
    if (rafSync) cancelAnimationFrame(rafSync);
    rafSync = requestAnimationFrame(() => positionCurrent(false));
  };

  const close = async ({ persist = true, finished = false, silent = false } = {}) => {
    if (aborted) return;
    aborted = true;
    if (rafSync) cancelAnimationFrame(rafSync);
    if (morphRaf) cancelAnimationFrame(morphRaf);
    window.removeEventListener('resize', scheduleReposition);
    window.removeEventListener('orientationchange', scheduleReposition);
    window.removeEventListener('scroll', scheduleReposition, true);
    document.removeEventListener('keydown', onKeyDown);

    await runAfter();
    if (resolved.onClose) {
      try { await resolved.onClose(); } catch { /* */ }
    }
    ov.remove();
    document.body.classList.remove('has-tour-active');
    if (activeSession === sessionCtrl) activeSession = null;

    if (persist && !opts.noPersist) {
      const firstTime = !isTourDone(resolved.id);
      markTourDone(resolved.id);
      if (resolved.id === 'client_app_tour' || resolved.id === 'coach_app_tour') {
        markOnboarded();
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dino:tour-done', {
          detail: { id: resolved.id, finished: Boolean(finished), firstTime },
        }));
      }
    }
    if (!silent) {
      if (finished) opts.onFinish?.(resolved.id);
      else opts.onSkip?.(resolved.id);
    }
  };

  const sessionCtrl = { id: resolved.id, close };
  activeSession = sessionCtrl;

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close({ persist: true, finished: false });
    }
  };

  window.addEventListener('resize', scheduleReposition, { passive: true });
  window.addEventListener('orientationchange', scheduleReposition, { passive: true });
  window.addEventListener('scroll', scheduleReposition, { passive: true, capture: true });
  document.addEventListener('keydown', onKeyDown);

  // Vuốt ngang trên thẻ để qua/lùi bước (ngưỡng 40px, không cản cuộn dọc)
  let swipeX = 0;
  let swipeY = 0;
  card.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    swipeX = e.touches[0].clientX;
    swipeY = e.touches[0].clientY;
  }, { passive: true });
  card.addEventListener('touchend', (e) => {
    if (!swipeX || !e.changedTouches.length || transitioning) return;
    const dx = e.changedTouches[0].clientX - swipeX;
    const dy = e.changedTouches[0].clientY - swipeY;
    swipeX = 0;
    swipeY = 0;
    if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy) * 1.2) return;
    if (dx < 0) nextBtn.click();
    else if (!prevBtn.disabled) prevBtn.click();
  }, { passive: true });

  const visibleStepsList = () => steps.filter((s) => !skippedIds.has(s.id));

  const goToStep = async (targetIdx, dir = 1) => {
    if (aborted || transitioning) return;
    transitioning = true;
    prevBtn.disabled = true;
    nextBtn.disabled = true;
    selectedPinIdx = null;
    userCollapsed = null;
    await runAfter();
    activePoints = [];

    let idx = targetIdx;
    while (idx >= 0 && idx < steps.length) {
      if (aborted) { transitioning = false; return; }
      const step = steps[idx];
      let routeChanged = false;
      if (step.route) {
        const clean = (h) => String(h || '').split('?')[0];
        const targetFull = step.route.startsWith('#') ? step.route : `#${step.route}`;
        const curFull = location.hash || '#/';
        routeChanged = !(targetFull.includes('?') ? curFull === targetFull : clean(curFull) === clean(targetFull));
        await waitForRouteSettle(step.route);
        if (aborted) { transitioning = false; return; }
      }

      if (typeof step.before === 'function') {
        try {
          const ret = await step.before();
          if (aborted) {
            if (typeof ret === 'function') { try { await ret(); } catch { /* */ } }
            transitioning = false;
            return;
          }
          if (typeof ret === 'function') lastCleanup = ret;
          else if (typeof step.after === 'function') lastCleanup = step.after;
        } catch (err) {
          console.warn('tour before error:', err);
          if (aborted) { transitioning = false; return; }
          if (typeof step.after === 'function') lastCleanup = step.after;
        }
      } else if (typeof step.after === 'function') {
        lastCleanup = step.after;
      }
      if (aborted) { transitioning = false; return; }

      const isGrouped = Array.isArray(step.points) && step.points.length > 0;
      const hasSkel = Boolean(document.querySelector('main .skel'));
      const waitBudget = step.waitMs ?? ((routeChanged || hasSkel) ? 1400 : 220);

      if (isGrouped) {
        const toSelGroup = (p) => [p.target, p.emptyTarget].filter(Boolean);
        const reqSelectors = step.points.filter((p) => !p.optional).map(toSelGroup).filter((g) => g.length);
        const optSelectors = step.points.map(toSelGroup).filter((g) => g.length);
        const selectors = reqSelectors.length ? reqSelectors : optSelectors;
        await waitForAnyTarget(selectors, reqSelectors.length ? Math.max(waitBudget, 1800) : waitBudget, () => aborted);
        if (aborted) { transitioning = false; return; }

        let visiblePts = filterVisiblePoints(step.points, (pt) => {
          const { el, isEmpty } = resolveTourTarget(pt, document);
          return { visible: Boolean(el), el, isEmpty };
        });

        if (!visiblePts.length) {
          const allOpt = step.points.every((p) => p.optional);
          if (allOpt) {
            skippedIds.add(step.id);
            await runAfter();
            idx += dir >= 0 ? 1 : -1;
            continue;
          }
        } else {
          const firstEl = visiblePts[0]._el || (visiblePts[0].target ? document.querySelector(visiblePts[0].target) : null);
          const vh0 = window.innerHeight || document.documentElement.clientHeight || 844;
          const { chromeTop: cTop0, chromeBottom: cBot0 } = measureChromeInsets(
            visiblePts.map((pt) => pt._el || (pt.target ? document.querySelector(pt.target) : null)).filter(Boolean),
            vh0,
          );
          scrollElementNearTopRatio(firstEl, 0.08, cTop0);
          await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40)));
          if (aborted) { transitioning = false; return; }

          const vh = window.innerHeight || document.documentElement.clientHeight || 844;
          const rects = visiblePts.map((pt) => {
            const el = pt._el || (pt.target ? document.querySelector(pt.target) : null);
            return el ? el.getBoundingClientRect() : null;
          });
          if ((step._splitDepth || 0) < 4 && visiblePts.length > 1) {
            // Bước 1: tách điểm nằm ngoài viewport thật
            let { currentPoints, overflowPoints } = partitionOverflowPoints(visiblePts, rects, vh, {
              topMargin: Math.max(4, cTop0 + 4),
              bottomMargin: 12,
            });
            // Bước 2: nếu cụm hiện tại không chừa được bất kỳ dải trống >= 145px cho thẻ giải thích, giữ dải lề dưới để tách bớt
            const curHoles = currentPoints.map((_, ci) => padHoleRect(rects[ci], { width: window.innerWidth || 390, height: vh }, 8)).filter(Boolean);
            const curBands = computeCleanBands(Math.max(10, cTop0 + 8), vh - 8, curHoles, 8);
            const maxBandH = curBands.length ? Math.max(...curBands.map((b) => b.h)) : 0;
            if (maxBandH < 145 && currentPoints.length > 1) {
              const bottomReserve = Math.min(Math.round(vh * 0.34), Math.max(165, cBot0 + 96));
              const strict = partitionOverflowPoints(visiblePts, rects, vh, {
                topMargin: Math.max(4, cTop0 + 4),
                bottomMargin: bottomReserve,
              });
              if (strict.currentPoints.length < currentPoints.length) {
                currentPoints = strict.currentPoints;
                overflowPoints = strict.overflowPoints;
              }
            }
            if (overflowPoints.length && currentPoints.length < visiblePts.length) {
              const nextStepId = `${step.id}__cont_${(step._splitDepth || 0) + 1}`;
              if (!steps[idx + 1] || steps[idx + 1].id !== nextStepId) {
                steps.splice(idx + 1, 0, {
                  id: nextStepId,
                  route: step.route,
                  title: step.title.endsWith('(tiếp)') ? step.title : `${step.title} (tiếp)`,
                  points: overflowPoints.map(({ pinNo: _p, _el: _e, _isEmpty: _em, ...rest }) => rest),
                  _splitDepth: (step._splitDepth || 0) + 1,
                });
              }
              visiblePts = currentPoints.map((pt, k) => ({ ...pt, pinNo: k + 1 }));
            }
          }
        }

        activePoints = visiblePts.map((pt) => ({
          pt,
          pinNo: pt.pinNo,
          el: pt._el || resolveTourTarget(pt, document).el,
        })).filter((x) => x.el);
      } else {
        let el = null;
        let isEmpty = false;
        if (step.target || step.emptyTarget) {
          await waitForAnyTarget([[step.target, step.emptyTarget].filter(Boolean)], step.optional ? waitBudget : 2500, () => aborted);
          if (aborted) { transitioning = false; return; }
          ({ el, isEmpty } = resolveTourTarget(step, document));
        }
        if ((step.target || step.emptyTarget) && !el && step.optional) {
          skippedIds.add(step.id);
          await runAfter();
          idx += dir >= 0 ? 1 : -1;
          continue;
        }
        step._resolvedText = selectTourText(step, isEmpty);
        if (el) {
          const vh0 = window.innerHeight || document.documentElement.clientHeight || 844;
          const { chromeTop: cTop0 } = measureChromeInsets([el], vh0);
          scrollElementNearTopRatio(el, 0.20, cTop0);
          await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40)));
          if (aborted) { transitioning = false; return; }
          activePoints = [{ pt: { label: step.title, text: step._resolvedText }, pinNo: 1, el }];
        }
      }

      skippedIds.delete(step.id);
      curIndex = idx;

      const visibleList = visibleStepsList();
      const visPos = Math.max(0, visibleList.findIndex((s) => s.id === step.id));
      const visTotal = Math.max(1, visibleList.length);
      const isLastKnown = idx === steps.length - 1 || (
        visPos === visTotal - 1 && steps.slice(idx + 1).every((s) => skippedIds.has(s.id))
      );
      const hasPrevVisible = visPos > 0 && curIndex > 0;

      card.hidden = false;
      card.dataset.stepId = step.id;
      const pxLogo = ov.querySelector('#tourPxLogo');
      if (pxLogo) pxLogo.hidden = visPos !== 0;
      badge.textContent = `${visPos + 1}/${visTotal}`;
      titleEl.textContent = step.title || '';
      dotsBox.innerHTML = visibleList
        .map((_, di) => `<span class="tour-dot${di === visPos ? ' tour-dot--active' : ''}"></span>`)
        .join('');

      if (activePoints.length && step.points?.length) {
        textEl.hidden = true;
        textEl.textContent = '';
        pointsBox.hidden = false;
        pointsBox.innerHTML = activePoints.map((item, pi) => `
          <button type="button" class="tour-point-row" data-pin-idx="${pi}" aria-pressed="false">
            <span class="tour-point-num">${pi + 1}</span>
            <span class="tour-point-copy">
              <strong>${esc(item.pt.label)}</strong>
              <span class="small">${esc(item.pt.text)}</span>
            </span>
          </button>
        `).join('');
        pointsBox.querySelectorAll('.tour-point-row').forEach((rowBtn) => {
          rowBtn.onclick = () => toggleSelectPin(Number(rowBtn.dataset.pinIdx));
        });
      } else {
        pointsBox.hidden = true;
        pointsBox.innerHTML = '';
        textEl.hidden = false;
        const fallbackBody = step._resolvedText || step.text || (step.points?.map((p) => `${p.label}: ${selectTourText(p, p._isEmpty)}`).join(' ') || '');
        textEl.textContent = fallbackBody;
      }

      prevBtn.disabled = !hasPrevVisible;
      prevBtn.hidden = !hasPrevVisible;
      nextBtn.disabled = false;
      nextBtn.textContent = isLastKnown ? 'Xong' : 'Tiếp';

      transitioning = false;
      adjustScrollForClearance();
      positionCurrent(true);
      requestAnimationFrame(() => {
        positionCurrent(false);
        try { nextBtn.focus({ preventScroll: true }); } catch { nextBtn.focus(); }
      });
      return;
    }

    transitioning = false;
    if (dir >= 0) {
      await close({ persist: true, finished: true });
    } else {
      await goToStep(0, 1);
    }
  };

  prevBtn.onclick = () => {
    if (transitioning || curIndex <= 0) return;
    goToStep(curIndex - 1, -1);
  };
  nextBtn.onclick = () => {
    if (transitioning) return;
    if (curIndex >= steps.length - 1) close({ persist: true, finished: true });
    else goToStep(curIndex + 1, 1);
  };
  skipBtn.onclick = () => close({ persist: true, finished: false });
  if (collapseBtn) {
    collapseBtn.onclick = (e) => {
      e.stopPropagation();
      userCollapsed = !card.classList.contains('is-collapsed');
      positionCurrent(false);
    };
  }

  ov.querySelector('#tourBackdrop').onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  await goToStep(curIndex, 1);
  return true;
}

// -------------------- Section C: Per-screen non-blocking hints --------------------

export const HINT_SEEN_PREFIX = 'dcoach_hint_seen_';
export const HINT_DAY_KEY = 'dcoach_hint_day';
const todayKey = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
/** DINO-049: băng "Xem hướng dẫn màn này?" chỉ hiện lần đầu mỗi màn, tối đa 1 lần/ngày toàn app, không ở màn ghi buổi. */
export function screenHintAllowed(screen, store = defaultStorage(), now = new Date()) {
  if (!screen || /log|session/i.test(screen)) return false;
  try {
    if (store?.getItem(HINT_SEEN_PREFIX + screen)) return false;
    if (store?.getItem(HINT_DAY_KEY) === todayKey(now)) return false;
  } catch { /* */ }
  return true;
}
export function markScreenHintShown(screen, store = defaultStorage(), now = new Date()) {
  try { store?.setItem(HINT_SEEN_PREFIX + screen, '1'); store?.setItem(HINT_DAY_KEY, todayKey(now)); } catch { /* */ }
}

export function maybeRenderScreenHint(containerEl, { screen, tourId, position = 'prepend', hasContent = true } = {}) {
  if (typeof document === 'undefined' || !containerEl || !screen || !tourId) return false;
  if (isTourActive() || hasRunningTimer(document)) return false;
  if (isScreenHintDismissed(screen) || isTourDone(tourId)) return false;
  if (containerEl.querySelector(`.tour-hint-card[data-hint-screen="${screen}"]`)) return false;
  if (!screenHintAllowed(screen)) return false; // DINO-049: mỗi màn chỉ hỏi 1 lần, cả app tối đa 1 lần/ngày, không hỏi ở màn ghi buổi
  markScreenHintShown(screen);

  const card = document.createElement('div');
  card.className = 'card tour-hint-card no-print';
  card.dataset.hintScreen = screen;
  if (!hasContent) card.dataset.hintEmpty = '1';
  card.innerHTML = `
    <div class="tour-hint-card__row">
      <div class="tour-hint-card__copy">
        <strong>${hasContent ? 'Xem hướng dẫn màn này?' : 'Chưa có dữ liệu — xem hướng dẫn trước?'}</strong>
        <span class="small muted">${hasContent ? ' Khoảng 30\u00A0giây · chạm để xem từng\u00A0bước' : ' Khoảng 30\u00A0giây · xem trước khi Coach giao lịch'}</span>
      </div>
      <div class="tour-hint-card__btns">
        <button type="button" class="btn btn--ghost small" data-hint-dismiss>Không</button>
        <button type="button" class="btn btn--primary small" data-hint-go>Xem</button>
      </div>
    </div>
  `;

  if (position === 'append') containerEl.appendChild(card);
  else containerEl.prepend(card);

  card.querySelector('[data-hint-dismiss]').onclick = () => {
    dismissScreenHint(screen);
    card.remove();
  };
  card.querySelector('[data-hint-go]').onclick = () => {
    dismissScreenHint(screen);
    card.remove();
    startTour(tourId);
  };
  return true;
}

// -------------------- Phần B: Sheet hướng dẫn gọn (lưới 2 cột) --------------------

export function countDoneToursForRole(role = 'client', store = defaultStorage()) {
  const tours = listToursForRole(role);
  const done = tours.filter((t) => isTourDone(t.id, store)).length;
  return { done, total: tours.length };
}

export function renderHelpCenterHtml({ role = 'client' } = {}) {
  const tours = listToursForRole(role);
  return `
    <div class="tour-help-sheet-wrap">
      <button type="button" class="btn btn--primary btn--block tour-help-replay-btn" id="btnTourReplayAll">Đi một vòng app · 1 phút</button>
      <div class="small muted tour-help-sub">Hoặc chọn chủ đề</div>
      <div class="tour-help-grid">
        ${tours.map((t) => {
          const done = isTourDone(t.id);
          return `
            <button type="button" class="tour-help-tile" data-launch-tour="${esc(t.id)}">
              ${done ? `<span class="tour-help-tile__tick" aria-label="Đã xem">${icon('check', 12)}</span>` : ''}
              <span class="tour-help-tile__ico">${icon(t.icon || 'book', 22)}</span>
              <span class="tour-help-tile__title">${esc(t.shortTitle || t.title)}</span>
            </button>
          `;
        }).join('')}
      </div>
      <div class="tour-help-reset-wrap">
        <button type="button" class="btn btn--ghost small tour-help-reset-link" id="btnTourResetHints">Bật lại gợi ý theo màn</button>
      </div>
    </div>
  `;
}

export function bindHelpCenter(rootEl, { role = 'client', onAfterAction = null } = {}) {
  if (!rootEl) return;
  rootEl.querySelectorAll('[data-launch-tour]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.launchTour;
      onAfterAction?.('launch', id);
      startTour(id, {
        onFinish: () => onAfterAction?.('finish', id),
      });
    };
  });
  const replay = rootEl.querySelector('#btnTourReplayAll');
  if (replay) {
    replay.onclick = () => {
      const mainId = role === 'coach' ? 'coach_app_tour' : 'client_app_tour';
      onAfterAction?.('replay', mainId);
      startTour(mainId, {
        onFinish: () => onAfterAction?.('finish', mainId),
      });
    };
  }
  const resetBtn = rootEl.querySelector('#btnTourResetHints');
  if (resetBtn) {
    resetBtn.onclick = () => {
      resetScreenHints();
      try { defaultStorage()?.removeItem(LEGACY_CARD_KEY); } catch { /* */ }
      toast('Đã bật lại toàn bộ gợi ý theo màn.');
      onAfterAction?.('reset');
    };
  }
}

/** Mở sheet Hướng dẫn sử dụng (co gọn theo nội dung, lưới 2 cột). */
export function openHelpCenter({ role = 'client', onUpdate = null } = {}) {
  if (typeof document === 'undefined') return;
  document.getElementById('tourHelpOverlay')?.remove();

  const ov = document.createElement('div');
  ov.id = 'tourHelpOverlay';
  ov.className = 'tools-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Hướng dẫn sử dụng');

  ov.innerHTML = `
    <div class="tools-overlay__panel tour-help-panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="align-items:center;margin-bottom:10px;flex:none">
        <strong style="font-size:17px">Hướng dẫn sử dụng</strong>
        <button type="button" class="btn btn--ghost small" id="btnHelpOverlayClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tour-help-body" id="tourHelpModalBody">
        ${renderHelpCenterHtml({ role })}
      </div>
    </div>
  `;

  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.querySelector('#btnHelpOverlayClose').onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };

  bindHelpCenter(ov.querySelector('#tourHelpModalBody'), {
    role,
    onAfterAction: (kind) => {
      if (kind === 'launch' || kind === 'replay') close();
      else onUpdate?.();
    },
  });
}
