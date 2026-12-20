// DINO-059 / DINO-060 — Mô hình phân loại & gom nhóm Hộp việc thông minh (thuần, test được bằng Node)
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

/** Cắt tối đa 3 chip lý do và tính "+N" nếu còn dư. */
export function formatFlagChips(flags = [], max = 3) {
  const uniq = [...new Set((flags || []).filter(Boolean))];
  return { chips: uniq.slice(0, max), overflow: Math.max(0, uniq.length - max) };
}

/**
 * Tìm danh sách block_item_id đang tăng tiến chậm trên tập mục tiêu:
 * áp dụng cho bài có progression_rule double/scheme hoặc nằm trong tracked_lifts.
 */
export function computeSlowItemIds({
  targetItems = [],
  blockToSession = {},
  sessById = {},
  allItems = [],
  recentLogs = [],
  trackedLifts = [],
} = {}) {
  const trackedSet = new Set((trackedLifts || []).map((t) => `${t.client_id}:${t.exercise_id}`));
  const itemMeta = new Map();
  for (const it of [...(allItems || []), ...(targetItems || [])]) {
    if (it?.id) itemMeta.set(it.id, it);
  }
  const logsByClientEx = new Map();
  for (const l of recentLogs || []) {
    if (!l || l.done === false) continue;
    const it = itemMeta.get(l.block_item_id);
    const sid = it ? blockToSession[it.block_id] : null;
    const s = sid ? sessById[sid] : null;
    const exId = l.exercise_id || it?.exercise_id;
    const cid = l.client_id || s?.client_id;
    if (!cid || !exId || !sid) continue;
    const key = `${cid}:${exId}`;
    if (!logsByClientEx.has(key)) logsByClientEx.set(key, new Map());
    const bySess = logsByClientEx.get(key);
    if (!bySess.has(sid)) bySess.set(sid, { date: s?.scheduled_on || String(l.logged_at || '').slice(0, 10), sets: [] });
    bySess.get(sid).sets.push(l);
  }

  const slowIds = new Set();
  for (const it of targetItems || []) {
    const sid = blockToSession[it.block_id];
    const s = sid ? sessById[sid] : null;
    const cid = s?.client_id || it.client_id;
    if (!cid || !it.exercise_id) continue;
    const ruleType = it.progression_rule?.type;
    const eligible = ruleType === 'double' || ruleType === 'scheme' || trackedSet.has(`${cid}:${it.exercise_id}`);
    if (!eligible) continue;
    const bySess = logsByClientEx.get(`${cid}:${it.exercise_id}`);
    if (!bySess) continue;
    if (hasSlowProgression([...bySess.values()])) slowIds.add(it.id);
  }
  return slowIds;
}

/**
 * Tăng tiến chậm (thuần, test được bằng Node):
 * true khi 3 lần tập gần nhất có cùng số hiệp (>0) và không tăng tạ lẫn tổng reps.
 * entries: [{ date, sets: [{ reps, load_kg, done }] }] (tự sắp cũ → mới theo date).
 */
export function hasSlowProgression(entries = []) {
  const valid = (entries || [])
    .map((e) => {
      const done = (e?.sets || []).filter((l) => l && l.done !== false);
      if (!done.length) return null;
      const maxLoad = done.reduce((m, l) => Math.max(m, Number(l.load_kg) || 0), 0);
      const totalReps = done.reduce((s, l) => s + (Number(l.reps) || 0), 0);
      return { date: String(e.date || ''), doneCount: done.length, maxLoad, totalReps };
    })
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (valid.length < 3) return false;
  const [p0, p1, p2] = valid.slice(-3);
  if (p0.doneCount !== p1.doneCount || p1.doneCount !== p2.doneCount) return false;
  const loadFlat = p1.maxLoad <= p0.maxLoad && p2.maxLoad <= p1.maxLoad;
  const repsFlat = p1.totalReps <= p0.totalReps && p2.totalReps <= p1.totalReps;
  return loadFlat && repsFlat;
}

/** Phân tích đầy đủ các vấn đề của 1 buổi tập (trả về flags + item/set bị đánh dấu để scroll & highlight). */
export function analyzeSessionProblems({
  fb = null,
  items = [],
  logsByItem = {},
  painSwap = false,
  hasUnread = false,
  hasClientMsg = false,
  slowItemIds = null,
} = {}) {
  const flags = [];
  const flaggedItemIds = new Set();
  const flaggedSetKeys = new Set();
  const pushFlag = (label) => { if (!flags.includes(label)) flags.push(label); };
  const slowSet = slowItemIds instanceof Set ? slowItemIds : new Set(slowItemIds || []);

  if (!fb) {
    if (painSwap) pushFlag('Đổi bài vì đau');
    pushFlag('Chưa hoàn thành');
    return { flags, flaggedItemIds, flaggedSetKeys, isNormal: false };
  }

  if (fb.readiness?.level === 'red') pushFlag('Readiness thấp');
  if (fb.pain?.length) pushFlag('Đau');
  if (prePainAreas(fb).length) {
    pushFlag(fb.completed ? 'Tập khi đang đau' : 'Đau trước buổi');
  }
  if (painSwap) pushFlag('Đổi bài vì đau');
  if (!fb.completed) pushFlag('Chưa hoàn thành');
  if (fb.session_rpe != null && Number(fb.session_rpe) >= 9) pushFlag('RPE cao');
  if ((fb.note && String(fb.note).trim()) || hasUnread || hasClientMsg) {
    pushFlag('Có ghi chú/tin nhắn');
  }

  let underRepSets = 0;
  for (const it of items || []) {
    const ls = (logsByItem[it.id] || []).filter((l) => l && l.done !== false);
    if (ls.some((l) => l.swap_reason === 'Đau/khó chịu' || l.swap_reason === 'pain')) {
      pushFlag('Đổi bài vì đau');
      flaggedItemIds.add(it.id);
    }
    if (fb.completed && !ls.length) {
      pushFlag('Bỏ bài');
      flaggedItemIds.add(it.id);
    }
    for (const l of ls) {
      if (it.reps_min != null && Number(it.reps_min) > 0 && l.reps != null && Number(l.reps) < Number(it.reps_min)) {
        underRepSets += 1;
        flaggedItemIds.add(it.id);
        flaggedSetKeys.add(`${it.id}:${l.set_no}`);
      }
      if (l.rpe != null && Number(l.rpe) >= 9.5) {
        pushFlag('RPE cao');
        flaggedItemIds.add(it.id);
        flaggedSetKeys.add(`${it.id}:${l.set_no}`);
      }
    }
    if (slowSet.has(it.id)) {
      pushFlag('Tăng tiến chậm');
      flaggedItemIds.add(it.id);
    }
  }
  if (underRepSets >= 2) pushFlag('Hụt reps');

  return { flags, flaggedItemIds, flaggedSetKeys, isNormal: flags.length === 0 };
}

/** Danh sách cờ vấn đề của một buổi tập chưa xem. */
export function sessionFlagReasons(fb, opts = {}) {
  return analyzeSessionProblems({ fb, ...opts }).flags;
}

/** Buổi bình thường = không có bất kỳ vấn đề nào. */
export function isNormalSession(fb, opts = {}) {
  return analyzeSessionProblems({ fb, ...opts }).isNormal;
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
      summaryText: `${sorted.length} buổi có vấn đề${avgRpeText ? ` · RPE TB ${avgRpeText}` : ''}`,
    });
  }
  return groups.sort((a, b) => (b.abnormalCount - a.abnormalCount) || String(b.latest?.date || '').localeCompare(String(a.latest?.date || '')) || a.clientName.localeCompare(b.clientName, 'vi'));
}

/** Phân loại dữ liệu Hộp việc (DINO-060: CHỈ buổi có vấn đề vào Hộp việc; buổi bình thường tách sang autoReviewSessionIds). */
export function classifyInboxData(D = {}) {
  const unreadSids = new Set(Object.keys(D.unread || {}));
  const msgSids = D.msgSessionIds instanceof Set ? D.msgSessionIds : new Set(D.msgSessionIds || []);
  const swapSet = D.painSwapSessions instanceof Set ? D.painSwapSessions : new Set(D.painSwapSessions || []);
  const nameFn = typeof D.name === 'function' ? D.name : () => 'Khách';
  const sessMap = D.S instanceof Map ? D.S : new Map(Object.entries(D.S || {}));
  const itemsBySess = D.sessionItemsMap instanceof Map ? D.sessionItemsMap : new Map(Object.entries(D.sessionItemsMap || {}));
  const logsByItem = D.sessionLogsMap || {};
  const slowSet = D.slowItemIds instanceof Set ? D.slowItemIds : new Set(D.slowItemIds || []);
  const sevenDaysAgo = D.sevenDaysAgo || '';

  const problemRecords = [];
  const autoReviewSessionIds = [];
  const seenSid = new Set();

  const inspect = (sid, clientId, fb, s, isAdhoc) => {
    if (!sid || seenSid.has(sid)) return;
    seenSid.add(sid);
    const date = s?.scheduled_on || (fb?.created_at ? String(fb.created_at).slice(0, 10) : (s?.created_at ? String(s.created_at).slice(0, 10) : ''));
    const painSwap = swapSet.has(sid);
    const hasUnread = unreadSids.has(sid);
    const hasClientMsg = msgSids.has(sid);
    const analysis = analyzeSessionProblems({
      fb,
      items: itemsBySess.get(sid) || [],
      logsByItem,
      painSwap,
      hasUnread,
      hasClientMsg,
      slowItemIds: slowSet,
    });
    if (analysis.isNormal) {
      autoReviewSessionIds.push(sid);
      return;
    }
    const older = isOlderThan7Days(date, sevenDaysAgo);
    problemRecords.push({
      sessionId: sid,
      clientId,
      title: s?.title || (isAdhoc ? 'Buổi tự do' : 'Buổi tập'),
      dayNo: s?.day_no || null,
      date,
      rpe: fb?.session_rpe != null ? Number(fb.session_rpe) : null,
      completed: Boolean(fb?.completed),
      flags: analysis.flags,
      normal: false,
      unreadOnly: hasUnread && isNormalSession(fb, {
        items: itemsBySess.get(sid) || [], logsByItem, painSwap, hasUnread: false, hasClientMsg: false, slowItemIds: slowSet,
      }),
      older,
      isAdhoc,
    });
  };

  for (const f of D.fbs || []) inspect(f?.session_id, f?.client_id, f, sessMap.get(f?.session_id), Boolean(sessMap.get(f?.session_id)?.adhoc));
  for (const s of D.unreviewedAdhoc || []) {
    const afb = D.adhocFbMap instanceof Map ? D.adhocFbMap.get(s.id) : D.adhocFbMap?.[s.id];
    inspect(s?.id, s?.client_id, afb || null, s, true);
  }

  const urgentSessions = problemRecords.filter((r) => !r.older);
  const olderSessions = problemRecords.filter((r) => r.older);

  const urgentClientGroups = groupSessionsByClient(urgentSessions, nameFn);
  const olderClientGroups = groupSessionsByClient(olderSessions, nameFn);

  const urgentTopCount = (D.aiFlagged?.length || 0) + (D.alerts?.length || 0) + (D.pendingAssessments?.length || 0) + (D.monthlyReportDue ? 1 : 0) + (D.backupDue ? 1 : 0);
  const msgCount = Object.keys(D.unread || {}).length + (D.other?.length || 0);
  const checkinCount = (D.cks || []).length;
  const sessionTotalCount = problemRecords.length;
  const nonDupProblemCount = problemRecords.filter((r) => !r.unreadOnly).length;

  // Badge tab Hộp việc chỉ đếm: cần xử lý + tin + check-in + buổi có vấn đề (KHÔNG đếm buổi bình thường)
  const badgeCount = urgentTopCount + msgCount + checkinCount + nonDupProblemCount;

  return {
    sessionRecords: problemRecords,
    autoReviewSessionIds,
    urgentSessions,
    normalSessions: [],
    olderSessions,
    urgentClientGroups,
    normalClientGroups: [],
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
