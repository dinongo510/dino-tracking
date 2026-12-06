// DINO-035 — Công cụ hướng dẫn từng bước (Guided Tour Engine) thuần DOM + Safari iOS 16.4+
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
  // Tách câu theo dấu chấm/hỏi/than không đứng giữa hai chữ số (tránh "1.5" hoặc "0.5")
  const parts = s
    .split(/(?<![0-9])[.!?…]+(?=\s|$)|[.!?…]+$/g)
    .map((x) => x.trim())
    .filter((x) => x.length > 0 && /[A-Za-zÀ-ỹ0-9]/.test(x));
  return Math.max(parts.length, 1);
}

/**
 * Tính vị trí cutout hole & tooltip an toàn trong viewport (có safe-area + clamp).
 * Trả về { mode: 'target'|'center', placement, hole, left, top, maxWidth }.
 */
export function computeTooltipPlacement({
  targetRect = null,
  tooltipSize = { width: 320, height: 170 },
  viewport = { width: 390, height: 844 },
  safeArea = { top: 0, right: 0, bottom: 0, left: 0 },
  preferred = 'auto',
  gap = 12,
  holePad = 8,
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
  const maxW = Math.min(360, Math.max(220, vw - sa.left - sa.right - padX * 2));
  const tipW = Math.min(maxW, Math.max(200, Number(tooltipSize?.width) || maxW));
  const tipH = Math.min(vh - sa.top - sa.bottom - padY * 2, Math.max(96, Number(tooltipSize?.height) || 170));

  const minX = sa.left + padX;
  const maxX = Math.max(minX, vw - sa.right - padX - tipW);
  const minY = sa.top + padY;
  const maxY = Math.max(minY, vh - sa.bottom - padY - tipH);

  const centerPos = () => ({
    mode: 'center',
    placement: 'center',
    hole: null,
    left: Math.round(Math.max(minX, Math.min(maxX, (vw - tipW) / 2))),
    top: Math.round(Math.max(minY, Math.min(maxY, (vh - tipH) / 2))),
    maxWidth: Math.round(maxW),
  });

  if (!targetRect || !(Number(targetRect.width) > 0 && Number(targetRect.height) > 0)) {
    return centerPos();
  }

  const rawLeft = Number(targetRect.left);
  const rawTop = Number(targetRect.top);
  const rawW = Number(targetRect.width);
  const rawH = Number(targetRect.height);
  const rawRight = targetRect.right != null ? Number(targetRect.right) : rawLeft + rawW;
  const rawBottom = targetRect.bottom != null ? Number(targetRect.bottom) : rawTop + rawH;

  // Mục tiêu nằm hẳn ngoài màn hình sau cuộn
  if (rawBottom <= 0 || rawTop >= vh || rawRight <= 0 || rawLeft >= vw) {
    return centerPos();
  }

  const hLeft = Math.max(4, Math.round(rawLeft - holePad));
  const hTop = Math.max(4, Math.round(rawTop - holePad));
  const hRight = Math.min(vw - 4, Math.round(rawRight + holePad));
  const hBottom = Math.min(vh - 4, Math.round(rawBottom + holePad));
  const hole = {
    left: hLeft,
    top: hTop,
    width: Math.max(24, hRight - hLeft),
    height: Math.max(20, hBottom - hTop),
  };

  const holeBottom = hole.top + hole.height;
  const spaceAbove = hole.top - minY - gap;
  const spaceBelow = (maxY + tipH) - holeBottom - gap;

  let placement = 'bottom';
  if (preferred === 'top' || preferred === 'above') {
    if (spaceAbove >= tipH) placement = 'top';
    else if (spaceBelow >= tipH) placement = 'bottom';
    else placement = spaceAbove >= spaceBelow ? 'top' : 'bottom';
  } else if (preferred === 'bottom' || preferred === 'below') {
    if (spaceBelow >= tipH) placement = 'bottom';
    else if (spaceAbove >= tipH) placement = 'top';
    else placement = spaceBelow >= spaceAbove ? 'bottom' : 'top';
  } else {
    if (spaceBelow >= tipH) placement = 'bottom';
    else if (spaceAbove >= tipH) placement = 'top';
    else placement = spaceBelow >= spaceAbove ? 'bottom' : 'top';
  }

  let top = placement === 'bottom' ? holeBottom + gap : hole.top - gap - tipH;
  top = Math.round(Math.max(minY, Math.min(maxY, top)));

  // Tránh tooltip đè lên hole nếu đổi chiều vẫn còn chỗ tốt hơn
  const overlapsHole = !(top + tipH <= hole.top + 2 || top >= holeBottom - 2);
  if (overlapsHole) {
    const alt = placement === 'bottom' ? 'top' : 'bottom';
    const altTop = Math.round(
      Math.max(minY, Math.min(maxY, alt === 'bottom' ? holeBottom + gap : hole.top - gap - tipH))
    );
    const altOverlaps = !(altTop + tipH <= hole.top + 2 || altTop >= holeBottom - 2);
    if (!altOverlaps) {
      placement = alt;
      top = altTop;
    }
  }

  const targetCx = hole.left + hole.width / 2;
  const left = Math.round(Math.max(minX, Math.min(maxX, targetCx - tipW / 2)));

  return {
    mode: 'target',
    placement,
    hole,
    left,
    top,
    maxWidth: Math.round(maxW),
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
      if (k && (k.startsWith(DONE_KEY_PREFIX) || k.startsWith(SEEN_SCREEN_PREFIX))) {
        keys.push(k);
      }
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
  const activeGo = [...doc.querySelectorAll('[data-tpanel]:not([hidden]) [data-tgo]')].some(
    (b) => /tạm dừng/i.test(b.textContent || '')
  );
  return activeGo;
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

function readSafeAreaInsets() {
  if (typeof document === 'undefined' || !document.body) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  let probe = document.getElementById('tourSafeProbe');
  if (!probe) {
    probe = document.createElement('div');
    probe.id = 'tourSafeProbe';
    probe.setAttribute('aria-hidden', 'true');
    probe.style.cssText = [
      'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;',
      'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);',
    ].join('');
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

function waitForTargetEl(selector, timeoutMs = 2500, isAborted = () => false) {
  return new Promise((resolve) => {
    if (!selector) return resolve(null);
    const check = () => {
      const el = document.querySelector(selector);
      return el && isVisibleEl(el) ? el : null;
    };
    const immediate = check();
    if (immediate) return resolve(immediate);

    let done = false;
    let obs = null;
    let iv = null;
    let to = null;

    const finish = (el) => {
      if (done) return;
      done = true;
      obs?.disconnect();
      clearInterval(iv);
      clearTimeout(to);
      resolve(el);
    };

    const poll = () => {
      if (isAborted()) return finish(null);
      const hit = check();
      if (hit) finish(hit);
    };

    if (typeof MutationObserver !== 'undefined') {
      obs = new MutationObserver(poll);
      obs.observe(document.body, { childList: true, subtree: true, attributes: true });
    }
    iv = setInterval(poll, 90);
    to = setTimeout(() => finish(check()), timeoutMs);
  });
}

function normalizeSteps(tourOrId) {
  let def = typeof tourOrId === 'string' ? getRegisteredTour(tourOrId) : tourOrId;
  if (!def) return null;
  const rawSteps = typeof def.steps === 'function' ? def.steps() : def.steps;
  if (!Array.isArray(rawSteps) || !rawSteps.length) return null;
  return {
    id: def.id || 'custom_tour',
    role: def.role || 'client',
    title: def.title || 'Hướng dẫn sử dụng',
    onClose: typeof def.onClose === 'function' ? def.onClose : null,
    steps: rawSteps,
  };
}

/**
 * Bắt đầu tour hướng dẫn theo định nghĩa hoặc tourId đã đăng ký.
 */
export async function startTour(tourOrId, opts = {}) {
  if (typeof document === 'undefined') return false;
  const resolved = normalizeSteps(tourOrId);
  if (!resolved) return false;

  if (activeSession) {
    await activeSession.close({ persist: false, silent: true });
  }

  // Đóng accountSheet hoặc help overlay nếu đang mở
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
  let activeTargetEl = null;
  let rafSync = null;

  const ov = document.createElement('div');
  ov.id = 'tourOverlay';
  ov.className = 'tour-overlay';
  ov.setAttribute('role', 'presentation');
  ov.innerHTML = `
    <div class="tour-backdrop" id="tourBackdrop"></div>
    <div class="tour-spotlight" id="tourSpotlight" hidden></div>
    <div class="tour-card" id="tourCard" role="dialog" aria-modal="true" aria-labelledby="tourTitle" tabindex="-1" hidden>
      <div class="tour-card__head">
        <span class="tour-step-badge" id="tourStepBadge">Bước 1/${steps.length}</span>
        <button type="button" class="btn btn--ghost small tour-skip-btn" id="tourSkip">Bỏ qua</button>
      </div>
      <div class="tour-dots" id="tourDots" aria-hidden="true"></div>
      <h3 class="tour-title" id="tourTitle"></h3>
      <p class="tour-text" id="tourText"></p>
      <div class="tour-card__actions">
        <button type="button" class="btn btn--ghost small" id="tourPrev">Quay lại</button>
        <button type="button" class="btn btn--primary small" id="tourNext" style="flex:1">Tiếp</button>
      </div>
    </div>
  `;

  document.body.appendChild(ov);
  document.body.classList.add('has-tour-active');

  const spotlight = ov.querySelector('#tourSpotlight');
  const card = ov.querySelector('#tourCard');
  const badge = ov.querySelector('#tourStepBadge');
  const dotsBox = ov.querySelector('#tourDots');
  const titleEl = ov.querySelector('#tourTitle');
  const textEl = ov.querySelector('#tourText');
  const prevBtn = ov.querySelector('#tourPrev');
  const nextBtn = ov.querySelector('#tourNext');
  const skipBtn = ov.querySelector('#tourSkip');

  const runAfter = async () => {
    if (typeof lastCleanup === 'function') {
      try { await lastCleanup(); } catch { /* */ }
    }
    lastCleanup = null;
  };

  const positionCurrent = () => {
    if (aborted) return;
    const step = steps[curIndex];
    if (!step) return;
    const vw = window.innerWidth || document.documentElement.clientWidth || 390;
    const vh = window.innerHeight || document.documentElement.clientHeight || 844;
    const safeArea = readSafeAreaInsets();

    let targetRect = null;
    if (activeTargetEl && document.contains(activeTargetEl) && isVisibleEl(activeTargetEl)) {
      targetRect = activeTargetEl.getBoundingClientRect();
    }

    const tipRect = card.getBoundingClientRect();
    const layout = computeTooltipPlacement({
      targetRect,
      tooltipSize: {
        width: Math.max(240, tipRect.width || Math.min(340, vw - 24)),
        height: Math.max(120, tipRect.height || 180),
      },
      viewport: { width: vw, height: vh },
      safeArea,
      preferred: step.placement || 'auto',
    });

    if (layout.mode === 'target' && layout.hole) {
      ov.classList.remove('tour-overlay--center');
      spotlight.hidden = false;
      spotlight.style.left = `${layout.hole.left}px`;
      spotlight.style.top = `${layout.hole.top}px`;
      spotlight.style.width = `${layout.hole.width}px`;
      spotlight.style.height = `${layout.hole.height}px`;
    } else {
      ov.classList.add('tour-overlay--center');
      spotlight.hidden = true;
    }

    card.dataset.placement = layout.placement;
    card.style.maxWidth = `${layout.maxWidth}px`;
    card.style.left = `${layout.left}px`;
    card.style.top = `${layout.top}px`;
  };

  const scheduleReposition = () => {
    if (aborted) return;
    if (rafSync) cancelAnimationFrame(rafSync);
    rafSync = requestAnimationFrame(positionCurrent);
  };

  const close = async ({ persist = true, finished = false, silent = false } = {}) => {
    if (aborted) return;
    aborted = true;
    if (rafSync) cancelAnimationFrame(rafSync);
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
      markTourDone(resolved.id);
      if (resolved.id === 'client_app_tour' || resolved.id === 'coach_app_tour') {
        markOnboarded();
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

  const visibleStepsList = () => steps.filter((s) => !skippedIds.has(s.id));

  const goToStep = async (targetIdx, dir = 1) => {
    if (aborted || transitioning) return;
    transitioning = true;
    prevBtn.disabled = true;
    nextBtn.disabled = true;
    await runAfter();
    activeTargetEl = null;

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
          if (typeof ret === 'function') {
            lastCleanup = ret;
          } else if (typeof step.after === 'function') {
            lastCleanup = step.after;
          }
        } catch (err) {
          console.warn('tour before error:', err);
          if (aborted) { transitioning = false; return; }
          if (typeof step.after === 'function') lastCleanup = step.after;
        }
      } else if (typeof step.after === 'function') {
        lastCleanup = step.after;
      }
      if (aborted) { transitioning = false; return; }

      let el = null;
      if (step.target) {
        const hasSkel = Boolean(document.querySelector('main .skel'));
        const defaultOptWait = (routeChanged || hasSkel) ? 800 : 180;
        const timeout = step.waitMs ?? (step.optional ? defaultOptWait : 2500);
        el = await waitForTargetEl(step.target, timeout, () => aborted);
        if (aborted) { transitioning = false; return; }
      }

      if (step.target && !el && step.optional) {
        skippedIds.add(step.id);
        await runAfter();
        idx += dir >= 0 ? 1 : -1;
        continue;
      }

      skippedIds.delete(step.id);
      curIndex = idx;
      activeTargetEl = el;

      if (el) {
        try {
          el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'auto' });
        } catch {
          try { el.scrollIntoView(false); } catch { /* */ }
        }
        await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40)));
        if (aborted) { transitioning = false; return; }
      }

      const visibleList = visibleStepsList();
      const visPos = Math.max(0, visibleList.findIndex((s) => s.id === step.id));
      const visTotal = Math.max(1, visibleList.length);
      const isLastKnown = idx === steps.length - 1 || (
        visPos === visTotal - 1 &&
        steps.slice(idx + 1).every((s) => skippedIds.has(s.id))
      );
      const hasPrevVisible = visibleList.slice(0, visPos).length > 0 && curIndex > 0;

      card.hidden = false;
      card.dataset.stepId = step.id;
      badge.textContent = `Bước ${visPos + 1}/${visTotal}`;
      titleEl.textContent = step.title || '';
      textEl.textContent = step.text || '';
      dotsBox.innerHTML = visibleList
        .map((_, di) => `<span class="tour-dot${di === visPos ? ' tour-dot--active' : ''}"></span>`)
        .join('');

      prevBtn.disabled = !hasPrevVisible;
      prevBtn.hidden = !hasPrevVisible;
      nextBtn.disabled = false;
      nextBtn.textContent = isLastKnown ? 'Xong' : 'Tiếp';

      transitioning = false;
      positionCurrent();
      requestAnimationFrame(() => {
        positionCurrent();
        try { nextBtn.focus({ preventScroll: true }); } catch { nextBtn.focus(); }
      });
      return;
    }

    transitioning = false;
    // Đã đi qua hết các bước còn lại (ví dụ các bước optional cuối cùng đều ẩn)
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
    if (curIndex >= steps.length - 1) {
      close({ persist: true, finished: true });
    } else {
      goToStep(curIndex + 1, 1);
    }
  };
  skipBtn.onclick = () => close({ persist: true, finished: false });

  // Chặn click ra backdrop không tự tắt tour
  ov.querySelector('#tourBackdrop').onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  await goToStep(curIndex, 1);
  return true;
}

// -------------------- Section C: Per-screen non-blocking hints --------------------

export function maybeRenderScreenHint(containerEl, { screen, tourId, position = 'prepend' } = {}) {
  if (typeof document === 'undefined' || !containerEl || !screen || !tourId) return false;
  if (isTourActive() || hasRunningTimer(document)) return false;
  if (isScreenHintDismissed(screen) || isTourDone(tourId)) return false;
  if (containerEl.querySelector(`.tour-hint-card[data-hint-screen="${screen}"]`)) return false;

  const card = document.createElement('div');
  card.className = 'card tour-hint-card no-print';
  card.dataset.hintScreen = screen;
  card.innerHTML = `
    <div class="tour-hint-card__row">
      <div class="tour-hint-card__copy">
        <strong>Xem hướng dẫn màn này?</strong>
        <span class="small muted"> Khoảng 30 giây · chạm để xem từng bước</span>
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

// -------------------- Section E: Help Center UI --------------------

export function renderHelpCenterHtml({ role = 'client' } = {}) {
  const tours = listToursForRole(role);
  return `
    <div class="card tour-help-card" data-tour="profile-help">
      <div class="row row--between" style="align-items:center;margin-bottom:8px">
        <strong style="font-size:16px">Hướng dẫn sử dụng</strong>
        <span class="small muted">${tours.length} chủ đề</span>
      </div>
      <p class="small muted" style="margin:0 0 10px">Chọn từng mục để app dẫn trực tiếp đến nút bấm thực tế.</p>
      <ul class="list tour-help-list">
        ${tours.map((t) => {
          const done = isTourDone(t.id);
          return `
            <li>
              <button type="button" class="btn btn--ghost tour-help-item" data-launch-tour="${esc(t.id)}">
                <span class="tour-help-item__ico">${icon(t.icon || 'book', 18)}</span>
                <span class="tour-help-item__body">
                  <strong>${esc(t.title)}</strong>
                  <span class="small muted">${esc(t.duration || '30 giây')}${t.subtitle ? ` · ${esc(t.subtitle)}` : ''}</span>
                </span>
                ${done ? `<span class="badge badge--ok tour-help-done" style="display:inline-flex;align-items:center;gap:4px">${icon('check', 12)} Đã xem</span>` : `<span class="muted">→</span>`}
              </button>
            </li>
          `;
        }).join('')}
      </ul>
      <div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap">
        <button type="button" class="btn btn--primary small" id="btnTourReplayAll" style="flex:1">Xem lại từ đầu</button>
        <button type="button" class="btn btn--ghost small" id="btnTourResetHints" style="flex:1">Bật lại gợi ý theo màn</button>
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
      startTour(id);
    };
  });
  const replay = rootEl.querySelector('#btnTourReplayAll');
  if (replay) {
    replay.onclick = () => {
      const mainId = role === 'coach' ? 'coach_app_tour' : 'client_app_tour';
      onAfterAction?.('replay', mainId);
      startTour(mainId);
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

/** Mở modal Hướng dẫn sử dụng (dùng chung cho Coach & menu Tài khoản). */
export function openHelpCenter({ role = 'client' } = {}) {
  if (typeof document === 'undefined') return;
  document.getElementById('tourHelpOverlay')?.remove();

  const ov = document.createElement('div');
  ov.id = 'tourHelpOverlay';
  ov.className = 'tools-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Hướng dẫn sử dụng');

  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="align-items:center;margin-bottom:8px;flex:none">
        <strong style="font-size:17px">Hướng dẫn sử dụng</strong>
        <button type="button" class="btn btn--ghost small" id="btnHelpOverlayClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body" id="tourHelpModalBody">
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
    },
  });
}
