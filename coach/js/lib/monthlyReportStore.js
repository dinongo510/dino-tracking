// DINO-072 — Lưu/đọc bản nháp & báo cáo tháng đã gửi (bảng monthly_reports)
import { sb } from '../supabaseClient.js';
import { loadExercises } from './exercises.js';
import { signedUrls } from './files.js';
import { notifyEvent } from './push.js';
import { buildMonthlyReportSummary, computeMonthlyReminder, monthDateRange, previousMonthKeyFromNow } from './monthlyReport.js';

const must = ({ data, error }) => { if (error) throw error; return data; };

/** Tải toàn bộ dữ liệu tháng để app tự soạn bản nháp báo cáo tháng cho coach. */
export async function generateMonthlyDraft(clientId, monthKey) {
  const range = monthDateRange(monthKey);
  const db = await sb();
  const [
    exList,
    sessions,
    feedbacks,
    blocks,
    items,
    logs,
    measurements,
    scans,
    checkins,
    mealSlots,
    mealChecks,
    photos,
    trackedLifts,
  ] = await Promise.all([
    loadExercises().catch(() => []),
    db.from('sessions').select('id, client_id, title, scheduled_on, adhoc, phase_id').eq('client_id', clientId).lte('scheduled_on', range.monthEnd).then(must).catch(() => []),
    db.from('session_feedback').select('session_id, completed, session_rpe, created_at').eq('client_id', clientId).then(must).catch(() => []),
    db.from('session_blocks').select('id, session_id').eq('client_id', clientId).then(must).catch(() => []),
    db.from('block_items').select('id, block_id, exercise_id').eq('client_id', clientId).then(must).catch(() => []),
    db.from('set_logs').select('block_item_id, exercise_id, set_no, reps, load_kg, distance_m, done, logged_at').eq('client_id', clientId).then(must).catch(() => []),
    db.from('measurements').select('measured_on, weight_kg, waist_cm, hip_cm').eq('client_id', clientId).lte('measured_on', range.monthEnd).then(must).catch(() => []),
    db.from('inbody_scans').select('scanned_on, weight_kg, smm_kg, pbf_pct').eq('client_id', clientId).lte('scanned_on', range.monthEnd).then(must).catch(() => []),
    db.from('weekly_checkins').select('*').eq('client_id', clientId).then(must).catch(() => []),
    db.from('meal_slots').select('id').eq('client_id', clientId).then(must).catch(() => []),
    db.from('meal_checks').select('check_date, slot_id, level, done').eq('client_id', clientId).gte('check_date', range.monthStart).lte('check_date', range.monthEnd).then(must).catch(() => []),
    db.from('progress_photos').select('id, angle, taken_on, storage_path, pose_landmarks').eq('client_id', clientId).lte('taken_on', range.monthEnd).then(must).catch(() => []),
    db.from('tracked_lifts').select('exercise_id').eq('client_id', clientId).then(must).catch(() => []),
  ]);

  return buildMonthlyReportSummary({
    monthKey: range.monthKey,
    sessions,
    feedbacks,
    logs,
    blocks,
    items,
    exercises: exList,
    measurements,
    scans,
    checkins,
    mealSlots,
    mealChecks,
    photos,
    trackedLifts,
  });
}

export async function listMonthlyReports(clientId, { isCoach = false } = {}) {
  if (!clientId) return [];
  const db = await sb();
  let q = db.from('monthly_reports').select('*').eq('client_id', clientId).order('month_key', { ascending: false });
  if (!isCoach) q = q.eq('status', 'sent');
  const { data } = await q;
  return data || [];
}

export async function getMonthlyReport(clientId, monthKey) {
  const db = await sb();
  const { data } = await db.from('monthly_reports').select('*').eq('client_id', clientId).eq('month_key', monthKey).maybeSingle();
  return data || null;
}

export async function saveMonthlyReport({
  clientId,
  coachId,
  monthKey,
  summary,
  coachNote = '',
  nextGoals = '',
  send = false,
} = {}) {
  const db = await sb();
  const nowIso = new Date().toISOString();
  const row = {
    client_id: clientId,
    coach_id: coachId,
    month_key: monthKey,
    summary: summary || {},
    coach_note: String(coachNote || '').trim() || null,
    next_goals: String(nextGoals || '').trim() || null,
    status: send ? 'sent' : 'draft',
    sent_at: send ? nowIso : null,
    updated_at: nowIso,
  };
  const saved = must(await db.from('monthly_reports').upsert(row, { onConflict: 'client_id,month_key' }).select().single());
  if (send && saved?.id) notifyEvent('monthly_report', saved.id);
  return saved;
}

export async function signMonthlyPhotoUrls(summary) {
  const paths = [];
  for (const ang of ['front', 'side', 'back']) {
    const pair = summary?.photoPairs?.[ang];
    if (pair?.a?.storage_path) paths.push(pair.a.storage_path);
    if (pair?.b?.storage_path) paths.push(pair.b.storage_path);
  }
  if (!paths.length) return {};
  return signedUrls(paths).catch(() => ({}));
}

export async function checkMonthlyReminderForCoach(coachId, clients = [], now = new Date()) {
  if (!coachId || !clients?.length) return null;
  const targetMonth = previousMonthKeyFromNow(now);
  try {
    const db = await sb();
    const { data: reports } = await db.from('monthly_reports')
      .select('client_id, month_key, status')
      .eq('month_key', targetMonth)
      .eq('status', 'sent');
    return computeMonthlyReminder({ now, clients, sentReports: reports || [] });
  } catch {
    return null;
  }
}
