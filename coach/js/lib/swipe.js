// DINO-020 — Vuốt điều hướng (Tab swipe & Edge back)
import { getCurrentTabs } from '../ui.js';

export function shouldIgnoreSwipe(el) {
  if (!el || !(el instanceof Element)) return false;
  // Bỏ qua input, textarea, select, range, dialog, sheet, svg, [data-noswipe]
  const ignoredSelector = 'input, textarea, select, range, svg, dialog, .sheet, [data-noswipe]';
  if (el.closest(ignoredSelector)) return true;

  // Bỏ qua phần tử cuộn ngang
  let cur = el;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    if (cur.classList.contains('chips')) return true;
    if (cur.scrollWidth > cur.clientWidth + 1) {
      const ox = window.getComputedStyle?.(cur)?.overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

/**
 * Tính toán hành động vuốt:
 * - Edge back: startX < 24px, dx > 60px, |dx| > 1.5·|dy|, dt < 600ms -> 'back'
 * - Tab swipe: |dx| > 60px, |dx| > 1.5·|dy|, dt < 600ms -> { type: 'tab', href }
 */
export function calcSwipeAction({ startX, dx, dy, dt, tabs = [], currentHref = '' }) {
  const isHorizontal = Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy) && dt < 600;
  if (!isHorizontal) return null;

  // Vuốt từ mép trái sang phải -> history.back()
  if (startX < 24 && dx > 60) {
    return { type: 'back' };
  }

  // Vuốt tab
  if (Array.isArray(tabs) && tabs.length > 0) {
    const curNorm = (currentHref || '').split('?')[0];
    const idx = tabs.findIndex((t) => t.href === curNorm || (t.also || []).includes(curNorm));
    if (idx !== -1) {
      if (dx < -60 && idx < tabs.length - 1) {
        return { type: 'tab', href: tabs[idx + 1].href, direction: 'next' };
      }
      if (dx > 60 && idx > 0) {
        return { type: 'tab', href: tabs[idx - 1].href, direction: 'prev' };
      }
    }
  }

  return null;
}

let activeSwipe = null;

export function initSwipe(container = document.getElementById('app')) {
  if (!container) return;

  let startX = 0, startY = 0, startTime = 0;
  let isIgnored = false;
  let directionLocked = null; // 'h' | 'v' | null

  const prefersReduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

  const resetTransform = (animate = true) => {
    if (!animate || prefersReduced()) {
      container.style.transition = '';
      container.style.transform = '';
      return;
    }
    container.style.transition = 'transform 200ms cubic-bezier(0.2, 0.9, 0.4, 1)';
    container.style.transform = '';
    setTimeout(() => { container.style.transition = ''; }, 200);
  };

  container.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    startX = t.clientX;
    startY = t.clientY;
    startTime = Date.now();
    directionLocked = null;
    isIgnored = shouldIgnoreSwipe(e.target);
  }, { passive: true });

  container.addEventListener('touchmove', (e) => {
    if (isIgnored || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;

    if (!directionLocked) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) {
        directionLocked = 'v';
        isIgnored = true;
        return;
      }
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
        directionLocked = 'h';
      }
    }

    if (directionLocked === 'h') {
      if (!prefersReduced()) {
        container.style.transition = 'none';
        const isEdge = startX < 24;
        const dragX = isEdge ? Math.max(0, dx * 0.7) : dx * 0.5;
        container.style.transform = `translateX(${dragX}px)`;
      }
    }
  }, { passive: true });

  const onTouchEnd = (e) => {
    if (isIgnored || directionLocked !== 'h') {
      resetTransform(false);
      return;
    }
    const t = e.changedTouches[0];
    if (!t) { resetTransform(false); return; }

    const dx = t.clientX - startX;
    const dy = t.clientY - startY;
    const dt = Date.now() - startTime;
    const tabs = getCurrentTabs() || [];
    const currentHref = location.hash || '#/';

    const action = calcSwipeAction({ startX, dx, dy, dt, tabs, currentHref });

    if (!action) {
      resetTransform(true);
      return;
    }

    if (action.type === 'back') {
      if (prefersReduced()) {
        resetTransform(false);
        history.back();
      } else {
        container.style.transition = 'transform 200ms ease-out';
        container.style.transform = 'translateX(100%)';
        setTimeout(() => {
          resetTransform(false);
          history.back();
        }, 200);
      }
      return;
    }

    if (action.type === 'tab' && action.href) {
      if (prefersReduced()) {
        resetTransform(false);
        import('../router.js').then((m) => m.go(action.href));
      } else {
        const exitX = action.direction === 'next' ? '-100%' : '100%';
        container.style.transition = 'transform 200ms ease-out';
        container.style.transform = `translateX(${exitX})`;
        setTimeout(() => {
          resetTransform(false);
          import('../router.js').then((m) => m.go(action.href));
        }, 200);
      }
    }
  };

  container.addEventListener('touchend', onTouchEnd, { passive: true });
  container.addEventListener('touchcancel', () => resetTransform(false), { passive: true });
}
