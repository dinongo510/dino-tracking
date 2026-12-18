import { sb } from './supabaseClient.js';
import { PROD_APP_URL } from './config.js';

// Đọc loại link TRƯỚC khi supabase-js xóa hash (invite | recovery | signup | magiclink | email_change)
const rawHash = new URLSearchParams(typeof location !== 'undefined' ? location.hash.replace(/^#/, '') : '');
export const linkType = rawHash.get('access_token') ? rawHash.get('type') : null;
// Link mời / đặt lại mật khẩu hỏng hoặc đã dùng: Supabase trả về #error=...&error_code=otp_expired
const rawQuery = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
export const linkError = rawHash.get('error_code') || rawQuery.get('error_code') || rawHash.get('error') || null;
export const linkErrorDesc = rawHash.get('error_description') || rawQuery.get('error_description') || null;

let cachedProfile = null;
let signingOutFlag = false;
let logoutInFlight = null;
export const JUST_LOGGED_OUT_KEY = 'dcoach_just_logged_out';
export const isSigningOut = () => signingOutFlag;

const SESSION_LOCAL_KEYS = new Set([
  'dcoach_self',
  'dcoach_self_mode',
  'dcoach_active_session',
  'dcoach_attn_snooze',
  'dcoach_push_prompted',
  'dcoach_pending_logs',
  'dcoach_last_backup_at',
  'dcoach_backup_notified_on',
]);
const SESSION_LOCAL_PREFIXES = ['dcoach_auth', 'dcoach_draft_', 'dcoach_rd_', 'dcoach_wrapped_seen_', 'dcoach_snap_'];
const SESSION_TAB_KEYS = new Set([
  'fake_tab_auth',
  'dcoach_minibar_hidden',
  'dcoach_avatar_cache',
  'dcoach_exercises',
  'dcoach_ach_checked_at',
  'dcoach_adhoc_prefill',
  'dcoach_celebrate',
]);
const SESSION_TAB_PREFIXES = ['dcoach_auth', 'dcoach_client_tab_', 'dcoach_skip_rd_', 'sb-'];

function isSupabaseAuthKey(key) {
  return /^sb-[a-z0-9-]+-auth-token/i.test(key) || /^sb-[a-z0-9-]+-auth/i.test(key);
}

/** Xoá toàn bộ khoá phiên Supabase + state dcoach_ thuộc phiên; giữ cài đặt giao diện/âm thanh/tour. */
export function clearSessionStorage({
  localStore = (typeof localStorage !== 'undefined' ? localStorage : null),
  sessionStore = (typeof sessionStorage !== 'undefined' ? sessionStorage : null),
} = {}) {
  if (localStore) {
    try {
      const keys = [];
      for (let i = 0; i < localStore.length; i += 1) {
        const k = localStore.key(i);
        if (k) keys.push(k);
      }
      for (const k of keys) {
        if (
          isSupabaseAuthKey(k)
          || SESSION_LOCAL_KEYS.has(k)
          || SESSION_LOCAL_PREFIXES.some((p) => k.startsWith(p))
        ) {
          localStore.removeItem(k);
        }
      }
    } catch { /* bỏ qua lỗi storage bị khoá */ }
  }
  if (sessionStore) {
    try {
      const keys = [];
      for (let i = 0; i < sessionStore.length; i += 1) {
        const k = sessionStore.key(i);
        if (k) keys.push(k);
      }
      for (const k of keys) {
        if (
          isSupabaseAuthKey(k)
          || SESSION_TAB_KEYS.has(k)
          || SESSION_TAB_PREFIXES.some((p) => k.startsWith(p))
        ) {
          sessionStore.removeItem(k);
        }
      }
    } catch { /* bỏ qua lỗi storage bị khoá */ }
  }
}

const isMissingColErr = (err) => {
  const c = String(err?.code || '');
  const m = String(err?.message || '');
  return c === '42703' || /column|schema cache/i.test(m);
};

export async function getSession() {
  const { data } = await (await sb()).auth.getSession();
  return data.session;
}

export async function getProfile(force = false) {
  const s = await getSession();
  if (!s) { cachedProfile = null; return null; }
  if (cachedProfile && !force && cachedProfile.id === s.user.id) return cachedProfile;
  const client = await sb();
  let res = await client.from('profiles')
    .select('id, role, full_name, phone, coach_id, status, avatar_path, consent_at, activated_at, email')
    .eq('id', s.user.id).single();
  if (res.error && isMissingColErr(res.error)) {
    res = await client.from('profiles')
      .select('id, role, full_name, phone, coach_id, status')
      .eq('id', s.user.id).single();
  }
  if (res.error) throw res.error;
  cachedProfile = res.data;
  return res.data;
}

export async function signIn(email, password) {
  cachedProfile = null;
  const { data, error } = await (await sb()).auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  if (data?.user?.id) await markActivated(data.user.id);
}

export async function signOut() {
  signingOutFlag = true;
  cachedProfile = null;
  try {
    const { updateAppBadge } = await import('./lib/appBadge.js');
    updateAppBadge(0);
  } catch { /* */ }
  try {
    const client = await sb();
    await client.auth.signOut({ scope: 'local' }).catch(() => {});
  } catch { /* bỏ qua khi offline/lỗi client */ } finally {
    clearSessionStorage();
    setTimeout(() => { signingOutFlag = false; }, 400);
  }
}

/**
 * Đăng xuất dùng chung cho mọi nút (khách, coach, màn hình khoá):
 * - Huỷ push tối đa 2 giây (không chặn đăng xuất nếu SW treo).
 * - Xoá phiên local ngay + thử global signOut ở nền không await.
 * - Xoá mọi khoá phiên Supabase + state dcoach_ thuộc phiên (giữ giao diện/âm thanh/tour).
 * - Đánh dấu dcoach_just_logged_out và tải lại sạch tại /coach/#/login.
 */
export async function logoutEverywhere({
  pushTimeoutMs = 2000,
  unsubscribePush = null,
  signOutClient = null,
  localStore = (typeof localStorage !== 'undefined' ? localStorage : null),
  sessionStore = (typeof sessionStorage !== 'undefined' ? sessionStorage : null),
  navigate = null,
} = {}) {
  const isDefaultCall = !unsubscribePush && !signOutClient && !navigate;
  if (isDefaultCall && logoutInFlight) return logoutInFlight;

  const run = async () => {
    signingOutFlag = true;
    cachedProfile = null;

    // 1. Huỷ push với timeout 2s (lỗi/treo -> bỏ qua)
    let timer;
    try {
      const doUnsub = unsubscribePush
        ? Promise.resolve().then(() => unsubscribePush())
        : import('./lib/push.js').then((m) => m.unsubscribe());
      await Promise.race([
        doUnsub.catch(() => {}),
        new Promise((resolve) => { timer = setTimeout(resolve, pushTimeoutMs); }),
      ]);
    } catch { /* bỏ qua */ } finally {
      clearTimeout(timer);
    }

    // 2. Xoá phiên cục bộ ngay (không phụ thuộc mạng) & thử global ở nền không await
    try {
      const client = signOutClient ? await signOutClient() : await sb();
      if (client?.auth?.signOut) {
        await Promise.resolve(client.auth.signOut({ scope: 'local' })).catch(() => {});
        try {
          Promise.resolve(client.auth.signOut({ scope: 'global' })).catch(() => {});
        } catch { /* */ }
      }
    } catch { /* bỏ qua lỗi mạng / CDN */ }

    // 3. Xoá chắc chắn mọi khoá phiên & cache
    clearSessionStorage({ localStore, sessionStore });
    try { sessionStore?.setItem(JUST_LOGGED_OUT_KEY, '1'); } catch { /* */ }

    // 4. Chuyển về màn đăng nhập & tải lại sạch
    if (typeof navigate === 'function') {
      navigate('/coach/#/login');
    } else if (typeof location !== 'undefined') {
      location.replace('/coach/#/login');
      try { location.reload(); } catch { /* */ }
    }
  };

  if (!isDefaultCall) return run();
  logoutInFlight = run().finally(() => {
    logoutInFlight = null;
    setTimeout(() => { signingOutFlag = false; }, 500);
  });
  return logoutInFlight;
}

/** Gắn hành vi đăng xuất an toàn (chống bấm 2 lần + hiện "Đang đăng xuất…") cho mọi nút. */
export async function handleLogoutClick(btn, labelEl = btn) {
  if (!btn || btn.disabled || btn.dataset.loggingOut === '1') return;
  btn.dataset.loggingOut = '1';
  btn.disabled = true;
  if (labelEl) labelEl.textContent = 'Đang đăng xuất…';
  await logoutEverywhere();
}

export async function setPassword(password) {
  const { data, error } = await (await sb()).auth.updateUser({ password });
  if (error) throw error;
  if (data?.user?.id) await markActivated(data.user.id);
}

/** Gửi link đặt lại mật khẩu / kích hoạt lại — luôn trỏ về production /coach/. */
export async function sendReset(email) {
  const { error } = await (await sb()).auth.resetPasswordForEmail(email.trim(), {
    redirectTo: PROD_APP_URL,
  });
  if (error) throw error;
}

export const resendInviteEmail = (email) => sendReset(email);

/** Đánh dấu đã kích hoạt lần đầu (an toàn nếu migration 0027 chưa chạy). */
export async function markActivated(userId) {
  if (!userId) return;
  try {
    const { updateAppBadge } = await import('./lib/appBadge.js');
    updateAppBadge(0);
  } catch { /* */ }
  try {
    const client = await sb();
    const s = await getSession();
    const patch = { activated_at: new Date().toISOString() };
    if (s?.user?.email) patch.email = s.user.email;
    const { error } = await client.from('profiles').update(patch).eq('id', userId).is('activated_at', null);
    if (error && isMissingColErr(error)) return;
    if (cachedProfile && cachedProfile.id === userId && !cachedProfile.activated_at) {
      cachedProfile.activated_at = patch.activated_at;
    }
  } catch { /* bỏ qua lỗi phụ trợ */ }
}

/** Lưu thời điểm đồng ý xử lý dữ liệu theo Nghị định 13/2023. */
export async function saveConsent(userId, at = new Date().toISOString()) {
  if (!userId) return at;
  try { localStorage.setItem(`dcoach_consent_at_${userId}`, at); } catch { /* */ }
  try {
    const { updateAppBadge } = await import('./lib/appBadge.js');
    updateAppBadge(0);
  } catch { /* */ }
  try {
    const client = await sb();
    const { error } = await client.from('profiles').update({ consent_at: at }).eq('id', userId);
    if (error && !isMissingColErr(error)) throw error;
    if (cachedProfile && cachedProfile.id === userId) cachedProfile.consent_at = at;
  } catch (err) {
    if (!isMissingColErr(err)) throw err;
  }
  return at;
}

export async function onAuthChange(cb) {
  (await sb()).auth.onAuthStateChange((event, session) => cb(event, session));
}

export const homeFor = (profile) => (profile?.role === 'coach' ? '#/coach' : '#/client');
