// DINO-054 / DINO-056 / DINO-057 — Giao diện máy tính: phím tắt, đánh số tab, bảng lệnh và khối chân thanh bên.
// Chỉ chạy khi màn hình rộng ≥ 1024px (máy tính, kể cả màn cảm ứng); điện thoại không bị ảnh hưởng.
import { initCmdk, syncCmdkTrigger } from './cmdk.js';
export const DESKTOP_MQ = '(min-width: 1024px)';

const REFRESH_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>';
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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

let lastProfile = null;
let syncingFoot = false;

function readSideAccountInfo() {
  const btn = document.getElementById('btnAvatar');
  const avHtml = btn ? btn.innerHTML : escHtml(lastProfile?.full_name ? lastProfile.full_name.slice(0, 2).toUpperCase() : 'D');
  const name = lastProfile?.full_name || 'Tài khoản';
  let selfMode = false;
  try { selfMode = localStorage.getItem('dcoach_self_mode') === 'true'; } catch { /* */ }
  const isCoach = lastProfile?.role === 'coach' && !selfMode;
  return { avHtml, name, roleLabel: lastProfile ? (isCoach ? 'Coach' : 'Khách') : '' };
}

function syncSideFoot(nav) {
  if (!nav || syncingFoot) return;
  syncingFoot = true;
  try {
    const show = isDesktop() && !nav.hidden && !!nav.querySelector('a');
    const existing = nav.querySelector('.dk-sidefoot');
    if (!show) {
      existing?.remove();
      return;
    }
    const { avHtml, name, roleLabel } = readSideAccountInfo();
    const sfKey = `${name}|${roleLabel}|${avHtml}`;
    if (existing && existing.parentNode === nav && existing.dataset.sfKey === sfKey) return;
    const foot = existing || document.createElement('div');
    foot.className = 'dk-sidefoot';
    foot.dataset.sfKey = sfKey;
    foot.innerHTML = `
      <button type="button" class="dk-sf-refresh" id="dkRefreshBtn" aria-label="Làm mới trang">${REFRESH_SVG}<span>Làm mới</span></button>
      <button type="button" class="dk-sf-acc" id="dkSideAccount" aria-label="Tài khoản">
        <span class="dk-sf-av">${avHtml}</span>
        <span class="dk-sf-meta"><strong>${escHtml(name)}</strong>${roleLabel ? `<span class="dk-sf-role">${escHtml(roleLabel)}</span>` : ''}</span>
      </button>`;
    if (!existing || foot.parentNode !== nav) nav.appendChild(foot);
    const rBtn = foot.querySelector('#dkRefreshBtn');
    if (rBtn) {
      rBtn.onclick = async () => {
        rBtn.disabled = true;
        try {
          const { resolve } = await import('../router.js');
          await resolve();
        } catch {
          location.reload();
        } finally {
          rBtn.disabled = false;
        }
      };
    }
    const aBtn = foot.querySelector('#dkSideAccount');
    if (aBtn) aBtn.onclick = () => document.getElementById('btnAvatar')?.click();
  } finally {
    syncingFoot = false;
  }
}

let started = false;
let syncingBar = false;
export function initDesktop() {
  if (started || typeof window === 'undefined' || !window.matchMedia) return;
  started = true;
  const nav = document.getElementById('tabbar');
  const top = document.getElementById('topbar');
  const syncBar = () => {
    if (syncingBar) return;
    syncingBar = true;
    try {
      numberTabs(nav);
      syncCmdkTrigger(nav);
      syncSideFoot(nav);
    } finally {
      syncingBar = false;
    }
  };
  if (nav && typeof MutationObserver !== 'undefined') {
    new MutationObserver(syncBar).observe(nav, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  }
  if (top && typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => syncSideFoot(nav)).observe(top, { childList: true, subtree: true });
  }
  window.addEventListener('dino:route-done', (ev) => {
    if (ev?.detail && 'profile' in ev.detail) lastProfile = ev.detail.profile;
    syncSideFoot(nav);
  });
  const mq = window.matchMedia(DESKTOP_MQ);
  const sync = () => {
    document.documentElement.classList.toggle('is-desktop', mq.matches);
    syncBar();
  };
  sync();
  initCmdk();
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
