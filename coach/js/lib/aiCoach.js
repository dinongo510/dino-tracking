// DINO-024 + DINO-032 — Giao tiếp Edge Function ai-coach & đọc/ghi ai_settings, ai_messages, ai_usage, ai_action_log
import { sb } from '../supabaseClient.js';

/** Ngày YYYY-MM-DD theo múi giờ Việt Nam (UTC+7). */
export function vnTodayISO(now = new Date()) {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

function isMissingSchemaError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '');
  return code === '42703' || code === '42P01' || /does not exist|column|schema cache/i.test(msg);
}

/** Map mã lỗi hoặc HTTP status từ ai-coach sang thông báo tiếng Việt thân thiện. */
export function mapAiError(code, dailyLimit = 20) {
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
export async function askCoach(message, { dailyLimit = 20 } = {}) {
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
    return {
      ok: true,
      reply: String(data?.reply || ''),
      remaining: data?.remaining,
      actions: Array.isArray(data?.actions) ? data.actions : [],
      message_id: data?.message_id || null,
    };
  } catch {
    return { ok: false, code: 'network', error: mapAiError('network', dailyLimit) };
  }
}

/** Lấy lịch sử tin nhắn AI (trả về theo thứ tự cũ → mới; fallback nếu chưa có cột flag / actions). */
export async function listMessages(clientId, limit = 30) {
  const db = await sb();
  let res = await db
    .from('ai_messages')
    .select('id, role, content, actions, flag, created_at')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (res.error && isMissingSchemaError(res.error)) {
    res = await db
      .from('ai_messages')
      .select('id, role, content, actions, created_at')
      .eq('client_id', clientId)
      .order('created_at', { ascending: false })
      .limit(limit);
  }
  if (res.error && isMissingSchemaError(res.error)) {
    res = await db
      .from('ai_messages')
      .select('id, role, content, created_at')
      .eq('client_id', clientId)
      .order('created_at', { ascending: false })
      .limit(limit);
  }
  if (res.error) throw res.error;
  return (res.data || []).slice().reverse();
}

/** Đọc cài đặt AI của khách (mặc định tắt, 20 lượt/ngày, cho phép action = true). */
export async function getAiSettings(clientId) {
  const db = await sb();
  let res = await db
    .from('ai_settings')
    .select('client_id, enabled, daily_limit, allow_meal_actions, allow_session_actions, updated_at')
    .eq('client_id', clientId)
    .maybeSingle();
  if (res.error && isMissingSchemaError(res.error)) {
    res = await db
      .from('ai_settings')
      .select('client_id, enabled, daily_limit, updated_at')
      .eq('client_id', clientId)
      .maybeSingle();
  }
  if (res.error) throw res.error;
  const data = res.data;
  if (!data) {
    return {
      client_id: clientId,
      enabled: false,
      daily_limit: 20,
      allow_meal_actions: true,
      allow_session_actions: true,
      updated_at: null,
    };
  }
  return {
    ...data,
    allow_meal_actions: data.allow_meal_actions !== false,
    allow_session_actions: data.allow_session_actions !== false,
  };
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

/** Coach bật/tắt AI, giới hạn câu/ngày (1–50) và quyền gợi ý món/buổi tập. */
export async function setAiSettings(clientId, { enabled, daily_limit, allow_meal_actions = true, allow_session_actions = true }) {
  const raw = Math.round(Number(daily_limit) || 20);
  const clamped = Math.max(1, Math.min(50, raw));
  const db = await sb();
  const baseRow = {
    client_id: clientId,
    enabled: Boolean(enabled),
    daily_limit: clamped,
    updated_at: new Date().toISOString(),
  };
  let res = await db
    .from('ai_settings')
    .upsert(
      {
        ...baseRow,
        allow_meal_actions: allow_meal_actions !== false,
        allow_session_actions: allow_session_actions !== false,
      },
      { onConflict: 'client_id' },
    )
    .select()
    .single();
  if (res.error && isMissingSchemaError(res.error)) {
    res = await db
      .from('ai_settings')
      .upsert(baseRow, { onConflict: 'client_id' })
      .select()
      .single();
  }
  if (res.error) throw res.error;
  return {
    ...res.data,
    allow_meal_actions: res.data?.allow_meal_actions !== false,
    allow_session_actions: res.data?.allow_session_actions !== false,
  };
}

/** Đọc nhật ký các gợi ý AI khách đã bấm thêm (bỏ qua êm nếu chưa chạy migration 0026). */
export async function listActionLogs(clientId, limit = 100) {
  try {
    const db = await sb();
    const { data, error } = await db
      .from('ai_action_log')
      .select('id, client_id, kind, ref_id, payload, created_at')
      .eq('client_id', clientId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      if (isMissingSchemaError(error)) return [];
      throw error;
    }
    return data || [];
  } catch (err) {
    if (isMissingSchemaError(err)) return [];
    return [];
  }
}

/** Ghi nhật ký khi khách thêm món/buổi từ gợi ý AI (bỏ qua êm nếu chưa chạy migration 0026). */
export async function logAiAction({ client_id, kind, ref_id = null, payload = {} }) {
  try {
    const db = await sb();
    const { data, error } = await db
      .from('ai_action_log')
      .insert({ client_id, kind, ref_id, payload })
      .select()
      .single();
    if (error) return null;
    return data;
  } catch {
    return null;
  }
}

const normTxt = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

/** Chọn bữa ăn gần giờ hiện tại (VN) nhất làm mặc định. */
export function pickDefaultMealSlot(slots = [], now = new Date()) {
  if (!Array.isArray(slots) || !slots.length) return '';
  const vnHour = (now.getUTCHours() + 7) % 24;
  let wanted = [];
  if (vnHour < 10) wanted = ['sang', 'morning'];
  else if (vnHour < 14) wanted = ['trua', 'lunch'];
  else if (vnHour < 17) wanted = ['chieu', 'phu', 'snack', 'afternoon'];
  else wanted = ['toi', 'dinner', 'evening'];

  const hit = slots.find((s) => wanted.some((w) => normTxt(s.name).includes(w)));
  if (hit) return hit.id;
  if (vnHour < 10) return slots[0].id;
  if (vnHour < 14) return (slots[1] || slots[0]).id;
  if (vnHour >= 17) return slots[slots.length - 1].id;
  return (slots[Math.min(2, slots.length - 1)]).id;
}

/** Parse chuỗi reps ('8', '8-12', '45s') thành thông số block_items. */
export function parseRepsSpec(raw) {
  const s = String(raw || '').trim();
  const single = /^(\d+)$/.exec(s);
  if (single) {
    const n = Number(single[1]);
    return { reps_min: n, reps_max: n, duration_sec: null };
  }
  const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(s);
  if (range) {
    return { reps_min: Number(range[1]), reps_max: Number(range[2]), duration_sec: null };
  }
  const sec = /^(\d+)\s*s$/i.exec(s);
  if (sec) {
    return { reps_min: null, reps_max: null, duration_sec: Number(sec[1]) };
  }
  return { reps_min: 10, reps_max: 12, duration_sec: null };
}

/**
 * Chọn thời gian nghỉ hợp lý (giây) cho bài tập do AI Coach gợi ý:
 * - mobility / corrective hoặc bài tính giây (duration_sec > 0) -> 20s
 * - conditioning / hyrox / core -> 45s
 * - strength nhẹ (<= 12 rep) -> 60s
 * - còn lại giữ mặc định 90s
 */
export function aiRestSec({ exercise = null, item = null, sessionType = '' } = {}) {
  const cat = String(exercise?.category || '').toLowerCase();
  const dur = Number(item?.duration_sec || 0);
  const sType = String(sessionType || '').toLowerCase();

  if (cat === 'mobility' || cat === 'corrective' || dur > 0 || (!cat && sType === 'corrective')) {
    return 20;
  }
  if (cat === 'conditioning' || cat === 'hyrox' || cat === 'core') {
    return 45;
  }
  const repsMax = Number(item?.reps_max ?? item?.reps_min ?? 0);
  if ((cat === 'strength' || !cat) && repsMax > 0 && repsMax <= 12) {
    return 60;
  }
  return 90;
}

/** Tìm bản ghi ai_action_log khớp với thẻ action (nhớ trạng thái "Đã thêm" khi mở lại lịch sử). */
export function findLoggedAction(action, actionIndex, msg, logs = []) {
  if (!action || !Array.isArray(logs) || !logs.length) return null;
  const kind = action.t === 'meal' ? 'meal' : 'session';
  const msgId = msg?.id || null;

  for (const l of logs) {
    if (l.kind !== kind) continue;
    const p = l.payload || {};
    if (msgId && p.message_id && p.message_id === msgId) {
      if (p.action_index == null || Number(p.action_index) === actionIndex) return l;
    }
  }

  const msgMs = msg?.created_at ? new Date(msg.created_at).getTime() : null;
  for (const l of logs) {
    if (l.kind !== kind) continue;
    const p = l.payload || {};
    if (msgId && p.message_id && p.message_id !== msgId) continue;
    if (msgMs && l.created_at) {
      const logMs = new Date(l.created_at).getTime();
      if (logMs < msgMs - 5000 || logMs - msgMs > 24 * 3600_000) continue;
    }
    if (kind === 'meal' && action.recipe_id && p.recipe_id === action.recipe_id) return l;
    if (kind === 'session' && action.title && p.title && (p.title === action.title || p.title === `AI gợi ý · ${action.title}`)) {
      return l;
    }
  }
  return null;
}
