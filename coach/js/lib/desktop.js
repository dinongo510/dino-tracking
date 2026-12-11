// DINO-054 — Giao diện máy tính: phím tắt + đánh số tab ở thanh bên.
// Chỉ chạy khi màn hình rộng ≥ 1024px và dùng chuột; điện thoại không bị ảnh hưởng.
export const DESKTOP_MQ = '(min-width: 1024px) and (hover: hover) and (pointer: fine)';

export function isDesktop(win = typeof window !== 'undefined' ? window : null) {
  try { return !!win?.matchMedia?.(DESKTOP_MQ).matches; } catch { return false; }
}

/** Đang gõ chữ (ô nhập, vùng soạn thảo) thì không bắt phím tắt. */
export function isTypingTarget(el) {
  if (!el) return false;
  const tag = (el.tagName || '').toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') {
    const t = (el.type || 'text').toLowerCase();
    return !['button', 'submit', 'checkbox', 'radio', 'range', 'reset', 'color', 'file'].includes(t);
  }
  return !!el.isContentEditable;
}

/** Phím → hành động. Trả về tên hành động hoặc null. */
export function shortcutFor(ev, { typing = false, dialogOpen = false } = {}) {
  if (!ev || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return null;
  if (typing || dialogOpen) return null;
  if (/^[1-6]$/.test(ev.key)) return `tab:${ev.key}`;
  if (ev.key === '/') return 'search';
  return null;
}

function numberTabs(nav) {
  if (!nav) return;
  const on = isDesktop();
  [...nav.querySelectorAll('a')].forEach((a, i) => {
    if (on && i < 6) a.setAttribute('data-dk-key', String(i + 1));
    else a.removeAttribute('data-dk-key');
  });
}

function focusSearch() {
  const cands = [...document.querySelectorAll('#app input[type="search"], #app input[placeholder*="Tìm"], #app input[placeholder*="tìm"]')];
  const el = cands.find((x) => x.offsetParent !== null && !x.disabled);
  if (el) { el.focus(); el.select?.(); return true; }
  return false;
}

let started = false;
export function initDesktop() {
  if (started || typeof window === 'undefined' || !window.matchMedia) return;
  started = true;
  const nav = document.getElementById('tabbar');
  if (nav && typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => numberTabs(nav)).observe(nav, { childList: true });
  }
  const mq = window.matchMedia(DESKTOP_MQ);
  const sync = () => {
    document.documentElement.classList.toggle('is-desktop', mq.matches);
    numberTabs(nav);
  };
  sync();
  mq.addEventListener?.('change', sync);
  document.addEventListener('keydown', (ev) => {
    if (!mq.matches) return;
    const act = shortcutFor(ev, {
      typing: isTypingTarget(document.activeElement),
      dialogOpen: !!document.querySelector('dialog[open], .tools-sheet, [role="dialog"]:not([hidden])'),
    });
    if (!act) return;
    if (act.startsWith('tab:')) {
      const a = nav?.querySelectorAll('a')[Number(act.slice(4)) - 1];
      if (a && !a.hasAttribute('aria-disabled') && !nav.hidden) { ev.preventDefault(); a.click(); }
    } else if (act === 'search') {
      if (focusSearch()) ev.preventDefault();
    }
  });
}
