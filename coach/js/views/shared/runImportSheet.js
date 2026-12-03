// DINO-029 — Bottom sheet nhập buổi chạy từ đồng hồ (.gpx / .tcx / .fit) + xem trước SVG + hướng dẫn
import { esc, icon, toast, busy } from '../../ui.js';
import { viError } from '../../supabaseClient.js';
import { loadPlan, loadAdhocSessions } from '../../lib/planStore.js';
import { loadExercises } from '../../lib/exercises.js';
import { parseRunFile, buildRunSplitsSvg, fmtDurHMS, fmtPaceSec, WATCH_EXPORT_GUIDE } from '../../lib/runImport/index.js';
import {
  loadRunImports,
  findDuplicateRunImport,
  findMatchingRunSession,
  saveImportedRun,
} from '../../lib/runImportStore.js';

const fmtDec = (n) => String(Math.round((Number(n) || 0) * 10) / 10).replace('.', ',');
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

export async function openRunImportSheet({
  clientId,
  presetSession = null,
  onSaved = null,
} = {}) {
  document.getElementById('runImportOverlay')?.remove();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const modal = document.createElement('div');
  modal.id = 'runImportOverlay';
  modal.className = 'tools-overlay';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Nhập buổi chạy từ đồng hồ');

  modal.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:16px">Nhập buổi chạy từ đồng hồ</strong>
        <button type="button" class="btn btn--ghost small" id="btnRunImportClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body stack" id="runImportBody" style="gap:12px">
        <div class="card" style="margin:0">
          <p class="small muted" style="margin:0 0 10px">Chọn file <strong>.gpx</strong>, <strong>.tcx</strong> hoặc <strong>.fit</strong> (≤ 15 MB). Chỉ số liệu và split được lưu — tọa độ GPS không rời khỏi máy bạn.</p>
          <label class="btn btn--primary btn--block" style="cursor:pointer">
            Chọn file .gpx / .tcx / .fit
            <input type="file" id="inpRunFile" accept=".gpx,.tcx,.fit" hidden>
          </label>
          <div id="runParseStatus" class="small" style="margin-top:8px"></div>
        </div>

        <div id="runPreviewSlot"></div>

        <details class="card" id="runHelpBox" style="margin:0">
          <summary style="cursor:pointer;font-weight:600;font-size:14px">Cách lấy file từ đồng hồ (Zepp · Strava · Garmin)</summary>
          <div class="stack" style="gap:8px;margin-top:8px">
            ${WATCH_EXPORT_GUIDE.map((g) => `
              <div>
                <strong class="small">${esc(g.app)}</strong>
                <ol class="small muted" style="margin:4px 0 0;padding-left:18px;line-height:1.5">
                  ${g.steps.map((st) => `<li>${esc(st)}</li>`).join('')}
                </ol>
              </div>
            `).join('')}
            <p class="small muted" style="margin:4px 0 0;font-style:italic">Lưu ý: Dino kiểm tra lại các bước theo app thật trên điện thoại của bạn nếu menu ứng dụng có thay đổi.</p>
          </div>
        </details>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  let closed = false;
  let parsed = null;
  let allSessions = [];
  let existingRuns = [];
  let exById = new Map();

  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOverflow;
    modal.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  modal.querySelector('#btnRunImportClose').onclick = close;
  modal.onclick = (e) => { if (e.target === modal) close(); };

  // Nạp ngầm danh sách buổi & lịch sử để gợi ý gắn buổi + phát hiện trùng
  Promise.all([
    loadPlan(clientId, { publishedOnly: true }).catch(() => []),
    loadAdhocSessions(clientId).catch(() => []),
    loadRunImports(clientId).catch(() => []),
    loadExercises().catch(() => []),
  ]).then(([progs, adhoc, runs, exs]) => {
    if (closed) return;
    allSessions = [...progs.flatMap((p) => p.phases.flatMap((ph) => ph.sessions || [])), ...adhoc];
    existingRuns = runs;
    exById = new Map(exs.map((e) => [e.id, e]));
  });

  const statusEl = modal.querySelector('#runParseStatus');
  const previewEl = modal.querySelector('#runPreviewSlot');

  const renderPreview = () => {
    if (!parsed) { previewEl.innerHTML = ''; return; }
    const km = parsed.distanceM / 1000;
    const matched = presetSession || findMatchingRunSession(allSessions, parsed.vnDate);
    const dup = findDuplicateRunImport(existingRuns, parsed.startedAt);
    const dayLabel = dm(parsed.vnDate || '');

    previewEl.innerHTML = `
      <div class="card card--hi" id="runImportPreview" style="margin:0">
        <div class="row row--between" style="margin-bottom:8px">
          <strong>Xem trước (${esc(parsed.source.toUpperCase())})</strong>
          <span class="small muted">${dayLabel || 'Hôm nay'}</span>
        </div>

        ${dup ? `<div class="card card--flag small" id="runDupWarn" style="margin:0 0 10px;padding:10px;color:var(--warn)">Phát hiện buổi chạy tương tự lúc ${new Date(dup.started_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} (±2 phút) — kiểm tra trước khi lưu để tránh trùng.</div>` : ''}

        <div class="run-import-metrics">
          <div><span class="small muted">Quãng đường</span><strong class="num">${fmtDec(km)} km</strong></div>
          <div><span class="small muted">Chạy / Tổng</span><strong class="num">${fmtDurHMS(parsed.movingS)} / ${fmtDurHMS(parsed.elapsedS)}</strong></div>
          <div><span class="small muted">Pace TB</span><strong class="num">${fmtPaceSec(parsed.avgPaceSec)}/km</strong></div>
          <div><span class="small muted">HR TB / Max</span><strong class="num">${parsed.avgHr ?? '—'}${parsed.maxHr ? ` / ${parsed.maxHr}` : ''} bpm</strong></div>
          <div><span class="small muted">Độ cao +</span><strong class="num">${Math.round(parsed.elevGainM)} m</strong></div>
        </div>

        ${parsed.splits?.length ? `<div style="margin-top:10px">${buildRunSplitsSvg(parsed.splits)}</div>` : ''}

        <div class="stack" style="gap:6px;margin-top:12px" id="runAttachOpts">
          ${matched ? `
            <label class="row small" style="gap:8px;cursor:pointer">
              <input type="radio" name="runTarget" value="attach" checked>
              <span>Gắn vào buổi chạy hôm ${dayLabel} (<strong>${esc(matched.title || 'Chạy bộ')}</strong>)</span>
            </label>
          ` : ''}
          <label class="row small" style="gap:8px;cursor:pointer">
            <input type="radio" name="runTarget" value="adhoc" ${matched ? '' : 'checked'}>
            <span>Tạo buổi tự do Chạy bộ (${dayLabel || 'hôm nay'})</span>
          </label>
        </div>

        <button type="button" class="btn btn--primary btn--block" id="btnSaveRunImport" style="margin-top:12px">Lưu buổi chạy</button>
      </div>
    `;

    previewEl.querySelector('#btnSaveRunImport').onclick = async (e) => {
      const modeVal = previewEl.querySelector('input[name="runTarget"]:checked')?.value || 'adhoc';
      const target = (modeVal === 'attach' && matched) ? matched : null;
      await busy(e.currentTarget, async () => {
        try {
          const out = await saveImportedRun({
            clientId,
            parsed,
            targetSession: target,
            exById,
          });
          toast('Đã lưu buổi chạy và cập nhật thống kê!');
          close();
          onSaved?.(out);
        } catch (err) {
          toast(viError(err), 'error');
        }
      });
    };
  };

  modal.querySelector('#inpRunFile').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    parsed = null;
    previewEl.innerHTML = '<div class="skel skel--chart"></div>';
    statusEl.className = 'small muted';
    statusEl.textContent = `Đang đọc ${file.name}…`;
    try {
      const res = await parseRunFile(file);
      if (closed) return;
      parsed = res;
      if (typeof window !== 'undefined') window.__lastParsedRun = res;
      statusEl.className = 'small';
      statusEl.style.color = 'var(--ok)';
      statusEl.textContent = `Đã đọc xong ${file.name}.`;
      renderPreview();
    } catch (err) {
      if (closed) return;
      previewEl.innerHTML = '';
      statusEl.className = 'small';
      statusEl.style.color = 'var(--danger)';
      statusEl.textContent = err?.message || 'File không hợp lệ hoặc bị hỏng.';
    }
  };
}
