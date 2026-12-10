// DINO-048 — Giữ màn hình sáng khi đang ghi buổi tập. Không hỗ trợ / bị từ chối thì im lặng.
export const WAKELOCK_KEY = 'dcoach_wakelock';
export function wakeLockPref(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { return store?.getItem(WAKELOCK_KEY) !== 'off'; } catch { return true; }
}
export function setWakeLockPref(on, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { store?.setItem(WAKELOCK_KEY, on ? 'on' : 'off'); } catch { /* */ }
}

let sentinel = null;
let wanted = false;
let listening = false;

async function acquire(nav) {
  if (!wanted || sentinel || !nav?.wakeLock?.request) return false;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return false;
  try {
    sentinel = await nav.wakeLock.request('screen');
    sentinel.addEventListener?.('release', () => { sentinel = null; });
    return true;
  } catch { sentinel = null; return false; }
}
function onVisible() { if (wanted && document.visibilityState === 'visible') acquire(navigator); }

/** Bật giữ sáng (nếu người dùng không tắt). Tự xin lại khi quay lại app. */
export async function keepAwake(nav = (typeof navigator !== 'undefined' ? navigator : null)) {
  if (!wakeLockPref()) return false;
  wanted = true;
  if (!listening && typeof document !== 'undefined') { document.addEventListener('visibilitychange', onVisible); listening = true; }
  return acquire(nav);
}
/** Nhả giữ sáng. */
export async function releaseAwake() {
  wanted = false;
  if (listening && typeof document !== 'undefined') { document.removeEventListener('visibilitychange', onVisible); listening = false; }
  const s = sentinel; sentinel = null;
  try { await s?.release?.(); } catch { /* */ }
}
export const isAwake = () => !!sentinel;
