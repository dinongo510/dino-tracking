// DINO-013 + DINO-027 — Trang Tiến độ: Tổng kết 8 tuần, Nhóm cơ tuần này, 1RM từng bài, Cân nặng (TB 7 ngày), Phần cũ.
import { glassNum } from '../../lib/glass.js';
import { render, $, esc, toast, busy, icon, skeleton } from '../../ui.js';
import { viError } from '../../supabaseClient.js';
import { coachTabs } from '../coach/home.js';
import { clientTabs } from '../client/home.js';
import { loadExercises, exName as getExName } from '../../lib/exercises.js';
import { todayISO, addDays } from '../../lib/plan.js';
import {
  lineChart, barChart, fmtNum, fmtPace,
  computeRolling7Weight, computeExerciseE1rmSeries, exercise1rmSvg, accessibleTableHtml,
  weightTrendEwma, weightRateVerdict, e1rmTrend, exercise1rmTrendSvg,
} from '../../lib/charts.js';
import {
  RANGE_VI, currentPhase, rangeStart, mondaysBetween, phaseMarkers, circSeries, inbodySeries, logRows, autoTracked, liftedExercises,
  volumeByMuscle, runWeekly, adherenceWeekly, last7, toCsv, zipStore, exportName,
  frequencyMatrix14, personalRecords,
} from '../../lib/dashboard.js';
import { ANTERIOR_DATA, POSTERIOR_DATA } from '../../lib/bodymap.js';
import { bodyFigureHtml, paintBodyFigures, levelsFromSets, hiddenTrainedMuscles } from '../../lib/bodyFigure.js';
import { canonicalBodymapSlug, muscleLabel, countSetsByMuscle, weeklySetLevel, suggestExercisesForMuscle } from '../../lib/muscles.js';
import { isChrome } from '../../lib/skin.js';
import { sb } from '../../supabaseClient.js';
import { uid } from '../../lib/plan.js';
import { vnDateISO, recentWeeks, computeWeeklySummary, weekRings, buildHeatmap12Weeks } from '../../lib/weekly.js';
import { ringsSummaryCardHtml, heatmap12Html, bindHeatmap12 } from '../../lib/rings.js';
import { openWrappedStory } from './wrapped.js';
import { dashData, saveTracked, exportTables } from '../../lib/dashboardStore.js';
import { renderRunImportCardHtml } from '../../lib/runSyncCard.js';

const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—');
let RANGE = 'phase';
let rangePicked = false; // đã tự chọn khoảng xem chưa
let E1RM_WEEKS = 12;
let CX_TAB = 'co'; // DINO-077: Tiến độ chia bốn thẻ trong giao diện Chrome
const CX_TABS = [['co', 'Cơ'], ['suc', 'Sức mạnh'], ['can', 'Cân'], ['moc', 'Mốc']];
/** Xếp từng khối của trang Tiến độ vào một thẻ. h2 kéo theo các khối đứng sau nó. */
function assignChromeTabs(root) {
  const byId = { pastWeeksCard: 'moc', muscleHeatmapCard: 'co', singleE1rmCard: 'suc', weightSectionCard: 'can', freqMatrixCard: 'co', prCard: 'moc' };
  const byH2 = [[/InBody/, 'can'], [/Sức mạnh/, 'suc'], [/Chạy/, 'suc'], [/Tuân thủ/, 'moc']];
  let cur = 'moc';
  for (const el of root.querySelector('#charts')?.children || []) {
    if (el.tagName === 'H2') cur = (byH2.find(([re]) => re.test(el.textContent)) || [null, cur])[1];
    el.dataset.cxTab = byId[el.id] || cur;
  }
  root.querySelectorAll('[data-cx-tab]').forEach((el) => { el.classList.toggle('cx-off', !el.dataset.cxTab.split(' ').includes(CX_TAB)); });
  root.querySelectorAll('[data-cx-tabbtn]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cxTabbtn === CX_TAB)));
}
/** Danh sách nhóm cơ theo số hiệp, mỗi vạch là một hiệp (tối đa 12 vạch). */
function muscleRowsHtml(byMuscle) {
  const rows = Object.entries(byMuscle || {}).filter(([, v]) => v?.sets > 0).sort((a, b) => b[1].sets - a[1].sets).slice(0, 8);
  if (!rows.length) return '<p class="muted" style="margin:18px 0 0">Tuần này chưa ghi hiệp nào.</p>';
  return `<div class="cx-mrows">${rows.map(([k, v]) => `<button type="button" data-extra-muscle="${esc(k)}"><span>${esc(muscleLabel(k))}</span><i>${Array.from({ length: 12 }, (_, i) => `<u class="${i < v.sets ? 'on' : ''}"></u>`).join('')}</i><b>${v.sets}</b></button>`).join('')}</div>`;
}

function bodymapPolyClass(slug, countsByMuscle, isSelected = false) {
  const mKey = canonicalBodymapSlug(slug);
  const count = countsByMuscle?.[mKey]?.sets || 0;
  const lvl = weeklySetLevel(count);
  return `muscle-path muscle-poly m-lvl-${lvl}${isSelected ? ' is-selected' : ''}`;
}

function bodymapPolyInlineStyle(slug, countsByMuscle, isSelected = false) {
  const mKey = canonicalBodymapSlug(slug);
  const lvl = weeklySetLevel(countsByMuscle?.[mKey]?.sets || 0);
  let fill = 'var(--m0-fill, rgba(162,168,184,0.28))';
  let stroke = 'var(--m0-stroke, rgba(224,228,240,0.54))';
  let sw = '4';
  if (lvl === 1) { fill = 'hsl(var(--h) 52% 42% / 0.54)'; stroke = 'hsl(var(--h) 65% 58% / 0.82)'; sw = '4'; }
  else if (lvl === 2) { fill = 'hsl(var(--h) 74% 48% / 0.78)'; stroke = 'hsl(var(--h) 85% 66% / 0.95)'; sw = '4.5'; }
  else if (lvl === 3) { fill = 'hsl(var(--h) 92% 56% / 0.96)'; stroke = 'hsl(var(--h) 96% 76%)'; sw = '5.5'; }
  if (isSelected) { stroke = 'var(--tint)'; sw = '14'; }
  return `fill:${fill};stroke:${stroke};stroke-width:${sw};cursor:pointer;transition:all .18s`;
}

export const clientDashView = ({ profile }) => dashView({ params: { id: profile.id }, profile });

export async function dashView({ params, profile }) {
  const coach = profile.role === 'coach';
  if (coach) coachTabs(); else clientTabs();
  render(skeleton('chart'));
  return renderProgressPanel(null, { params, profile, embedded: false });
}

export async function renderProgressPanel(hostEl, { params, profile, embedded = false } = {}) {
  const coach = profile.role === 'coach';
  const put = (html) => { if (hostEl) hostEl.innerHTML = html; else render(html); };
  const q = (sel) => (hostEl || document).querySelector(sel);
  const qa = (sel) => (hostEl || document).querySelectorAll(sel);

  const [D, exList] = await Promise.all([dashData(params.id), loadExercises()]);
  const exById = new Map(exList.map((e) => [e.id, e]));
  const today = todayISO(), rows = logRows(D.logs, D.items);
  const ph = currentPhase(D.phases, today);
  const firstDay = [...D.measurements.map((m) => m.measured_on), ...D.scans.map((s) => s.scanned_on), ...rows.map((r) => r.day), ...D.sessions.map((s) => s.scheduled_on).filter(Boolean)]
    .filter((x) => x && x <= today).sort()[0];
  // Mặc định "Giai đoạn này" (UAT). Riêng khi giai đoạn mới chưa đủ 2 lần cân mà trước đó đã có số → xem 3 tháng để biểu đồ không trống
  const weighs = D.measurements.filter((m) => m.weight_kg != null && m.measured_on <= today);
  if (!rangePicked) RANGE = ph?.start_date && weighs.length >= 2 && weighs.filter((m) => m.measured_on >= ph.start_date).length < 2 ? '3m' : 'phase';
  const rollAll = computeRolling7Weight(D.measurements.filter((m) => m.measured_on <= today));
  const l7 = last7({ ...D, today });
  const tile = (label, value, sub = '') => `<div class="card tile"><div class="small muted">${label}</div><div class="tile-v">${value}</div>${sub ? `<div class="tile-s">${sub}</div>` : ''}</div>`;

  const now = new Date();
  const weeks8 = recentWeeks(now, 8);
  const curWeekRings = weekRings({
    weekStart: weeks8[0].weekStart,
    now,
    sessions: D.weeklySessions || D.sessions,
    feedback: D.feedback,
    doneIds: D.doneIds,
    checks: D.checks,
    slotsCount: D.slotsCount,
    checkins: D.checkins || (D.lastCheckin ? [D.lastCheckin] : []),
  });
  const hm12 = buildHeatmap12Weeks({
    sessions: D.weeklySessions || D.sessions,
    feedback: D.feedback,
    doneIds: D.doneIds,
    logs: D.logs,
    items: D.items,
    now,
  });
  const liftedIds = liftedExercises(rows).filter((id) => exById.has(id));
  const autoIds = autoTracked(rows).filter((id) => exById.has(id));
  const defaultEx = (D.tracked.find((id) => liftedIds.includes(id)) || autoIds[0] || liftedIds[0] || '');
  let selectedExId = defaultEx;
  let showWeightTable = false;
  let showE1rmTable = false;
  let selectedMuscle = null;

  const tileDeltaSub = rollAll.delta14 != null
    ? `${rollAll.delta14 > 0 ? '↑' : rollAll.delta14 < 0 ? '↓' : '—'} ${fmtNum(Math.abs(rollAll.delta14))} kg / 2 tuần`
    : 'chưa đủ dữ liệu';

  put(`
    ${embedded ? (coach ? '<div class="row row--between no-print" style="margin-bottom:8px"><h2 style="margin:0">Tiến độ &amp; biểu đồ</h2><button class="btn btn--ghost small" id="csv">Xuất CSV (.zip)</button></div>' : '')
      : `<div class="row row--between no-print" style="margin-bottom:8px">${coach ? `<a class="btn btn--ghost small" href="#/coach/client/${D.client.id}">← Quay lại hồ sơ khách${D.client.full_name ? ` · ${esc(D.client.full_name)}` : ''}</a>` : `<a href="#/client/body">← Cơ thể</a><a class="btn btn--ghost small" href="#/client/reports" id="btnDashReports">Báo cáo tháng</a>`}
      ${coach ? '<button class="btn btn--ghost small" id="csv">Xuất CSV (.zip)</button>' : ''}</div>
    <h1>Tiến độ${coach ? ` · ${esc(D.client.full_name || '')}` : ''}</h1>
    <p class="muted small">${ph ? `${esc(ph.name)} · ${dm(ph.start_date)} → ${dm(ph.end_date)}` : 'Chưa có giai đoạn đã phát hành'}</p>`}
    ${isChrome() ? `<div class="cx-tabs no-print" role="group" aria-label="Phần tiến độ">${CX_TABS.map(([k, l]) => `<button type="button" data-cx-tabbtn="${k}">${l}</button>`).join('')}</div>${coach ? '' : `<a class="btn cx-weigh" data-cx-tab="can" href="#/client/body">Ghi cân, số đo, ảnh</a><a class="btn cx-weigh" data-cx-tab="moc" href="#/client/achievements">Xem thành tựu</a>`}` : ''}
    <div id="dashTopRingsHost" data-cx-tab="moc" class="stack" style="gap:12px;margin-bottom:12px">
      ${ringsSummaryCardHtml({ ringsData: curWeekRings, size: 104 })}
      ${heatmap12Html({ grid: hm12 })}
    </div>
    <div class="tiles" data-cx-tab="moc" data-tour="dash-tiles"${!D.logs.length && !D.measurements.length && !D.lastCheckin ? ' data-tour-empty="1"' : ''}>
      ${tile('Cân TB 7 ngày', rollAll.latestAvg != null ? `${fmtNum(rollAll.latestAvg)} <small>kg</small>` : '—', tileDeltaSub)}
      ${tile('Tập 7 ngày', l7.trainPct != null ? `${l7.trainPct}%` : '—')}
      ${tile('Ăn đúng 7 ngày', l7.eatPct != null ? `${l7.eatPct}%` : '—')}
      ${tile('Check-in gần nhất', D.lastCheckin ? dm(D.lastCheckin.week_start) : 'chưa có', D.lastCheckin ? (D.lastCheckin.coach_reply ? 'đã trả lời' : 'chờ coach') : '')}
    </div>
    ${coach && D.alerts.length ? `<a class="card card--flag row" href="#/coach/inbox" style="gap:10px"><span class="badge badge--hot" style="display:inline-flex;align-items:center;gap:3px">${icon('alert', 12)} ${D.alerts.length}</span>
      <span class="small" style="flex:1">${esc(D.alerts.slice(0, 2).map((a) => a.message).join(' · '))}</span><span>→</span></a>` : ''}
    <div class="chips no-print" data-cx-tab="suc can" role="group" aria-label="Khoảng thời gian">${Object.entries(RANGE_VI).map(([k, v]) => `<button class="chip" data-range="${k}" aria-pressed="${k === RANGE}">${v}</button>`).join('')}</div>
    <div id="charts"></div>
    <div id="timelineHost" data-cx-tab="moc"></div>
    <dialog id="dlg"><form id="tf" method="dialog"><h2>Bài theo dõi sức mạnh</h2>
      <p class="small muted">Chọn 3–5 bài chính. Chưa chọn thì app tự lấy 3 bài khách tập nhiều nhất.</p>
      <div id="tl" class="stack" style="max-height:50vh;overflow:auto"></div>
      <div class="row" style="margin-top:14px"><button type="button" class="btn btn--ghost" id="tcancel">Hủy</button><button class="btn btn--primary" style="flex:1">Lưu</button></div>
    </form></dialog>`);

  const draw = () => {
    const from = rangeStart(RANGE, today, D.phases, firstDay), to = today;
    const mondays = mondaysBetween(from, to), markers = phaseMarkers(D.phases, from, to);
    const c = circSeries(D.measurements, from, to), ib = inbodySeries(D.scans, from, to);
    const roll = computeRolling7Weight(D.measurements.filter((m) => m.measured_on <= to), from);
    const tracked = (D.tracked.length ? D.tracked : autoTracked(rows)).filter((id) => exById.has(id));
    const vol = volumeByMuscle(rows, exById, mondays);
    const run = runWeekly(rows.filter((r) => r.day >= from && r.day <= to), mondays);
    const adh = adherenceWeekly({ ...D, mondays, today });
    const fMatrix = frequencyMatrix14(rows, exById, today);
    const prs = personalRecords(rows, exById, today);

    // Nhóm cơ tuần này (VN timezone Mon..Sun của tuần hiện tại)
    const curWeek = weeks8[0];
    const weekMuscles = countSetsByMuscle({
      logs: (D.logs || []).map((l) => ({ ...l, day: l.logged_at ? vnDateISO(l.logged_at) : null })),
      items: D.items,
      exById,
      from: curWeek.weekStart,
      to: curWeek.weekEnd,
    });

    const muscleFig = (side) => bodyFigureHtml({ side, sex: D.sex, levels: levelsFromSets(weekMuscles.byMuscle), interactive: true });
    const extraMuscles = hiddenTrainedMuscles(weekMuscles.byMuscle, D.sex);

    // 1RM từng bài theo khoảng 4 / 12 / 26 tuần
    if (selectedExId && !liftedIds.includes(selectedExId)) selectedExId = defaultEx;
    const exName = getExName(exById.get(selectedExId)) || 'Bài tập';
    const e1rmSingle = computeExerciseE1rmSeries({
      logs: D.logs,
      items: D.items,
      exerciseId: selectedExId,
      weeks: E1RM_WEEKS,
      today: vnDateISO(now) || today,
    });

    const e1Trend = e1rmTrend(e1rmSingle, { today: vnDateISO(now) || today });
    const wTrend = weightTrendEwma(D.measurements.filter((m) => m.measured_on <= to), { fromISO: from });
    const wVerdict = weightRateVerdict(wTrend.ratePerWeek, wTrend.latest, ph?.goal || null);
    const L = (o) => lineChart({ from, to, markers, ...o });
    const fmtDelta = (d) => (d == null ? '—' : `${d > 0 ? '+' : ''}${fmtNum(d)} kg`);

    $('#charts').innerHTML = `
      <!-- 1. Tổng kết tuần (8 tuần trước) -->
      <section class="prog-section" id="pastWeeksCard" data-tour="dash-wrapped">
        <div class="row row--between" style="margin-bottom:6px">
          <h2 style="margin:0">Tổng kết tuần</h2>
          <span class="small muted">8 tuần gần nhất</span>
        </div>
        <div class="chips" style="overflow-x:auto;flex-wrap:nowrap;-webkit-overflow-scrolling:touch;padding-bottom:4px" data-noswipe>
          ${weeks8.map((wk, idx) => `<button type="button" class="chip" data-wrap-week="${wk.weekStart}" style="flex:none;white-space:nowrap">${idx === 0 ? `Tuần này (${wk.label})` : wk.label}</button>`).join('')}
        </div>
      </section>

      <!-- 2. Nhóm cơ tuần này -->
      <div class="card" id="muscleHeatmapCard" data-tour="dash-muscles"${Object.values(weekMuscles.byMuscle || {}).every((n) => !n) ? ' data-tour-empty="1"' : ''} style="margin-top:12px">
        <div class="row row--between" style="align-items:flex-start;gap:8px">
          <div>
            <h3 style="margin:0 0 2px">Nhóm cơ tuần này</h3>
            <div class="small muted">Tuần ${esc(curWeek.label)} · số hiệp làm việc</div>
          </div>
          <div id="activeMuscleLabel" class="badge" style="font-weight:600;font-size:12px;padding:6px 10px;text-align:right;white-space:nowrap">
            Chạm chọn bó\u00A0cơ
          </div>
        </div>
        <div class="row" style="justify-content:space-around;gap:12px;margin:14px 0 8px;text-align:center" id="bodymapContainer">
          <div style="flex:1;max-width:190px">
            <div class="small muted" style="margin-bottom:6px;font-weight:600">MẶT TRƯỚC</div>
            ${muscleFig('front')}
          </div>
          <div style="flex:1;max-width:190px">
            <div class="small muted" style="margin-bottom:6px;font-weight:600">MẶT SAU</div>
            ${muscleFig('back')}
          </div>
        </div>
        ${extraMuscles.length ? `<div class="chips bf-extra">${extraMuscles.map((m) => `<button type="button" class="chip" data-extra-muscle="${esc(m.slug)}">${esc(m.label)} · ${m.sets} hiệp</button>`).join('')}</div>` : ''}
        ${isChrome() ? muscleRowsHtml(weekMuscles.byMuscle) : ''}
        <div id="activeMuscleExercises" class="muscle-ex-box small" hidden></div>
        <div class="row bodymap-legend" id="bodymapLegend">
          <span><i class="m-swatch m-lvl-0"></i> 0 hiệp</span>
          <span><i class="m-swatch m-lvl-1"></i> 1–5</span>
          <span><i class="m-swatch m-lvl-2"></i> 6–10</span>
          <span><i class="m-swatch m-lvl-3"></i> &gt;10 hiệp</span>
        </div>
      </div>

      <!-- 3. 1RM ước tính theo bài -->
      <div class="card" id="singleE1rmCard" data-tour="dash-e1rm"${!liftedIds.length ? ' data-tour-empty="1"' : ''} style="margin-top:14px">
        <div class="row row--between" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <div>
            <h3 style="margin:0">1RM ước tính theo bài</h3>
            ${e1rmSingle.latest != null ? `<div class="small" style="margin-top:2px">Hiện tại: <strong class="num" style="color:var(--tint)">${fmtNum(e1rmSingle.latest)} kg</strong>${e1rmSingle.delta != null ? ` · <span class="num">${fmtDelta(e1rmSingle.delta)}</span> (${E1RM_WEEKS} tuần)` : ''}</div>` : ''}
            ${e1Trend ? `<div class="trend-pill trend-pill--${e1Trend.perWeek > 0.05 ? 'ok' : e1Trend.perWeek < -0.05 ? 'warn' : 'info'}">Xu hướng <strong class="num">${e1Trend.perWeek > 0 ? '+' : ''}${fmtNum(e1Trend.perWeek)} kg/tuần</strong>${e1Trend.etaWeeks ? ` · Mốc ${fmtNum(e1Trend.milestone, 0)} kg ≈ ${e1Trend.etaWeeks} tuần nữa` : e1Trend.perWeek <= 0.05 ? ' · đang chững, cân nhắc đổi kích thích' : ''}</div>` : ''}
          </div>
          <div class="row no-print" style="gap:6px">
            ${coach ? '<button type="button" class="btn btn--ghost small" id="pick">Chọn bài theo dõi</button>' : ''}
            <button type="button" class="btn btn--ghost small" id="btnTableE1rm" aria-expanded="${showE1rmTable}">${showE1rmTable ? 'Xem biểu đồ' : 'Xem dạng bảng'}</button>
          </div>
        </div>
        ${liftedIds.length ? `
          <div class="row" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
            <select class="input" id="singleE1rmEx" aria-label="Chọn bài tập" style="flex:1;min-width:160px">
              ${liftedIds.map((id) => `<option value="${id}"${id === selectedExId ? ' selected' : ''}>${esc(getExName(exById.get(id)))}</option>`).join('')}
            </select>
            <div class="chips" role="group" aria-label="Số tuần 1RM">
              ${[4, 12, 26].map((wk) => `<button type="button" class="chip" data-e1rm-weeks="${wk}" aria-pressed="${E1RM_WEEKS === wk}">${wk}t</button>`).join('')}
            </div>
          </div>
          <div class="chart-scroll">
            ${showE1rmTable
              ? accessibleTableHtml({
                  caption: `Bảng 1RM ước tính cho ${exName}`,
                  headers: ['Ngày', 'Mức tạ × rep', '1RM ước tính'],
                  rows: e1rmSingle.points.map((p) => [dm(p.x), `${fmtNum(p.loadKg)} kg × ${p.reps}`, `${fmtNum(p.y)} kg${p.isPr ? ' (PR)' : ''}`]),
                })
              : `<figure class="chart" data-chart="e1rm">${exercise1rmTrendSvg({ exerciseName: exName, series: e1rmSingle, trend: e1Trend })}${D.tracked.length ? `<div class="legend">${tracked.map((id) => `<span style="cursor:pointer" data-pick-ex="${id}">${esc(getExName(exById.get(id)) || 'Bài tập')}</span>`).join('')}</div>` : ''}</figure>`}
          </div>
          ${!D.tracked.length && tracked.length ? '<p class="small muted" style="margin:6px 0 0">Đang tự lấy bài tập nhiều nhất' + (coach ? ' — bấm "Chọn bài theo dõi" để chọn.' : '.') + '</p>' : ''}
        ` : '<div class="chart-empty-box"><p class="small muted">Ghi nhận set tạ đầu tiên để theo dõi 1RM ước tính theo từng bài.</p></div>'}
      </div>

      <!-- 4. Cân nặng với đường TB 7 ngày -->
      <div class="card" id="weightSectionCard" style="margin-top:14px">
        <div class="row row--between" style="gap:8px;flex-wrap:wrap;margin-bottom:4px">
          <div>
            <h3 style="margin:0">Cân nặng</h3>
            <p class="small muted" style="margin:2px 0 0">Cân dao động từng ngày là bình thường — nhìn đường xu hướng</p>
          </div>
          <button type="button" class="btn btn--ghost small" id="btnTableWeight" aria-expanded="${showWeightTable}">${showWeightTable ? 'Xem biểu đồ' : 'Xem dạng bảng'}</button>
        </div>
        ${roll.points.length ? `
          <div class="weight-now">
            <div class="row" style="gap:10px;flex-wrap:wrap;align-items:baseline">
              ${wTrend.latest != null ? `<span class="weight-now__v num">${isChrome() ? glassNum(fmtNum(wTrend.latest)) : fmtNum(wTrend.latest)} <small>kg</small></span>` : ''}
              ${wVerdict ? `<span class="trend-pill trend-pill--${wVerdict.tone}">${esc(wVerdict.text)}</span>` : ''}
            </div>
            <div class="small muted">${[`TB 7\u00A0ngày ${fmtNum(roll.latestAvg)}\u00A0kg`, roll.delta7 != null ? `7\u00A0ngày ${fmtDelta(roll.delta7)}` : '', roll.delta30 != null ? `30\u00A0ngày ${fmtDelta(roll.delta30)}` : ''].filter(Boolean).join(' · ')}</div>
          </div>
        ` : ''}
        <div class="chart-scroll">
          ${showWeightTable
            ? accessibleTableHtml({
                caption: 'Bảng theo dõi cân nặng và trung bình 7 ngày',
                headers: ['Ngày', 'Cân ngày', 'TB 7 ngày'],
                rows: roll.points.map((p) => [dm(p.x), `${fmtNum(p.raw)} kg`, `${fmtNum(p.avg1)} kg`]),
              })
            : (roll.raw.length
                ? L({ id: 'weight', title: 'Cân nặng', unit: 'kg', series: [{ name: 'Từng lần cân', points: roll.raw, line: false, color: 'var(--muted)' }, { name: 'Xu hướng', points: wTrend.points, dots: false, color: 'var(--a2)' }] })
                : '<div class="chart-empty-box"><p class="small muted">Chưa có dữ liệu cân nặng trong khoảng\u00A0này.</p></div>')}
        </div>
      </div>

      <!-- 5. Phần cũ (InBody, Khối lượng tuần, Chạy, Tuân thủ, Tần suất, PR) -->
      <h2>Cơ thể &amp; InBody</h2>
      ${c.waist.length || c.hip.length ? `<div class="card chart-scroll">${L({ id: 'circ', title: 'Vòng eo / mông', unit: 'cm', series: [{ name: 'Eo', points: c.waist }, { name: 'Mông', points: c.hip }] })}</div>` : ''}
      ${ib.smm.length || ib.ffm.length || ib.pbf.length ? `<div class="card chart-scroll">${L({ id: 'inbody', title: 'InBody: cơ (SMM) & khối không mỡ (FFM)', unit: 'kg', series: [{ name: 'SMM', points: ib.smm }, { name: 'FFM', points: ib.ffm }] })}
        ${L({ id: 'pbf', title: 'InBody: mỡ (PBF)', unit: '%', series: [{ name: 'PBF', points: ib.pbf, color: 'var(--a3)' }] })}</div>`
        : (!c.waist.length && !c.hip.length ? '<div class="card"><p class="small muted" style="margin:0">Chưa có dữ liệu vòng đo hoặc InBody trong khoảng\u00A0này.</p></div>' : '')}

      <h2>Sức mạnh &amp; Khối lượng</h2>
      <div class="card chart-scroll">${barChart({ id: 'volume', title: 'Khối lượng tạ mỗi tuần theo nhóm cơ', unit: 'kg (rep × tạ)', labels: mondays, series: vol, stacked: true, markers })}</div>

      <h2 data-tour="dash-run"${!run.any ? ' data-tour-empty="1"' : ''}>Chạy</h2>
      ${run.any ? `<div class="card chart-scroll">${barChart({ id: 'km', title: 'Km mỗi tuần', unit: 'km', labels: mondays, series: [{ name: 'km', values: run.km }], yFmt: (v) => fmtNum(v), markers })}
        ${L({ id: 'pace', title: run.easyOnly ? 'Pace TB các buổi easy (vùng tim 1–2)' : 'Pace TB các buổi chạy', unit: 'phút/km', series: [{ name: 'Pace', points: run.pace, color: 'var(--a2)' }], yFmt: fmtPace })}</div>`
        : '<div class="card"><p class="small muted" style="margin:0">Chưa có buổi chạy được ghi trong khoảng\u00A0này.</p></div>'}
      ${D.runImports?.length ? renderRunImportCardHtml(D.runImports[0], { compact: true }) : ''}

      <h2>Tuân thủ</h2>
      <div class="card chart-scroll">${barChart({ id: 'adherence', title: '% buổi hoàn thành & % ăn đúng mỗi tuần', unit: '%', labels: mondays, series: [{ name: 'Buổi tập', values: adh.sessions }, { name: 'Ăn đúng', values: adh.eat, color: 'var(--a2)' }], max: 100, markers })}</div>

      <div class="card" id="freqMatrixCard" style="margin-top:14px">
        <h3 style="margin:0 0 2px">Tần suất nhóm cơ (14 ngày gần nhất)</h3>
        <p class="small muted" style="margin:0 0 10px">Mỗi chấm sáng thể hiện ngày có bài tập tác động lên nhóm cơ tương ứng.</p>
        <div style="overflow-x:auto">
          <table class="small" style="width:100%;border-collapse:collapse;min-width:320px">
            <thead>
              <tr class="muted">
                <th style="text-align:left;padding:4px 6px">Nhóm cơ</th>
                ${fMatrix.days.map((d) => `<th style="text-align:center;padding:4px 2px;font-size:10px">${d.slice(8, 10)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${fMatrix.muscles.map((m) => `
                <tr style="border-top:1px solid var(--line)">
                  <td style="padding:4px 6px;white-space:nowrap">${esc(m.label)}</td>
                  ${fMatrix.matrix[m.key].map((active) => `
                    <td style="text-align:center;padding:4px 2px">
                      <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${active ? 'var(--tint)' : 'var(--surface-2)'};${active ? 'box-shadow:0 0 6px var(--tint)' : ''}"></span>
                    </td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card" id="prCard" data-tour="dash-pr" style="margin-top:14px">
        <div class="row row--between">
          <div>
            <h3 style="margin:0 0 4px">Kỷ lục cá nhân (PR)</h3>
          </div>
          <span class="small muted" style="white-space:nowrap;flex:none">Top 10 thành\u00A0tích</span>
        </div>
        ${prs.length ? `
          <ul class="list small" style="margin-top:8px">
            ${prs.map((p) => `
              <li class="row row--between" style="padding:8px 0;border-bottom:1px solid var(--line)">
                <div>
                  <strong>${esc(p.name_vi)}</strong> ${p.isNew ? '<span class="badge badge--hot" style="font-size:10px;padding:2px 6px;margin-left:4px">Mới</span>' : ''}
                  <div class="small muted">${esc(p.label)} · ${dm(p.day)}</div>
                </div>
                <div style="text-align:right">
                  <strong style="color:var(--tint);font-size:15px">${p.value} ${esc(p.unit)}</strong>
                  <div class="small muted">${esc(p.detail)}</div>
                </div>
              </li>
            `).join('')}
          </ul>
        ` : '<p class="small muted" style="margin:6px 0 0">Chưa có dữ liệu kỷ lục cá nhân.</p>'}
      </div>
    `;

    if (isChrome()) {
      const cxRoot = $('#charts').parentElement;
      assignChromeTabs(cxRoot);
      cxRoot.querySelectorAll('[data-cx-tabbtn]').forEach((b) => { b.onclick = () => { CX_TAB = b.dataset.cxTabbtn; assignChromeTabs(cxRoot); }; });
    }
    document.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.range === RANGE)));
    $('#pick')?.addEventListener('click', openPicker);

    $('#singleE1rmEx')?.addEventListener('change', (e) => {
      selectedExId = e.target.value;
      draw();
    });
    document.querySelectorAll('[data-e1rm-weeks]').forEach((b) => {
      b.onclick = () => { E1RM_WEEKS = Number(b.dataset.e1rmWeeks) || 12; draw(); };
    });
    document.querySelectorAll('[data-pick-ex]').forEach((s) => {
      s.onclick = () => { if (liftedIds.includes(s.dataset.pickEx)) { selectedExId = s.dataset.pickEx; draw(); } };
    });
    $('#btnTableE1rm')?.addEventListener('click', () => { showE1rmTable = !showE1rmTable; draw(); });
    $('#btnTableWeight')?.addEventListener('click', () => { showWeightTable = !showWeightTable; draw(); });

    // Mở Tổng kết tuần của 1 trong 8 tuần gần đây
    document.querySelectorAll('[data-wrap-week]').forEach((btn) => {
      btn.onclick = () => {
        const ws = btn.dataset.wrapWeek;
        const summary = computeWeeklySummary({
          weekStart: ws,
          sessions: D.weeklySessions || D.sessions,
          feedback: D.feedback || [],
          logs: D.logs,
          items: D.items,
          exById,
          trackedIds: D.tracked,
          achievements: D.achievements || [],
          targets: D.targets || [],
          checks: D.checks || [],
          slotsCount: D.slotsCount || 0,
          dailySteps: D.dailySteps || [],
        });
        openWrappedStory({ summary, fullName: D.client.full_name, canShare: !coach, now });
      };
    });

    // Tương tác sơ đồ cơ tuần này
    const updateMuscleSelection = (slug) => {
      selectedMuscle = slug;
      const lbl = $('#activeMuscleLabel');
      const det = $('#activeMuscleExercises');
      if (!lbl) return;
      if (!slug) {
        lbl.textContent = 'Chạm bó cơ để xem chi tiết';
        lbl.style.background = '';
        lbl.style.color = '';
        if (det) { det.hidden = true; det.innerHTML = ''; }
      } else {
        const mKey = canonicalBodymapSlug(slug);
        const info = weekMuscles.byMuscle[mKey];
        const count = info?.sets || 0;
        const sessCount = info?.sessions || 0;
        const mLabel = muscleLabel(mKey);
        lbl.textContent = `${mLabel} · ${count} hiệp/tuần · ${sessCount} buổi`;
        lbl.style.background = 'hsl(var(--h) 80% 50% / .22)';
        lbl.style.color = 'var(--tint)';
        if (det) {
          const exItems = info?.exercises || [];
          det.innerHTML = exItems.length
            ? `<strong>${esc(mLabel)}:</strong> ${exItems.map((e) => `${esc(e.name)} (${e.sets})`).join(' · ')}`
            : `<span class="muted">Tuần này chưa có bài tập cho nhóm ${esc(mLabel)}.</span>`;
          det.hidden = false;
        }
      }
      document.querySelectorAll('.muscle-poly').forEach((el) => {
        const raw = el.dataset.muscleRaw || el.dataset.muscle;
        const isSel = !!slug && (canonicalBodymapSlug(raw) === canonicalBodymapSlug(slug));
        el.setAttribute('class', bodymapPolyClass(raw, weekMuscles.byMuscle, isSel) + (el.classList.contains('is-decor') ? ' is-decor' : ''));
        if (el.closest('.bf-fig')) {
          el.classList.add('bf-poly');
        } else {
          const mKey = canonicalBodymapSlug(raw);
          const lvl = weeklySetLevel(weekMuscles.byMuscle?.[mKey]?.sets || 0);
          const uidPrefix = el.closest('#svgAnterior') ? 'bmf' : 'bmb';
          const strokeCss = isSel
            ? 'stroke:var(--tint);stroke-width:10;'
            : (lvl === 0 ? 'stroke:rgba(224,228,240,0.54);stroke-width:3.5;' : `stroke:hsl(var(--h, 355) ${lvl === 3 ? '95% 76%' : lvl === 2 ? '85% 66%' : '65% 58%'} / 0.9);stroke-width:${lvl === 3 ? '4.5' : '3.5'};`);
          el.setAttribute('style', `fill:url(#${uidPrefix}_g${el.classList.contains('is-decor') ? 0 : lvl});${strokeCss}`);
        }
      });
    };

    const openMuscleSheet = (slug) => {
      const mKey = canonicalBodymapSlug(slug);
      if (!mKey || mKey === 'head' || mKey === 'knees') return;
      document.getElementById('muscleDetailOverlay')?.remove();
      const info = weekMuscles.byMuscle[mKey];
      const count = info?.sets || 0;
      const mLabel = muscleLabel(mKey);
      const exItems = info?.exercises || [];
      const doneIdsSet = new Set(exItems.map((x) => x.id));
      const suggestions = suggestExercisesForMuscle(mKey, exList, 3, doneIdsSet);
      const summaryLine = exItems.length
        ? `Tuần này: ${count} hiệp · bài: ${exItems.map((e) => `${getExName(exById.get(e.id)) || e.name} (${e.sets})`).join(', ')}`
        : `Tuần này: ${count} hiệp · Chưa có bài tập cho nhóm cơ này.`;
      const targetSessions = (D.weeklySessions || D.sessions || [])
        .filter((s) => s.scheduled_on && !D.doneIds.has(s.id))
        .sort((a, b) => String(a.scheduled_on).localeCompare(String(b.scheduled_on)))
        .slice(0, 8);

      const ov = document.createElement('div');
      ov.id = 'muscleDetailOverlay';
      ov.className = 'tools-overlay share-sheet-overlay muscle-sheet-overlay';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'false');
      ov.setAttribute('aria-label', mLabel);
      ov.innerHTML = `
        <div class="tools-overlay__panel">
          <div class="sheet-handle"></div>
          <div class="row row--between" style="flex:none;margin-bottom:6px">
            <strong style="font-size:16.5px">${esc(mLabel)}</strong>
            <button type="button" class="btn btn--ghost small" id="btnMuscleClose" aria-label="Đóng">${icon('close', 18)}</button>
          </div>
          <div class="tools-sheet__body stack" style="gap:10px">
            <p class="small" id="muscleSheetSummary" style="margin:0">${esc(summaryLine)}</p>
            ${coach && targetSessions.length ? `
              <label class="field" style="margin:0">
                <span class="small muted">Buổi đích khi thêm bài</span>
                <select class="input" id="muscleTargetSession">
                  ${targetSessions.map((s) => `<option value="${esc(s.id)}">${esc(s.title || 'Buổi tập')} (${dm(s.scheduled_on)})</option>`).join('')}
                </select>
              </label>` : ''}
            <div>
              <div class="small muted" style="margin-bottom:6px;font-weight:600">Bài tập gợi ý cho ${esc(mLabel)}</div>
              ${suggestions.length ? `<div class="stack" style="gap:8px">${suggestions.map((ex) => `
                <div class="card" style="margin:0;padding:10px">
                  <div class="row row--between" style="gap:8px;align-items:center">
                    <div style="min-width:0;flex:1">
                      <a href="#/exercise/${esc(ex.id)}" data-muscle-ex-link style="font-weight:600;color:var(--text);text-decoration:none">${esc(getExName(ex))}</a>
                      <div class="small muted">${esc((ex.equipment || []).join(', ') || ex.category || '')}</div>
                    </div>
                    ${coach ? (targetSessions.length
                      ? `<button type="button" class="btn btn--primary small" data-add-muscle-ex="${esc(ex.id)}">Thêm vào buổi</button>`
                      : `<a class="btn btn--ghost small" href="#/coach/client/${esc(D.client.id)}/plan" data-muscle-ex-link>Mở giáo án</a>`) : ''}
                  </div>
                </div>`).join('')}</div>` : '<p class="small muted" style="margin:0">Chưa có bài gợi ý phù hợp trong thư viện.</p>'}
            </div>
          </div>
        </div>`;
      document.body.appendChild(ov);
      const closeOv = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
      const onKey = (ev) => { if (ev.key === 'Escape') { closeOv(); updateMuscleSelection(null); } };
      document.addEventListener('keydown', onKey);
      window.addEventListener('dino:route-leave', closeOv, { once: true });
      ov.querySelector('#btnMuscleClose').onclick = () => { closeOv(); updateMuscleSelection(null); };
      ov.querySelectorAll('[data-muscle-ex-link]').forEach((a) => { a.onclick = closeOv; });

      if (coach && targetSessions.length) {
        ov.querySelectorAll('[data-add-muscle-ex]').forEach((btn) => {
          btn.onclick = async () => {
            const exId = btn.dataset.addMuscleEx;
            const sessId = ov.querySelector('#muscleTargetSession')?.value;
            if (!sessId || !exId) return;
            await busy(btn, async () => {
              try {
                const db = await sb();
                const { data: blks } = await db.from('session_blocks').select('id, order_no').eq('session_id', sessId).order('order_no');
                let blkId = blks?.[0]?.id;
                if (!blkId) {
                  blkId = uid();
                  const { error: eBlk } = await db.from('session_blocks').insert({ id: blkId, client_id: D.client.id, session_id: sessId, order_no: 1, block_type: 'straight', label: 'A' });
                  if (eBlk) throw eBlk;
                }
                const { data: existingIts } = await db.from('block_items').select('order_no').eq('block_id', blkId);
                const maxOrd = (existingIts || []).reduce((m, x) => Math.max(m, Number(x.order_no) || 0), 0);
                const { error: eItem } = await db.from('block_items').insert({
                  id: uid(),
                  client_id: D.client.id,
                  block_id: blkId,
                  exercise_id: exId,
                  order_no: maxOrd + 1,
                  sets: 3,
                  reps_min: 8,
                  reps_max: 12,
                  rest_sec: 90,
                  progression_rule: { type: 'none' },
                });
                if (eItem) throw eItem;
                btn.textContent = 'Đã thêm';
                btn.disabled = true;
                toast(`Đã thêm ${getExName(exById.get(exId))} vào buổi.`);
              } catch (err) {
                toast(viError(err), 'error');
              }
            });
          };
        });
      }
    };

    paintBodyFigures($('#charts'));
    document.querySelectorAll('[data-extra-muscle]').forEach((b) => {
      b.onclick = (e) => { e.stopPropagation(); updateMuscleSelection(b.dataset.extraMuscle); openMuscleSheet(b.dataset.extraMuscle); };
    });
    document.querySelectorAll('.muscle-poly:not(.is-decor)').forEach((poly) => {
      poly.onclick = (e) => {
        e.stopPropagation();
        const m = poly.dataset.muscleRaw || poly.dataset.muscle;
        updateMuscleSelection(m);
        openMuscleSheet(m);
      };
    });

    const cardHeatmap = $('#muscleHeatmapCard');
    if (cardHeatmap) {
      cardHeatmap.onclick = (e) => {
        if (!e.target.closest('.muscle-poly') && !e.target.closest('#activeMuscleExercises')) {
          document.getElementById('muscleDetailOverlay')?.remove();
          updateMuscleSelection(null);
        }
      };
    }
  };

  document.querySelectorAll('[data-range]').forEach((b) => (b.onclick = () => { RANGE = b.dataset.range; rangePicked = true; draw(); }));
  bindHeatmap12(hostEl || document, hm12);
  draw();
  const tlHost = q('#timelineHost');
  if (tlHost) {
    import('../../lib/timeline.js').then(({ mountTimeline }) => {
      mountTimeline({
        host: tlHost,
        clientId: D.client.id,
        prs: personalRecords(rows, exById, today),
        phases: D.phases,
        measurements: D.measurements,
        scans: D.scans,
        checkins: D.checkins || (D.lastCheckin ? [D.lastCheckin] : []),
        achievements: D.achievements,
      }).catch(() => {});
    }).catch(() => {});
  }
  if (!coach && !embedded) {
    import('../../lib/tour.js').then(async ({ maybeRenderScreenHint }) => {
      await import('../../lib/tourSteps.js');
      maybeRenderScreenHint(document.querySelector('main'), { screen: 'progress', tourId: 'client_progress', hasContent: Boolean(D.logs.length || D.measurements.length || D.runs?.length) });
    }).catch(() => {});
  }

  // ---- Coach: chọn bài theo dõi ----
  const dlg = q('#dlg');
  function openPicker() {
    const ids = liftedExercises(rows).filter((id) => exById.has(id)).sort((a, b) => getExName(exById.get(a)).localeCompare(getExName(exById.get(b)), 'vi'));
    const cur = new Set(D.tracked);
    q('#tl').innerHTML = ids.length ? ids.map((id) => `<label class="row" style="gap:10px;min-height:40px"><input type="checkbox" name="ex" value="${id}" ${cur.has(id) ? 'checked' : ''}> ${esc(getExName(exById.get(id)))}</label>`).join('')
      : '<p class="muted small">Khách chưa ghi bài nào có tạ.</p>';
    dlg.showModal();
  }
  q('#tcancel').onclick = () => dlg.close();
  q('#tf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ids = [...qa('#tl input:checked')].map((i) => i.value);
    if (ids.length > 5) return toast('Chọn tối đa 5 bài.', 'error');
    await busy(e.submitter, async () => {
      try { await saveTracked(D.client.id, ids); D.tracked = ids; dlg.close(); toast('Đã lưu bài theo dõi.'); draw(); } catch (err) { toast(viError(err), 'error'); }
    });
  });

  // ---- Coach: xuất CSV (.zip) ----
  q('#csv')?.addEventListener('click', async (e) => {
    await busy(e.currentTarget, async () => {
      try {
        const tables = await exportTables(D.client.id);
        const zip = zipStore(tables.map((t) => ({ name: `${t.name}.csv`, text: toCsv(t.rows) })));
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
        a.download = exportName(D.client.full_name, today);
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        toast(`Đã xuất ${tables.length} bảng.`);
      } catch (err) { toast(viError(err), 'error'); }
    });
  });
}
