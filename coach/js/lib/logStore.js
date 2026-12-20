// DINO-010 — Đọc/ghi phiếu buổi tập, phản hồi, tin nhắn (realtime), cảnh báo
import { sb } from '../supabaseClient.js';
import { queuePut, queueRead, queueDrop } from './sessionLog.js';
import { emitBadgeRefresh } from './appBadge.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
const LOG_COLS = ['client_id', 'block_item_id', 'set_no', 'reps', 'load_kg', 'rpe', 'distance_m', 'duration_sec', 'avg_hr', 'done', 'exercise_id', 'swapped_from', 'swap_reason'];
const clean = (r) => Object.fromEntries(LOG_COLS.map((k) => [k, r[k] ?? null]));

export async function loadLogs(itemIds) {
  if (!itemIds.length) return {};
  const rows = must(await (await sb()).from('set_logs').select('*').in('block_item_id', itemIds).order('set_no'));
  const by = {};
  for (const r of rows) (by[r.block_item_id] ||= []).push(r);
  // hiệp còn trong hàng chờ (chưa đồng bộ) đè lên bản trên máy chủ
  for (const r of Object.values(queueRead(localStorage))) {
    if (!itemIds.includes(r.block_item_id)) continue;
    const arr = (by[r.block_item_id] ||= []), i = arr.findIndex((x) => x.set_no === r.set_no);
    if (i >= 0) arr[i] = { ...arr[i], ...r }; else arr.push(r);
  }
  return by;
}

/** Lưu 1 hiệp. Mất mạng → vào hàng chờ, trả về false. */
export async function saveLog(row) {
  const r = clean(row);
  queuePut(localStorage, r);
  if (!navigator.onLine) return false;
  try { must(await (await sb()).from('set_logs').upsert(r, { onConflict: 'block_item_id,set_no' })); queueDrop(localStorage, [r]); return true; }
  catch (err) { if (/fetch|network/i.test(err?.message || '')) return false; queueDrop(localStorage, [r]); throw err; }
}
/** Đồng bộ hàng chờ; trả về số hiệp còn chưa đồng bộ */
export async function flushPending() {
  const rows = Object.values(queueRead(localStorage));
  if (!rows.length || !navigator.onLine) return rows.length;
  try { must(await (await sb()).from('set_logs').upsert(rows.map(clean), { onConflict: 'block_item_id,set_no' })); queueDrop(localStorage, rows); return 0; }
  catch { return rows.length; }
}
export const pendingCount = () => Object.keys(queueRead(localStorage)).length;

export async function loadFeedback(sessionId) {
  return must(await (await sb()).from('session_feedback').select('*').eq('session_id', sessionId).maybeSingle());
}
export async function saveFeedback(row) {
  return must(await (await sb()).from('session_feedback').upsert(row, { onConflict: 'session_id' }).select().single());
}
export async function feedbackFor(clientId) {
  return must(await (await sb()).from('session_feedback').select('session_id, completed, coach_reviewed, session_rpe, pain, created_at').eq('client_id', clientId));
}

// ---------- Tin nhắn theo buổi ----------
// type: 'session' (buổi tập) | 'checkin' (check-in tuần) | 'phase' (báo cáo giai đoạn)
export async function listMessages(contextId, type = 'session') {
  return must(await (await sb()).from('messages').select('*').eq('context_type', type).eq('context_id', contextId).order('created_at'));
}
export async function sendMessage(clientId, contextId, body, type = 'session') {
  return must(await (await sb()).from('messages').insert({ client_id: clientId, context_type: type, context_id: contextId, body }).select().single());
}
/** Đánh dấu đã đọc mọi tin của người kia trong buổi */
export async function markRead(contextId, me) {
  const db = await sb();
  must(await db.from('messages').update({ read_at: new Date().toISOString() }).eq('context_id', contextId).neq('author_id', me).is('read_at', null));
  emitBadgeRefresh();
}
/** Tin chưa đọc (người kia gửi) — theo buổi: { [session_id]: số tin } */
export async function unreadBySession(me, clientId = null, type = 'session') {
  let q = (await sb()).from('messages').select('context_id, context_type, client_id, author_id, body, created_at').eq('context_type', type).neq('author_id', me).is('read_at', null);
  if (clientId) q = q.eq('client_id', clientId);
  const rows = must(await q);
  const by = {};
  for (const r of rows) (by[r.context_id] ||= []).push(r);
  return by;
}
/** Nghe tin mới của 1 buổi (Supabase Realtime). Trả về hàm hủy. */
export async function watchMessages(sessionId, onInsert) {
  const db = await sb();
  const ch = db.channel('msg-' + sessionId)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `context_id=eq.${sessionId}` }, (p) => onInsert(p.new))
    .subscribe();
  return () => db.removeChannel(ch);
}

// ---------- Cảnh báo ----------
const alertKey = (r) => `${r.client_id}:${r.kind}:${r.ref_key || ''}`;

export function filterNewAlerts(rows = [], existingAlerts = []) {
  const seen = new Set((existingAlerts || []).map(alertKey));
  const out = [];
  for (const r of rows || []) {
    if (!r?.client_id || !r?.kind) continue;
    const row = { ...r, ref_key: r.ref_key || '' };
    const k = alertKey(row);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(row);
  }
  return out;
}

export async function openAlerts() {
  return must(await (await sb()).from('alerts').select('*').is('resolved_at', null).order('created_at', { ascending: false }));
}
export async function addAlerts(rows) {
  if (!rows?.length) return;
  const db = await sb();
  const cids = [...new Set(rows.map((r) => r.client_id).filter(Boolean))];
  if (!cids.length) return;
  const existing = must(await db.from('alerts').select('client_id, kind, ref_key, resolved_at').in('client_id', cids));
  const fresh = filterNewAlerts(rows, existing);
  if (fresh.length) must(await db.from('alerts').upsert(fresh, { onConflict: 'client_id,kind,ref_key', ignoreDuplicates: true }));
}
export async function resolveAlert(id) {
  must(await (await sb()).from('alerts').update({ resolved_at: new Date().toISOString() }).eq('id', id));
  emitBadgeRefresh();
}

/** Bài cùng tên ở buổi kế tiếp (sau ngày của buổi này) của khách */
export async function nextItemFor(clientId, session, exerciseId) {
  const db = await sb();
  const ss = must(await db.from('sessions').select('id, title, week_no, day_no, scheduled_on, phase_id').eq('client_id', clientId).gt('scheduled_on', session.scheduled_on).order('scheduled_on').limit(30));
  if (!ss.length) return null;
  const bl = must(await db.from('session_blocks').select('id, session_id').in('session_id', ss.map((s) => s.id)));
  if (!bl.length) return null;
  const its = must(await db.from('block_items').select('id, block_id, load_kg').eq('exercise_id', exerciseId).in('block_id', bl.map((b) => b.id)));
  for (const s of ss) {
    const it = its.find((i) => bl.find((b) => b.id === i.block_id)?.session_id === s.id);
    if (it) return { item: it, session: s };
  }
  return null;
}
export async function setItemLoad(itemId, load_kg) { must(await (await sb()).from('block_items').update({ load_kg }).eq('id', itemId)); }

/**
 * Lấy lịch sử các buổi trước của khách theo danh sách exercise_id (dùng truy vấn phẳng tương thích RLS & fake_supabase).
 * Trả về Map: exerciseId -> [{ sessionId, scheduledOn, sets: [...] }] (từ mới nhất đến cũ hơn).
 */
export async function loadExerciseHistory(clientId, currentSessionId, exerciseIds = []) {
  const out = new Map();
  const ids = [...new Set(exerciseIds.filter(Boolean))];
  if (!clientId || !ids.length) return out;
  const db = await sb();

  const { data: sessions } = await db
    .from('sessions')
    .select('id, scheduled_on, created_at')
    .eq('client_id', clientId)
    .order('scheduled_on', { ascending: false })
    .limit(40);
  const past = (sessions || []).filter((s) => s.id !== currentSessionId);
  if (!past.length) return out;

  const { data: blocks } = await db
    .from('session_blocks')
    .select('id, session_id')
    .in('session_id', past.map((s) => s.id));
  if (!blocks?.length) return out;

  const { data: items } = await db
    .from('block_items')
    .select('id, block_id, exercise_id')
    .in('block_id', blocks.map((b) => b.id));
  if (!items?.length) return out;

  const { data: rawLogs } = await db
    .from('set_logs')
    .select('block_item_id, set_no, reps, load_kg, rpe, done, exercise_id')
    .in('block_item_id', items.map((i) => i.id))
    .order('set_no');
  const logs = (rawLogs || []).filter((l) => l.done !== false);
  if (!logs.length) return out;

  const itemMap = new Map(items.map((i) => [i.id, i]));
  const blockMap = new Map(blocks.map((b) => [b.id, b.session_id]));
  const sessOrder = new Map(past.map((s, idx) => [s.id, { idx, scheduledOn: s.scheduled_on || '' }]));
  const idSet = new Set(ids);

  // Nhóm theo (exerciseId -> sessionId -> sets[])
  const byExSess = new Map();
  for (const l of logs) {
    const it = itemMap.get(l.block_item_id);
    if (!it) continue;
    const exId = l.exercise_id || it.exercise_id;
    if (!idSet.has(exId)) continue;
    const sid = blockMap.get(it.block_id);
    if (!sid || !sessOrder.has(sid)) continue;
    if (!byExSess.has(exId)) byExSess.set(exId, new Map());
    const sm = byExSess.get(exId);
    if (!sm.has(sid)) sm.set(sid, []);
    sm.get(sid).push(l);
  }

  for (const [exId, sm] of byExSess.entries()) {
    const sorted = [...sm.entries()]
      .sort((a, b) => (sessOrder.get(a[0]).idx - sessOrder.get(b[0]).idx))
      .map(([sessionId, sets]) => ({
        sessionId,
        scheduledOn: sessOrder.get(sessionId).scheduledOn,
        sets: sets.sort((a, b) => a.set_no - b.set_no),
      }));
    out.set(exId, sorted);
  }
  return out;
}
export async function markReviewed(sessionId) {
  const db = await sb();
  const { data: ex } = await db.from('session_feedback').select('id').eq('session_id', sessionId).maybeSingle();
  if (ex) {
    must(await db.from('session_feedback').update({ coach_reviewed: true }).eq('session_id', sessionId));
  } else {
    const { data: s } = await db.from('sessions').select('client_id').eq('id', sessionId).single();
    if (s) {
      must(await db.from('session_feedback').insert({ session_id: sessionId, client_id: s.client_id, coach_reviewed: true, completed: false }));
    }
  }
  emitBadgeRefresh();
}
export async function markSessionsReviewed(sessionIds = []) {
  const ids = [...new Set((sessionIds || []).filter(Boolean))];
  if (!ids.length) return;
  const db = await sb();
  const { data: existing } = await db.from('session_feedback').select('session_id').in('session_id', ids);
  const have = new Set((existing || []).map((r) => r.session_id));
  const upd = ids.filter((id) => have.has(id));
  const missing = ids.filter((id) => !have.has(id));
  if (upd.length) must(await db.from('session_feedback').update({ coach_reviewed: true }).in('session_id', upd));
  if (missing.length) {
    const { data: ss } = await db.from('sessions').select('id, client_id').in('id', missing);
    if (ss?.length) {
      must(await db.from('session_feedback').insert(ss.map((s) => ({
        session_id: s.id, client_id: s.client_id, coach_reviewed: true, completed: false,
      }))));
    }
  }
  emitBadgeRefresh();
}
