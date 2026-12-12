// DINO-060 — Trang chi tiết cảnh báo (#/coach/alert/:id): số liệu gây cảnh báo + Đã xử lý / Nhắn khách / Sửa giáo án
import { render, $, esc, toast, busy, icon, fmtDate } from '../../ui.js';
import { sb, viError } from '../../supabaseClient.js';
import { DAY_VI, addDays, mondayOf, todayISO } from '../../lib/plan.js';
import { weeklyKm } from '../../lib/sessionLog.js';
import { runningLoadAlert } from '../../lib/formulas.js';
import { exName, loadExercises } from '../../lib/exercises.js';
import { resolveAlert, loadLogs, loadFeedback } from '../../lib/logStore.js';
import { loadSession } from '../../lib/planStore.js';
import { openChatSheet } from '../shared/chat.js';
import { coachTabs } from './home.js';

const KIND_VI = { pain: 'Đau', high_rpe: 'RPE cao', missed: 'Bỏ buổi', run_load: 'Km tăng nhanh' };
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—');
const must = ({ data, error }) => { if (error) throw error; return data; };

/** Tính chi tiết các tuần km chạy dùng cho chi tiết cảnh báo run_load (thuần, test được). */
export function buildRunLoadBreakdown(logs = [], refMonday = null, today = todayISO()) {
  const baseMon = refMonday && /^\d{4}-\d{2}-\d{2}$/.test(refMonday) ? refMonday : mondayOf(today);
  const mondays = [-28, -21, -14, -7, 0].map((d) => addDays(baseMon, d));
  const pts = (logs || [])
    .filter((l) => l && l.done !== false && l.distance_m != null && l.logged_at)
    .map((l) => ({ distance_m: l.distance_m, day: String(l.logged_at).slice(0, 10) }));
  const km = weeklyKm(pts, mondays);
  const alert = runningLoadAlert(km);
  const prev4Avg = km.slice(0, 4).reduce((a, b) => a + b, 0) / 4;
  const maxKm = Math.max(1, ...km);
  const rows = mondays.map((m, i) => ({
    monday: m,
    label: i === 4 ? `Tuần ${dm(m)}` : dm(m),
    km: Math.round(km[i] * 10) / 10,
    isCurrent: i === 4,
    pctWidth: Math.round((km[i] / maxKm) * 100),
  }));
  const pctIncrease = prev4Avg > 0 ? Math.round(((km[4] - prev4Avg) / prev4Avg) * 100) : null;
  return { rows, prev4Avg: Math.round(prev4Avg * 10) / 10, currentKm: Math.round(km[4] * 10) / 10, pctIncrease, alert };
}

export async function coachAlertView({ params, profile }) {
  coachTabs();
  const db = await sb();
  const { data: al, error } = await db.from('alerts').select('*').eq('id', params.id).maybeSingle();
  if (error) throw error;
  if (!al) {
    render(`<div class="card"><h2>Không tìm thấy cảnh báo</h2><p class="small muted">Cảnh báo có thể đã bị xóa hoặc không còn tồn tại.</p><a class="btn btn--ghost small" href="#/coach/inbox">← Quay lại Hộp việc</a></div>`);
    return;
  }

  const [{ data: client }, exList] = await Promise.all([
    db.from('profiles').select('id, full_name').eq('id', al.client_id).maybeSingle(),
    loadExercises().catch(() => []),
  ]);
  const exById = new Map(exList.map((e) => [e.id, e]));
  const clientName = client?.full_name || 'Khách';
  const today = todayISO();

  let evidenceHtml = '';
  if (al.kind === 'run_load') {
    const baseMon = /^\d{4}-\d{2}-\d{2}$/.test(al.ref_key || '') ? al.ref_key : mondayOf(today);
    const fromDay = addDays(baseMon, -28);
    const logs = await db.from('set_logs').select('client_id, distance_m, logged_at, done').eq('client_id', al.client_id).gte('logged_at', fromDay).not('distance_m', 'is', null).then(must).catch(() => []);
    const br = buildRunLoadBreakdown(logs, baseMon, today);
    evidenceHtml = `
      <div class="card stack">
        <div class="row row--between">
          <strong>Tổng km chạy 5 tuần gần nhất</strong>
          ${br.pctIncrease != null ? `<span class="badge badge--hot">${br.pctIncrease > 0 ? '+' : ''}${br.pctIncrease}% vs TB 4 tuần</span>` : ''}
        </div>
        <div class="small muted">TB 4 tuần trước: <strong>${String(br.prev4Avg).replace('.', ',')} km</strong> · Tuần này: <strong>${String(br.currentKm).replace('.', ',')} km</strong></div>
        <div class="alert-bars">
          ${br.rows.map((r) => `
            <div class="alert-bar-col">
              <span class="small num">${String(r.km).replace('.', ',')}</span>
              <div class="alert-bar-track"><div class="alert-bar-fill${r.isCurrent ? ' is-cur' : ''}" style="height:${Math.max(8, r.pctWidth)}%"></div></div>
              <span class="small muted">${esc(r.label)}</span>
            </div>
          `).join('')}
        </div>
        <table class="small" style="width:100%;border-collapse:collapse">
          <tbody>
            ${br.rows.map((r) => `<tr style="border-top:1px solid var(--line)">
              <td style="padding:6px 4px">${r.isCurrent ? '<strong>Tuần cảnh báo (' + esc(dm(r.monday)) + ')</strong>' : 'Tuần ' + esc(dm(r.monday))}</td>
              <td style="padding:6px 4px;text-align:right"><strong>${String(r.km).replace('.', ',')} km</strong></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  } else if (al.kind === 'missed') {
    const lastMon = /^\d{4}-\d{2}-\d{2}$/.test(al.ref_key || '') ? al.ref_key : addDays(mondayOf(today), -7);
    const endMon = addDays(lastMon, 6);
    const ss = await db.from('sessions').select('id, title, day_no, scheduled_on, phase_id, adhoc').eq('client_id', al.client_id).gte('scheduled_on', lastMon).lte('scheduled_on', endMon).order('scheduled_on').then(must).catch(() => []);
    const sids = ss.map((s) => s.id);
    const [fbs, phs] = await Promise.all([
      sids.length ? db.from('session_feedback').select('session_id, completed').in('session_id', sids).then(must).catch(() => []) : [],
      ss.length ? db.from('phases').select('id, status').in('id', [...new Set(ss.map((s) => s.phase_id).filter(Boolean))]).then(must).catch(() => []) : [],
    ]);
    const pubSet = new Set(phs.filter((p) => p.status !== 'draft').map((p) => p.id));
    const doneSet = new Set(fbs.filter((f) => f.completed).map((f) => f.session_id));
    const list = ss.filter((s) => !s.adhoc && (!s.phase_id || pubSet.has(s.phase_id)));
    evidenceHtml = `
      <div class="card stack">
        <strong>Các buổi tuần ${esc(dm(lastMon))}–${esc(dm(endMon))}</strong>
        ${list.length ? `<ul class="list small">
          ${list.map((s) => {
            const ok = doneSet.has(s.id);
            return `<li>
              <a href="#/coach/review/${s.id}" style="flex:1;color:var(--text);text-decoration:none">${esc(DAY_VI[(s.day_no || 1) - 1] || '')} ${dm(s.scheduled_on)} · <strong>${esc(s.title || 'Buổi tập')}</strong></a>
              <span class="badge ${ok ? 'badge--ok' : 'badge--hot'}">${ok ? 'Đã tập' : 'Đã bỏ'}</span>
            </li>`;
          }).join('')}
        </ul>` : '<p class="small muted">Không tìm thấy buổi theo lịch trong kỳ này.</p>'}
      </div>`;
  } else {
    let sesHtml = '';
    if (al.ref_id) {
      try {
        const [{ session: s }, fb] = await Promise.all([loadSession(al.ref_id), loadFeedback(al.ref_id)]);
        const itemIds = (s?.blocks || []).flatMap((b) => b.items.map((i) => i.id));
        const logs = itemIds.length ? await loadLogs(itemIds) : {};
        const exNames = (s?.blocks || []).flatMap((b) => b.items.map((it) => {
          const ex = exById.get(it.exercise_id);
          const ls = (logs[it.id] || []).filter((l) => l.done !== false);
          const maxRpe = ls.reduce((m, l) => Math.max(m, Number(l.rpe) || 0), 0);
          return `${ex ? exName(ex) : 'Bài tập'}${maxRpe ? ` (RPE ${maxRpe})` : ''}`;
        }));
        sesHtml = `
          <div class="card stack">
            <div class="row row--between">
              <strong>Buổi liên quan: ${esc(s?.title || 'Buổi tập')}</strong>
              <span class="small muted">${dm(s?.scheduled_on)}</span>
            </div>
            ${fb?.session_rpe != null ? `<div class="small">RPE cả buổi: <strong>${String(fb.session_rpe).replace('.', ',')}</strong></div>` : ''}
            ${fb?.pain?.length ? `<div class="small" style="color:var(--danger)">Đau sau buổi: ${esc(fb.pain.map((p) => `${p.area} ${p.level}/5`).join(', '))}</div>` : ''}
            ${exNames.length ? `<div class="small muted">Bài trong buổi: ${exNames.map(esc).join(' · ')}</div>` : ''}
            <div><a class="btn btn--ghost small" href="#/coach/review/${esc(al.ref_id)}">Mở phiếu buổi tập →</a></div>
          </div>`;
      } catch { /* session might have been removed */ }
    }
    evidenceHtml = sesHtml || '<div class="card"><p class="small muted">Cảnh báo gắn với lịch sử tập gần đây của khách.</p></div>';
  }

  render(`
    <div id="coachAlertDetail">
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">
        <a class="btn btn--ghost small" href="#/coach/inbox">← Hộp việc</a>
        <a class="btn btn--ghost small" href="#/coach/client/${esc(al.client_id)}">Hồ sơ · ${esc(clientName)}</a>
      </div>
      <div class="card card--flag stack">
        <div class="row row--between" style="gap:8px;flex-wrap:wrap">
          <span class="badge badge--hot" style="display:inline-flex;align-items:center;gap:4px">${icon('alert', 13)} ${esc(KIND_VI[al.kind] || al.kind)}</span>
          <span class="small muted">${al.created_at ? fmtDate(String(al.created_at).slice(0, 10)) : ''}${al.resolved_at ? ' · Đã xử lý' : ''}</span>
        </div>
        <h1 style="margin:0;font-size:20px"><a href="#/coach/client/${esc(al.client_id)}" style="color:var(--text);text-decoration:none">${esc(clientName)}</a></h1>
        <p style="margin:0">${esc(al.message || 'Cảnh báo cần kiểm tra')}</p>
        <div class="row" style="gap:8px;flex-wrap:wrap;margin-top:4px">
          ${al.resolved_at
            ? '<span class="badge badge--ok">Đã xử lý</span>'
            : `<button type="button" class="btn btn--primary" id="btnAlertResolve">Đã xử lý</button>`}
          <button type="button" class="btn" id="btnAlertChat">Nhắn khách</button>
          <a class="btn btn--ghost" id="btnAlertPlan" href="#/coach/client/${esc(al.client_id)}/plan">Sửa giáo án</a>
        </div>
      </div>
      ${evidenceHtml}
    </div>
  `);

  $('#btnAlertResolve')?.addEventListener('click', async (ev) => {
    await busy(ev.currentTarget, async () => {
      try {
        await resolveAlert(al.id);
        toast('Đã xử lý cảnh báo.');
        if (!document.body.classList.contains('dk-inbox')) location.hash = '#/coach/inbox';
      } catch (err) { toast(viError(err), 'error'); }
    });
  });

  $('#btnAlertChat')?.addEventListener('click', () => {
    openChatSheet({ clientId: al.client_id, clientName, me: profile.id, prefillTemplateKey: al.kind || '' });
  });
}
