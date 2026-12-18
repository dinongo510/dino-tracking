// Hash router đơn giản + chặn theo vai trò
import { getSession, getProfile, homeFor } from './auth.js';
import { viError } from './supabaseClient.js';
import { render, esc, topbar, confirmModal } from './ui.js';
import { applyZoneForPath } from './lib/skin.js';
import { nextNav, createScrollStore, restoreScroll } from './lib/scrollMemory.js';
import { showSnapshot, endSnapshot, saveSnapshot, isSnapRoute } from './lib/viewSnapshot.js';

const routes = []; // {pattern: RegExp, keys, view, access: 'public'|'auth'|'coach'|'client'}
let clientGuard = null; // DINO-014: khóa app khách khi hết gói — trả true nếu đã chặn (tự vẽ màn hình khóa)
let selfCheck = () => false; // DINO-014: coach đang ở chế độ "Tập của tôi"
let leaveGuard = null; // DINO-020: xác nhận rời trang khi có dữ liệu chưa lưu
let currentHash = typeof location !== 'undefined' ? (location.hash || '#/') : '#/';
let isReverting = false;
// DINO-043: giữ vị trí cuộn khi quay lại màn trước
let navStack = [];
let lastResolvedHash = null;
let lastResolvedPath = null;
const scrollStore = createScrollStore();

const MAIN_VT_RE = /^\/(coach|coach\/library|coach\/inbox|coach\/client\/[^/]+|client|client\/plan|client\/eat|client\/body|client\/dash|client\/profile)$/;

export function supportsViewTransition(
  doc = (typeof document !== 'undefined' ? document : null),
  win = (typeof window !== 'undefined' ? window : null),
) {
  if (!doc || typeof doc.startViewTransition !== 'function') return false;
  try {
    if (win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return false;
  } catch { /* */ }
  return true;
}

export function isMainTransitionPath(path) {
  return MAIN_VT_RE.test(String(path || '').split('?')[0]);
}
if (typeof history !== 'undefined' && 'scrollRestoration' in history) {
  try { history.scrollRestoration = 'manual'; } catch { /* */ }
}

export const setClientGuard = (fn) => { clientGuard = fn; };
export const setSelfCheck = (fn) => { selfCheck = fn; };
export const setLeaveGuard = (fn) => { leaveGuard = fn; };
export const getLeaveGuard = () => leaveGuard;

export async function checkLeaveGuard() {
  if (!leaveGuard) return true;
  let res = null;
  try { res = leaveGuard(); } catch { return true; }
  if (!res || (!res.title && !res.body)) return true;

  const confirmed = await confirmModal({
    title: res.title || 'Rời khỏi trang?',
    body: res.body || 'Thay đổi chưa lưu có thể bị mất.',
    confirmText: res.confirmText || 'Thoát',
    cancelText: res.cancelText || 'Ở lại',
  });
  if (confirmed) {
    leaveGuard = null;
    return true;
  }
  return false;
}

// DINO-049: hiệu ứng vào màn nhẹ (mờ + trượt 10px, 180ms), chỉ transform/opacity
function routeEnter() {
  if (typeof document === 'undefined') return;
  const app = document.getElementById('app'); if (!app) return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  app.classList.remove('route-enter'); void app.offsetWidth; app.classList.add('route-enter');
}

export function route(path, view, access = 'auth') {
  const keys = [];
  const pattern = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ pattern, keys, view, access });
}

export const go = async (hash) => {
  if (location.hash === hash) return resolve();
  const allowed = await checkLeaveGuard();
  if (!allowed) return;
  currentHash = hash;
  location.hash = hash;
};

export async function onHashChange() {
  if (isReverting) {
    isReverting = false;
    return;
  }
  const newHash = location.hash || '#/';
  if (newHash === currentHash) {
    return resolve();
  }
  if (leaveGuard) {
    const allowed = await checkLeaveGuard();
    if (!allowed) {
      isReverting = true;
      location.hash = currentHash;
      return;
    }
  }
  currentHash = newHash;
  return resolve();
}

export async function resolve() {
  currentHash = location.hash || '#/';
  if (lastResolvedHash && typeof window !== 'undefined') scrollStore.save(lastResolvedHash, window.scrollY || 0);
  const nav = nextNav(navStack, currentHash);
  navStack = nav.stack;
  const restoreY = nav.back ? scrollStore.get(currentHash) : null;
  lastResolvedHash = currentHash;
  leaveGuard = null; // Đổi sang view mới thì reset guard của view cũ
  const path = (currentHash.replace(/^#/, '') || '/').split('?')[0];
  applyZoneForPath(path);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('dino:route-leave', { detail: { path } }));
  }
  const r = routes.find((x) => x.pattern.test(path));
  if (!r) return go('#/');
  const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(path.match(r.pattern)[i + 1])]));

  try {
    if (r.access !== 'public') {
      const session = await getSession();
      if (!session) { topbar(null); if (location.hash !== '#/login') location.replace('#/login'); return go('#/login'); }
      const profile = await getProfile().catch(() => null);
      if (!profile) { topbar(null); if (location.hash !== '#/login') location.replace('#/login'); return go('#/login'); }
      if (r.access === 'coach' && profile.role !== 'coach') return go(homeFor(profile));
      if (r.access === 'client' && profile.role !== 'client' && !(profile.role === 'coach' && selfCheck())) return go(homeFor(profile));
      if (profile.role === 'client' && clientGuard && await clientGuard(profile, path)) return;
      topbar(profile);
      const useVt = Boolean(lastResolvedPath && lastResolvedPath !== path && isMainTransitionPath(path) && supportsViewTransition());
      lastResolvedPath = path;
      if (!restoreY && !useVt) showSnapshot(profile.id, path); // DINO-049: hiện ngay ảnh cũ trong lúc tải
      if (!useVt) routeEnter();
      const runView = async () => {
        const res = await r.view({ params, profile });
        endSnapshot();
        if (restoreY) restoreScroll(restoreY);
        return res;
      };
      let out;
      if (useVt) {
        try {
          const vt = document.startViewTransition(async () => { out = await runView(); });
          await vt.updateCallbackDone;
        } catch {
          out = await runView();
        }
      } else {
        out = await runView();
      }
      window.dispatchEvent(new CustomEvent('dino:route-done', { detail: { path, profile } }));
      if (isSnapRoute(path)) {
        const myHash = currentHash;
        setTimeout(() => { if (currentHash === myHash) saveSnapshot(profile.id, path, document.getElementById('app')?.innerHTML || ''); }, 900);
      }
      return out;
    }
    topbar(null);
    const out = await r.view({ params });
    window.dispatchEvent(new CustomEvent('dino:route-done', { detail: { path, profile: null } }));
    return out;
  } catch (err) {
    endSnapshot();
    console.error(err);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const friendly = offline
      ? 'Thiết bị đang ngoại tuyến. Kết nối Wi-Fi / 4G rồi thử lại.'
      : viError(err);
    render(`<div class="card card--flag" id="routeErrorCard"><h2>Không tải được trang</h2><p class="muted">${esc(friendly)}</p>
      <div class="row" style="gap:8px;margin-top:8px"><button type="button" class="btn btn--primary" onclick="location.reload()">Thử lại</button><a class="btn btn--ghost" href="#/login">Về đăng nhập</a></div></div>`);
  }
}

export function start() {
  currentHash = location.hash || '#/';
  addEventListener('hashchange', onHashChange);
  return resolve();
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (leaveGuard && leaveGuard()) {
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
  });
}
