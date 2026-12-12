// DINO-059 — Mô hình phân loại & gom nhóm Hộp việc thông minh (thuần, test được bằng Node)
import { prePainAreas } from './painSafety.js';

export const INBOX_FILTER_KEY = 'dcoach_inbox_filter';
export const INBOX_FILTERS = ['all', 'urgent', 'msg', 'checkin', 'session'];

export function readInboxFilter(store = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const v = store?.getItem(INBOX_FILTER_KEY);
    return INBOX_FILTERS.includes(v) ? v : 'all';
  } catch { return 'all'; }
}

export function saveInboxFilter(val, store = typeof localStorage !== 'undefined' ? localStorage : null) {
  const next = INBOX_FILTERS.includes(val) ? val : 'all';
  try { store?.setItem(INBOX_FILTER_KEY, next); } catch { /* */ }
  return next;
}

/** Danh sách cờ bất thường của một buổi tập chưa xem. */
export function sessionFlagReasons(fb, { painSwap = false } = {}) {
  const flags = [];
  if (!fb) {
    if (painSwap) flags.push('Đổi bài vì đau');
    flags.push('Chưa hoàn thành');
    return flags;
  }
  if (fb.readiness?.level === 'red') flags.push('Readiness thấp');
  if (fb.completed && prePainAreas(fb).length) flags.push('Tập khi đang đau');
  else if (fb.pain?.length || prePainAreas(fb).length) flags.push('Có đau');
  if (painSwap) flags.push('Đổi bài vì đau');
  if (fb.session_rpe != null && Number(fb.session_rpe) > 8) flags.push(`RPE ${String(Number(fb.session_rpe)).replace('.', ',')}`);
  if (!fb.completed) flags.push('Chưa hoàn thành');
  return flags;
}

/** Buổi bình thường = hoàn thành, không đau, không đổi bài vì đau, readiness không đỏ, RPE <= 8, không có tin chưa đọc. */
export function isNormalSession(fb, { painSwap = false, hasUnread = false } = {}) {
  if (!fb || !fb.completed || hasUnread || painSwap) return false;
  if (fb.readiness?.level === 'red') return false;
  if (fb.pain?.length || prePainAreas(fb).length) return false;
  if (fb.session_rpe != null && Number(fb.session_rpe) > 8) return false;
  return true;
}

export function isOlderThan7Days(dateStr, sevenDaysAgo) {
  return Boolean(dateStr && sevenDaysAgo && String(dateStr).slice(0, 10) < String(sevenDaysAgo).slice(0, 10));
}

export function groupSessionsByClient(records, nameFn = (id) => id) {
  const by = new Map();
  for (const r of records || []) {
    if (!by.has(r.clientId)) by.set(r.clientId, []);
    by.get(r.clientId).push(r);
  }
  const groups = [];
  for (const [clientId, list] of by.entries()) {
    const sorted = [...list].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const rpes = sorted.map((x) => (x.rpe != null ? Number(x.rpe) : null)).filter((n) => Number.isFinite(n));
    const avgRpe = rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null;
    const avgRpeText = avgRpe != null ? String(avgRpe).replace('.', ',') : null;
    const flags = [...new Set(sorted.flatMap((x) => x.flags || []))];
    const abnormalCount = sorted.filter((x) => !x.normal).length;
    groups.push({
      clientId,
      clientName: nameFn(clientId),
      sessions: sorted,
      sessionIds: sorted.map((x) => x.sessionId),
      count: sorted.length,
      avgRpe,
      avgRpeText,
      abnormalCount,
      flags,
      latest: sorted[0],
      summaryText: `${sorted.length} buổi chưa xem${avgRpeText ? ` · RPE TB ${avgRpeText}` : ''}`,
    });
  }
  return groups.sort((a, b) => (b.abnormalCount - a.abnormalCount) || String(b.latest?.date || '').localeCompare(String(a.latest?.date || '')) || a.clientName.localeCompare(b.clientName, 'vi'));
}

/** Phân loại dữ liệu Hộp việc (từ collectInbox) theo thứ tự ưu tiên, nhóm khách, bình thường & >7 ngày. */
export function classifyInboxData(D = {}) {
  const unreadSids = new Set(Object.keys(D.unread || {}));
  const swapSet = D.painSwapSessions instanceof Set ? D.painSwapSessions : new Set(D.painSwapSessions || []);
  const nameFn = typeof D.name === 'function' ? D.name : () => 'Khách';
  const sessMap = D.S instanceof Map ? D.S : new Map(Object.entries(D.S || {}));
  const sevenDaysAgo = D.sevenDaysAgo || '';

  const sessionRecords = [];
  const seenSid = new Set();

  for (const f of D.fbs || []) {
    if (!f?.session_id || seenSid.has(f.session_id)) continue;
    seenSid.add(f.session_id);
    const s = sessMap.get(f.session_id);
    const date = s?.scheduled_on || (f.created_at ? String(f.created_at).slice(0, 10) : '');
    const painSwap = swapSet.has(f.session_id);
    const hasUnread = unreadSids.has(f.session_id);
    const flags = sessionFlagReasons(f, { painSwap });
    const normal = isNormalSession(f, { painSwap, hasUnread });
    const unreadOnly = hasUnread && isNormalSession(f, { painSwap, hasUnread: false });
    const older = isOlderThan7Days(date, sevenDaysAgo);
    sessionRecords.push({
      sessionId: f.session_id,
      clientId: f.client_id,
      title: s?.title || 'Buổi tập',
      dayNo: s?.day_no || null,
      date,
      rpe: f.session_rpe != null ? Number(f.session_rpe) : null,
      completed: Boolean(f.completed),
      flags,
      normal,
      unreadOnly,
      older,
      isAdhoc: Boolean(s?.adhoc),
    });
  }

  for (const s of D.unreviewedAdhoc || []) {
    if (!s?.id || seenSid.has(s.id)) continue;
    seenSid.add(s.id);
    const afb = D.adhocFbMap instanceof Map ? D.adhocFbMap.get(s.id) : D.adhocFbMap?.[s.id];
    const date = s.scheduled_on || (s.created_at ? String(s.created_at).slice(0, 10) : '');
    const painSwap = swapSet.has(s.id);
    const hasUnread = unreadSids.has(s.id);
    const flags = sessionFlagReasons(afb, { painSwap });
    const normal = isNormalSession(afb, { painSwap, hasUnread });
    const unreadOnly = hasUnread && isNormalSession(afb, { painSwap, hasUnread: false });
    const older = isOlderThan7Days(date, sevenDaysAgo);
    sessionRecords.push({
      sessionId: s.id,
      clientId: s.client_id,
      title: s.title || 'Buổi tự do',
      dayNo: s.day_no || null,
      date,
      rpe: afb?.session_rpe != null ? Number(afb.session_rpe) : null,
      completed: Boolean(afb?.completed),
      flags,
      normal,
      unreadOnly,
      older,
      isAdhoc: true,
    });
  }

  const urgentSessions = sessionRecords.filter((r) => !r.normal && !r.older);
  const normalSessions = sessionRecords.filter((r) => r.normal && !r.older);
  const olderSessions = sessionRecords.filter((r) => r.older);

  const urgentClientGroups = groupSessionsByClient(urgentSessions, nameFn);
  const normalClientGroups = groupSessionsByClient(normalSessions, nameFn);
  const olderClientGroups = groupSessionsByClient(olderSessions, nameFn);

  const urgentTopCount = (D.aiFlagged?.length || 0) + (D.alerts?.length || 0) + (D.backupDue ? 1 : 0);
  const msgCount = Object.keys(D.unread || {}).length + (D.other?.length || 0);
  const checkinCount = (D.cks || []).length;
  const sessionTotalCount = sessionRecords.length;
  const abnormalSessionCount = sessionRecords.filter((r) => !r.normal && !r.unreadOnly).length;

  // Badge tab Hộp việc chỉ đếm: cần xử lý + tin + check-in + buổi bất thường (KHÔNG đếm buổi bình thường và không đếm trùng tin chưa đọc)
  const badgeCount = urgentTopCount + msgCount + checkinCount + abnormalSessionCount;

  return {
    sessionRecords,
    urgentSessions,
    normalSessions,
    olderSessions,
    urgentClientGroups,
    normalClientGroups,
    olderClientGroups,
    badgeCount,
    counts: {
      all: urgentTopCount + msgCount + checkinCount + sessionTotalCount,
      urgent: urgentTopCount,
      msg: msgCount,
      checkin: checkinCount,
      session: sessionTotalCount,
    },
  };
}
