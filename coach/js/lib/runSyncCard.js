// DINO-029b/029c — Thẻ buổi chạy tự đồng bộ từ đồng hồ qua Intervals.icu (chỉ đọc; schema 0022 + 0024)
// 029c: số liệu chính xác (km 2 số lẻ, h:mm:ss, pace m:ss/km), lưới chỉ số kiểu Strava + bảng split từng km.
import { sb } from '../supabaseClient.js';
import { esc } from '../ui.js';

const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

/** 8020.53 m → "8,02"; 1000 → "1,00" */
export function fmtKm(distM) {
  const km = Math.round((Number(distM) || 0) / 10) / 100;
  return km.toFixed(2).replace('.', ',');
}

export function fmtDurHMS(totalSec) {
  const sec = Math.max(0, Math.round(Number(totalSec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

export function fmtPaceSec(paceSec) {
  const sec = Math.round(Number(paceSec) || 0);
  if (!(sec > 0) || !Number.isFinite(sec)) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Pace (giây/km) từ quãng đường (m) và thời gian (giây) */
export function paceSecPerKm(distM, sec) {
  const d = Number(distM) || 0;
  const t = Number(sec) || 0;
  return d > 0 && t > 0 ? t / (d / 1000) : null;
}

/** Intervals trả cadence của 1 chân → bước/phút = ×2 */
export function cadenceSpm(avgCadence) {
  const c = Number(avgCadence) || 0;
  return c > 0 ? Math.round(c * 2) : null;
}

const RUN_COLS = 'id, client_id, session_id, source, external_id, name, started_at, distance_m, moving_s, elapsed_s, avg_hr, max_hr, elev_gain_m, calories, avg_cadence, avg_speed, max_speed, training_load, device_name, splits, created_at';
const RUN_COLS_OLD = 'id, client_id, session_id, source, external_id, name, started_at, distance_m, moving_s, elapsed_s, avg_hr, max_hr, elev_gain_m, created_at';

async function selectRuns(build) {
  const db = await sb();
  let res = await build(db.from('run_imports').select(RUN_COLS));
  if (res.error) res = await build(db.from('run_imports').select(RUN_COLS_OLD)); // DB chưa có cột 0024
  return res;
}

export async function loadRunImports(clientId) {
  if (!clientId) return [];
  const { data, error } = await selectRuns((q) => q.eq('client_id', clientId).order('started_at', { ascending: false }));
  if (error) return [];
  return data || [];
}

export async function loadRunImportForSession(sessionId) {
  if (!sessionId) return null;
  const { data, error } = await selectRuns((q) => q.eq('session_id', sessionId).order('created_at', { ascending: false }).limit(1).maybeSingle());
  if (error) return null;
  return data || null;
}

/** Chuẩn hóa split: [{km, dist_m, sec, hr, paceSec, fastest}] */
export function normalizeSplits(splits) {
  const arr = Array.isArray(splits) ? splits.filter((s) => Number(s?.dist_m) > 0 && Number(s?.sec) > 0) : [];
  const out = arr.map((s, i) => ({
    km: Number(s.km) || i + 1,
    dist_m: Number(s.dist_m),
    sec: Number(s.sec),
    hr: Number(s.hr) > 0 ? Math.round(Number(s.hr)) : null,
    paceSec: paceSecPerKm(s.dist_m, s.sec),
    fastest: false,
  }));
  const full = out.filter((s) => s.dist_m >= 1000);
  if (full.length) {
    const best = full.reduce((a, b) => (b.paceSec < a.paceSec ? b : a));
    best.fastest = true;
  }
  return out;
}

function metric(label, value, extraClass = '') {
  return `<div class="${extraClass}"><span class="small muted">${esc(label)}</span><strong class="num">${value}</strong></div>`;
}

/** Thẻ hiển thị dữ liệu chạy bộ tự đồng bộ (schema 0022 + 0024). */
export function renderRunImportCardHtml(ri, { compact = false } = {}) {
  if (!ri) return '';
  const dist = Number(ri.distance_m || 0);
  const moving = Number(ri.moving_s || ri.elapsed_s || 0);
  const pace = paceSecPerKm(dist, moving);
  const srcName = ri.source === 'intervals' || !ri.source ? 'Intervals.icu' : String(ri.source).toUpperCase();
  const sourceLabel = `Đồng bộ từ đồng hồ (${srcName})`;
  const device = ri.device_name ? `${esc(ri.device_name)} · ` : '';
  const dateLabel = ri.started_at
    ? dm(new Date(Date.parse(ri.started_at) + 7 * 3600_000).toISOString().slice(0, 10))
    : '';
  const spm = cadenceSpm(ri.avg_cadence);

  const cells = [
    metric('Quãng đường', `${fmtKm(dist)} km`, 'run-metric--hero'),
    metric('Pace TB', `${fmtPaceSec(pace)}/km`, 'run-metric--hero'),
    metric('Thời gian', fmtDurHMS(moving), 'run-metric--hero'),
    ri.avg_hr || ri.max_hr ? metric('HR TB / Max', `${ri.avg_hr || '—'}${ri.max_hr ? ` / ${ri.max_hr}` : ''} bpm`) : '',
    Number(ri.elapsed_s) > 0 ? metric('Tổng thời gian', fmtDurHMS(ri.elapsed_s)) : '',
    Number(ri.elev_gain_m) > 0 ? metric('Độ cao', `+${Math.round(Number(ri.elev_gain_m))} m`) : '',
    Number(ri.calories) > 0 ? metric('Calo', `${Math.round(Number(ri.calories)).toLocaleString('vi-VN')} kcal`) : '',
    spm ? metric('Cadence', `${spm} spm`) : '',
    Number(ri.training_load) > 0 ? metric('Training load', `${Math.round(Number(ri.training_load))}`) : '',
  ].filter(Boolean).join('');

  const splits = normalizeSplits(ri.splits);
  let splitHtml = '';
  if (splits.length) {
    const paces = splits.map((s) => s.paceSec);
    const fast = Math.min(...paces), slow = Math.max(...paces);
    const rows = splits.map((s) => {
      // thanh dài hơn = nhanh hơn (kiểu Strava)
      const pct = slow > fast ? 45 + 55 * ((slow - s.paceSec) / (slow - fast)) : 100;
      const kmLabel = s.dist_m >= 1000 ? String(s.km) : `${fmtKm(s.dist_m)}`;
      return `<tr class="${s.fastest ? 'is-fastest' : ''}">
        <td class="num">${kmLabel}</td>
        <td class="num">${fmtPaceSec(s.paceSec)}</td>
        <td class="run-split-bar"><span style="width:${pct.toFixed(1)}%"></span></td>
        <td class="num">${s.hr ?? '—'}</td>
      </tr>`;
    }).join('');
    splitHtml = `
      <div class="run-splits-table-wrap">
        <div class="row row--between" style="margin:12px 0 6px"><strong style="font-size:14px">Split từng km</strong><span class="small muted">Nhanh nhất được tô sáng</span></div>
        <table class="run-splits">
          <thead><tr><th>Km</th><th>Pace</th><th></th><th>HR</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  return `
    <div class="card run-import-card" id="runImportCard" style="${compact ? 'margin-top:10px' : 'margin-bottom:12px'}">
      <div class="row row--between" style="gap:8px;flex-wrap:wrap;margin-bottom:4px">
        <strong style="font-size:15px">${esc(sourceLabel)}</strong>
        ${dateLabel ? `<span class="small muted">${dateLabel}</span>` : ''}
      </div>
      ${ri.name || ri.device_name ? `<div class="small muted" style="margin-bottom:10px">${device}${esc(ri.name || '')}</div>` : ''}
      <div class="run-import-metrics">${cells}</div>
      ${compact ? '' : splitHtml}
    </div>
  `;
}
