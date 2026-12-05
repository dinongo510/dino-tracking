// DINO-031 — Tùy chọn bài tập riêng của khách (yêu thích, ghi chú, clip riêng).
// Bảng client_exercise_prefs tách biệt hoàn toàn với exercises (khách không bao giờ sửa bài gốc).
import { sb } from '../supabaseClient.js';
import { youtubeEmbed } from './exercises.js';

const memCache = new Map(); // clientId -> { map: Map, available: boolean }

const ALLOWED_VIDEO_HOSTS = [
  'youtube.com', 'youtu.be', 'youtube-nocookie.com',
  'tiktok.com',
  'instagram.com',
  'facebook.com', 'fb.watch', 'fb.com',
  'drive.google.com',
];

function isMissingTableError(error) {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const msg = String(error.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('does not exist') || msg.includes('could not find the table') || msg.includes('404');
}

function hostMatches(hostname, allowed) {
  const h = String(hostname || '').toLowerCase();
  return h === allowed || h.endsWith('.' + allowed);
}

/** Kiểm tra link video riêng của khách: chỉ https + tên miền YouTube, TikTok, Instagram, Facebook, Google Drive. */
export function validateVideoUrl(url) {
  const raw = String(url ?? '').trim();
  if (!raw) return { ok: true, url: null };
  if (!/^https:\/\//i.test(raw)) {
    return { ok: false, error: 'Link video phải bắt đầu bằng https://.' };
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: 'Link video không đúng định dạng.' };
  }
  if (parsed.protocol !== 'https:' || !parsed.hostname) {
    return { ok: false, error: 'Link video phải dùng giao thức https://.' };
  }
  const okHost = ALLOWED_VIDEO_HOSTS.some((h) => hostMatches(parsed.hostname, h));
  if (!okHost) {
    return { ok: false, error: 'Chỉ hỗ trợ link từ YouTube, TikTok, Instagram, Facebook hoặc Google Drive.' };
  }
  return { ok: true, url: raw };
}

/** Chuyển link video (YouTube hoặc Google Drive) sang URL nhúng iframe nếu hỗ trợ. */
export function videoEmbedUrl(url) {
  const yt = youtubeEmbed(url);
  if (yt) return yt;
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname.toLowerCase() === 'drive.google.com') {
      const m = u.pathname.match(/\/file\/d\/([^/]+)/);
      const id = m?.[1] || u.searchParams.get('id');
      if (id) return `https://drive.google.com/file/d/${id}/preview`;
    }
  } catch { /* ignore */ }
  return null;
}

/** Sắp xếp bài yêu thích lên đầu, giữ nguyên thứ tự tương đối của các phần tử còn lại. */
export function sortWithFavorites(list, prefs) {
  if (!Array.isArray(list)) return [];
  if (!prefs) return list.slice();
  const isFav = (id) => {
    const p = prefs instanceof Map ? prefs.get(id) : prefs[id];
    return Boolean(p?.favorite);
  };
  const favs = [];
  const rest = [];
  for (const item of list) {
    const id = item?.id ?? item?.exercise_id;
    if (isFav(id)) favs.push(item);
    else rest.push(item);
  }
  return [...favs, ...rest];
}

/** Chọn video hiệu lực cho bài tập: mặc định dùng clip riêng nếu khách có, trừ khi useOriginal=true. */
export function effectiveVideo(ex, pref, useOriginal = false) {
  const orig = ex?.video_url || null;
  const custom = pref?.video_url || null;
  if (!useOriginal && custom) {
    return { url: custom, isCustom: true, hasCustom: true, hasOriginal: Boolean(orig) };
  }
  return { url: orig, isCustom: false, hasCustom: Boolean(custom), hasOriginal: Boolean(orig) };
}

export function isPrefsAvailable(clientId) {
  const entry = clientId ? memCache.get(clientId) : null;
  return entry ? entry.available : true;
}

export function clearPrefsCache(clientId) {
  if (clientId) memCache.delete(clientId);
  else memCache.clear();
}

/** Đọc toàn bộ prefs của 1 khách → Map(exercise_id -> {favorite, note, video_url}). An toàn khi bảng chưa tồn tại. */
export async function loadPrefs(clientId, { force = false } = {}) {
  if (!clientId) return new Map();
  if (!force && memCache.has(clientId)) return memCache.get(clientId).map;
  const map = new Map();
  try {
    const { data, error } = await (await sb())
      .from('client_exercise_prefs')
      .select('exercise_id, favorite, note, video_url, updated_at')
      .eq('client_id', clientId);
    if (error) {
      if (isMissingTableError(error)) {
        memCache.set(clientId, { map, available: false });
        return map;
      }
      throw error;
    }
    for (const row of (data || [])) {
      map.set(row.exercise_id, {
        favorite: Boolean(row.favorite),
        note: row.note || '',
        video_url: row.video_url || null,
        updated_at: row.updated_at || null,
      });
    }
    memCache.set(clientId, { map, available: true });
    return map;
  } catch (err) {
    if (isMissingTableError(err)) {
      memCache.set(clientId, { map, available: false });
      return map;
    }
    console.warn('loadPrefs fallback empty:', err);
    memCache.set(clientId, { map, available: false });
    return map;
  }
}

/** Lưu/cập nhật tùy chọn cho 1 bài của khách (upsert theo client_id, exercise_id). */
export async function savePref(clientId, exerciseId, patch = {}) {
  if (!clientId || !exerciseId) throw new Error('Thiếu thông tin khách hoặc bài tập.');
  const existing = memCache.get(clientId)?.map?.get(exerciseId) || { favorite: false, note: '', video_url: null };
  const next = {
    favorite: patch.favorite !== undefined ? Boolean(patch.favorite) : existing.favorite,
    note: patch.note !== undefined ? (String(patch.note || '').trim() || null) : (existing.note || null),
    video_url: patch.video_url !== undefined ? (patch.video_url || null) : (existing.video_url || null),
  };
  if (next.note && next.note.length > 1000) {
    throw new Error('Ghi chú tối đa 1000 ký tự.');
  }
  if (next.video_url) {
    const v = validateVideoUrl(next.video_url);
    if (!v.ok) throw new Error(v.error);
    next.video_url = v.url;
  }
  const row = {
    client_id: clientId,
    exercise_id: exerciseId,
    favorite: next.favorite,
    note: next.note,
    video_url: next.video_url,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await (await sb())
    .from('client_exercise_prefs')
    .upsert(row, { onConflict: 'client_id,exercise_id' })
    .select();
  if (error) throw error;
  const saved = (Array.isArray(data) ? data[0] : data) || row;
  const entry = memCache.get(clientId) || { map: new Map(), available: true };
  entry.available = true;
  entry.map.set(exerciseId, {
    favorite: Boolean(saved.favorite),
    note: saved.note || '',
    video_url: saved.video_url || null,
    updated_at: saved.updated_at || row.updated_at,
  });
  memCache.set(clientId, entry);
  return entry.map.get(exerciseId);
}

/** Đảo trạng thái yêu thích (yêu cầu đồng bộ DB và cập nhật cache). */
export async function toggleFavorite(clientId, exerciseId) {
  const cur = memCache.get(clientId)?.map?.get(exerciseId);
  return savePref(clientId, exerciseId, { favorite: !(cur?.favorite) });
}
