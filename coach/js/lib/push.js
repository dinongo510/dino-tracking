// DINO-025b — Web Push (tương thích iOS 16.4+ PWA & Chrome/Desktop, không dùng :has())
import { VAPID_PUBLIC_KEY } from '../config.js';
import { sb } from '../supabaseClient.js';

export const PUSH_PROMPTED_KEY = 'dcoach_push_prompted';

export const DEFAULT_PREFS = {
  coach_msg: true,
  new_plan: true,
  workout_reminder: true,
  checkin_reminder: true,
  client_activity: true,
};

export function urlBase64ToUint8Array(base64String) {
  const pad = '='.repeat((4 - (base64String.length % 4)) % 4);
  const b64 = (base64String + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function isIosNotInstalled({
  userAgent = (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
  platform = (typeof navigator !== 'undefined' ? navigator.platform : ''),
  maxTouchPoints = (typeof navigator !== 'undefined' ? (navigator.maxTouchPoints || 0) : 0),
  standalone = (typeof window !== 'undefined' && (
    window.navigator?.standalone === true
    || window.matchMedia?.('(display-mode: standalone)')?.matches === true
  )),
} = {}) {
  const ua = String(userAgent || '');
  const isIos = /iPad|iPhone|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  return isIos && !standalone;
}

export function isPushSupported(win = (typeof window !== 'undefined' ? window : null), nav = (typeof navigator !== 'undefined' ? navigator : null)) {
  if (!win || !nav) return false;
  return 'Notification' in win && 'serviceWorker' in nav && 'PushManager' in win;
}

export function getPermissionState() {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

const SW_TIMEOUT_SENTINEL = Symbol('sw-timeout');

function raceTimeout(promise, ms, fallbackValue = SW_TIMEOUT_SENTINEL) {
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallbackValue), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Lấy ServiceWorkerRegistration an toàn:
 * - Chờ navigator.serviceWorker.ready tối đa timeoutMs (mặc định 3s).
 * - Nếu treo: thử getRegistration('/coach'), chưa có thì register('/coach/sw.js', { scope: '/coach' }) tối đa registerTimeoutMs (5s).
 */
export async function getSwRegistration({
  timeoutMs = 3000,
  registerTimeoutMs = 5000,
  sw = (typeof navigator !== 'undefined' ? navigator.serviceWorker : null),
} = {}) {
  if (!sw) return null;
  try {
    if (sw.ready) {
      const readyReg = await raceTimeout(Promise.resolve(sw.ready).catch(() => null), timeoutMs);
      if (readyReg && readyReg !== SW_TIMEOUT_SENTINEL) return readyReg;
    }
  } catch { /* thử đường dự phòng bên dưới */ }

  try {
    if (typeof sw.getRegistration === 'function') {
      const existing = await raceTimeout(
        Promise.resolve(sw.getRegistration('/coach')).then((r) => r || sw.getRegistration()).catch(() => null),
        1200,
        null,
      );
      if (existing) return existing;
    }
  } catch { /* */ }

  try {
    if (typeof sw.register === 'function') {
      const reg = await raceTimeout(
        Promise.resolve(sw.register('/coach/sw.js', { scope: '/coach' })).catch(() => null),
        registerTimeoutMs,
        null,
      );
      if (reg) return reg;
    }
  } catch { /* */ }

  return null;
}

export async function getSubscriptionStatus({
  timeoutMs = 3000,
  registerTimeoutMs = 5000,
  sw = (typeof navigator !== 'undefined' ? navigator.serviceWorker : null),
  supported = isPushSupported(),
  iosNotInstalled = isIosNotInstalled(),
  permission = getPermissionState(),
} = {}) {
  if (iosNotInstalled) {
    return { supported, iosNotInstalled: true, permission, subscribed: false, subscription: null, swError: false };
  }
  if (!supported || permission === 'denied') {
    return { supported, iosNotInstalled: false, permission, subscribed: false, subscription: null, swError: false };
  }
  try {
    const reg = await getSwRegistration({ timeoutMs, registerTimeoutMs, sw });
    if (!reg?.pushManager) {
      return { supported, iosNotInstalled: false, permission, subscribed: false, subscription: null, swError: true };
    }
    const sub = await raceTimeout(
      Promise.resolve(reg.pushManager.getSubscription()).catch(() => null),
      2000,
      null,
    );
    return { supported, iosNotInstalled: false, permission, subscribed: !!sub, subscription: sub || null, swError: false };
  } catch {
    return { supported, iosNotInstalled: false, permission, subscribed: false, subscription: null, swError: true };
  }
}

function extractSubData(sub) {
  const j = typeof sub?.toJSON === 'function' ? sub.toJSON() : {};
  return {
    endpoint: sub?.endpoint || j?.endpoint || '',
    p256dh: j?.keys?.p256dh || '',
    auth: j?.keys?.auth || '',
  };
}

/** CHỈ gọi trong event click/tap nút Bật thông báo (xin quyền + subscribe + lưu DB). */
export async function subscribe({ reg: customReg = null, notifApi = (typeof Notification !== 'undefined' ? Notification : null) } = {}) {
  if (isIosNotInstalled()) return { ok: false, reason: 'ios_not_installed' };
  if (!isPushSupported() && !customReg) return { ok: false, reason: 'unsupported' };
  if (!notifApi || typeof notifApi.requestPermission !== 'function') {
    return { ok: false, reason: 'unsupported' };
  }

  const perm = await notifApi.requestPermission();
  if (perm !== 'granted') return { ok: false, reason: 'denied' };

  const reg = customReg || await getSwRegistration();
  if (!reg?.pushManager) return { ok: false, reason: 'no_sw' };

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    });
  }

  const { endpoint, p256dh, auth } = extractSubData(sub);
  if (!endpoint || !p256dh || !auth) {
    return { ok: false, reason: 'invalid_subscription' };
  }

  const db = await sb();
  const { data: sessData } = await db.auth.getSession();
  const uid = sessData?.session?.user?.id;
  if (!uid) return { ok: false, reason: 'unauthorized' };

  // RLS của push_subscriptions không cho UPDATE authenticated → xóa bản ghi trùng endpoint của mình rồi insert
  await db.from('push_subscriptions').delete().eq('user_id', uid).eq('endpoint', endpoint);
  const { error: insErr } = await db.from('push_subscriptions').insert({
    user_id: uid,
    endpoint,
    p256dh,
    auth,
    user_agent: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 240) : null,
  });
  if (insErr && insErr.code !== '23505') {
    throw insErr;
  }

  // Đảm bảo có hàng push_prefs mặc định
  await savePrefs({}).catch(() => {});
  return { ok: true, subscription: sub };
}

export async function unsubscribe({ reg: customReg = null } = {}) {
  const reg = customReg || await getSwRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  const endpoint = sub?.endpoint || null;
  if (sub && typeof sub.unsubscribe === 'function') {
    await sub.unsubscribe().catch(() => {});
  }

  try {
    const db = await sb();
    const { data: sessData } = await db.auth.getSession();
    const uid = sessData?.session?.user?.id;
    if (uid) {
      let q = db.from('push_subscriptions').delete().eq('user_id', uid);
      if (endpoint) q = q.eq('endpoint', endpoint);
      await q;
    }
  } catch { /* bỏ qua lỗi mạng khi đăng xuất */ }
  return { ok: true };
}

export async function loadPrefs() {
  try {
    const db = await sb();
    const { data: sessData } = await db.auth.getSession();
    const uid = sessData?.session?.user?.id;
    if (!uid) return { ...DEFAULT_PREFS };
    const { data } = await db.from('push_prefs').select('*').eq('user_id', uid).maybeSingle();
    return { ...DEFAULT_PREFS, ...(data || {}) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function savePrefs(partial) {
  const db = await sb();
  const { data: sessData } = await db.auth.getSession();
  const uid = sessData?.session?.user?.id;
  if (!uid) return null;
  const { data: cur } = await db.from('push_prefs').select('*').eq('user_id', uid).maybeSingle();
  const row = {
    user_id: uid,
    coach_msg: partial.coach_msg ?? cur?.coach_msg ?? true,
    new_plan: partial.new_plan ?? cur?.new_plan ?? true,
    workout_reminder: partial.workout_reminder ?? cur?.workout_reminder ?? true,
    checkin_reminder: partial.checkin_reminder ?? cur?.checkin_reminder ?? true,
    client_activity: partial.client_activity ?? cur?.client_activity ?? true,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await db.from('push_prefs').upsert(row, { onConflict: 'user_id' }).select().single();
  if (error) throw error;
  return data || row;
}

/** Gọi push-notify không đồng bộ sau hành động — nuốt lỗi, không bao giờ chặn UI. */
export function notifyEvent(kind, refId) {
  if (!kind || !refId) return Promise.resolve(false);
  return sb()
    .then((db) => db.functions.invoke('push-notify', { body: { kind, ref_id: String(refId) } }))
    .then(() => true)
    .catch(() => false);
}

/** Giải thích lý do không bật/gửi được thông báo đẩy bằng tiếng Việt. */
export function explainPushError(reason) {
  if (reason === 'ios_not_installed') {
    return 'Trên iPhone/iPad (iOS 16.4+): bấm Chia sẻ trong Safari → Thêm vào MH chính, mở app từ biểu tượng ngoài màn hình rồi mới bật được thông báo.';
  }
  if (reason === 'denied') return 'Đã chặn quyền thông báo. iPhone: Cài đặt → Thông báo → DINOMET. Chrome: bấm biểu tượng ổ khóa cạnh thanh địa chỉ để cho phép.';
  if (reason === 'unsupported') return 'Thiết bị hoặc trình duyệt này chưa hỗ trợ thông báo đẩy Web Push.';
  if (reason === 'no_sw') return 'Chưa sẵn sàng Service Worker cho thông báo. Bấm Thử lại hoặc tải lại trang.';
  if (reason === 'unauthorized') return 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.';
  if (reason === 'push_not_configured') return 'Máy chủ chưa cấu hình khóa thông báo đẩy (VAPID). Nhắn Coach Dino kiểm tra nhé.';
  if (reason === 'no_subscriptions') return 'Thiết bị chưa bật thông báo. Bấm Bật thông báo trước khi gửi thử.';
  if (reason === 'rate_limited') return 'Bạn gửi thử quá nhanh, chờ ít phút rồi thử lại.';
  return 'Không gửi được thông báo lúc này. Kiểm tra kết nối mạng và thử lại.';
}

/** Gửi một thông báo đẩy thử tới chính thiết bị đang bật của người dùng. */
export async function sendTestNotification() {
  try {
    const st = await getSubscriptionStatus();
    if (st.iosNotInstalled) return { ok: false, reason: 'ios_not_installed', error: explainPushError('ios_not_installed') };
    if (!st.subscribed) return { ok: false, reason: 'no_subscriptions', error: explainPushError('no_subscriptions') };
    const db = await sb();
    const { data, error } = await db.functions.invoke('push-notify', {
      body: { kind: 'test_push', ref_id: `self_${Date.now()}` },
    });
    if (error) {
      let code = '';
      try {
        if (typeof error?.context?.json === 'function') code = (await error.context.json())?.error || '';
        else if (error?.context?.error) code = error.context.error;
      } catch { /* */ }
      if (!code && (error?.status === 503 || error?.context?.status === 503)) code = 'push_not_configured';
      if (!code && (error?.status === 429 || error?.context?.status === 429)) code = 'rate_limited';
      return { ok: false, reason: code || 'network', error: explainPushError(code) };
    }
    if (data?.error) return { ok: false, reason: data.error, error: explainPushError(data.error) };
    if (data?.skipped === 'no_subscriptions') {
      return { ok: false, reason: 'no_subscriptions', error: explainPushError('no_subscriptions') };
    }
    if ((data?.sent ?? 0) === 0 && typeof navigator !== 'undefined' && navigator.serviceWorker) {
      const reg = await getSwRegistration();
      if (reg?.showNotification) {
        await reg.showNotification('DINOMET — Thông báo thử', {
          body: 'Thông báo đẩy đã sẵn sàng trên thiết bị này.',
          icon: '/coach/icons/icon-192.png',
          badge: '/coach/icons/logo-mark.png',
        });
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'network', error: explainPushError('network') };
  }
}

export function markPushPrompted(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { store?.setItem(PUSH_PROMPTED_KEY, '1'); } catch { /* */ }
}

export function shouldShowPushPrompt({
  isClient = false,
  completed = false,
  supported = isPushSupported(),
  iosNotInstalled = isIosNotInstalled(),
  permission = getPermissionState(),
  subscribed = false,
  store = (typeof localStorage !== 'undefined' ? localStorage : null),
} = {}) {
  if (!isClient || !completed || subscribed) return false;
  if (permission === 'denied') return false;
  if (!supported && !iosNotInstalled) return false;
  try {
    if (store?.getItem(PUSH_PROMPTED_KEY) === '1') return false;
  } catch { /* */ }
  return true;
}
