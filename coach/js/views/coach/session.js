// DINO-009 — Soạn 1 buổi tập (Coach): khối → bài, tải/RPE/%1RM, quy tắc tăng tải, corrective từ OHSA, HYROX
import { render, $, esc, toast, busy, confirmModal, icon } from '../../ui.js';
import { viError } from '../../supabaseClient.js';
import { SESSION_MODE_VI } from '../../lib/packages.js';
import { coachTabs } from './home.js';
import { loadExercises, filterExercises, exerciseNameHtml, exName, norm, CATEGORY_VI, vi } from '../../lib/exercises.js';
import { DAY_VI, SESSION_TYPE_VI, BLOCK_VI, BLOCK_FIELDS, RULE_VI, ruleKey, ruleFromKey, sessionDate, correctiveFromOhsa, interleaveCompromised, itemSummary } from '../../lib/plan.js';
import { loadSession, saveSession, deleteSessions, latestOhsa } from '../../lib/planStore.js';
import { setLeaveGuard } from '../../router.js';
import { isDesktop } from '../../lib/desktop.js';

const clone = (x) => structuredClone(x);
const BF_VI = { rounds: 'Số vòng', work_sec: 'Làm (giây)', rest_sec: 'Nghỉ giữa vòng (giây)', time_cap_sec: 'Thời gian (giây)' };
const F_VI = { sets: 'Hiệp', reps_min: 'Reps từ', reps_max: 'đến', load_kg: 'Tạ (kg)', pct_1rm: '%1RM', target_rpe: 'RPE', rest_sec: 'Nghỉ (giây)', tempo: 'Nhịp (tempo)', distance_m: 'Cự ly (m)', duration_sec: 'Thời lượng (giây)', target_pace: 'Pace (ph/km)', hr_zone: 'Vùng tim' };
const TEXT_F = new Set(['tempo', 'target_pace']);
const RUN_F = ['sets', 'distance_m', 'duration_sec', 'target_pace', 'hr_zone', 'rest_sec'];
const STR_F = ['sets', 'reps_min', 'reps_max', 'load_kg', 'pct_1rm', 'target_rpe', 'rest_sec', 'tempo'];
const TIMED_F = ['sets', 'reps_min', 'reps_max', 'duration_sec', 'distance_m', 'load_kg', 'target_rpe', 'rest_sec'];

function fieldsFor(block, ex) {
  if (ex?.category === 'run' || block.block_type === 'run') return RUN_F;
  if (['hyrox', 'corrective', 'circuit', 'emom', 'amrap', 'for_time'].includes(block.block_type) || ['hyrox', 'conditioning', 'corrective', 'mobility'].includes(ex?.category)) return TIMED_F;
  return STR_F;
}
const blankItem = (exId) => ({ exercise_id: exId, sets: 3, reps_min: 8, reps_max: 12, rest_sec: 90, progression_rule: { type: 'none' } });

export async function coachSessionView({ params }) {
  coachTabs();
  const [{ session, phase }, exList] = await Promise.all([loadSession(params.id), loadExercises()]);
  const exById = new Map(exList.map((e) => [e.id, e]));
  let cur = clone(session), prev = clone(session), dirty = false;
  const back = phase ? `#/coach/client/${session.client_id}/plan?phase=${phase.id}` : `#/coach/client/${session.client_id}/plan`;
  const mark = () => { dirty = true; $('#save').classList.add('btn--primary'); $('#save').textContent = 'Lưu buổi •'; };
  let openItemKey = null;
  const advOpen = new Set();

  setLeaveGuard(() => dirty ? {
    title: 'Thay đổi chưa lưu',
    body: 'Bạn có thay đổi trong buổi tập chưa lưu. Rời khỏi trang sẽ mất các thay đổi này.',
    confirmText: 'Rời đi',
    cancelText: 'Ở lại',
  } : null);

  render(`
    <div class="row row--between" style="flex-wrap:wrap;gap:6px;margin-bottom:8px">
      <a class="btn btn--ghost small" href="${back}" id="back">← ${esc(phase?.name || 'Giáo án')}</a>
      <a class="btn btn--ghost small" href="#/coach/review/${session.id}">Xem kết quả khách ghi →</a>
    </div>
    <div class="row row--between"><h1 style="margin:0">Tuần ${session.week_no} · ${DAY_VI[session.day_no - 1]}</h1>
      ${phase?.status !== 'draft' ? '<span class="badge badge--ok">Khách đang thấy</span>' : '<span class="badge">Nháp</span>'}</div>
    <div class="card stack">
      <label class="field"><span>Tên buổi</span><input class="input" id="st" value="${esc(cur.title || '')}"></label>
      <div class="row"><label class="field" style="flex:1"><span>Ngày</span><select id="sd">${DAY_VI.map((d, i) => `<option value="${i + 1}"${i + 1 === cur.day_no ? ' selected' : ''}>${d}</option>`).join('')}</select></label>
        <label class="field" style="flex:1"><span>Loại</span><select id="sy">${Object.entries(SESSION_TYPE_VI).map(([k, l]) => `<option value="${k}"${k === cur.session_type ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <label class="field"><span>Ai ghi buổi này?</span><select id="sm">${Object.entries(SESSION_MODE_VI).map(([k, l]) => `<option value="${k}"${k === (cur.mode || 'self') ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field"><span>Lời dặn của coach cho buổi này</span><textarea id="sn" rows="2">${esc(cur.coach_note || '')}</textarea></label>
    </div>
    <div id="blocks"></div>
    <div class="row" style="gap:6px;flex-wrap:wrap;margin:8px 0 110px">
      <select id="nbt">${Object.entries(BLOCK_VI).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <button class="btn" id="addB">+ Thêm khối</button>
      <button class="btn btn--ghost" id="delS" style="margin-left:auto">Xóa buổi</button>
    </div>
    <div class="session-save-bar"><button class="btn" id="save" style="width:100%">Lưu buổi</button></div>

    <dialog id="dex"><div class="stack" style="min-width:min(90vw,520px)">
      <h2 style="margin:0">Chọn bài tập</h2>
      <input class="input" id="exq" placeholder="Gõ tên bài (không cần dấu)…" autocomplete="off">
      <select id="exc"><option value="">Mọi nhóm</option>${Object.entries(CATEGORY_VI).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
      <ul class="list" id="exl" style="max-height:50vh;overflow:auto"></ul>
      <button class="btn btn--ghost" data-close>Đóng</button>
    </div></dialog>`);

  $('#st').oninput = (e) => { cur.title = e.target.value; mark(); };
  $('#sn').oninput = (e) => { cur.coach_note = e.target.value || null; mark(); };
  $('#sy').onchange = (e) => { cur.session_type = e.target.value; mark(); };
  $('#sm').onchange = (e) => { cur.mode = e.target.value; mark(); };
  $('#sd').onchange = (e) => { cur.day_no = +e.target.value; cur.scheduled_on = sessionDate(phase.start_date, cur.week_no, cur.day_no); mark(); drawBlocks(); };
  $('#back').onclick = async (e) => {
    if (!dirty) return;
    e.preventDefault();
    const href = e.currentTarget.getAttribute('href');
    if (await confirmModal({ title: 'Bỏ thay đổi?', body: 'Buổi này chưa được lưu. Rời đi sẽ mất các thay đổi.', confirmText: 'Bỏ thay đổi', cancelText: 'Ở lại' })) { dirty = false; location.hash = href; }
  };

  // ---------- Vẽ khối & bài ----------
  function drawBlocks() {
    const desk = isDesktop();
    $('#blocks').innerHTML = cur.blocks.map((b, bi) => `
      <div class="card" data-blk="${bi}">
        <div class="row row--between" style="gap:6px;flex-wrap:wrap">
          <select data-bk="block_type" style="max-width:150px">${Object.entries(BLOCK_VI).map(([k, l]) => `<option value="${k}"${k === b.block_type ? ' selected' : ''}>${l}</option>`).join('')}</select>
          <input class="input" data-bk="label" value="${esc(b.label || '')}" placeholder="Nhãn (A, B…)" style="max-width:110px">
          <span style="flex:1"></span>
          <button class="btn btn--ghost small" data-bmv="-1" ${bi === 0 ? 'disabled' : ''} aria-label="Lên">↑</button>
          <button class="btn btn--ghost small" data-bmv="1" ${bi === cur.blocks.length - 1 ? 'disabled' : ''} aria-label="Xuống">↓</button>
          <button class="btn btn--ghost small" data-bdel aria-label="Xóa khối" style="display:inline-flex;align-items:center;justify-content:center">${icon('close', 14)}</button>
        </div>
        ${BLOCK_FIELDS[b.block_type].length ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">${BLOCK_FIELDS[b.block_type].map((k) => `
          <label class="field" style="flex:1;min-width:110px"><span>${BF_VI[k]}</span><input class="input" type="number" min="0" data-bk="${k}" value="${b[k] ?? ''}"></label>`).join('')}</div>` : ''}
        <input class="input" data-bk="note" value="${esc(b.note || '')}" placeholder="Ghi chú khối (không bắt buộc)" style="margin-top:8px">
        ${desk ? blockTableHtml(b, bi) : `<div class="stack" style="margin-top:8px">${b.items.map((it, ii) => itemHtml(b, it, ii, bi)).join('') || '<p class="small muted">Chưa có bài.</p>'}</div>`}
        <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px">
          <button class="btn small" data-addi>+ Bài</button>
          ${b.block_type === 'corrective' ? '<button class="btn btn--ghost small" data-ohsa>Lấy từ OHSA gần nhất</button>' : ''}
          ${b.block_type === 'hyrox' ? '<button class="btn btn--ghost small" data-cmp>Chèn chạy compromised</button>' : ''}
        </div>
      </div>`).join('') || '<div class="card"><p class="muted">Buổi chưa có khối nào. Chọn loại khối rồi bấm "+ Thêm khối".</p></div>';
  }
  function blockTableHtml(b) {
    if (!b.items.length) return '<p class="small muted" style="margin-top:8px">Chưa có bài.</p>';
    const numIn = (it, k, ph = '') => `<input class="input ses-in" data-ik="${k}" type="number" step="any" min="0" value="${esc(it[k] ?? '')}" placeholder="${ph}">`;
    const txtIn = (it, k, ph = '') => `<input class="input ses-in" data-ik="${k}" value="${esc(it[k] ?? '')}" placeholder="${ph}">`;
    return `<div class="ses-tbl-wrap"><table class="ses-tbl">
      <thead><tr><th>Bài</th><th>Hiệp</th><th>Reps / Thời lượng</th><th>Tạ / Cự ly</th><th>RPE</th><th>Nghỉ</th><th>Nhịp</th><th>Tăng tải</th><th>Ghi chú</th><th></th></tr></thead>
      <tbody>${b.items.map((it, ii) => {
        const ex = exById.get(it.exercise_id);
        const rk = ruleKey(it.progression_rule, cur.day_no);
        const fs = fieldsFor(b, ex);
        const repCell = fs.includes('duration_sec')
          ? `<div class="row" style="gap:4px">${numIn(it, 'duration_sec', 'giây')}</div>`
          : `<div class="row" style="gap:4px;flex-wrap:nowrap">${numIn(it, 'reps_min', 'từ')}<span>–</span>${numIn(it, 'reps_max', 'đến')}</div>`;
        const loadCell = fs.includes('distance_m') && !fs.includes('load_kg')
          ? numIn(it, 'distance_m', 'm')
          : numIn(it, 'load_kg', 'kg');
        return `<tr data-it="${ii}">
          <td><button class="btn btn--ghost small" data-pick data-wrap-ok style="justify-content:flex-start;text-align:left;white-space:normal;height:auto;line-height:1.25;padding:4px 6px;font-size:12.5px;min-width:130px">${ex ? esc(exName(ex)) : '<em>Chọn bài…</em>'}</button></td>
          <td>${numIn(it, 'sets', '3')}</td>
          <td>${repCell}</td>
          <td>${loadCell}</td>
          <td>${numIn(it, 'target_rpe', '7.5')}</td>
          <td>${numIn(it, 'rest_sec', '75')}</td>
          <td>${fs.includes('tempo') ? txtIn(it, 'tempo', '2/0/2') : '<span class="muted">—</span>'}</td>
          <td><select data-rule style="min-width:110px;padding:4px 6px;min-height:34px;font-size:12px">${Object.entries(RULE_VI).map(([k, l]) => `<option value="${k}"${k === rk ? ' selected' : ''}>${l}</option>`).join('')}</select></td>
          <td>${txtIn(it, 'note', 'Ghi chú')}</td>
          <td style="white-space:nowrap">
            <button class="btn btn--ghost small" data-imv="-1" ${ii === 0 ? 'disabled' : ''}>↑</button>
            <button class="btn btn--ghost small" data-imv="1" ${ii === b.items.length - 1 ? 'disabled' : ''}>↓</button>
            <button class="btn btn--ghost small" data-idel aria-label="Xóa bài">${icon('close', 14)}</button>
          </td>
        </tr>${it.progression_rule?.type === 'scheme' ? `<tr class="ses-tbl-sub" data-it="${ii}"><td colspan="10">${schemeGridHtml(it)}</td></tr>` : ''}`;
      }).join('')}</tbody>
    </table></div>`;
  }
  function schemeGridHtml(it) {
    if (it.progression_rule?.type !== 'scheme') return '';
    const wks = Array.isArray(it.progression_rule.weeks) ? it.progression_rule.weeks : [];
    const n = Math.max(phase?.weeks || wks.length || 4, wks.length, 1);
    const fallback = wks[wks.length - 1] || [it.sets || 3, it.reps_min || 10];
    return `<div style="margin-top:6px" data-scheme-box>
      <div class="small muted" style="margin-bottom:4px">Hiệp × lần theo tuần (không deload tuần có lịch này):</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:6px">
        ${Array.from({ length: n }, (_, wi) => {
          const pair = Array.isArray(wks[wi]) ? wks[wi] : fallback;
          const sVal = pair[0] ?? it.sets ?? 3;
          const rVal = pair[1] ?? it.reps_min ?? 10;
          return `<div class="row" style="gap:4px;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:4px 6px">
            <span class="small muted" style="min-width:22px">T${wi + 1}</span>
            <input class="input num" data-scheme-w="${wi}" data-scheme-f="0" type="number" min="1" max="20" value="${esc(sVal)}" aria-label="Tuần ${wi + 1} hiệp" style="width:40px;padding:4px;text-align:center">
            <span class="small muted">×</span>
            <input class="input num" data-scheme-w="${wi}" data-scheme-f="1" type="number" min="1" max="200" value="${esc(rVal)}" aria-label="Tuần ${wi + 1} lần" style="width:44px;padding:4px;text-align:center">
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }
  function itemHtml(b, it, ii, bi) {
    const ex = exById.get(it.exercise_id);
    const rk = ruleKey(it.progression_rule, cur.day_no);
    const key = `${bi}:${ii}`;
    const isOpen = openItemKey === key;
    const allFields = fieldsFor(b, ex);
    const coreFields = allFields.filter((k) => k !== 'pct_1rm' && k !== 'tempo');
    const advFields = allFields.filter((k) => k === 'pct_1rm' || k === 'tempo');
    const isAdvOpen = advOpen.has(key) || it.progression_rule?.type === 'scheme';
    const summary = itemSummary(it);

    return `<div class="card session-item-card${isOpen ? ' is-open' : ''}" style="background:var(--bg);margin:0;padding:10px 12px" data-it="${ii}">
      <div class="row" style="gap:6px;flex-wrap:nowrap;align-items:center">
        <button type="button" class="btn btn--ghost small session-item-toggle" data-it-toggle="${key}" aria-expanded="${isOpen}" style="flex:1;min-width:0;justify-content:flex-start;text-align:left;white-space:normal;height:auto;line-height:1.3;padding:4px 6px">
          <span style="min-width:0;flex:1">
            <strong style="display:block;font-size:13.5px">${ex ? esc(exName(ex)) : '<em>Chọn bài…</em>'}</strong>
            <span class="small muted" style="display:block" data-sum>${esc(summary || 'Chạm để nhập thông số')}</span>
          </span>
          <span class="muted small" style="flex:none;margin-left:6px">${isOpen ? '▲' : '▼'}</span>
        </button>
        <button class="btn btn--ghost small" data-imv="-1" ${ii === 0 ? 'disabled' : ''}>↑</button>
        <button class="btn btn--ghost small" data-imv="1" ${ii === b.items.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn btn--ghost small" data-idel aria-label="Xóa bài" style="display:inline-flex;align-items:center;justify-content:center">${icon('close', 14)}</button>
      </div>
      ${isOpen ? `<div class="session-item-body" style="margin-top:8px">
        <div class="row" style="margin-bottom:6px">
          <button type="button" class="btn btn--ghost small" data-pick style="font-size:12px">Đổi bài: ${ex ? esc(exName(ex)) : 'Chọn bài…'}</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:6px">
          ${coreFields.map((k) => `<label class="field" style="margin:0"><span class="small">${F_VI[k]}</span><input class="input" data-ik="${k}" ${TEXT_F.has(k) ? '' : 'type="number" step="any" min="0"'} value="${esc(it[k] ?? '')}"></label>`).join('')}
        </div>
        <input class="input" data-ik="note" value="${esc(it.note || '')}" placeholder="Ghi chú bài" style="margin-top:6px">
        <details class="item-advanced" data-adv="${key}"${isAdvOpen ? ' open' : ''} style="margin-top:8px">
          <summary class="small muted" style="cursor:pointer">Thêm tuỳ chọn (%1RM, nhịp, tăng tải)</summary>
          <div style="margin-top:6px">
            ${advFields.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:6px;margin-bottom:6px">
              ${advFields.map((k) => `<label class="field" style="margin:0"><span class="small">${F_VI[k]}</span><input class="input" data-ik="${k}" ${TEXT_F.has(k) ? '' : 'type="number" step="any" min="0"'} value="${esc(it[k] ?? '')}"></label>`).join('')}
            </div>` : ''}
            <select data-rule style="width:100%">${Object.entries(RULE_VI).map(([k, l]) => `<option value="${k}"${k === rk ? ' selected' : ''}>${l}</option>`).join('')}</select>
            ${schemeGridHtml(it)}
          </div>
        </details>
      </div>` : ''}
    </div>`;
  }

  // ---------- Sự kiện (ủy quyền) ----------
  const where = (el) => { const bEl = el.closest('[data-blk]'), iEl = el.closest('[data-it]'); return { bi: bEl ? +bEl.dataset.blk : -1, ii: iEl ? +iEl.dataset.it : -1, iEl }; };
  const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
  $('#blocks').addEventListener('toggle', (e) => {
    const adv = e.target?.dataset?.adv;
    if (adv) { if (e.target.open) advOpen.add(adv); else advOpen.delete(adv); }
  }, true);
  $('#blocks').addEventListener('input', (e) => {
    const t = e.target, { bi, ii, iEl } = where(t);
    if (bi < 0) return;
    const b = cur.blocks[bi];
    const val = t.type === 'number' ? (t.value === '' ? null : Number(t.value)) : (t.value.trim() || null);
    if (t.dataset.ik) {
      b.items[ii][t.dataset.ik] = val;
      const sumEl = iEl?.querySelector('[data-sum]');
      if (sumEl) sumEl.textContent = itemSummary(b.items[ii]) || 'Chạm để nhập thông số';
      mark();
    }
    else if (t.dataset.schemeW !== undefined) {
      const it = b.items[ii];
      const wi = +t.dataset.schemeW, fi = +t.dataset.schemeF;
      const n = Math.max(phase?.weeks || 4, wi + 1);
      const curWks = Array.isArray(it.progression_rule?.weeks) ? it.progression_rule.weeks.map((p) => [...p]) : [];
      const fallback = curWks[curWks.length - 1] || [it.sets || 3, it.reps_min || 10];
      while (curWks.length < n) curWks.push([...fallback]);
      curWks[wi][fi] = Math.max(1, val ?? 1);
      it.progression_rule = { ...(it.progression_rule || {}), type: 'scheme', weeks: curWks };
      if (wi === 0 && cur.week_no === 1 && val != null) {
        if (fi === 0) {
          it.sets = curWks[0][0];
          const sIn = iEl?.querySelector('[data-ik="sets"]');
          if (sIn) sIn.value = it.sets;
        } else {
          it.reps_min = curWks[0][1];
          it.reps_max = curWks[0][1];
          const r1 = iEl?.querySelector('[data-ik="reps_min"]'), r2 = iEl?.querySelector('[data-ik="reps_max"]');
          if (r1) r1.value = it.reps_min;
          if (r2) r2.value = it.reps_max;
        }
        const sumEl = iEl?.querySelector('[data-sum]');
        if (sumEl) sumEl.textContent = itemSummary(it) || 'Chạm để nhập thông số';
      }
      mark();
    }
    else if (t.dataset.bk && t.tagName === 'INPUT') { b[t.dataset.bk] = val; mark(); }
  });
  $('#blocks').addEventListener('change', (e) => {
    const t = e.target, { bi, ii } = where(t);
    if (t.dataset.bk === 'block_type') {
      const b = cur.blocks[bi]; b.block_type = t.value;
      for (const k of ['rounds', 'work_sec', 'rest_sec', 'time_cap_sec']) if (!BLOCK_FIELDS[t.value].includes(k)) b[k] = null;
      mark(); drawBlocks();
    } else if (t.dataset.rule !== undefined) {
      const it = cur.blocks[bi].items[ii];
      const wasScheme = it.progression_rule?.type === 'scheme';
      if (t.value === 'scheme') {
        const n = Math.max(phase?.weeks || 4, 1);
        it.progression_rule = wasScheme ? it.progression_rule : { type: 'scheme', weeks: Array.from({ length: n }, () => [it.sets || 3, it.reps_min || 10]) };
        advOpen.add(`${bi}:${ii}`);
      } else {
        it.progression_rule = ruleFromKey(t.value, cur.day_no);
      }
      mark();
      if (t.value === 'scheme' || wasScheme) drawBlocks();
    }
  });
  $('#blocks').addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.itToggle !== undefined) {
      openItemKey = openItemKey === t.dataset.itToggle ? null : t.dataset.itToggle;
      drawBlocks();
      return;
    }
    const { bi, ii } = where(t), b = cur.blocks[bi];
    if (t.dataset.bmv) { move(cur.blocks, bi, +t.dataset.bmv); }
    else if (t.dataset.bdel !== undefined) { if (b.items.length && !(await confirmModal({ title: 'Xóa khối này?', body: `Khối có ${b.items.length} bài sẽ bị xóa khỏi buổi (chưa lưu thì bấm Hủy thay đổi để lấy lại).`, confirmText: 'Xóa', cancelText: 'Giữ lại' }))) return; cur.blocks.splice(bi, 1); openItemKey = null; }
    else if (t.dataset.imv) { move(b.items, ii, +t.dataset.imv); if (openItemKey === `${bi}:${ii}`) openItemKey = `${bi}:${ii + +t.dataset.imv}`; }
    else if (t.dataset.idel !== undefined) { b.items.splice(ii, 1); if (openItemKey === `${bi}:${ii}`) openItemKey = null; }
    else if (t.dataset.addi !== undefined) { return pickExercise(b, (id) => { b.items.push(blankItem(id)); openItemKey = `${bi}:${b.items.length - 1}`; }); }
    else if (t.dataset.pick !== undefined) { return pickExercise(b, (id) => { b.items[ii].exercise_id = id; }); }
    else if (t.dataset.ohsa !== undefined) {
      const a = await latestOhsa(session.client_id);
      const add = correctiveFromOhsa(a?.ohsa, exList);
      if (!add.length) return toast(a ? 'OHSA gần nhất không có bù trừ nào được đánh dấu.' : 'Khách chưa có đánh giá OHSA (vào trang khách để nhập).', 'error');
      const have = new Set(b.items.map((i) => i.exercise_id));
      b.items.push(...add.filter((i) => !have.has(i.exercise_id)));
      toast(`Đã thêm bài corrective theo OHSA ngày ${a.assessed_on.split('-').reverse().join('/')}.`);
    } else if (t.dataset.cmp !== undefined) {
      const run = exList.find((x) => norm(x.name_vi).includes('compromised'));
      if (!run) return toast('Không tìm thấy bài "Chạy compromised 1 km" trong thư viện.', 'error');
      b.items = interleaveCompromised(b.items, run);
    } else return;
    mark(); drawBlocks();
  });
  $('#addB').onclick = () => {
    const type = $('#nbt').value;
    cur.blocks.push({ block_type: type, label: String.fromCharCode(65 + cur.blocks.length), rounds: type === 'circuit' || type === 'hyrox' ? 3 : null, items: [] });
    mark(); drawBlocks();
  };

  // ---------- Chọn bài ----------
  const dex = $('#dex');
  dex.querySelector('[data-close]').onclick = () => dex.close();
  let onPick = null;
  const drawEx = () => {
    const rows = filterExercises(exList, { q: $('#exq').value, category: $('#exc').value }).slice(0, 60);
    $('#exl').innerHTML = rows.map((x) => `<li><button class="btn btn--ghost" data-id="${x.id}" style="width:100%;justify-content:flex-start;text-align:left">
      ${x.featured ? `<span style="color:var(--tint);margin-right:4px;display:inline-flex;align-items:center">${icon('star', 12)}</span>` : ''}${exerciseNameHtml(x, esc)} <span class="small muted" style="margin-left:auto;flex:none">${esc(vi(CATEGORY_VI, x.category))}</span></button></li>`).join('') || '<li class="small muted">Không có bài phù hợp.</li>';
  };
  $('#exq').oninput = drawEx; $('#exc').onchange = drawEx;
  $('#exl').onclick = (e) => { const b = e.target.closest('[data-id]'); if (!b) return; onPick(b.dataset.id); dex.close(); mark(); drawBlocks(); };
  function pickExercise(block, cb) {
    onPick = cb; $('#exq').value = '';
    $('#exc').value = { run: 'run', hyrox: 'hyrox', corrective: 'corrective' }[block.block_type] || '';
    drawEx(); dex.showModal(); $('#exq').focus();
  }

  // ---------- Lưu / xóa ----------
  $('#save').onclick = async (e) => {
    if (cur.blocks.some((b) => b.items.some((i) => !i.exercise_id))) return toast('Còn bài chưa chọn — bấm "Chọn bài…" hoặc xóa dòng đó.', 'error');
    if (!cur.title?.trim()) return toast('Nhập tên buổi.', 'error');
    let saved = false;
    await busy(e.currentTarget, async () => {
      try { await saveSession(cur, prev); prev = clone(cur); dirty = false; saved = true; toast('Đã lưu buổi tập.'); }
      catch (err) { toast(viError(err), 'error'); }
    });
    if (saved) { $('#save').classList.remove('btn--primary'); $('#save').textContent = 'Đã lưu'; }
  };
  $('#delS').onclick = async (e) => {
    const ok = await confirmModal({
      title: 'Xóa buổi tập',
      body: `Xóa buổi "${cur.title}"? Không hoàn tác được.`,
      confirmText: 'Xóa',
      cancelText: 'Hủy',
      danger: true,
    });
    if (!ok) return;
    await busy(e.currentTarget, async () => {
      try { await deleteSessions([cur.id]); dirty = false; setLeaveGuard(null); toast('Đã xóa buổi.'); location.hash = back; } catch (err) { toast(viError(err), 'error'); }
    });
  };
  drawBlocks();
}
