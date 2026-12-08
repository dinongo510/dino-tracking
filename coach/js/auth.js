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
export const isSigningOut = () => signingOutFlag;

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
    await (await sb()).auth.signOut();
  } finally {
    setTimeout(() => { signingOutFlag = false; }, 400);
  }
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
