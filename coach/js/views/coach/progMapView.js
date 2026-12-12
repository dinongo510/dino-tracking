// DINO-060 — Tab "Bản đồ tăng tiến" trong trang Giai đoạn (mobile + desktop)
import { $, esc, toast, busy, confirmModal, icon } from '../../ui.js';
import { DAY_VI, generateWeeks, sessionDate } from '../../lib/plan.js';
import { loadPlan, updatePhase, insertSessions, batchUpdateBlockItems } from '../../lib/planStore.js';
import {
  PROG_PRESET_OPTIONS,
  intensityTone,
  generatePresetScheme,
  presetIntentSuggestion,
  readCustomProgPresets,
  saveCustomProgPreset,
  buildProgressionRows,
} from '../../lib/progMap.js';

const undoSnapshots = new Map(); // phaseId -> { intent, patches: [{ id, patch }], createdSessionIds: [] }

function cloneRuleWithMain(rule, isMain) {
  const base = rule && typeof rule === 'object' ? structuredClone(rule) : { type: 'none' };
  if (isMain) base.main = true;
  else delete base.main;
  return base;
}

function fmtCellVal(c) {
  if (!c || !c.exists) return '<span class="muted">—</span>';
  const reps = c.reps_min != null
    ? (c.reps_max != null && c.reps_max !== c.reps_min ? `${c.reps_min}–${c.reps_max}` : `${c.reps_min}`)
    : '—';
  const rpe = c.target_rpe != null ? `RPE ${String(c.target_rpe).replace('.', ',')}` : '';
  const kg = c.load_kg != null ? `${String(c.load_kg).replace('.', ',')} kg` : '';
  return `<strong class="pmap-main-val">${c.sets ?? '—'}×${esc(reps)}</strong>`
    + (rpe || kg ? `<span class="pmap-sub-val">${[rpe, kg].filter(Boolean).map(esc).join(' · ')}</span>` : '');
}

export function renderProgressionMapTab(hostEl, { phase, clientId, exById, onReload }) {
  if (!hostEl || !phase) return;
  let model = buildProgressionRows(phase, exById);
  let preview = null; // { presetKey, target, intent, rowSchemes: Map(rowId -> [[sets, reps, rpe], ...]) }
  let editingCell = null; // { rowId, week }

  const pickTargetRows = (target, rows) => {
    if (target === 'all') return rows;
    if (target === 'aux') return rows.filter((r) => !r.isMain);
    const mains = rows.filter((r) => r.isMain);
    return mains.length ? mains : rows.slice(0, 2); // fallback 2 bài đầu nếu chưa gắn "Chính"
  };

  const refreshPhase = async () => {
    const progs = await loadPlan(clientId);
    for (const pr of progs) {
      const f = (pr.phases || []).find((p) => p.id === phase.id);
      if (f) { phase.sessions = f.sessions || []; phase.handover_note = f.handover_note ?? phase.handover_note; break; }
    }
  };

  const draw = () => {
    model = buildProgressionRows(phase, exById);
    const customPresets = readCustomProgPresets();
    const weeks = model.totalWeeks;
    const displayWeeklySets = [...model.weeklySets];

    if (preview) {
      displayWeeklySets.fill(0);
      for (const r of model.rows) {
        const prevScheme = preview.rowSchemes.get(r.rowId);
        for (let i = 0; i < weeks; i += 1) {
          const s = prevScheme ? prevScheme[i]?.[0] : r.cells[i]?.sets;
          if (s) displayWeeklySets[i] += Number(s);
        }
      }
    }
    const maxSets = Math.max(1, ...displayWeeklySets);
    const undoSnap = undoSnapshots.get(phase.id);

    const groupedDays = [];
    for (const r of model.rows) {
      let g = groupedDays[groupedDays.length - 1];
      if (!g || g.dayNo !== r.dayNo) { g = { dayNo: r.dayNo, dayTag: r.dayTag, rows: [] }; groupedDays.push(g); }
      g.rows.push(r);
    }

    hostEl.innerHTML = `
      <div class="card stack" id="pmapTopCard">
        <div>
          <label class="field" style="margin:0">
            <span class="small"><strong>Ý đồ giai đoạn</strong></span>
            <div class="row" style="gap:6px;margin-top:4px">
              <input class="input" id="pmapIntentInput" value="${esc(preview ? preview.intent : (phase.handover_note || ''))}" placeholder="Ví dụ: Tuyến tính 6 tuần: 3×12 → 4×10 → 4×8">
              <button type="button" class="btn btn--ghost small" id="btnPmapSaveIntent">Lưu ý đồ</button>
            </div>
          </label>
        </div>

        <div class="pmap-controls row" style="gap:6px;flex-wrap:wrap;align-items:center">
          <select id="pmapTarget" aria-label="Nhóm bài áp dụng" style="max-width:140px">
            <option value="main"${preview?.target === 'main' ? ' selected' : ''}>Các bài chính</option>
            <option value="aux"${preview?.target === 'aux' ? ' selected' : ''}>Các bài phụ</option>
            <option value="all"${preview?.target === 'all' ? ' selected' : ''}>Tất cả bài</option>
          </select>
          <select id="pmapPresetSel" aria-label="Chọn mẫu tăng tiến" style="flex:1;min-width:170px">
            ${PROG_PRESET_OPTIONS.map(([k, lbl]) => `<option value="${k}"${preview?.presetKey === k ? ' selected' : ''}>${esc(lbl)}</option>`).join('')}
            ${customPresets.length ? `<optgroup label="Mẫu của tôi">${customPresets.map((cp) => `<option value="custom:${esc(cp.id)}"${preview?.presetKey === `custom:${cp.id}` ? ' selected' : ''}>${esc(cp.name)}</option>`).join('')}</optgroup>` : ''}
          </select>
          <button type="button" class="btn btn--primary small" id="btnPmapPreview">Xem trước</button>
          <button type="button" class="btn btn--ghost small" id="btnPmapSaveCustom">Lưu thành mẫu</button>
          <button type="button" class="btn btn--ghost small" id="btnPmapUndo"${undoSnap ? '' : ' disabled'}>Hoàn tác</button>
        </div>

        ${preview ? `
          <div class="card card--hi row row--between" id="pmapPreviewBar" style="gap:8px;flex-wrap:wrap;margin:0">
            <span class="small"><strong>Đang xem trước</strong> · áp dụng cho ${preview.rowSchemes.size} bài (${weeks} tuần)</span>
            <span class="row" style="gap:6px">
              <button type="button" class="btn btn--ghost small" id="btnPmapCancelPreview">Hủy</button>
              <button type="button" class="btn btn--primary small" id="btnPmapApply">Áp dụng mẫu</button>
            </span>
          </div>
        ` : ''}

        <div class="row small muted" style="gap:10px;flex-wrap:wrap">
          <span class="pmap-leg"><i class="pmap-dot pmap-dot--light"></i> Nhẹ (&lt;7,5)</span>
          <span class="pmap-leg"><i class="pmap-dot pmap-dot--med"></i> Vừa (RPE 7,5–8)</span>
          <span class="pmap-leg"><i class="pmap-dot pmap-dot--heavy"></i> Nặng (RPE ≥ 8,5)</span>
        </div>
      </div>

      ${editingCell ? (() => {
        const r = model.rows.find((x) => x.rowId === editingCell.rowId);
        const c = r?.cells[editingCell.week - 1];
        if (!r) return '';
        return `<div class="card card--hi stack" id="pmapCellEditor" style="margin-top:10px">
          <div class="row row--between">
            <strong>${esc(r.exerciseName)} · Tuần ${editingCell.week}</strong>
            <button type="button" class="btn btn--ghost small" id="btnPmapCellClose">Đóng</button>
          </div>
          <div class="pmap-edit-grid">
            <label class="field" style="margin:0"><span class="small">Hiệp</span><input class="input" type="number" min="1" id="ceSets" value="${c?.sets ?? 3}"></label>
            <label class="field" style="margin:0"><span class="small">Lần từ</span><input class="input" type="number" min="1" id="ceRmin" value="${c?.reps_min ?? 10}"></label>
            <label class="field" style="margin:0"><span class="small">đến</span><input class="input" type="number" min="1" id="ceRmax" value="${c?.reps_max ?? c?.reps_min ?? 10}"></label>
            <label class="field" style="margin:0"><span class="small">RPE</span><input class="input" type="number" step="0.5" min="5" max="10" id="ceRpe" value="${c?.target_rpe ?? ''}"></label>
            <label class="field" style="margin:0"><span class="small">Tạ (kg)</span><input class="input" type="number" step="any" min="0" id="ceKg" value="${c?.load_kg ?? ''}"></label>
          </div>
          <div class="row" style="justify-content:flex-end;gap:8px">
            <button type="button" class="btn btn--primary small" id="btnPmapCellSave">Lưu ô</button>
          </div>
        </div>`;
      })() : ''}

      <div class="card" style="padding:10px;margin-top:10px">
        ${!model.rows.length ? '<p class="small muted" style="margin:8px">Giai đoạn chưa có bài tập nào. Thêm buổi ở tab "Danh sách tuần" trước.</p>' : `
          <div class="pmap-wrap">
            <table class="pmap-tbl" id="pmapTable">
              <thead>
                <tr>
                  <th class="pmap-sticky">Bài tập</th>
                  ${Array.from({ length: weeks }, (_, i) => `<th>T${i + 1}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${groupedDays.map((g) => `
                  <tr class="pmap-day-row"><td class="pmap-sticky" colspan="1">${esc(g.dayTag)}</td><td colspan="${weeks}"></td></tr>
                  ${g.rows.map((r) => {
                    const prevScheme = preview?.rowSchemes.get(r.rowId);
                    return `<tr data-pmap-row="${esc(r.rowId)}">
                      <td class="pmap-sticky">
                        <div class="pmap-ex-cell">
                          <span class="pmap-ex-name">${esc(r.exerciseName)}</span>
                          <button type="button" class="btn btn--ghost small pmap-main-btn${r.isMain ? ' is-main' : ''}" data-pmap-main="${esc(r.rowId)}" aria-pressed="${r.isMain}">${r.isMain ? `${icon('check', 11)} Chính` : 'Chính'}</button>
                        </div>
                      </td>
                      ${r.cells.map((c, idx) => {
                        const pv = prevScheme?.[idx];
                        const cellObj = pv ? {
                          exists: true,
                          sets: pv[0],
                          reps_min: pv[1],
                          reps_max: pv[1],
                          target_rpe: pv[2] ?? c.target_rpe,
                          load_kg: c.load_kg,
                          tone: intensityTone(pv[2] ?? c.target_rpe),
                        } : c;
                        const isEdit = editingCell?.rowId === r.rowId && editingCell?.week === c.week;
                        return `<td class="pmap-td">
                          <button type="button" class="pmap-cell pmap-cell--${cellObj.tone}${pv ? ' is-preview' : ''}${isEdit ? ' is-editing' : ''}" data-pmap-cell="${esc(r.rowId)}|${c.week}">
                            ${fmtCellVal(cellObj)}
                          </button>
                        </td>`;
                      }).join('')}
                    </tr>`;
                  }).join('')}
                `).join('')}
                <tr class="pmap-sum-row">
                  <td class="pmap-sticky"><strong>Tổng hiệp</strong></td>
                  ${displayWeeklySets.map((tot, i) => `<td>
                    <div class="pmap-wsum" data-pmap-wsum="${i + 1}">
                      <div class="pmap-wbar-wrap"><div class="pmap-wbar" style="height:${Math.round((tot / maxSets) * 100)}%"></div></div>
                      <span class="small num"><strong>${tot}</strong></span>
                    </div>
                  </td>`).join('')}
                </tr>
              </tbody>
            </table>
          </div>
        `}
      </div>
    `;

    // Bind events
    $('#btnPmapSaveIntent', hostEl)?.addEventListener('click', async (ev) => {
      const val = ($('#pmapIntentInput', hostEl)?.value || '').trim();
      await busy(ev.currentTarget, async () => {
        await updatePhase(phase, { handover_note: val || null });
        phase.handover_note = val || null;
        toast('Đã lưu ý đồ giai đoạn.');
      });
    });

    $('#btnPmapPreview', hostEl)?.addEventListener('click', () => {
      const presetKey = $('#pmapPresetSel', hostEl)?.value || 'linear';
      const target = $('#pmapTarget', hostEl)?.value || 'main';
      const picked = pickTargetRows(target, model.rows);
      if (!picked.length) return toast('Không có bài nào trong nhóm đã chọn.', 'error');
      const custom = String(presetKey).startsWith('custom:')
        ? customPresets.find((x) => `custom:${x.id}` === presetKey)
        : null;
      const rowSchemes = new Map();
      for (const r of picked) {
        const anchor = r.anchorItem || {};
        rowSchemes.set(r.rowId, generatePresetScheme(presetKey, weeks, {
          baseSets: anchor.sets || 3,
          baseReps: anchor.reps_min || 10,
          baseRpe: anchor.target_rpe ?? 7.5,
          customWeeks: custom?.weeks || null,
        }));
      }
      preview = {
        presetKey,
        target,
        intent: presetIntentSuggestion(presetKey, weeks, custom?.name || ''),
        rowSchemes,
      };
      draw();
    });

    $('#btnPmapCancelPreview', hostEl)?.addEventListener('click', () => {
      preview = null;
      draw();
    });

    $('#btnPmapApply', hostEl)?.addEventListener('click', async (ev) => {
      if (!preview) return;
      const existingW2Plus = phase.sessions.some((s) => !s.adhoc && (s.week_no || 1) > 1);
      if (existingW2Plus) {
        const ok = await confirmModal({
          title: 'Áp mẫu tăng tiến?',
          body: `Cập nhật ${preview.rowSchemes.size} bài cho ${weeks} tuần theo mẫu đã chọn. Bạn có thể Hoàn tác 1 bước ngay sau khi áp.`,
          confirmText: 'Áp dụng mẫu',
          cancelText: 'Giữ nguyên',
          danger: false,
        });
        if (!ok) return;
      }

      await busy(ev.currentTarget, async () => {
        const patches = [];
        const undoPatches = [];
        const createdSessionIds = [];
        const prevIntent = phase.handover_note || null;

        // Đảm bảo có buổi cho tuần 2..N nếu mới chỉ có tuần 1
        const existingWeekDays = new Set(phase.sessions.filter((s) => !s.adhoc).map((s) => `${s.week_no}:${s.day_no}`));
        const w1Sessions = phase.sessions.filter((s) => !s.adhoc && (s.week_no || 1) === 1);
        const missingWeekNums = [];
        for (let w = 2; w <= weeks; w += 1) {
          for (const s1 of w1Sessions) {
            if (!existingWeekDays.has(`${w}:${s1.day_no}`)) {
              missingWeekNums.push({ w, s1 });
            }
          }
        }
        if (missingWeekNums.length) {
          const trees = [];
          const byW = new Map();
          for (const { w, s1 } of missingWeekNums) {
            if (!byW.has(w)) byW.set(w, []);
            byW.get(w).push(s1);
          }
          for (const [w, srcList] of byW.entries()) {
            const gen = generateWeeks(srcList, w, { deload: false, phaseStart: phase.start_date });
            trees.push(...gen.filter((g) => g.week_no === w));
          }
          if (trees.length) {
            const inserted = await insertSessions(clientId, phase, trees);
            createdSessionIds.push(...inserted.map((x) => x.id));
            await refreshPhase();
            model = buildProgressionRows(phase, exById);
          }
        }

        const freshRowsById = new Map(model.rows.map((r) => [r.rowId, r]));
        for (const [rowId, schemeArr] of preview.rowSchemes.entries()) {
          const r = freshRowsById.get(rowId);
          if (!r) continue;
          const ruleObj = { type: 'scheme', weeks: schemeArr, ...(r.isMain ? { main: true } : {}) };
          for (let i = 0; i < weeks; i += 1) {
            const c = r.cells[i];
            if (!c?.exists || !c.itemId) continue;
            undoPatches.push({
              id: c.itemId,
              patch: {
                sets: c.sets,
                reps_min: c.reps_min,
                reps_max: c.reps_max,
                target_rpe: c.target_rpe,
                progression_rule: c.progression_rule,
              },
            });
            const [sVal, rVal, rpeVal] = schemeArr[i];
            patches.push({
              id: c.itemId,
              patch: {
                sets: sVal,
                reps_min: rVal,
                reps_max: rVal,
                target_rpe: rpeVal ?? c.target_rpe ?? null,
                progression_rule: ruleObj,
              },
            });
          }
        }

        if (patches.length) await batchUpdateBlockItems(patches);
        const newIntent = ($('#pmapIntentInput', hostEl)?.value || '').trim() || preview.intent;
        if (newIntent !== prevIntent) await updatePhase(phase, { handover_note: newIntent });

        undoSnapshots.set(phase.id, { intent: prevIntent, patches: undoPatches, createdSessionIds });
        preview = null;
        await refreshPhase();
        toast('Đã áp mẫu tăng tiến.');
        draw();
      });
    });

    $('#btnPmapUndo', hostEl)?.addEventListener('click', async (ev) => {
      const snap = undoSnapshots.get(phase.id);
      if (!snap) return;
      await busy(ev.currentTarget, async () => {
        if (snap.patches?.length) await batchUpdateBlockItems(snap.patches);
        if (snap.intent !== undefined) {
          await updatePhase(phase, { handover_note: snap.intent });
          phase.handover_note = snap.intent;
        }
        undoSnapshots.delete(phase.id);
        preview = null;
        await refreshPhase();
        toast('Đã hoàn tác thay đổi gần nhất.');
        draw();
      });
    });

    $('#btnPmapSaveCustom', hostEl)?.addEventListener('click', () => {
      const refRow = model.rows.find((r) => r.isMain) || model.rows[0];
      if (!refRow) return toast('Chưa có bài tập để lưu mẫu.', 'error');
      const weeksArr = refRow.cells.map((c) => [c.sets || 3, c.reps_min || 10, c.target_rpe ?? 7.5]);
      const name = ($('#pmapIntentInput', hostEl)?.value || '').trim() || `Mẫu ${weeks} tuần (${new Date().toLocaleDateString('vi-VN')})`;
      const saved = saveCustomProgPreset(name.slice(0, 48), weeksArr);
      if (saved) {
        toast(`Đã lưu "${saved.name}" vào Mẫu của tôi.`);
        draw();
      }
    });

    hostEl.querySelectorAll('[data-pmap-main]').forEach((b) => {
      b.onclick = async () => {
        const r = model.rows.find((x) => x.rowId === b.dataset.pmapMain);
        if (!r) return;
        const nextMain = !r.isMain;
        const patches = r.cells.filter((c) => c.exists && c.itemId).map((c) => ({
          id: c.itemId,
          patch: { progression_rule: cloneRuleWithMain(c.progression_rule, nextMain) },
        }));
        if (!patches.length) return;
        await busy(b, async () => {
          await batchUpdateBlockItems(patches);
          await refreshPhase();
          toast(nextMain ? `Đã gắn "${r.exerciseName}" là bài chính.` : `Đã bỏ đánh dấu bài chính.`);
          draw();
        });
      };
    });

    hostEl.querySelectorAll('[data-pmap-cell]').forEach((b) => {
      b.onclick = () => {
        const [rowId, wkStr] = b.dataset.pmapCell.split('|');
        editingCell = { rowId, week: Number(wkStr) };
        draw();
      };
    });

    $('#btnPmapCellClose', hostEl)?.addEventListener('click', () => { editingCell = null; draw(); });
    $('#btnPmapCellSave', hostEl)?.addEventListener('click', async (ev) => {
      const r = model.rows.find((x) => x.rowId === editingCell?.rowId);
      const w = editingCell?.week;
      const c = r?.cells[w - 1];
      if (!r || !w) return;
      const sets = Math.max(1, Number($('#ceSets', hostEl)?.value) || 3);
      const reps_min = Math.max(1, Number($('#ceRmin', hostEl)?.value) || 10);
      const reps_max = Math.max(reps_min, Number($('#ceRmax', hostEl)?.value) || reps_min);
      const rpeRaw = $('#ceRpe', hostEl)?.value;
      const kgRaw = $('#ceKg', hostEl)?.value;
      const target_rpe = rpeRaw !== '' ? Number(rpeRaw) : null;
      const load_kg = kgRaw !== '' ? Number(kgRaw) : null;

      await busy(ev.currentTarget, async () => {
        if (!c?.exists || !c.itemId) {
          // Nếu tuần chưa có buổi → tạo buổi cho tuần đó trước
          const anchorSess = phase.sessions.find((s) => !s.adhoc && s.day_no === r.dayNo);
          if (anchorSess) {
            await insertSessions(clientId, phase, [{
              ...anchorSess,
              week_no: w,
              scheduled_on: sessionDate(phase.start_date, w, r.dayNo),
              blocks: anchorSess.blocks || [],
            }]);
            await refreshPhase();
            model = buildProgressionRows(phase, exById);
          }
        }
        const freshRow = model.rows.find((x) => x.rowId === r.rowId) || r;
        const fc = freshRow.cells[w - 1];
        if (!fc?.itemId) { toast('Không tìm thấy bài ở tuần này.', 'error'); return; }

        const schemeArr = freshRow.cells.map((cell, idx) => idx === w - 1
          ? [sets, reps_min, target_rpe]
          : [cell.sets || sets, cell.reps_min || reps_min, cell.target_rpe ?? null]);
        const newRule = { type: 'scheme', weeks: schemeArr, ...(freshRow.isMain ? { main: true } : {}) };

        const undoPatches = freshRow.cells.filter((cell) => cell.exists && cell.itemId).map((cell) => ({
          id: cell.itemId,
          patch: {
            sets: cell.sets, reps_min: cell.reps_min, reps_max: cell.reps_max,
            target_rpe: cell.target_rpe, load_kg: cell.load_kg, progression_rule: cell.progression_rule,
          },
        }));
        const patches = freshRow.cells.filter((cell) => cell.exists && cell.itemId).map((cell) => cell.itemId === fc.itemId
          ? { id: cell.itemId, patch: { sets, reps_min, reps_max, target_rpe, load_kg, progression_rule: newRule } }
          : { id: cell.itemId, patch: { progression_rule: newRule } });

        await batchUpdateBlockItems(patches);
        undoSnapshots.set(phase.id, { intent: phase.handover_note || null, patches: undoPatches, createdSessionIds: [] });
        editingCell = null;
        await refreshPhase();
        toast(`Đã cập nhật Tuần ${w}.`);
        draw();
      });
    });
  };

  draw();
}
