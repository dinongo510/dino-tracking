// DINO-048 — Rung phản hồi dùng chung. Android/Chrome: navigator.vibrate. iOS Safari 18+: kích haptic hệ thống
// bằng <input type="checkbox" switch> ẩn (phải gọi trong cùng cử chỉ người dùng). Không hỗ trợ thì im lặng.
export const HAPTICS_KEY = 'dcoach_haptics';
export const PATTERNS = { light: 8, medium: 15, success: [12, 40, 18], warning: [30, 60, 30] };

export function hapticsOn(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { return store?.getItem(HAPTICS_KEY) !== 'off'; } catch { return true; }
}
export function setHaptics(on, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { store?.setItem(HAPTICS_KEY, on ? 'on' : 'off'); } catch { /* */ }
}

let iosLabel = null;
function iosTap() {
  if (typeof document === 'undefined') return false;
  try {
    if (!iosLabel) {
      const id = 'dcoachHapticSwitch';
      const input = document.createElement('input');
      input.type = 'checkbox'; input.id = id; input.setAttribute('switch', '');
      input.setAttribute('aria-hidden', 'true'); input.tabIndex = -1;
      const label = document.createElement('label');
      label.htmlFor = id; label.setAttribute('aria-hidden', 'true');
      for (const el of [input, label]) Object.assign(el.style, { position: 'fixed', left: '-9999px', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
      document.body.append(input, label);
      iosLabel = label;
    }
    iosLabel.click();
    return true;
  } catch { return false; }
}

/** kind: 'light' | 'medium' | 'success' | 'warning'. Trả về true nếu đã phát. */
export function haptic(kind = 'light', env = (typeof window !== 'undefined' ? window : null)) {
  if (!env || !hapticsOn()) return false;
  const pat = PATTERNS[kind] ?? PATTERNS.light;
  const nav = env.navigator;
  if (nav && typeof nav.vibrate === 'function') { try { return nav.vibrate(pat) !== false; } catch { return false; } }
  const ua = nav?.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav?.maxTouchPoints || 0) > 1)) {
    // iOS chỉ có 1 kiểu chạm; mẫu nhiều nhịp → gõ 2 lần cách nhau
    const ok = iosTap();
    if (ok && Array.isArray(pat)) setTimeout(iosTap, 90);
    return ok;
  }
  return false;
}
