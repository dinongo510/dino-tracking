// DINO-041 — Phát hiện bản cập nhật mới từ version.json / Service Worker & nút Làm mới app
import { toast } from '../ui.js';

export const RUNNING_VERSION = 'v89';
export const RUNNING_SW_VERSION = 'dcoach-v89';
export const RUNNING_APP_VERSION = '0.57';
export const VERSION_URL = '/coach/version.json';
export const TARGET_SW_SCOPE = '/coach';
export const SW_RELOAD_AT_KEY = 'dcoach_sw_reload_at';
export const AUTO_RESET_AT_KEY = 'dcoach_reset_auto_at';
export const AUTO_RESET_RETRY_KEY = 'dcoach_ver_retry';
export const CHECK_INTERVAL_MS = 30 * 60 * 1000;
export const SW_SKIP_WAIT_TIMEOUT_MS = 4000;
export const SW_RELOAD_COOLDOWN_MS = 30_000;
export const AUTO_RESET_COOLDOWN_MS = 24 * 60 * 60 * 1000;

let latestServerInfo = null;
let updateWatcherStarted = false;
let lastCheckedAt = 0;
let reloadStarted = false;

// -------------------- Pure helpers (Node-testable) --------------------

export function normalizeVersionTag(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  const m = s.match(/(?:dcoach-)?v?(\d+(?:\.\d+)?)/i);
  if (m) return `v${m[1]}`;
  return s.toLowerCase();
}

export function isUpdateAvailable({
  remoteVersion = null,
  runningVersion = RUNNING_VERSION,
  hasWaitingSw = false,
} = {}) {
  if (hasWaitingSw) return true;
  const r = normalizeVersionTag(remoteVersion);
  const c = normalizeVersionTag(runningVersion);
  if (!r || !c) return false;
  return r !== c;
}

export function formatVersionFoot(info = null) {
  const appVer = String(info?.appVersion || RUNNING_APP_VERSION).replace(/^v/i, '');
  const swVer = String(info?.swVersion || RUNNING_SW_VERSION);
  return `DINOMET · v${appVer} · ${swVer}`;
}

export function getRunningVersion() {
  return RUNNING_VERSION;
}

export function getRunningSwVersion() {
  return RUNNING_SW_VERSION;
}

/**
 * Gửi SKIP_WAITING tới SW đang chờ, chờ controllerchange tối đa timeoutMs (4s) rồi tải lại.
 * Không xóa localStorage / phiên đăng nhập / activeSession.
 */
export async function skipWaitingAndReload({
  sw = (typeof navigator !== 'undefined' ? navigator.serviceWorker : null),
  reg = null,
  timeoutMs = SW_SKIP_WAIT_TIMEOUT_MS,
  reload = () => { if (typeof location !== 'undefined') location.reload(); },
} = {}) {
  if (reloadStarted) return;
  reloadStarted = true;

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    reload();
  };

  let targetReg = reg;
  if (!targetReg && sw && typeof sw.getRegistration === 'function') {
    try {
      targetReg = await Promise.race([
        getCoachSwRegistration(sw),
        new Promise((r) => setTimeout(() => r(null), 1000)),
      ]);
    } catch { targetReg = null; }
  }

  const waiting = targetReg?.waiting;
  if (waiting && typeof waiting.postMessage === 'function') {
    const onCtrl = () => {
      if (typeof sw?.removeEventListener === 'function') {
        sw.removeEventListener('controllerchange', onCtrl);
      }
      finish();
    };
    if (typeof sw?.addEventListener === 'function') {
      sw.addEventListener('controllerchange', onCtrl);
    }
    const timer = setTimeout(finish, timeoutMs);
    try {
      waiting.postMessage({ type: 'SKIP_WAITING' });
    } catch {
      clearTimeout(timer);
      finish();
    }
    return;
  }

  finish();
}

export function isTargetSwScope(scope, origin = (typeof location !== 'undefined' ? location.origin : '')) {
  if (!scope) return false;
  if (origin) return scope === `${origin}${TARGET_SW_SCOPE}`;
  try { return new URL(scope).pathname === TARGET_SW_SCOPE; } catch { return false; }
}

/** DINO-062: chỉ giữ registration có scope === origin + '/coach'; mọi scope khác (/coach/, /, ...) cần gỡ bỏ. */
export function staleSwRegistrations(regs = [], origin = (typeof location !== 'undefined' ? location.origin : '')) {
  return (Array.isArray(regs) ? regs : []).filter((r) => r && !isTargetSwScope(r.scope, origin));
}

export function canReloadOnControllerChange({
  hadController = false,
  alreadyReloaded = false,
  cleaning = false,
  store = (typeof sessionStorage !== 'undefined' ? sessionStorage : null),
  now = Date.now(),
  cooldownMs = SW_RELOAD_COOLDOWN_MS,
} = {}) {
  if (!hadController || alreadyReloaded || cleaning) return false;
  try {
    const last = Number(store?.getItem(SW_RELOAD_AT_KEY) || 0);
    if (Number.isFinite(last) && last > 0 && now - last < cooldownMs) return false;
  } catch { /* */ }
  return true;
}

export function markSwReloadAttempt(
  store = (typeof sessionStorage !== 'undefined' ? sessionStorage : null),
  now = Date.now(),
) {
  try { store?.setItem(SW_RELOAD_AT_KEY, String(now)); } catch { /* */ }
}

function parseVersionTuple(v) {
  const nums = String(v ?? '').match(/\d+/g);
  return nums ? nums.map((n) => Number(n)) : null;
}

export function compareVersionTuple(a, b) {
  const pa = parseVersionTuple(a);
  const pb = parseVersionTuple(b);
  if (!pa || !pb) return 0;
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

/** True khi server mới hơn code JS đang chạy (lệch phiên bản cũ). */
export function isRunningCodeStale({
  remote = null,
  runningAppVersion = RUNNING_APP_VERSION,
  runningVersion = RUNNING_VERSION,
} = {}) {
  if (!remote || typeof remote !== 'object') return false;
  if (remote.appVersion && compareVersionTuple(remote.appVersion, runningAppVersion) > 0) return true;
  if (remote.version && compareVersionTuple(remote.version, runningVersion) > 0) return true;
  return false;
}

export function decideMismatchRecovery({
  stale = false,
  targetTag = '',
  retryStore = (typeof sessionStorage !== 'undefined' ? sessionStorage : null),
  autoResetStore = (typeof localStorage !== 'undefined' ? localStorage : null),
  now = Date.now(),
  cooldownMs = AUTO_RESET_COOLDOWN_MS,
} = {}) {
  if (!stale) {
    try { retryStore?.removeItem(AUTO_RESET_RETRY_KEY); } catch { /* */ }
    return 'none';
  }
  const tag = String(targetTag || '');
  let prevRetry = '';
  try { prevRetry = retryStore?.getItem(AUTO_RESET_RETRY_KEY) || ''; } catch { /* */ }
  if (!prevRetry || prevRetry !== tag) {
    try { retryStore?.setItem(AUTO_RESET_RETRY_KEY, tag); } catch { /* */ }
    return 'update';
  }
  try {
    const lastReset = Number(autoResetStore?.getItem(AUTO_RESET_AT_KEY) || 0);
    if (Number.isFinite(lastReset) && lastReset > 0 && now - lastReset < cooldownMs) return 'none';
    autoResetStore?.setItem(AUTO_RESET_AT_KEY, String(now));
    retryStore?.removeItem(AUTO_RESET_RETRY_KEY);
  } catch { /* */ }
  return 'reset';
}

export async function getCoachSwRegistration(sw = (typeof navigator !== 'undefined' ? navigator.serviceWorker : null)) {
  if (!sw || typeof sw.getRegistration !== 'function') return null;
  try {
    const reg = await sw.getRegistration(TARGET_SW_SCOPE);
    if (reg) return reg;
    return await sw.getRegistration();
  } catch {
    return null;
  }
}

export async function ensureCoachSwRegistration({
  sw = (typeof navigator !== 'undefined' ? navigator.serviceWorker : null),
  origin = (typeof location !== 'undefined' ? location.origin : ''),
  onCleaningChange = null,
} = {}) {
  if (!sw || typeof sw.register !== 'function') return null;
  if (typeof sw.getRegistrations === 'function') {
    onCleaningChange?.(true);
    try {
      const regs = await sw.getRegistrations();
      const stale = staleSwRegistrations(regs, origin);
      await Promise.all(stale.map((r) => Promise.resolve(r.unregister?.()).catch(() => false)));
    } catch { /* */ } finally {
      onCleaningChange?.(false);
    }
  }
  return sw.register('/coach/sw.js', { scope: TARGET_SW_SCOPE });
}

export function resetReloadGuardForTest() {
  reloadStarted = false;
}

// -------------------- Network & Banner Sync --------------------

export async function fetchServerVersion({ fetchFn = (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null) } = {}) {
  if (!fetchFn) return null;
  try {
    const res = await fetchFn(VERSION_URL, { cache: 'no-store' });
    if (!res?.ok) return null;
    const data = await res.json();
    if (!data || typeof data !== 'object') return null;
    latestServerInfo = data;
    return data;
  } catch {
    return null;
  }
}

export function getCachedServerVersion() {
  return latestServerInfo;
}

export async function getActiveSwVersion({
  sw = (typeof navigator !== 'undefined' ? navigator.serviceWorker : null),
  timeoutMs = 800,
} = {}) {
  const ctrl = sw?.controller;
  if (!ctrl || typeof ctrl.postMessage !== 'function' || typeof MessageChannel === 'undefined') {
    return RUNNING_SW_VERSION;
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(RUNNING_SW_VERSION), timeoutMs);
    try {
      const mc = new MessageChannel();
      mc.port1.onmessage = (e) => {
        clearTimeout(timer);
        resolve(e.data?.version || RUNNING_SW_VERSION);
      };
      ctrl.postMessage({ type: 'GET_VERSION' }, [mc.port2]);
    } catch {
      clearTimeout(timer);
      resolve(RUNNING_SW_VERSION);
    }
  });
}

export async function getVersionFooterText() {
  const [info, swVer] = await Promise.all([
    latestServerInfo ? Promise.resolve(latestServerInfo) : fetchServerVersion(),
    getActiveSwVersion(),
  ]);
  return formatVersionFoot({
    appVersion: info?.appVersion || RUNNING_APP_VERSION,
    swVersion: swVer || info?.swVersion || RUNNING_SW_VERSION,
  });
}

export function syncUpdateBannerDom(hasUpdate) {
  if (typeof document === 'undefined') return;
  const banner = document.getElementById('updateBanner');
  if (!banner) return;
  banner.hidden = !hasUpdate;
}

export async function checkForAppUpdate({ force = false } = {}) {
  lastCheckedAt = Date.now();
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : null;
  let reg = null;
  if (sw && typeof sw.getRegistration === 'function') {
    try {
      reg = await Promise.race([
        getCoachSwRegistration(sw),
        new Promise((r) => setTimeout(() => r(null), 1200)),
      ]);
      if (force && reg && typeof reg.update === 'function') {
        await Promise.race([
          Promise.resolve(reg.update()).catch(() => {}),
          new Promise((r) => setTimeout(r, 1500)),
        ]);
      }
    } catch { reg = null; }
  }

  const remote = await fetchServerVersion();
  const hasWaitingSw = Boolean(reg?.waiting);
  const hasUpdate = isUpdateAvailable({
    remoteVersion: remote?.version || null,
    runningVersion: RUNNING_VERSION,
    hasWaitingSw,
  });
  syncUpdateBannerDom(hasUpdate);
  return { hasUpdate, currentVersion: RUNNING_VERSION, remote, reg };
}

export async function manualCheckAndUpdate({ onBeforeReload = null } = {}) {
  const res = await checkForAppUpdate({ force: true });
  if (!res.hasUpdate) {
    if (!res.remote) {
      toast('Không kiểm tra được cập nhật — kiểm tra kết nối mạng.', 'error');
    } else {
      toast(`Bạn đang dùng bản mới nhất (${res.currentVersion})`);
    }
    return false;
  }
  toast('Đang cập nhật lên bản mới…');
  onBeforeReload?.();
  await skipWaitingAndReload({ reg: res.reg });
  return true;
}

export function initUpdateWatcher() {
  if (updateWatcherStarted || typeof window === 'undefined') return;
  updateWatcherStarted = true;

  const btnBanner = document.getElementById('btnBannerUpdate');
  if (btnBanner) {
    btnBanner.onclick = async () => {
      btnBanner.disabled = true;
      btnBanner.textContent = 'Đang làm mới…';
      try {
        const res = await checkForAppUpdate({ force: true });
        await skipWaitingAndReload({ reg: res.reg });
      } catch {
        location.reload();
      }
    };
  }

  if (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistration === 'function') {
    getCoachSwRegistration(navigator.serviceWorker).then((reg) => {
      if (!reg) return;
      if (reg.waiting) syncUpdateBannerDom(true);
      reg.addEventListener?.('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            syncUpdateBannerDom(true);
          }
        });
      });
    }).catch(() => {});
  }

  checkForAppUpdate().then(async (res) => {
    const stale = isRunningCodeStale({ remote: res?.remote });
    const targetTag = `${res?.remote?.version || ''}:${res?.remote?.appVersion || ''}`;
    const action = decideMismatchRecovery({ stale, targetTag });
    if (action === 'update') {
      await skipWaitingAndReload({ reg: res?.reg });
    } else if (action === 'reset') {
      location.replace('/coach/reset.html?auto=1');
    }
  }).catch(() => {});

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - lastCheckedAt > 60_000) {
      checkForAppUpdate().catch(() => {});
    }
  });

  setInterval(() => {
    if (document.visibilityState === 'visible') {
      checkForAppUpdate().catch(() => {});
    }
  }, CHECK_INTERVAL_MS);
}
