// DINO-010 — Hộp việc (Coach): cảnh báo → tin chưa đọc → buổi vừa xong chưa xem
import { render, $, esc, toast, busy, icon } from '../../ui.js';
import { prePainAreas } from '../../lib/painSafety.js';
import { isDesktop } from '../../lib/desktop.js';
import { sb, viError } from '../../supabaseClient.js';
import { coachTabs } from './home.js';
import { DAY_VI, addDays, mondayOf, todayISO } from '../../lib/plan.js';
import { missedLastWeek, weeklyKm } from '../../lib/sessionLog.js';
import { runningLoadAlert } from '../../lib/formulas.js';
import { openAlerts, addAlerts, resolveAlert, unreadBySession } from '../../lib/logStore.js';
import { unrepliedCheckins } from '../../lib/checkinStore.js';
import { isSundayBackupDue, exportCoachBackupJson, triggerBackupDownload, markBackupDone, getLastBackupAt, formatBackupStatus } from '../../lib/backup.js';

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
  const phaseIds = [...new Set(ss.map((s) => s.phase_id))];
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

/** DINO-055: gom dữ liệu Hộp việc (dùng chung cho điện thoại và bàn làm việc máy tính) */
export async function collectInbox(profile) {
  const db = await sb();
  const clients = must(await db.from('profiles').select('id, full_name').eq('role', 'client'));
  await computeAlerts(clients).catch((e) => console.warn('computeAlerts', e));
  const [cks, unreadCk, unreadPh] = await Promise.all([unrepliedCheckins().then((x) => x.filter((c) => c.client_id !== profile.id)).catch(() => []), unreadBySession(profile.id, null, 'checkin').catch(() => ({})), unreadBySession(profile.id, null, 'phase').catch(() => ({}))]);
  const sevenDaysAgo = addDays(todayISO(), -7);
  const [alerts, unread, fbsRaw, adhocRaw, aiFlaggedRaw] = await Promise.all([
    openAlerts(),
    unreadBySession(profile.id),
    db.from('session_feedback').select('session_id, client_id, session_rpe, pain, readiness, completed, coach_reviewed, created_at').eq('coach_reviewed', false).order('created_at', { ascending: false }).then(must),
    db.from('sessions').select('id, client_id, title, day_no, scheduled_on, created_at, mode, session_type').eq('adhoc', true).then(must).catch(() => []),
    db.from('ai_messages').select('id, client_id, role, content, flag, created_at').not('flag', 'is', null).gte('created_at', `${sevenDaysAgo}T00:00:00Z`).order('created_at', { ascending: false }).limit(20).then((r) => (r.error ? [] : (r.data || []))).catch(() => []),
  ]);
  const aiFlagged = (aiFlaggedRaw || []).filter((m) => m.client_id !== profile.id && m.flag);
  const backupDue = isSundayBackupDue();
  const adhocCandidates = adhocRaw.filter((s) => s.client_id !== profile.id && ((s.created_at && s.created_at.slice(0, 10) >= sevenDaysAgo) || (s.scheduled_on && s.scheduled_on >= sevenDaysAgo)));
  const adhocIds = adhocCandidates.map((s) => s.id);
  const adhocFbs = adhocIds.length ? must(await db.from('session_feedback').select('session_id, coach_reviewed, completed, session_rpe').in('session_id', adhocIds)) : [];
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

  const fbs = fbsRaw.filter((f) => !unreviewedAdhoc.some((a) => a.id === f.session_id) && (f.completed || (f.readiness?.level === 'red' && (f.readiness.at || f.created_at || '').slice(0, 10) >= sevenDaysAgo)));
  const sids = [...new Set([...Object.keys(unread), ...fbs.map((f) => f.session_id), ...alerts.map((a) => a.ref_id).filter(Boolean), ...unreviewedAdhoc.map((s) => s.id)])];
  const sess = sids.length ? must(await db.from('sessions').select('id, title, day_no, scheduled_on').in('id', sids)) : [];
  const S = new Map(sess.map((s) => [s.id, s])), name = (id) => clients.find((c) => c.id === id)?.full_name || 'Khách';
  for (const s of unreviewedAdhoc) if (!S.has(s.id)) S.set(s.id, s);
  const sLabel = (id) => { const s = S.get(id); return s ? `${esc(s.title || 'Buổi tập')} · ${DAY_VI[s.day_no - 1]} ${dm(s.scheduled_on)}` : 'Buổi tập'; };
  const other = [...Object.entries(unreadCk).map(([id, ms]) => ({ href: `#/coach/checkin/${id}`, label: 'Check-in tuần', ms })), ...Object.entries(unreadPh).map(([id, ms]) => ({ href: `#/phase/${id}`, label: 'Báo cáo giai đoạn', ms }))];
  const total = alerts.length + Object.keys(unread).length + fbs.length + cks.length + other.length + unreviewedAdhoc.length + aiFlagged.length + (backupDue ? 1 : 0);

  return { db, clients, cks, unreadCk, unreadPh, alerts, unread, fbs, unreviewedAdhoc, adhocFbMap, aiFlagged, backupDue, painSwapSessions, S, name, sLabel, other, total, sevenDaysAgo };
}

export async function coachInboxView({ profile }) {
  coachTabs();
  const D = await collectInbox(profile);
  if (isDesktop()) {
    try { const { deskInboxView } = await import('./deskInbox.js'); return await deskInboxView({ profile, D }); } catch (e) { console.warn('deskInbox', e); }
  }
  const { db, clients, cks, unreadCk, unreadPh, alerts, unread, fbs, unreviewedAdhoc, adhocFbMap, aiFlagged, backupDue, painSwapSessions, S, name, sLabel, other, total, sevenDaysAgo } = D;
  render(`
    <h1>Hộp việc</h1>
    ${!total ? '<div class="card"><p><strong>Không có việc tồn.</strong></p><p class="small muted">Khi khách ghi buổi, nhắn tin hoặc có cảnh báo, việc sẽ hiện ở đây.</p></div>' : ''}
    ${backupDue ? `<div class="card card--flag" id="coachBackupReminderCard">
      <div class="row row--between" style="gap:10px;align-items:center;flex-wrap:wrap">
        <div style="flex:1;min-width:200px">
          <strong>Nhắc sao lưu dữ liệu Chủ nhật</strong>
          <div class="small muted">Đã hơn 7 ngày chưa tải bản sao lưu (lần gần nhất: ${esc(formatBackupStatus(getLastBackupAt()))}).</div>
        </div>
        <button type="button" class="btn btn--primary small" id="btnInboxBackupNow">${icon('download', 14)} Sao lưu ngay</button>
      </div>
    </div>` : ''}
    ${aiFlagged.length ? `<h2>Cảnh báo AI (${aiFlagged.length})</h2><div class="card card--flag" id="aiFlagAlertsCard"><ul class="list">${aiFlagged.map((m) => `<li>
      <a href="#/coach/client/${esc(m.client_id)}?tab=profile" style="flex:1;color:var(--text);text-decoration:none">
        <span class="badge badge--hot" style="display:inline-flex;align-items:center;gap:3px">${icon('alert', 12)} ${m.flag === 'jailbreak' ? 'Thử bẻ khóa AI' : 'Nội dung AI không an toàn'}</span>
        <strong>${esc(name(m.client_id))}</strong>
        <div class="small muted">${esc(String(m.content || '').slice(0, 100))}</div>
      </a></li>`).join('')}</ul></div>` : ''}
    ${unreviewedAdhoc.length ? `<h2>Buổi tự tập ngoài lịch (${unreviewedAdhoc.length})</h2><div class="card"><ul class="list">${unreviewedAdhoc.map((s) => {
      const afb = adhocFbMap.get(s.id);
      return `<li>
        <a href="#/coach/review/${s.id}" style="flex:1;color:var(--text);text-decoration:none">
          <strong>${esc(name(s.client_id))}</strong> · ${sLabel(s.id)}
          <div class="small muted">${afb?.completed ? `Đã hoàn thành · RPE ${afb.session_rpe ?? '—'}` : 'Chưa bấm hoàn thành'} · <span class="badge">Ngoài lịch</span>${painSwapSessions.has(s.id) ? ' · <span class="badge badge--flag" style="font-size:10px">Đổi bài vì đau</span>' : ''}</div>
        </a>
      </li>`;
    }).join('')}</ul></div>` : ''}
    ${alerts.length ? `<h2>Cảnh báo (${alerts.length})</h2><div class="card card--flag"><ul class="list">${alerts.map((a) => `<li>
        <div style="flex:1"><span class="badge badge--hot" style="display:inline-flex;align-items:center;gap:3px">${icon('alert', 12)} ${KIND_VI[a.kind] || a.kind}</span> <strong>${esc(name(a.client_id))}</strong>
          <div class="small">${esc(a.message)}</div>
          ${a.ref_id ? `<a class="small" href="#/coach/review/${a.ref_id}">${sLabel(a.ref_id)} →</a>` : `<a class="small" href="#/coach/client/${a.client_id}/plan">Mở giáo án →</a>`}</div>
        <button class="btn btn--ghost small" data-resolve="${a.id}">Đã xử lý</button></li>`).join('')}</ul></div>` : ''}
    ${Object.keys(unread).length ? `<h2>Tin chưa đọc (${Object.values(unread).reduce((n, a) => n + a.length, 0)})</h2><div class="card"><ul class="list">${Object.entries(unread).map(([sid, ms]) => `<li>
        <a href="#/coach/review/${sid}" style="flex:1;color:var(--text);text-decoration:none"><strong>${esc(name(ms[0].client_id))}</strong> · ${sLabel(sid)}
          <div class="small muted">${esc(ms[ms.length - 1].body.slice(0, 90))}</div></a><span class="badge">${ms.length}</span></li>`).join('')}</ul></div>` : ''}
    ${other.length ? `<h2>Tin khác chưa đọc (${other.reduce((n, o) => n + o.ms.length, 0)})</h2><div class="card"><ul class="list">${other.map((o) => `<li>
        <a href="${o.href}" style="flex:1;color:var(--text);text-decoration:none"><strong>${esc(name(o.ms[0].client_id))}</strong> · ${o.label}
          <div class="small muted">${esc(o.ms[o.ms.length - 1].body.slice(0, 90))}</div></a><span class="badge">${o.ms.length}</span></li>`).join('')}</ul></div>` : ''}
    ${cks.length ? `<h2>Check-in chờ trả lời (${cks.length})</h2><div class="card"><ul class="list">${cks.map((c) => `<li>
        <a href="#/coach/checkin/${c.id}" style="flex:1;color:var(--text);text-decoration:none"><strong>${esc(name(c.client_id))}</strong> · tuần ${dm(c.week_start)}
          <div class="small muted">${c.avg_weight_kg != null ? String(Number(c.avg_weight_kg)).replace('.', ',') + ' kg · ' : ''}buổi ${c.sessions_pct ?? '—'}% · ăn ${c.eat_pct ?? '—'}%</div></a></li>`).join('')}</ul></div>` : ''}
    ${fbs.length ? `<h2>Buổi vừa xong chưa xem (${fbs.length})</h2><div class="card"><ul class="list">${fbs.map((f) => `<li>
        <a href="#/coach/review/${f.session_id}" style="flex:1;color:var(--text);text-decoration:none"><strong>${esc(name(f.client_id))}</strong> · ${sLabel(f.session_id)}
          <div class="small muted">${f.readiness?.level === 'red' ? '<span class="badge badge--hot" style="margin-right:6px">Readiness thấp</span> ' : ''}${f.completed ? `RPE ${f.session_rpe ?? '—'}` : 'Chưa hoàn thành'}${f.pain?.length ? ' · <span style="color:var(--danger)">có đau</span>' : ''}${prePainAreas(f).length && f.completed ? ' · <span class="badge badge--hot" style="font-size:10px">Tập khi đang đau</span>' : ''}${painSwapSessions.has(f.session_id) ? ' · <span class="badge badge--flag" style="font-size:10px">Đổi bài vì đau</span>' : ''}</div></a></li>`).join('')}</ul></div>` : ''}`);

  document.querySelectorAll('[data-resolve]').forEach((b) => (b.onclick = async () => {
    await busy(b, async () => { try { await resolveAlert(b.dataset.resolve); toast('Đã đóng cảnh báo.'); coachInboxView({ profile }); } catch (err) { toast(viError(err), 'error'); } });
  }));
  if (backupDue && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    const todayVn = todayISO();
    try {
      if (localStorage.getItem('dcoach_backup_notified_on') !== todayVn) {
        localStorage.setItem('dcoach_backup_notified_on', todayVn);
        if (navigator.serviceWorker?.getRegistration) {
          navigator.serviceWorker.getRegistration('/coach/').then((reg) => {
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
