// DINO-029b — Đọc & hiển thị thẻ buổi chạy tự đồng bộ từ đồng hồ qua Intervals.icu (chỉ đọc, schema 0022)
import { sb } from '../supabaseClient.js';
import { esc } from '../ui.js';

const fmtDec = (n) => String(Math.round((Number(n) || 0) * 10) / 10).replace('.', ',');
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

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

const RUN_COLS = 'id, client_id, session_id, source, external_id, name, started_at, distance_m, moving_s, elapsed_s, avg_hr, max_hr, elev_gain_m, created_at';

export async function loadRunImports(clientId) {
  if (!clientId) return [];
  const db = await sb();
  const { data, error } = await db
    .from('run_imports')
    .select(RUN_COLS)
    .eq('client_id', clientId)
    .order('started_at', { ascending: false });
  if (error) return [];
  return data || [];
}

export async function loadRunImportForSession(sessionId) {
  if (!sessionId) return null;
  const db = await sb();
  const { data, error } = await db
    .from('run_imports')
    .select(RUN_COLS)
    .eq('session_id', sessionId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data || null;
}

/** Thẻ hiển thị dữ liệu chạy bộ tự đồng bộ theo schema 0022 (không có cột splits). */
export function renderRunImportCardHtml(ri, { compact = false } = {}) {
  if (!ri) return '';
  const km = Number(ri.distance_m || 0) / 1000;
  const moveOrElapsed = Number(ri.moving_s || ri.elapsed_s || 0);
  const paceSec = ri.distance_m > 0 && moveOrElapsed > 0
    ? Math.round((moveOrElapsed / Number(ri.distance_m)) * 1000)
    : null;
  const sourceLabel = ri.source === 'intervals' || !ri.source
    ? 'Đồng bộ từ đồng hồ (Intervals.icu)'
    : `Đồng bộ từ đồng hồ (${String(ri.source).toUpperCase()})`;
  const dateLabel = ri.started_at
    ? dm(new Date(Date.parse(ri.started_at) + 7 * 3600_000).toISOString().slice(0, 10))
    : '';

  return `
    <div class="card run-import-card" id="runImportCard" style="${compact ? 'margin-top:10px' : 'margin-bottom:12px'}">
      <div class="row row--between" style="gap:8px;flex-wrap:wrap;margin-bottom:6px">
        <strong style="font-size:15px">${esc(sourceLabel)}</strong>
        ${dateLabel ? `<span class="small muted">${dateLabel}</span>` : ''}
      </div>
      ${ri.name ? `<div class="small muted" style="margin-bottom:8px">${esc(ri.name)}</div>` : ''}
      <div class="run-import-metrics">
        <div><span class="small muted">Cự ly</span><strong class="num">${fmtDec(km)} km</strong></div>
        <div><span class="small muted">Chạy / Tổng</span><strong class="num">${fmtDurHMS(ri.moving_s)} / ${fmtDurHMS(ri.elapsed_s)}</strong></div>
        <div><span class="small muted">Pace TB</span><strong class="num">${fmtPaceSec(paceSec)}/km</strong></div>
        <div><span class="small muted">HR TB / Max</span><strong class="num">${ri.avg_hr ? `${ri.avg_hr}` : '—'}${ri.max_hr ? ` / ${ri.max_hr}` : ''} bpm</strong></div>
        ${ri.elev_gain_m > 0 ? `<div><span class="small muted">Độ cao +</span><strong class="num">${Math.round(ri.elev_gain_m)} m</strong></div>` : ''}
      </div>
    </div>
  `;
}
