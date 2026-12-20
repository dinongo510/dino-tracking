// DINO-010 / DINO-059 — Hộp việc (Coach): cần xử lý → tin chưa đọc → check-in → buổi gom theo khách + bộ lọc
import { render, $, esc, toast, busy, icon, confirmModal } from '../../ui.js';
import { isDesktop } from '../../lib/desktop.js';
import { sb, viError } from '../../supabaseClient.js';
import { coachTabs } from './home.js';
import { DAY_VI, addDays, mondayOf, todayISO } from '../../lib/plan.js';
import { missedLastWeek, weeklyKm } from '../../lib/sessionLog.js';
import { runningLoadAlert } from '../../lib/formulas.js';
import { openAlerts, addAlerts, resolveAlert, unreadBySession, markSessionsReviewed } from '../../lib/logStore.js';
import { unrepliedCheckins } from '../../lib/checkinStore.js';
import { isSundayBackupDue, exportCoachBackupJson, triggerBackupDownload, markBackupDone, getLastBackupAt, formatBackupStatus } from '../../lib/backup.js';
import { classifyInboxData, readInboxFilter, saveInboxFilter, formatFlagChips, computeSlowItemIds } from '../../lib/inboxModel.js';
import { checkMonthlyReminderForCoach } from '../../lib/monthlyReportStore.js';

const dm = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');
const must = ({ data, error }) => { if (error) throw error; return data; };
const KIND_VI = { pain: 'Đau', high_rpe: 'RPE cao', missed: 'Bỏ buổi', run_load: 'Km tăng nhanh' };

/** Tính cảnh báo "bỏ buổi tuần trước" + "km chạy tăng > 110%" cho mọi khách, ghi vào bảng alerts (không trùng) */
export async function computeAlerts(clients) {
  const db = await sb(), thisMon = mondayOf(todayISO()), lastMon = addDays(thisMon, -7);
  const mondays = [-28, -21, -14, -7, 0].map((d) => addDays(thisMon, d));
  const ids = clients.map((c) => c.id);
  if (!ids.length) return;
  const [ss, logs] = await Promise.all([
    db.from('sessions').select('id, client_id, phase_id, scheduled_on').in('client_id', ids).gte('scheduled_on', lastMon).lte('scheduled_on', addDays(lastMon, 6)).then(must),
    db.from('set_logs').select('client_id, distance_m, logged_at, done').in('client_id', ids).gte('logged_at', mondays[0]).not('distance_m', 'is', null).then(must),
  ]);
  const phaseIds = [...new Set(ss.map((s) => s.phase_id).filter(Boolean))];
  const [phases, fbs] = await Promise.all([
    phaseIds.length ? db.from('phases').select('id, status').in('id', phaseIds).then(must) : [],
    ss.length ? db.from('session_feedback').select('session_id, completed').in('session_id', ss.map((s) => s.id)).then(must) : [],
  ]);
  const pub = new Set(phases.filter((p) => p.status !== 'draft').map((p) => p.id));
  const done = new Set(fbs.filter((f) => f.completed).map((f) => f.session_id));
  const rows = [];
  for (const c of clients) {
    const m = missedLastWeek(ss.filter((s) => s.client_id === c.id && pub.has(s.phase_id)), done);
    if (m) rows.push({ client_id: c.id, kind: 'missed', ref_key: lastMon, message: m.message });
    const km = weeklyKm(logs.filter((l) => l.client_id === c.id && l.done !== false).map((l) => ({ distance_m: l.distance_m, day: l.logged_at.slice(0, 10) })), mondays);
    const r = runningLoadAlert(km);
    if (r) rows.push({ client_id: c.id, kind: 'run_load', ref_key: thisMon, message: r.message });
  }
  await addAlerts(rows);
}

/** DINO-055 / DINO-059: gom dữ liệu Hộp việc (loại trừ coach tự tập khỏi số liệu khách) */
export async function collectInbox(profile) {
  const db = await sb();
  const clientsRaw = must(await db.from('profiles').select('id, full_name').eq('role', 'client'));
  const clients = clientsRaw.filter((c) => c.id !== profile.id);
  const clientSet = new Set(clients.map((c) => c.id));
  await computeAlerts(clients).catch((e) => console.warn('computeAlerts', e));

  const filterByClient = (obj) => Object.fromEntries(
    Object.entries(obj || {}).filter(([, ms]) => ms?.[0]?.client_id !== profile.id && (!clientSet.size || clientSet.has(ms?.[0]?.client_id))),
  );

  const [cks, unreadCkRaw, unreadPhRaw] = await Promise.all([
    unrepliedCheckins().then((x) => x.filter((c) => c.client_id !== profile.id)).catch(() => []),
    unreadBySession(profile.id, null, 'checkin').catch(() => ({})),
    unreadBySession(profile.id, null, 'phase').catch(() => ({})),
  ]);
  const unreadCk = filterByClient(unreadCkRaw);
  const unreadPh = filterByClient(unreadPhRaw);
  const sevenDaysAgo = addDays(todayISO(), -7);

  const [alertsRaw, unreadRaw, fbsRaw, adhocRaw, aiFlaggedRaw, pendingAssessRaw] = await Promise.all([
    openAlerts(),
    unreadBySession(profile.id),
    db.from('session_feedback').select('session_id, client_id, session_rpe, pain, readiness, note, completed, coach_reviewed, created_at').eq('coach_reviewed', false).order('created_at', { ascending: false }).then(must),
    db.from('sessions').select('id, client_id, title, day_no, scheduled_on, created_at, mode, session_type, adhoc').eq('adhoc', true).then(must).catch(() => []),
    db.from('ai_messages').select('id, client_id, role, content, flag, created_at').not('flag', 'is', null).gte('created_at', `${sevenDaysAgo}T00:00:00Z`).order('created_at', { ascending: false }).limit(20).then((r) => (r.error ? [] : (r.data || []))).catch(() => []),
    db.from('posture_submissions').select('id, client_id, status, coach_confirmed, created_at').eq('status', 'submitted').eq('coach_confirmed', false).order('created_at', { ascending: false }).then((r) => (r.error ? [] : (r.data || []))).catch(() => []),
  ]);

  const alerts = (alertsRaw || []).filter((a) => a.client_id !== profile.id);
  const unread = filterByClient(unreadRaw);
  const aiFlagged = (aiFlaggedRaw || []).filter((m) => m.client_id !== profile.id && m.flag);
  const pendingAssessments = (pendingAssessRaw || []).filter((r) => r.client_id && r.client_id !== profile.id);
  const monthlyReportDue = await checkMonthlyReminderForCoach(profile.id, clients).catch(() => null);
  const backupDue = isSundayBackupDue();

  const adhocCandidates = (adhocRaw || []).filter((s) => s.client_id !== profile.id);
  const adhocIds = adhocCandidates.map((s) => s.id);
  const adhocFbs = adhocIds.length ? must(await db.from('session_feedback').select('session_id, coach_reviewed, completed, session_rpe, pain, readiness, note, created_at').in('session_id', adhocIds)) : [];
  const adhocFbMap = new Map(adhocFbs.map((f) => [f.session_id, f]));
  const unreviewedAdhoc = adhocCandidates.filter((s) => !adhocFbMap.get(s.id)?.coach_reviewed);

  // DINO-020: Đánh dấu các buổi có bài đổi vì đau
  const painSwapSessions = new Set();
  try {
    const swLogs = must(await db.from('set_logs').select('block_item_id, swap_reason').in('swap_reason', ['Đau/khó chịu', 'pain']));
    if (swLogs.length) {
      const bItems = must(await db.from('block_items').select('id, block_id').in('id', swLogs.map((l) => l.block_item_id)));
      const bBlocks = must(await db.from('session_blocks').select('id, session_id').in('id', bItems.map((b) => b.block_id)));
      for (const bb of bBlocks) painSwapSessions.add(bb.session_id);
    }
  } catch { /* */ }

  const fbs = (fbsRaw || []).filter((f) => f.client_id !== profile.id && !unreviewedAdhoc.some((a) => a.id === f.session_id) && (f.completed || (f.readiness?.level === 'red' && (f.readiness.at || f.created_at || '').slice(0, 10) >= sevenDaysAgo)));
  const sids = [...new Set([...Object.keys(unread), ...fbs.map((f) => f.session_id), ...alerts.map((a) => a.ref_id).filter(Boolean), ...unreviewedAdhoc.map((s) => s.id)])];
  const sess = sids.length ? must(await db.from('sessions').select('id, client_id, title, day_no, scheduled_on, adhoc').in('id', sids)) : [];
  const S = new Map(sess.map((s) => [s.id, s]));
  const name = (id) => clients.find((c) => c.id === id)?.full_name || 'Khách';
  for (const s of unreviewedAdhoc) if (!S.has(s.id)) S.set(s.id, s);

  // DINO-060: Nạp block_items, set_logs, tin nhắn & lịch sử gần đây để phân loại đúng buổi có vấn đề
  const targetSids = [...new Set([...fbs.map((f) => f.session_id), ...unreviewedAdhoc.map((s) => s.id)])];
  const sessionItemsMap = new Map();
  const sessionLogsMap = {};
  const msgSessionIds = new Set();
  let slowItemIds = new Set();
  if (targetSids.length) {
    try {
      const cidsTarget = [...new Set([...fbs.map((f) => f.client_id), ...unreviewedAdhoc.map((s) => s.client_id)].filter(Boolean))];
      const from60 = addDays(todayISO(), -60);
      const [blks, recentMsgs, trackedLifts, histSess, recentLogs] = await Promise.all([
        db.from('session_blocks').select('id, session_id').in('session_id', targetSids).then(must).catch(() => []),
        db.from('messages').select('context_id, author_id').eq('context_type', 'session').in('context_id', targetSids).then(must).catch(() => []),
        cidsTarget.length ? db.from('tracked_lifts').select('client_id, exercise_id').in('client_id', cidsTarget).then(must).catch(() => []) : [],
        cidsTarget.length ? db.from('sessions').select('id, client_id, scheduled_on').in('client_id', cidsTarget).gte('scheduled_on', from60).then(must).catch(() => []) : [],
        cidsTarget.length ? db.from('set_logs').select('client_id, block_item_id, exercise_id, reps, load_kg, rpe, done, swap_reason, logged_at').in('client_id', cidsTarget).gte('logged_at', from60).then(must).catch(() => []) : [],
      ]);
      for (const m of recentMsgs) if (m.author_id && m.author_id !== profile.id && m.context_id) msgSessionIds.add(m.context_id);
      const blkMap = new Map(blks.map((b) => [b.id, b.session_id]));
      const blkIds = blks.map((b) => b.id);
      const targetItems = blkIds.length ? await db.from('block_items').select('id, block_id, exercise_id, reps_min, progression_rule').in('block_id', blkIds).then(must).catch(() => []) : [];
      for (const it of targetItems) {
        const sid = blkMap.get(it.block_id);
        if (sid) { if (!sessionItemsMap.has(sid)) sessionItemsMap.set(sid, []); sessionItemsMap.get(sid).push(it); }
      }
      const histSids = [...new Set([...histSess.map((x) => x.id), ...targetSids])];
      const allBlks = histSids.length ? await db.from('session_blocks').select('id, session_id').in('session_id', histSids).then(must).catch(() => []) : [];
      const allBlkToSess = Object.fromEntries(allBlks.map((b) => [b.id, b.session_id]));
      const allBlkIds = allBlks.map((b) => b.id);
      const allItems = allBlkIds.length ? await db.from('block_items').select('id, block_id, exercise_id, progression_rule').in('block_id', allBlkIds).then(must).catch(() => []) : [];
      const sessById = Object.fromEntries([...histSess, ...sess].map((s) => [s.id, s]));
      for (const l of recentLogs) {
        if (l.block_item_id) (sessionLogsMap[l.block_item_id] ||= []).push(l);
      }
      slowItemIds = computeSlowItemIds({ targetItems, blockToSession: allBlkToSess, sessById, allItems, recentLogs, trackedLifts });
    } catch (e) { console.warn('inbox_analyze', e); }
  }

  const sLabel = (id) => { const s = S.get(id); return s ? `${esc(s.title || 'Buổi tập')} · ${DAY_VI[(s.day_no || 1) - 1] || ''} ${dm(s.scheduled_on)}` : 'Buổi tập'; };
  const other = [...Object.entries(unreadCk).map(([id, ms]) => ({ href: `#/coach/checkin/${id}`, label: 'Check-in tuần', ms })), ...Object.entries(unreadPh).map(([id, ms]) => ({ href: `#/phase/${id}`, label: 'Báo cáo giai đoạn', ms }))];

  const base = { db, clients, cks, unreadCk, unreadPh, alerts, unread, fbs, unreviewedAdhoc, adhocFbMap, aiFlagged, pendingAssessments, monthlyReportDue, backupDue, painSwapSessions, sessionItemsMap, sessionLogsMap, slowItemIds, msgSessionIds, S, name, sLabel, other, sevenDaysAgo };
  const classified = classifyInboxData(base);
  if (classified.autoReviewSessionIds?.length) {
    markSessionsReviewed(classified.autoReviewSessionIds).catch(() => {});
  }
  const total = classified.counts.all;
  const badgeCount = classified.badgeCount;

  return { ...base, classified, badgeCount, total };
}

function renderFlagsHtml(flags) {
  const { chips, overflow } = formatFlagChips(flags, 3);
  if (!chips.length) return '';
  return chips.map((fl) => `<span class="badge badge--hot" style="font-size:10px"${fl === 'Tập khi đang đau' ? ' title="Khách báo đau trước buổi nhưng vẫn tập xong"' : ''}>${esc(fl)}</span>`).join(' ')
    + (overflow > 0 ? ` <span class="badge" style="font-size:10px">+${overflow}</span>` : '');
}

function renderClientSessionGroupHtml(g, sLabel, { danger = false } = {}) {
  const idsAttr = esc(g.sessionIds.join(','));
  const badgeHtml = renderFlagsHtml(g.flags);
  return `<li style="display:block;padding:10px 0">
    <details class="inbox-client-grp"${danger ? ' open' : ''}>
      <summary class="row row--between" style="cursor:pointer;gap:8px;list-style:none">
        <div style="min-width:0;flex:1">
          <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
            <strong>${esc(g.clientName)}</strong>
            ${badgeHtml}
          </div>
          <div class="small muted">${esc(g.summaryText)}</div>
        </div>
        <button type="button" class="btn btn--ghost small" data-mark-batch="${idsAttr}" data-mark-label="${esc(`${g.clientName} (${g.count} buổi)`)}" onclick="event.stopPropagation()">Đã xem tất cả (${g.count})</button>
      </summary>
      <ul class="list small" style="margin-top:8px;padding-left:10px;border-left:2px solid var(--line)">
        ${g.sessions.map((s) => `<li>
          <a href="#/coach/review/${s.sessionId}" style="flex:1;color:var(--text);text-decoration:none;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
            <span>${sLabel(s.sessionId)}</span>
            ${s.isAdhoc ? '<span class="badge">Ngoài lịch</span>' : ''}
            ${s.rpe != null ? `<span class="muted">· RPE ${String(s.rpe).replace('.', ',')}</span>` : ''}
            ${renderFlagsHtml(s.flags)}
          </a>
          <span class="muted">→</span>
        </li>`).join('')}
      </ul>
    </details>
  </li>`;
}

export async function coachInboxView({ profile }) {
  const D = await collectInbox(profile);
  coachTabs(D.badgeCount);
  if (isDesktop()) {
    try { const { deskInboxView } = await import('./deskInbox.js'); return await deskInboxView({ profile, D }); } catch (e) { console.warn('deskInbox', e); }
  }
  const { cks, alerts, unread, aiFlagged, pendingAssessments = [], monthlyReportDue = null, backupDue, name, sLabel, other, total, classified } = D;
  const { urgentClientGroups, olderClientGroups, olderSessions, counts } = classified;
  let filter = readInboxFilter();

  const drawFilterHtml = () => {
    const pills = [
      ['all', `Tất cả (${counts.all})`],
      ['urgent', `Cần xử lý (${counts.urgent})`],
      ['msg', `Tin nhắn (${counts.msg})`],
      ['checkin', `Check-in (${counts.checkin})`],
      ['session', `Buổi tập (${counts.session})`],
    ];
    return `<div class="hscroll-wrap" style="margin-bottom:10px">
      <div class="chips client-status-chips" id="inboxFilters" role="tablist" aria-label="Lọc hộp việc">
        ${pills.map(([k, lbl]) => `<button type="button" class="chip${filter === k ? ' chip--on' : ''}" data-inbox-filter="${k}" aria-pressed="${filter === k}">${esc(lbl)}</button>`).join('')}
      </div>
    </div>`;
  };

  const showUrgent = filter === 'all' || filter === 'urgent';
  const showMsg = filter === 'all' || filter === 'msg';
  const showCheckin = filter === 'all' || filter === 'checkin';
  const showSession = filter === 'all' || filter === 'session';

  const olderAllIds = olderSessions.map((s) => s.sessionId);

  const visibleEmpty =
    (filter === 'all' && !total)
    || (filter === 'urgent' && !counts.urgent)
    || (filter === 'msg' && !counts.msg)
    || (filter === 'checkin' && !counts.checkin)
    || (filter === 'session' && !counts.session);

  render(`
    <div class="row row--between" style="margin-bottom:4px">
      <h1 style="margin:0">Hộp việc</h1>
      ${D.badgeCount ? `<span class="badge badge--hot">${D.badgeCount} cần chú ý</span>` : ''}
    </div>
    ${drawFilterHtml()}
    ${visibleEmpty ? '<div class="card"><p><strong>Không có việc trong mục này.</strong></p><p class="small muted">Khi khách ghi buổi, nhắn tin hoặc có cảnh báo, việc sẽ hiện ở đây.</p></div>' : ''}

    ${showUrgent && backupDue ? `<div class="card card--flag" id="coachBackupReminderCard">
      <div class="row row--between" style="gap:10px;align-items:center;flex-wrap:wrap">
        <div style="flex:1;min-width:200px">
          <strong>Nhắc sao lưu dữ liệu Chủ nhật</strong>
          <div class="small muted">Đã hơn 7 ngày chưa tải bản sao lưu (lần gần nhất: ${esc(formatBackupStatus(getLastBackupAt()))}).</div>
        </div>
        <button type="button" class="btn btn--primary small" id="btnInboxBackupNow">${icon('download', 14)} Sao lưu ngay</button>
      </div>
    </div>` : ''}

    ${showUrgent && monthlyReportDue ? `<div class="card card--flag" id="coachMonthlyReminderCard">
      <div class="row row--between" style="gap:10px;align-items:center;flex-wrap:wrap">
        <div style="flex:1;min-width:200px">
          <strong>${esc(monthlyReportDue.message)}</strong>
          <div class="small muted">Đầu tháng mới — tổng kết ${esc(monthlyReportDue.labelVi)} gửi cho khách.</div>
        </div>
        <a class="btn btn--primary small" href="#/coach/client/${esc(monthlyReportDue.missingClients[0].id)}/report?month=${esc(monthlyReportDue.monthKey)}">Soạn ngay</a>
      </div>
    </div>` : ''}

    ${showUrgent && pendingAssessments.length ? `<h2 id="inboxPostureHdr">Đánh giá tư thế chờ xem (${pendingAssessments.length})</h2><div class="card card--flag" id="inboxPostureCard"><ul class="list">${pendingAssessments.map((ps) => `<li>
      <a href="#/coach/client/${esc(ps.client_id)}?tab=assessment&amp;sub=${esc(ps.id)}" style="flex:1;color:var(--text);text-decoration:none">
        <strong>${esc(name(ps.client_id))}</strong> <span class="badge badge--hot">Chờ xác nhận</span>
        <div class="small muted">Gửi lúc ${esc(dm(ps.created_at?.slice(0, 10)))}</div>
      </a><span>→</span></li>`).join('')}</ul></div>` : ''}

    ${showUrgent && aiFlagged.length ? `<h2>Cảnh báo AI (${aiFlagged.length})</h2><div class="card card--flag" id="aiFlagAlertsCard"><ul class="list">${aiFlagged.map((m) => `<li>
      <a href="#/coach/client/${esc(m.client_id)}?tab=profile" style="flex:1;color:var(--text);text-decoration:none">
        <span class="badge badge--hot" style="display:inline-flex;align-items:center;gap:3px">${icon('alert', 12)} ${m.flag === 'jailbreak' ? 'Thử bẻ khóa AI' : 'Nội dung AI không an toàn'}</span>
        <strong>${esc(name(m.client_id))}</strong>
        <div class="small muted">${esc(String(m.content || '').slice(0, 100))}</div>
      </a></li>`).join('')}</ul></div>` : ''}

    ${showUrgent && alerts.length ? `<h2>Cần xử lý ngay (${alerts.length})</h2><div class="card card--flag"><ul class="list">${alerts.map((a) => `<li>
      <a href="#/coach/alert/${a.id}" style="flex:1;color:var(--text);text-decoration:none"><span class="badge badge--hot" style="display:inline-flex;align-items:center;gap:3px">${icon('alert', 12)} ${KIND_VI[a.kind] || a.kind}</span> <strong>${esc(name(a.client_id))}</strong>
        <div class="small">${esc(a.message)}</div>
        <span class="small muted">Xem chi tiết →</span></a>
      <button class="btn btn--ghost small" data-resolve="${a.id}">Đã xử lý</button></li>`).join('')}</ul></div>` : ''}

    ${showMsg && Object.keys(unread).length ? `<h2>Tin nhắn chưa đọc (${Object.values(unread).reduce((n, a) => n + a.length, 0)})</h2><div class="card"><ul class="list">${Object.entries(unread).map(([sid, ms]) => `<li>
      <a href="#/coach/review/${sid}" style="flex:1;color:var(--text);text-decoration:none"><strong>${esc(name(ms[0].client_id))}</strong> · ${sLabel(sid)}
        <div class="small muted">${esc(ms[ms.length - 1].body.slice(0, 90))}</div></a><span class="badge">${ms.length}</span></li>`).join('')}</ul></div>` : ''}

    ${showMsg && other.length ? `<h2>Tin khác chưa đọc (${other.reduce((n, o) => n + o.ms.length, 0)})</h2><div class="card"><ul class="list">${other.map((o) => `<li>
      <a href="${o.href}" style="flex:1;color:var(--text);text-decoration:none"><strong>${esc(name(o.ms[0].client_id))}</strong> · ${o.label}
        <div class="small muted">${esc(o.ms[o.ms.length - 1].body.slice(0, 90))}</div></a><span class="badge">${o.ms.length}</span></li>`).join('')}</ul></div>` : ''}

    ${showCheckin && cks.length ? `<h2>Check-in chờ trả lời (${cks.length})</h2><div class="card"><ul class="list">${cks.map((c) => `<li>
      <a href="#/coach/checkin/${c.id}" style="flex:1;color:var(--text);text-decoration:none"><strong>${esc(name(c.client_id))}</strong> · tuần ${dm(c.week_start)}
        <div class="small muted">${c.avg_weight_kg != null ? String(Number(c.avg_weight_kg)).replace('.', ',') + ' kg · ' : ''}buổi ${c.sessions_pct ?? '—'}% · ăn ${c.eat_pct ?? '—'}%</div></a></li>`).join('')}</ul></div>` : ''}

    ${showSession && urgentClientGroups.length ? `<h2>Buổi có vấn đề (${classified.urgentSessions.length})</h2>
      <div class="card card--flag"><ul class="list">${urgentClientGroups.map((g) => renderClientSessionGroupHtml(g, sLabel, { danger: true })).join('')}</ul></div>` : ''}

    ${showSession && olderSessions.length ? `<details class="card" id="inboxOlderGroup" style="margin-top:12px">
      <summary class="row row--between" style="cursor:pointer;gap:8px;list-style:none">
        <strong>Cũ hơn 7 ngày (${olderSessions.length})</strong>
        <button type="button" class="btn btn--ghost small" id="btnMarkAllOlder" data-mark-batch="${esc(olderAllIds.join(','))}" data-mark-label="${esc(`buổi cũ hơn 7 ngày (${olderSessions.length} buổi)`)}" onclick="event.stopPropagation()">Đã xem tất cả (${olderSessions.length})</button>
      </summary>
      <ul class="list" style="margin-top:8px">${olderClientGroups.map((g) => renderClientSessionGroupHtml(g, sLabel)).join('')}</ul>
    </details>` : ''}
  `);

  document.querySelectorAll('[data-inbox-filter]').forEach((b) => {
    b.onclick = () => {
      saveInboxFilter(b.dataset.inboxFilter);
      coachInboxView({ profile });
    };
  });

  document.querySelectorAll('[data-mark-batch]').forEach((b) => {
    b.onclick = async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const ids = (b.dataset.markBatch || '').split(',').filter(Boolean);
      if (!ids.length) return;
      const ok = await confirmModal({
        title: `Đánh dấu đã xem ${ids.length} buổi?`,
        body: `Xác nhận đánh dấu đã xem toàn bộ ${b.dataset.markLabel || `${ids.length} buổi`}.`,
        confirmText: `Đã xem tất cả (${ids.length})`,
        cancelText: 'Huỷ',
        danger: false,
      });
      if (!ok) return;
      await busy(b, async () => {
        try {
          await markSessionsReviewed(ids);
          toast(`Đã đánh dấu xem ${ids.length} buổi.`);
          coachInboxView({ profile });
        } catch (err) { toast(viError(err), 'error'); }
      });
    };
  });

  document.querySelectorAll('[data-resolve]').forEach((b) => (b.onclick = async () => {
    await busy(b, async () => { try { await resolveAlert(b.dataset.resolve); toast('Đã đóng cảnh báo.'); coachInboxView({ profile }); } catch (err) { toast(viError(err), 'error'); } });
  }));
  if (backupDue && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    const todayVn = todayISO();
    try {
      if (localStorage.getItem('dcoach_backup_notified_on') !== todayVn) {
        localStorage.setItem('dcoach_backup_notified_on', todayVn);
        if (navigator.serviceWorker?.getRegistration) {
          navigator.serviceWorker.getRegistration('/coach').then((reg) => {
            reg?.showNotification('DINOMET — Nhắc sao lưu Chủ nhật', {
              body: 'Đã hơn 7 ngày bạn chưa tải bản sao lưu dữ liệu. Mở Tài khoản → Sao lưu dữ liệu nhé.',
              tag: `backup-${todayVn}`,
              data: { url: '/coach/#/coach/inbox' },
            }).catch(() => {});
          }).catch(() => {});
        }
      }
    } catch { /* */ }
  }
  $('#btnInboxBackupNow')?.addEventListener('click', async (ev) => {
    await busy(ev.currentTarget, async () => {
      try {
        const payload = await exportCoachBackupJson({ coachId: profile.id });
        triggerBackupDownload(payload);
        markBackupDone(payload.exported_at);
        toast('Đã tải file sao lưu dữ liệu JSON.');
        coachInboxView({ profile });
      } catch (err) { toast(viError(err), 'error'); }
    });
  });
}
