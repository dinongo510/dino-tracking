// DINO-029b — Kết nối đồng hồ thể thao qua Edge Function intervals-link
import { sb } from '../supabaseClient.js';

const ERROR_VI = {
  bad_athlete_id: 'Athlete ID không đúng (dạng i123456).',
  bad_api_key: 'API Key không hợp lệ.',
  intervals_rejected: 'Intervals.icu từ chối — kiểm tra lại Athlete ID và API Key.',
  intervals_unreachable: 'Không kết nối được Intervals.icu, thử lại sau.',
  clients_only: 'Chỉ học viên mới liên kết được đồng hồ.',
  unauthorized: 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.',
};

/** Chuyển mã lỗi / HTTP status từ intervals-link sang thông báo tiếng Việt. */
export function mapWatchError(code) {
  return ERROR_VI[code] || 'Không kết nối được máy chủ, thử lại sau.';
}

async function parseErrorCode(err) {
  let code = '';
  const ctx = err?.context;
  if (ctx) {
    if (typeof ctx.json === 'function') {
      const body = await ctx.json().catch(() => null);
      if (body?.error) code = body.error;
    } else if (typeof ctx === 'object' && ctx.error) {
      code = ctx.error;
    }
  }
  const status = err?.status || ctx?.status;
  if (!code) {
    if (status === 401) code = 'unauthorized';
    else if (status === 403) code = 'clients_only';
    else if (status === 502) code = 'intervals_unreachable';
    else if (status === 400) code = 'bad_api_key';
  }
  return code || 'network';
}

/** Định dạng mốc thời gian đồng bộ tương đối bằng tiếng Việt. */
export function formatRelativeSyncTime(iso, nowMs = Date.now()) {
  if (!iso) return 'Chưa đồng bộ';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 'Chưa đồng bộ';
  const diffMin = Math.max(0, Math.floor((nowMs - t) / 60_000));
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} ngày trước`;
}

async function invokeWatch(body) {
  try {
    const db = await sb();
    const { data, error } = await db.functions.invoke('intervals-link', { body });
    if (error) {
      const code = await parseErrorCode(error);
      return { ok: false, code, error: mapWatchError(code) };
    }
    if (data?.error) {
      return { ok: false, code: data.error, error: mapWatchError(data.error) };
    }
    return { ok: true, data: data || {} };
  } catch {
    return { ok: false, code: 'network', error: mapWatchError('network') };
  }
}

export async function getWatchStatus() {
  const res = await invokeWatch({ action: 'status' });
  if (!res.ok) return { linked: false, error: res.error };
  return res.data;
}

export async function linkWatch(athleteId, apiKey) {
  const athlete = String(athleteId || '').trim();
  const key = String(apiKey || '').trim();
  if (!athlete) {
    return { ok: false, code: 'bad_athlete_id', error: mapWatchError('bad_athlete_id') };
  }
  if (!key) {
    return { ok: false, code: 'bad_api_key', error: mapWatchError('bad_api_key') };
  }
  return invokeWatch({ action: 'link', athlete_id: athlete, api_key: key });
}

export async function unlinkWatch() {
  return invokeWatch({ action: 'unlink' });
}
