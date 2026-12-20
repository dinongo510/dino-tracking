// DINO-072 — Màn hình Báo cáo tháng (Coach soạn & gửi | Khách xem, đổi tháng & Lưu PDF A4)
import { render, $, esc, fmtDate, icon, toast, busy } from '../../ui.js';
import { sb } from '../../supabaseClient.js';
import { coachTabs } from '../coach/home.js';
import { clientTabs } from '../client/home.js';
import { ringsSvg } from '../../lib/rings.js';
import { computeAlignedCropStyles } from '../../lib/poseCheck.js';
import { monthDateRange, previousMonthKeyFromNow } from '../../lib/monthlyReport.js';
import {
  generateMonthlyDraft,
  listMonthlyReports,
  saveMonthlyReport,
  signMonthlyPhotoUrls,
} from '../../lib/monthlyReportStore.js';

const ANGLE_VI = { front: 'Mặt trước', side: 'Nghiêng', back: 'Mặt sau' };
const fmtKg = (v) => (v == null ? '—' : `${String(v).replace('.', ',')} kg`);

function monthOptionsList() {
  const out = [];
  const d = new Date();
  for (let i = 0; i < 6; i++) {
    const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    const key = `${tmp.getUTCFullYear()}-${String(tmp.getUTCMonth() + 1).padStart(2, '0')}`;
    out.push(monthDateRange(key));
  }
  return out;
}

function renderReportBodyHtml({ clientName, report, summary, photoUrls = {} }) {
  const s = summary || {};
  const rings = Array.isArray(s.avgRings) ? s.avgRings : [];
  const days = Array.isArray(s.calendarDays) ? s.calendarDays : [];
  const pairs = s.photoPairs || {};
  const activeAngles = ['front', 'side', 'back'].filter((k) => pairs[k]?.a && pairs[k]?.b);

  const photosHtml = activeAngles.length ? `
    <div class="card mr-card">
      <strong class="mr-sec-title">Ảnh tiến độ (tự căn đầu ↔ cuối tháng)</strong>
      ${activeAngles.map((ang) => {
        const pair = pairs[ang];
        const ua = photoUrls[pair.a.storage_path] || '';
        const ub = photoUrls[pair.b.storage_path] || '';
        const al = computeAlignedCropStyles(pair.a.pose_landmarks, pair.b.pose_landmarks);
        const stA = al.canAlign ? al.styleA : 'width:100%;height:100%;object-fit:cover;display:block;';
        const stB = al.canAlign ? al.styleB : 'width:100%;height:100%;object-fit:cover;display:block;';
        return `
          <div class="small muted" style="margin:8px 0 4px">${esc(ANGLE_VI[ang] || ang)}: ${fmtDate(pair.a.taken_on)} ↔ ${fmtDate(pair.b.taken_on)}${al.canAlign ? ' · Đã căn' : ''}</div>
          <div class="mr-photo-pair">
            <div class="photo-cmp-side-col">
              <div class="mr-photo-box">${ua ? `<img src="${esc(ua)}" alt="Đầu tháng" style="${stA}">` : '<span class="small muted">Đầu tháng</span>'}</div>
              <div class="photo-cmp-side-date small muted">${esc(fmtDate(pair.a.taken_on))}</div>
            </div>
            <div class="photo-cmp-side-col">
              <div class="mr-photo-box">${ub ? `<img src="${esc(ub)}" alt="Cuối tháng" style="${stB}">` : '<span class="small muted">Cuối tháng</span>'}</div>
              <div class="photo-cmp-side-date small muted">${esc(fmtDate(pair.b.taken_on))}</div>
            </div>
          </div>`;
      }).join('')}
    </div>` : '';

  const prHtml = s.prs?.length ? `
    <div class="card mr-card">
      <strong class="mr-sec-title">Kỷ lục mới trong tháng (PR)</strong>
      <ul class="list small" style="margin-top:6px">
        ${s.prs.map((p) => `<li><span>${esc(p.name)}</span><strong class="num" style="color:var(--tint)">${esc(String(p.newKg).replace('.', ','))} kg (+${esc(String(p.deltaKg).replace('.', ','))})</strong></li>`).join('')}
      </ul>
    </div>` : '';

  const ciHtml = s.checkinHighlights?.length ? `
    <div class="card mr-card">
      <strong class="mr-sec-title">Điểm nổi bật check-in</strong>
      <ul class="list small" style="margin-top:6px">
        ${s.checkinHighlights.map((c) => `
          <li style="display:block">
            <div class="row row--between"><strong>Tuần ${fmtDate(c.week_start)}</strong><span class="muted">${c.avg_weight_kg != null ? fmtKg(c.avg_weight_kg) : ''}${c.sleep_hours != null ? ` · Ngủ ${c.sleep_hours}h` : ''}</span></div>
            ${c.client_note || c.hardest ? `<div class="muted">${esc(c.client_note || c.hardest)}</div>` : ''}
          </li>`).join('')}
      </ul>
    </div>` : '';

  return `
    <div class="mr-sheet" id="monthlyReportSheet">
      <div class="card mr-hero-card">
        <div class="row row--between" style="align-items:center;gap:12px">
          <div>
            <div class="small muted">Báo cáo tổng kết</div>
            <h2 style="margin:2px 0">${esc(s.labelVi || monthDateRange(report?.month_key).labelVi)}</h2>
            <div class="small muted">Học viên: <strong>${esc(clientName)}</strong></div>
          </div>
          ${rings.length ? ringsSvg(rings, 84) : ''}
        </div>
        ${rings.length ? `<div class="rings-card__legend" style="margin-top:10px">${rings.map((r) => `<span class="rings-leg-item"><i class="rings-leg-dot" style="background:var(--ring-${r.key === 'checkin' ? 'ci' : r.key}, var(--a1))"></i><span>${esc(r.label)}: <b>${esc(r.text)}</b></span></span>`).join('')}</div>` : ''}
      </div>

      <div class="mr-kpi-grid">
        <div class="card mr-kpi"><span class="small muted">Hoàn thành</span><strong class="num">${s.adherencePct != null ? `${s.adherencePct}%` : `${s.sessionsCompleted || 0} buổi`}</strong><span class="small muted">${s.sessionsCompleted || 0}${s.sessionsPlanned ? `/${s.sessionsPlanned}` : ''} buổi · ${s.totalSets || 0} hiệp</span></div>
        <div class="card mr-kpi"><span class="small muted">Khối lượng / Chạy</span><strong class="num">${Number(s.totalTonnageKg || 0).toLocaleString('vi-VN')} kg</strong><span class="small muted">${s.totalRunKm ? `${String(s.totalRunKm).replace('.', ',')} km chạy` : 'Tổng tạ tháng'}</span></div>
        <div class="card mr-kpi"><span class="small muted">Cân TB tuần đầu → cuối</span><strong class="num">${s.weightStartKg != null && s.weightEndKg != null ? `${String(s.weightStartKg).replace('.', ',')} → ${String(s.weightEndKg).replace('.', ',')} kg` : fmtKg(s.weightEndKg)}</strong><span class="small muted">${s.weightDeltaKg != null ? `${s.weightDeltaKg > 0 ? '+' : ''}${String(s.weightDeltaKg).replace('.', ',')} kg` : 'Cần thêm số cân'}</span></div>
        <div class="card mr-kpi"><span class="small muted">${esc(s.mainLift?.name || 'Bài chính e1RM')}</span><strong class="num">${s.mainLift ? `${String(s.mainLift.startKg).replace('.', ',')} → ${String(s.mainLift.endKg).replace('.', ',')} kg` : '—'}</strong><span class="small muted">${s.mainLift ? `Chênh ${s.mainLift.deltaKg > 0 ? '+' : ''}${String(s.mainLift.deltaKg).replace('.', ',')} kg` : 'Chưa đủ dữ liệu'}</span></div>
      </div>

      ${(s.waistStartCm != null || s.inbody) ? `
        <div class="card mr-card">
          <strong class="mr-sec-title">Số đo &amp; InBody</strong>
          <div class="small" style="margin-top:4px">
            ${s.waistStartCm != null ? `Vòng eo: ${s.waistStartCm} → ${s.waistEndCm ?? s.waistStartCm} cm` : ''}
            ${s.inbody ? ` · InBody (${fmtDate(s.inbody.scanned_on)}): Cơ ${s.inbody.smm_kg ?? '—'} kg · Mỡ ${s.inbody.pbf_pct ?? '—'}%` : ''}
          </div>
        </div>` : ''}

      ${days.length ? `
        <div class="card mr-card">
          <div class="row row--between" style="margin-bottom:6px"><strong class="mr-sec-title">Lịch hoạt động trong tháng</strong><span class="small muted">${days.filter((d) => d.level > 0).length}/${days.length} ngày tập</span></div>
          <div class="mr-cal-grid">${days.map((d) => `<span class="hm12-cell hm12-lvl-${d.level}" title="${esc(`${d.date}: ${d.sets} hiệp`)}">${d.day}</span>`).join('')}</div>
        </div>` : ''}

      ${prHtml}
      ${photosHtml}
      ${ciHtml}

      ${(report?.coach_note || report?.next_goals) ? `
        <div class="card mr-card" id="mrCoachRemarksCard">
          ${report.coach_note ? `<div style="margin-bottom:8px"><strong class="mr-sec-title">Nhận xét của coach</strong><p style="margin:4px 0 0">${esc(report.coach_note)}</p></div>` : ''}
          ${report.next_goals ? `<div><strong class="mr-sec-title">Mục tiêu tháng tới</strong><p style="margin:4px 0 0">${esc(report.next_goals)}</p></div>` : ''}
        </div>` : ''}
    </div>`;
}

/** Coach soạn & gửi báo cáo tháng: #/coach/client/:id/report */
export async function coachMonthlyReportView({ params, profile }) {
  coachTabs();
  render('<div class="card center"><p class="muted">Đang tổng hợp dữ liệu tháng…</p></div>');

  const clientId = params.id;
  const qHash = new URLSearchParams((location.hash.split('?')[1] || ''));
  let activeMonth = qHash.get('month') || previousMonthKeyFromNow();

  const db = await sb();
  const { data: client } = await db.from('profiles').select('id, full_name').eq('id', clientId).maybeSingle();
  const clientName = client?.full_name || 'Khách';
  const months = monthOptionsList();

  const draw = async () => {
    const [existingList, draftSummary] = await Promise.all([
      listMonthlyReports(clientId, { isCoach: true }),
      generateMonthlyDraft(clientId, activeMonth),
    ]);
    const existing = existingList.find((r) => r.month_key === activeMonth) || null;
    const summary = existing?.summary?.monthKey ? { ...draftSummary, ...existing.summary } : draftSummary;
    const photoUrls = await signMonthlyPhotoUrls(summary);

    render(`
      <div class="row row--between no-print" style="margin-bottom:8px;gap:8px;flex-wrap:wrap">
        <div>
          <a class="small" href="#/coach/client/${esc(clientId)}">← ${esc(clientName)}</a>
          <h1 style="margin:2px 0 0">Báo cáo tháng</h1>
        </div>
        <select class="input" id="selReportMonth" style="max-width:170px">
          ${months.map((m) => `<option value="${esc(m.monthKey)}"${m.monthKey === activeMonth ? ' selected' : ''}>${esc(m.labelVi)}</option>`).join('')}
        </select>
      </div>

      ${renderReportBodyHtml({ clientName, report: existing, summary, photoUrls })}

      <form id="mrCoachForm" class="card stack no-print" style="gap:10px;margin-top:12px">
        <div class="row row--between">
          <strong>Nhận xét &amp; gửi cho khách</strong>
          ${existing?.status === 'sent' ? '<span class="badge badge--ok">Đã gửi</span>' : '<span class="badge">Bản nháp</span>'}
        </div>
        <label class="field" style="margin:0">
          <span>Nhận xét của coach</span>
          <textarea class="input" id="mrCoachNote" rows="3" placeholder="Ghi nhận điểm mạnh và điều cần cải thiện trong tháng...">${esc(existing?.coach_note || '')}</textarea>
        </label>
        <label class="field" style="margin:0">
          <span>Mục tiêu tháng tới</span>
          <textarea class="input" id="mrNextGoals" rows="2" placeholder="Ví dụ: Duy trì 4 buổi/tuần, Squat hướng mốc 105 kg...">${esc(existing?.next_goals || '')}</textarea>
        </label>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn--ghost" id="btnRefreshDraft">Làm mới số liệu</button>
          <button type="submit" class="btn btn--primary" id="btnSendMonthlyReport" style="flex:1">Gửi cho khách</button>
        </div>
      </form>
    `);

    $('#selReportMonth').onchange = (e) => { activeMonth = e.target.value; draw(); };
    $('#btnRefreshDraft').onclick = async () => {
      const fresh = await generateMonthlyDraft(clientId, activeMonth);
      await saveMonthlyReport({
        clientId,
        coachId: profile.id,
        monthKey: activeMonth,
        summary: fresh,
        coachNote: $('#mrCoachNote').value,
        nextGoals: $('#mrNextGoals').value,
        send: existing?.status === 'sent',
      });
      toast('Đã cập nhật số liệu tháng mới nhất.');
      draw();
    };
    $('#mrCoachForm').onsubmit = async (ev) => {
      ev.preventDefault();
      await busy($('#btnSendMonthlyReport'), async () => {
        await saveMonthlyReport({
          clientId,
          coachId: profile.id,
          monthKey: activeMonth,
          summary,
          coachNote: $('#mrCoachNote').value,
          nextGoals: $('#mrNextGoals').value,
          send: true,
        });
        toast(`Đã gửi báo cáo ${monthDateRange(activeMonth).labelVi} cho ${clientName}.`);
        draw();
      });
    };
  };

  await draw();
}

/** Phía khách xem & lưu PDF báo cáo tháng: #/client/reports */
export async function clientMonthlyReportsView({ profile }) {
  clientTabs();
  render('<div class="card center"><p class="muted">Đang tải báo cáo tháng…</p></div>');

  const reports = await listMonthlyReports(profile.id, { isCoach: false });
  if (!reports.length) {
    render(`
      <div class="row row--between no-print" style="margin-bottom:8px">
        <h1 style="margin:0">Báo cáo tháng</h1>
        <a class="btn btn--ghost small" href="#/client/body">Hồ sơ</a>
      </div>
      <div class="card" id="clientMonthlyEmptyCard">
        <p style="margin:0"><strong>Chưa có báo cáo tháng nào.</strong></p>
        <p class="small muted" style="margin:6px 0 0">Đầu mỗi tháng, Coach sẽ tổng kết tiến độ và gửi báo cáo chi tiết cho bạn tại đây.</p>
      </div>
    `);
    return;
  }

  let selectedId = reports[0].id;
  const draw = async () => {
    const active = reports.find((r) => r.id === selectedId) || reports[0];
    const photoUrls = await signMonthlyPhotoUrls(active.summary || {});

    render(`
      <div class="row row--between no-print" style="margin-bottom:8px;gap:8px;flex-wrap:wrap">
        <h1 style="margin:0">Báo cáo tháng</h1>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn--primary small" id="btnPrintMonthlyReport">${icon('download', 14)} Lưu PDF</button>
          <a class="btn btn--ghost small" href="#/client/body">Hồ sơ</a>
        </div>
      </div>
      ${reports.length > 1 ? `
        <div class="chips no-print" style="margin-bottom:10px" id="mrMonthChips">
          ${reports.map((r) => `<button type="button" class="chip${r.id === active.id ? ' chip--on' : ''}" data-pick-mr="${esc(r.id)}">${esc(r.summary?.labelVi || monthDateRange(r.month_key).labelVi)}</button>`).join('')}
        </div>` : ''}
      ${renderReportBodyHtml({ clientName: profile.full_name || 'Bạn', report: active, summary: active.summary || {}, photoUrls })}
    `);

    $('#btnPrintMonthlyReport').onclick = () => { window.print(); };
    document.querySelectorAll('[data-pick-mr]').forEach((btn) => {
      btn.onclick = () => { selectedId = btn.dataset.pickMr; draw(); };
    });
  };

  await draw();
}
