// DINO-039 — Sao lưu toàn bộ dữ liệu Coach sang JSON & nhắc sao lưu Chủ nhật
import { sb } from '../supabaseClient.js';
import { getRunningSwVersion } from './appUpdate.js';

export const LAST_BACKUP_KEY = 'dcoach_last_backup_at';
export const BACKUP_VERSION = '0.39';

// Thứ tự tôn trọng khóa ngoại (dùng chung với tools/restore_backup.mjs)
export const BACKUP_TABLES = [
  'profiles',
  'health_intakes',
  'measurements',
  'inbody_scans',
  'progress_photos',
  'assessments',
  'coach_notes',
  'exercises',
  'foods',
  'recipes',
  'meal_templates',
  'day_plan_templates',
  'program_templates',
  'message_templates',
  'tracked_lifts',
  'programs',
  'phases',
  'sessions',
  'session_blocks',
  'block_items',
  'set_logs',
  'session_feedback',
  'messages',
  'nutrition_targets',
  'meal_slots',
  'meal_options',
  'meal_checks',
  'meal_extras',
  'weekly_checkins',
  'phase_reviews',
  'alerts',
  'packages',
  'package_uses',
  'achievements',
  'daily_steps',
  'ai_settings',
  'ai_messages',
  'ai_usage',
  'ai_summaries',
  'ai_summary_usage',
  'client_exercise_prefs',
  'ai_action_log',
  'run_imports',
];

function storageOrNull(store) {
  if (store) return store;
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

export function getLastBackupAt(store = null) {
  const s = storageOrNull(store);
  try { return s?.getItem(LAST_BACKUP_KEY) || null; } catch { return null; }
}

export function markBackupDone(iso = new Date().toISOString(), store = null) {
  const s = storageOrNull(store);
  try { s?.setItem(LAST_BACKUP_KEY, iso); } catch { /* */ }
  return iso;
}

export function isSundayBackupDue({ now = new Date(), lastIso = getLastBackupAt() } = {}) {
  const vnMs = now.getTime() + 7 * 3600_000;
  const vnDay = new Date(vnMs).getUTCDay(); // 0 = Chủ nhật
  if (vnDay !== 0) return false;
  if (!lastIso) return true;
  const lastMs = Date.parse(lastIso);
  if (!Number.isFinite(lastMs)) return true;
  return (now.getTime() - lastMs) > 7 * 864e5;
}

export function formatBackupStatus(lastIso = getLastBackupAt()) {
  if (!lastIso) return 'Chưa sao lưu lần nào';
  const d = new Date(lastIso);
  if (Number.isNaN(d.getTime())) return 'Chưa rõ';
  const vn = new Date(d.getTime() + 7 * 3600_000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = vn.getUTCFullYear();
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const mi = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
}

async function fetchAllRows(db, table) {
  const out = [];
  const PAGE = 1000;
  for (let from = 0; from < 50000; from += PAGE) {
    const q = db.from(table).select('*');
    const res = typeof q.range === 'function' ? await q.range(from, from + PAGE - 1) : await q;
    if (res?.error) {
      return { rows: out, error: res.error.message || res.error.code || 'read_error' };
    }
    const batch = Array.isArray(res?.data) ? res.data : [];
    out.push(...batch);
    if (batch.length < PAGE || typeof q.range !== 'function') break;
  }
  return { rows: out, error: null };
}

/** Xuất toàn bộ dữ liệu Coach đọc được qua RLS sang 1 file JSON (chỉ lưu đường dẫn ảnh, không tải nhị phân). */
export async function exportCoachBackupJson({ coachId = null, db = null, now = new Date(), tablesList = BACKUP_TABLES } = {}) {
  const client = db || await sb();
  const tables = {};
  const skipped = [];
  const counts = {};

  for (const tbl of tablesList) {
    try {
      const res = await fetchAllRows(client, tbl);
      if (res.error) {
        skipped.push({ table: tbl, reason: res.error });
      } else {
        tables[tbl] = res.rows;
        counts[tbl] = res.rows.length;
      }
    } catch (err) {
      skipped.push({ table: tbl, reason: err?.message || 'unexpected' });
    }
  }

  return {
    app: 'DINOMET',
    version: BACKUP_VERSION,
    sw_version: getRunningSwVersion(),
    exported_at: now.toISOString(),
    coach_id: coachId,
    includes_binary_storage: false,
    note: 'Sao lưu toàn bộ dữ liệu bảng Coach đọc được qua RLS; progress_photos & avatar_path giữ nguyên đường dẫn Storage.',
    counts,
    skipped,
    tables,
  };
}

export function triggerBackupDownload(payload, filename) {
  const datePart = String(payload?.exported_at || new Date().toISOString()).slice(0, 10);
  const name = filename || `dinomet-backup-${datePart}.json`;
  const jsonText = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}
