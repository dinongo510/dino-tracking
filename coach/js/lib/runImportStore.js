// DINO-029 — Lưu/đọc run_imports, tự động ghi set_logs khối run & render thẻ Chạy bộ dùng chung
import { sb } from '../supabaseClient.js';
import { esc } from '../ui.js';
import { loadExercises } from './exercises.js';
import { createAdhocSession } from './planStore.js';
import { todayISO } from './plan.js';
import { buildRunSplitsSvg, fmtDurHMS, fmtPaceSec } from './runImport/index.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
const fmtDec = (n) => String(Math.round((Number(n) || 0) * 10) / 10).replace('.', ',');
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

export async function loadRunImports(clientId) {
  const db = await sb();
  const { data, error } = await db
    .from('run_imports')
    .select('id, client_id, session_id, source, started_at, distance_m, moving_s, elapsed_s, avg_hr, max_hr, elev_gain_m, splits, created_at')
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
    .select('id, client_id, session_id, source, started_at, distance_m, moving_s, elapsed_s, avg_hr, max_hr, elev_gain_m, splits, created_at')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return data || null;
}

export function findDuplicateRunImport(existingRuns = [], startedAtIso) {
  if (!startedAtIso) return null;
  const t = Date.parse(startedAtIso);
  if (!Number.isFinite(t)) return null;
  return (existingRuns || []).find((r) => {
    const rt = Date.parse(r.started_at || '');
    return Number.isFinite(rt) && Math.abs(rt - t) <= 120_000;
  }) || null;
}

/** Kiểm tra danh sách buổi xem buổi nào trùng ngày VN và có khối run (hoặc session_type === 'run'). */
export function findMatchingRunSession(sessions = [], vnDate) {
  if (!vnDate) return null;
  const sameDay = (sessions || []).filter((s) => s.scheduled_on === vnDate);
  return sameDay.find((s) => (s.blocks || []).some((b) => b.block_type === 'run'))
    || sameDay.find((s) => s.session_type === 'run')
    || null;
}

async function pickRunExerciseId() {
  const exs = await loadExercises().catch(() => []);
  const runEx = exs.find((e) => e.category === 'run')
    || exs.find((e) => /run|chạy|z2/i.test(`${e.name_en || ''} ${e.name_vi || ''}`))
    || exs[0];
  return runEx?.id || null;
}

export async function saveImportedRun({
  clientId,
  parsed,
  targetSession = null,
  exById = null,
} = {}) {
  const db = await sb();
  const runDate = parsed.vnDate || todayISO();
  let sessionId = targetSession?.id || null;
  let runItemId = null;
  let runExId = null;

  if (targetSession) {
    for (const b of (targetSession.blocks || [])) {
      for (const it of (b.items || [])) {
        const ex = exById?.get?.(it.exercise_id);
        if (b.block_type === 'run' || ex?.category === 'run' || (it.distance_m && !it.reps_min)) {
          runItemId = it.id;
          runExId = it.exercise_id;
          break;
        }
      }
      if (runItemId) break;
    }
    // Nếu session có session_type='run' nhưng chưa có item run nào -> gắn vào item đầu tiên nếu có
    if (!runItemId && targetSession.blocks?.[0]?.items?.[0]) {
      runItemId = targetSession.blocks[0].items[0].id;
      runExId = targetSession.blocks[0].items[0].exercise_id;
    }
  } else {
    const exId = await pickRunExerciseId();
    if (!exId) throw new Error('Chưa có bài chạy nào trong thư viện để tạo buổi tập.');
    const created = await createAdhocSession(clientId, {
      scheduled_on: runDate,
      title: `Chạy bộ ${dm(runDate)}`,
      session_type: 'run',
      mode: 'self',
      blocks: [{
        block_type: 'run',
        items: [{
          exercise_id: exId,
          sets: 1,
          distance_m: parsed.distanceM,
          duration_sec: parsed.movingS,
        }],
      }],
    });
    sessionId = created.id;
    runItemId = created.blocks?.[0]?.items?.[0]?.id || null;
    runExId = exId;
  }

  if (runItemId) {
    await db.from('set_logs').upsert({
      client_id: clientId,
      block_item_id: runItemId,
      exercise_id: runExId,
      set_no: 1,
      distance_m: Math.round(parsed.distanceM),
      duration_sec: Math.round(parsed.movingS),
      avg_hr: parsed.avgHr ?? null,
      done: true,
      logged_at: parsed.startedAt || new Date().toISOString(),
    }, { onConflict: 'block_item_id,set_no' });
  }

  await db.from('session_feedback').upsert({
    client_id: clientId,
    session_id: sessionId,
    completed: true,
  }, { onConflict: 'session_id' });

  const row = {
    client_id: clientId,
    session_id: sessionId,
    source: parsed.source,
    started_at: parsed.startedAt,
    distance_m: parsed.distanceM,
    moving_s: parsed.movingS,
    elapsed_s: parsed.elapsedS,
    avg_hr: parsed.avgHr ?? null,
    max_hr: parsed.maxHr ?? null,
    elev_gain_m: parsed.elevGainM ?? 0,
    splits: parsed.splits || [],
  };
  const saved = must(await db.from('run_imports').insert(row).select().single());
  return { runImport: saved, sessionId };
}

/** Thẻ hiển thị dữ liệu chạy bộ đã nhập từ GPX/TCX/FIT (dùng ở log buổi tập, review coach, Tiến độ). */
export function renderRunImportCardHtml(ri, { compact = false } = {}) {
  if (!ri) return '';
  const km = Number(ri.distance_m || 0) / 1000;
  const paceSec = ri.distance_m > 0 && ri.moving_s > 0 ? Math.round((ri.moving_s / ri.distance_m) * 1000) : null;
  const splits = Array.isArray(ri.splits) ? ri.splits : [];
  const srcLabel = String(ri.source || 'gpx').toUpperCase();

  return `
    <div class="card run-import-card" id="runImportCard" style="${compact ? 'margin-top:10px' : 'margin-bottom:12px'}">
      <div class="row row--between" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <strong style="font-size:15px">Chạy bộ (nhập từ ${esc(srcLabel)})</strong>
        ${ri.started_at ? `<span class="small muted">${dm(new Date(Date.parse(ri.started_at) + 7 * 3600_000).toISOString().slice(0, 10))}</span>` : ''}
      </div>
      <div class="run-import-metrics">
        <div><span class="small muted">Cự ly</span><strong class="num">${fmtDec(km)} km</strong></div>
        <div><span class="small muted">Chạy / Tổng</span><strong class="num">${fmtDurHMS(ri.moving_s)} / ${fmtDurHMS(ri.elapsed_s)}</strong></div>
        <div><span class="small muted">Pace TB</span><strong class="num">${fmtPaceSec(paceSec)}/km</strong></div>
        <div><span class="small muted">HR TB / Max</span><strong class="num">${ri.avg_hr ? `${ri.avg_hr}` : '—'}${ri.max_hr ? ` / ${ri.max_hr}` : ''} bpm</strong></div>
        ${ri.elev_gain_m > 0 ? `<div><span class="small muted">Độ cao +</span><strong class="num">${Math.round(ri.elev_gain_m)} m</strong></div>` : ''}
      </div>
      ${splits.length ? `
        <div style="margin-top:10px">
          ${buildRunSplitsSvg(splits)}
          <div class="run-splits-table-wrap">
            <table class="chart-table small" style="width:100%;margin-top:6px">
              <thead><tr><th>Km</th><th>Pace</th><th>HR TB</th></tr></thead>
              <tbody>
                ${splits.map((s) => `<tr><td>${esc(String(s.km))}</td><td class="num">${fmtPaceSec(s.pace_sec)}/km</td><td class="num">${s.avg_hr ? `${s.avg_hr} bpm` : '—'}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}
    </div>
  `;
}
