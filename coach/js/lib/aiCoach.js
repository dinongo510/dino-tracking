// DINO-024 — Giao tiếp Edge Function ai-coach & đọc/ghi ai_settings, ai_messages, ai_usage
import { sb } from '../supabaseClient.js';

/** Ngày YYYY-MM-DD theo múi giờ Việt Nam (UTC+7). */
export function vnTodayISO(now = new Date()) {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Map mã lỗi hoặc HTTP status từ ai-coach sang thông báo tiếng Việt thân thiện. */
export function mapAiError(code, dailyLimit = 10) {
  if (code === 'disabled') return 'AI Coach chưa được bật cho tài khoản của bạn. Hãy liên hệ Coach Dino để bật.';
  if (code === 'ai_not_configured') return 'AI Coach chưa được cấu hình.';
  if (code === 'quota') return `Hôm nay bạn đã dùng hết ${dailyLimit} câu hỏi, mai hỏi tiếp nhé.`;
  if (code === 'ai_busy' || code === 'ai_unavailable') return 'AI Coach đang bận, bạn thử lại sau ít phút nhé.';
  if (code === 'unauthorized') return 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.';
  if (code === 'invalid_message') return 'Câu hỏi cần dài từ 1 đến 500 ký tự.';
  return 'Không kết nối được AI Coach. Kiểm tra mạng và thử lại nhé.';
}

async function parseErrorInfo(err) {
  let code = '';
  let remaining;
  const ctx = err?.context;
  if (ctx) {
    if (typeof ctx.json === 'function') {
      const body = await ctx.json().catch(() => null);
      if (body?.error) code = body.error;
      if (typeof body?.remaining === 'number') remaining = body.remaining;
    } else if (typeof ctx === 'object') {
      if (ctx.error) code = ctx.error;
      if (typeof ctx.remaining === 'number') remaining = ctx.remaining;
    }
  }
  const status = err?.status || ctx?.status;
  if (!code) {
    if (status === 403) code = 'disabled';
    else if (status === 503) code = 'ai_not_configured';
    else if (status === 429) code = 'quota';
    else if (status === 502) code = 'ai_unavailable';
    else if (status === 401) code = 'unauthorized';
    else if (status === 400) code = 'invalid_message';
  }
  return { code: code || 'network', remaining };
}

/** Gửi câu hỏi tới Edge Function ai-coach. */
export async function askCoach(message, { dailyLimit = 10 } = {}) {
  const clean = String(message || '').trim();
  if (clean.length < 1 || clean.length > 500) {
    return { ok: false, code: 'invalid_message', error: mapAiError('invalid_message', dailyLimit) };
  }
  try {
    const db = await sb();
    const { data, error } = await db.functions.invoke('ai-coach', { body: { message: clean } });
    if (error) {
      const { code, remaining } = await parseErrorInfo(error);
      return { ok: false, code, remaining, error: mapAiError(code, dailyLimit) };
    }
    if (data?.error) {
      return { ok: false, code: data.error, remaining: data.remaining, error: mapAiError(data.error, dailyLimit) };
    }
    return { ok: true, reply: String(data?.reply || ''), remaining: data?.remaining };
  } catch {
    return { ok: false, code: 'network', error: mapAiError('network', dailyLimit) };
  }
}

/** Lấy lịch sử tin nhắn AI (trả về theo thứ tự cũ → mới). */
export async function listMessages(clientId, limit = 30) {
  const db = await sb();
  const { data, error } = await db
    .from('ai_messages')
    .select('id, role, content, created_at')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).slice().reverse();
}

/** Đọc cài đặt AI của khách (mặc định tắt, 10 câu/ngày). */
export async function getAiSettings(clientId) {
  const db = await sb();
  const { data, error } = await db
    .from('ai_settings')
    .select('client_id, enabled, daily_limit, updated_at')
    .eq('client_id', clientId)
    .maybeSingle();
  if (error) throw error;
  return data || { client_id: clientId, enabled: false, daily_limit: 10, updated_at: null };
}

/** Đọc số lượt AI đã dùng hôm nay theo giờ VN. */
export async function getAiUsageToday(clientId, day = vnTodayISO()) {
  const db = await sb();
  const { data, error } = await db
    .from('ai_usage')
    .select('count')
    .eq('client_id', clientId)
    .eq('day', day)
    .maybeSingle();
  if (error) throw error;
  return Number(data?.count || 0);
}

/** Coach bật/tắt AI và chỉnh giới hạn câu/ngày (1–50). */
export async function setAiSettings(clientId, { enabled, daily_limit }) {
  const raw = Math.round(Number(daily_limit) || 10);
  const clamped = Math.max(1, Math.min(50, raw));
  const db = await sb();
  const { data, error } = await db
    .from('ai_settings')
    .upsert(
      {
        client_id: clientId,
        enabled: Boolean(enabled),
        daily_limit: clamped,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'client_id' },
    )
    .select()
    .single();
  if (error) throw error;
  return data;
}
