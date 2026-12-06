// DINO-025a — Mini-bar buổi tập đang ghi: lưu trạng thái, hết hạn 6h, đếm ngược nghỉ toàn app
import { esc, icon } from '../ui.js';
import { soundOn, playSfx } from './sfx.js';
import { getSkin } from './skin.js';
import { artSrc, currentTheme } from './art.js';

export const ACTIVE_SESSION_KEY = 'dcoach_active_session';
export const MINIBAR_HIDDEN_KEY = 'dcoach_minibar_hidden';
export const ACTIVE_SESSION_EXPIRE_MS = 6 * 3600 * 1000; // 6 giờ

let miniTick = null;
let flashTimer = null;

export function saveActiveSession(data, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  if (!store || !data?.sessionId || !data?.route) return null;
  const payload = {
    sessionId: String(data.sessionId),
    route: String(data.route),
    exName: String(data.exName || 'Buổi tập'),
    setNo: Math.max(1, Number(data.setNo) || 1),
    setTotal: Math.max(1, Number(data.setTotal) || 1),
    lastLoad: data.lastLoad != null && data.lastLoad !== '' ? Number(data.lastLoad) : null,
    restEndsAt: data.restEndsAt ? Number(data.restEndsAt) : null,
    updatedAt: Number(data.updatedAt) || Date.now(),
  };
  try { store.setItem(ACTIVE_SESSION_KEY, JSON.stringify(payload)); } catch { /* */ }
  return payload;
}

export function loadActiveSession(
  now = Date.now(),
  store = (typeof localStorage !== 'undefined' ? localStorage : null),
) {
  if (!store) return null;
  try {
    const raw = store.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || !obj.sessionId || !obj.route || !obj.updatedAt) {
      store.removeItem(ACTIVE_SESSION_KEY);
      return null;
    }
    if (now - Number(obj.updatedAt) > ACTIVE_SESSION_EXPIRE_MS) {
      store.removeItem(ACTIVE_SESSION_KEY);
      return null;
    }
    return obj;
  } catch {
    try { store.removeItem(ACTIVE_SESSION_KEY); } catch { /* */ }
    return null;
  }
}

export function clearActiveSession(
  localStore = (typeof localStorage !== 'undefined' ? localStorage : null),
  sessStore = (typeof sessionStorage !== 'undefined' ? sessionStorage : null),
) {
  try { localStore?.removeItem(ACTIVE_SESSION_KEY); } catch { /* */ }
  try { sessStore?.removeItem(MINIBAR_HIDDEN_KEY); } catch { /* */ }
}

export function restRemainingSec(restEndsAt, now = Date.now()) {
  if (!restEndsAt || !Number.isFinite(Number(restEndsAt))) return null;
  return Math.max(0, Math.ceil((Number(restEndsAt) - now) / 1000));
}

export function formatClock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function formatActiveMeta(data) {
  const base = data?.setNo && data?.setTotal
    ? `Hiệp ${data.setNo}/${data.setTotal}`
    : (data?.setNo ? `Hiệp ${data.setNo}` : 'Đang tập');
  if (data?.lastLoad != null && Number(data.lastLoad) > 0) {
    return `${base} · ${String(Number(data.lastLoad)).replace('.', ',')}kg`;
  }
  return base;
}

export function shouldShowMiniBar(hash, data, { hiddenInSession = false } = {}) {
  if (!data || hiddenInSession) return false;
  const h = String(hash || '').split('?')[0];
  if (!h || h === '#' || h === '#/') return false;
  if (
    h.startsWith('#/client/session/') ||
    h.startsWith('#/login') ||
    h.startsWith('#/forgot') ||
    h.startsWith('#/set-password') ||
    h.startsWith('#/coach')
  ) {
    return false;
  }
  return true;
}

function playRestEndAlert() {
  try { navigator.vibrate?.(200); } catch { /* */ }
  if (!soundOn()) return;
  if (getSkin() === 'pixel') {
    playSfx('timer-rest-end', { volume: 0.85 });
    return;
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const a = new AudioCtx();
    if (a.state === 'suspended') a.resume().catch(() => {});
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(880, a.currentTime);
    g.gain.setValueAtTime(0.3, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.35);
    o.connect(g);
    g.connect(a.destination);
    o.start(a.currentTime);
    o.stop(a.currentTime + 0.35);
  } catch { /* */ }
}

function removeMiniBarDom() {
  clearInterval(miniTick);
  miniTick = null;
  document.getElementById('activeMiniBar')?.remove();
  document.body?.classList.remove('has-minibar');
}

export function hideMiniBarForSession() {
  try { sessionStorage.setItem(MINIBAR_HIDDEN_KEY, '1'); } catch { /* */ }
  removeMiniBarDom();
}

export function syncMiniBar() {
  if (typeof document === 'undefined') return;
  const hash = location.hash || '#/';
  const data = loadActiveSession();
  let hiddenInSession = false;
  try { hiddenInSession = sessionStorage.getItem(MINIBAR_HIDDEN_KEY) === '1'; } catch { /* */ }
  if (document.getElementById('onboardingOverlay')) {
    removeMiniBarDom();
    return;
  }

  if (!shouldShowMiniBar(hash, data, { hiddenInSession })) {
    removeMiniBarDom();
    return;
  }

  let bar = document.getElementById('activeMiniBar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'activeMiniBar';
    bar.className = 'minibar';
    bar.setAttribute('role', 'button');
    bar.setAttribute('tabindex', '0');
    document.body.appendChild(bar);
  }
  document.body.classList.add('has-minibar');

  const meta = formatActiveMeta(data);
  const logoSrc = artSrc('/coach/icons/logo-mark.png', currentTheme());
  const rem = restRemainingSec(data.restEndsAt);
  const clockInit = rem != null && rem > 0 ? formatClock(rem) : 'Đang tập';

  bar.setAttribute('aria-label', `Quay lại buổi tập: ${data.exName} ${meta}`);
  bar.innerHTML = `
    <img class="minibar__logo" src="${logoSrc}" width="24" height="24" alt="">
    <div class="minibar__info">
      <div class="minibar__ex">${esc(data.exName)}</div>
      <div class="minibar__meta">${esc(meta)}</div>
    </div>
    <span class="minibar__clock num${rem != null && rem > 0 ? ' minibar__clock--rest' : ''}" id="minibarClock">${esc(clockInit)}</span>
    <button type="button" class="minibar__close" id="minibarClose" aria-label="Ẩn thanh buổi tập">${icon('close', 14)}</button>
  `;

  bar.onclick = () => { location.hash = data.route; };
  bar.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); location.hash = data.route; }
  };
  bar.querySelector('#minibarClose').onclick = (e) => {
    e.stopPropagation();
    hideMiniBarForSession();
  };

  clearInterval(miniTick);
  miniTick = null;
  if (data.restEndsAt && restRemainingSec(data.restEndsAt) > 0) {
    let prevLeft = restRemainingSec(data.restEndsAt);
    miniTick = setInterval(() => {
      const curData = loadActiveSession();
      const clockEl = document.getElementById('minibarClock');
      const barEl = document.getElementById('activeMiniBar');
      if (!curData || !clockEl || !barEl || !curData.restEndsAt) {
        clearInterval(miniTick);
        miniTick = null;
        return;
      }
      const left = restRemainingSec(curData.restEndsAt);
      if (left > 0) {
        clockEl.textContent = formatClock(left);
        clockEl.classList.add('minibar__clock--rest');
        prevLeft = left;
      } else {
        clearInterval(miniTick);
        miniTick = null;
        saveActiveSession({ ...curData, restEndsAt: null });
        if (prevLeft > 0) {
          playRestEndAlert();
          barEl.classList.add('minibar--flash');
          clockEl.textContent = 'Hết nghỉ!';
          clearTimeout(flashTimer);
          flashTimer = setTimeout(() => {
            barEl.classList.remove('minibar--flash');
            clockEl.classList.remove('minibar__clock--rest');
            clockEl.textContent = 'Đang tập';
          }, 2200);
        } else {
          clockEl.classList.remove('minibar__clock--rest');
          clockEl.textContent = 'Đang tập';
        }
      }
    }, 250);
  }
}
