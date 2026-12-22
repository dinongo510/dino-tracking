// DINO-009 — Giáo án của 1 khách (Coach): chương trình → giai đoạn → lưới tuần × buổi
import { render, $, esc, toast, busy, fmtDate, confirmDelete, confirmModal } from '../../ui.js';
import { sb, viError } from '../../supabaseClient.js';
import { coachTabs } from './home.js';
import { loadExercises, norm } from '../../lib/exercises.js';
import { DAY_VI, MODEL_VI, GOAL_VI, SESSION_TYPE_VI, addDays, mondayOf, todayISO, phaseEnd, sessionDate, generateWeeks, templateToTree, treeToTemplate } from '../../lib/plan.js';
import { loadPlan, createProgram, updateProgram, deleteProgram, createPhase, updatePhase, deletePhase, insertSessions, deleteSessions, setPhaseStatus, listTemplates, saveTemplate, loadAdhocSessions } from '../../lib/planStore.js';
import { notifyEvent } from '../../lib/push.js';

const opts = (map, cur) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
const nextMonday = () => addDays(mondayOf(todayISO()), 7);
const dm = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');

export async function coachPlanView({ params, profile }) {
  coachTabs();
  const clientId = params.id;
  const db = await sb();
  const [{ data: client, error }, programs, templates, adhocAll] = await Promise.all([
    db.from('profiles').select('id, full_name').eq('id', clientId).single(),
    loadPlan(clientId),
    listTemplates().catch(() => []),
    loadAdhocSessions(clientId).catch(() => []),
  ]);
  if (error) throw error;
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const progSessions = (pr) => (pr?.phases || []).reduce((n, ph) => n + (ph.sessions?.length || 0), 0);
  const isEmptyDraft = (pr) => pr?.status === 'draft' && progSessions(pr) === 0;
  const emptyDrafts = programs.filter(isEmptyDraft);
  const program = programs.find((p) => p.id === qs.get('program'))
    || programs.findLast((p) => !isEmptyDraft(p))
    || programs[programs.length - 1]
    || null; // ưu tiên chương trình có buổi tập; tránh kẹt ở nháp rỗng cũ
  const phases = program?.phases || [];
  const phase = phases.find((p) => p.id === qs.get('phase')) || phases.find((p) => p.status === 'draft') || phases[phases.length - 1] || null;
  const reload = (phaseId, extra = '') => { const h = `#/coach/client/${clientId}/plan${phaseId ? '?phase=' + phaseId + (extra ? '&' + extra : '') : (extra ? '?' + extra : '')}`; if (location.hash === h) coachPlanView({ params, profile }); else location.hash = h; };
  let planViewTab = qs.get('tab') === 'map' ? 'map' : 'weeks';

  const tplSelect = `<select name="tpl"><option value="">— Không dùng mẫu (tự soạn) —</option>${templates.map((t) => `<option value="${t.id}">${esc(t.name)} · ${t.weeks} tuần</option>`).join('')}</select>`;

  render(`
    <div style="margin-bottom:8px">
      <a class="btn btn--ghost small" href="#/coach/client/${clientId}" id="btnBackClient">← Quay lại hồ sơ khách${client.full_name ? ` · ${esc(client.full_name)}` : ''}</a>
    </div>
    <div class="row row--between">
      <h1 style="margin:0">Giáo án</h1>
      <a class="btn btn--primary small" href="#/client/adhoc/new?client=${clientId}&mode=pt">+ Buổi ngoài lịch</a>
    </div>
    ${emptyDrafts.length > 1 || (emptyDrafts.length >= 1 && program && !isEmptyDraft(program)) ? `
      <div class="card" id="emptyDraftBanner">
        <div class="row row--between" style="gap:8px;flex-wrap:wrap">
          <div class="small">
            <strong>Có ${emptyDrafts.length} chương trình nháp rỗng</strong> (0 buổi). Có thể xoá gọn dữ liệu cũ.
          </div>
          <button type="button" class="btn btn--ghost small btn--danger-ghost" id="btnCleanEmptyDrafts">Xoá ${emptyDrafts.length} nháp rỗng</button>
        </div>
      </div>
    ` : ''}
    ${!program ? `
      <div class="card"><p>Khách chưa có giáo án.</p>
      <form id="np" class="stack">
        <label class="field"><span>Tên chương trình</span><input class="input" name="name" value="Chương trình của ${esc(client.full_name || 'khách')}" required></label>
        <label class="field"><span>Mô hình chu kỳ</span><select name="model">${opts(MODEL_VI, 'linear')}</select></label>
        <label class="field"><span>Ngày bắt đầu (nên là thứ Hai)</span><input class="input" type="date" name="start" value="${nextMonday()}" required></label>
        <label class="field"><span>Bắt đầu từ mẫu</span>${tplSelect}</label>
        <label class="row small"><input type="checkbox" name="gen" checked> Có mẫu thì sinh luôn các tuần còn lại</label>
        <label class="row small"><input type="checkbox" name="deload" checked> Tuần cuối giảm tải (deload)</label>
        <button class="btn btn--primary">Tạo giáo án</button>
      </form></div>` : `
      <div class="card"><div class="row row--between" style="gap:8px;flex-wrap:wrap"><div><strong>${esc(program.name)}</strong>
        <div class="small muted">${esc(MODEL_VI[program.model] || '')} · bắt đầu ${fmtDate(program.start_date)}</div></div>
        <div class="row" style="gap:6px;align-items:center">
          <span class="badge ${program.status === 'published' ? 'badge--ok' : ''}">${program.status === 'published' ? 'Đã phát hành' : 'Nháp'}</span>
          ${program.status === 'draft' ? '<button type="button" class="btn btn--ghost small btn--danger-ghost" id="delProg">Huỷ chương trình nháp</button>' : ''}
        </div></div></div>

      <div class="row" style="flex-wrap:wrap;gap:6px;margin:8px 0">
        ${phases.map((p) => `<a class="btn small ${p.id === phase?.id ? 'btn--primary' : ''}" href="#/coach/client/${clientId}/plan?phase=${p.id}">${p.order_no}. ${esc(p.name)}</a>`).join('')}
        <button class="btn btn--ghost small" id="addPh">+ Giai đoạn</button>
      </div>

      ${phase ? `
      <div class="card">
        <div class="row row--between"><div><h2 style="margin:0">${esc(phase.name)}</h2>
          <div class="small muted">${phase.weeks} tuần · ${fmtDate(phase.start_date)} → ${fmtDate(phase.end_date)}${phase.goal ? ' · ' + esc(GOAL_VI[phase.goal] || phase.goal) : ''}</div></div>
          <span class="badge ${phase.status === 'draft' ? '' : 'badge--ok'}">${phase.status === 'draft' ? 'Nháp — khách chưa thấy' : 'Đã phát hành'}</span></div>
        ${phase.handover_note ? `<p class="small" style="margin-top:8px"><strong>Ghi chú bàn giao:</strong> ${esc(phase.handover_note)}</p>` : ''}
        <div class="row" style="flex-wrap:wrap;gap:6px;margin-top:8px;align-items:center">
          <button class="btn small ${phase.status === 'draft' ? 'btn--primary' : ''}" id="pub">${phase.status === 'draft' ? 'Phát hành cho khách' : 'Thu hồi về nháp'}</button>
          ${phase.weeks > 1 ? `<button class="btn small" id="gen">Sinh tuần 2–${phase.weeks} từ tuần 1</button>` : ''}
          ${isEmptyDraft(program) ? '<button type="button" class="btn small btn--primary" id="applyTplToDraft">Áp mẫu vào nháp này</button>' : ''}
          <div class="more-menu" style="position:relative;margin-left:auto">
            <button type="button" class="btn btn--ghost small" id="btnPhMore" aria-expanded="false" aria-haspopup="menu" aria-label="Tuỳ chọn giai đoạn">…</button>
            <div class="card more-menu__pop" id="phMorePop" hidden>
              <button type="button" class="btn btn--ghost small" id="edPh">Sửa giai đoạn</button>
              <a class="btn btn--ghost small" href="#/phase/${phase.id}">Báo cáo giai đoạn</a>
              <button type="button" class="btn btn--ghost small" id="tplSave">Lưu thành mẫu</button>
              ${phase.status === 'draft' ? '<button type="button" class="btn btn--ghost small btn--danger-ghost" id="delPh">Xóa giai đoạn</button>' : ''}
            </div>
          </div>
        </div>
      </div>
      ${phase ? `<div class="seg" id="planViewTabs" role="tablist" style="margin:10px 0">
        <button type="button" class="seg-btn${planViewTab === 'weeks' ? ' active' : ''}" role="tab" data-plan-view="weeks" aria-selected="${planViewTab === 'weeks'}">Danh sách tuần</button>
        <button type="button" class="seg-btn${planViewTab === 'map' ? ' active' : ''}" role="tab" data-plan-view="map" aria-selected="${planViewTab === 'map'}">Tăng tiến</button>
      </div>` : ''}
      <div id="planProgMapHost" ${planViewTab === 'map' && phase ? '' : 'hidden'}></div>
      <div id="planWeeksHost" ${planViewTab === 'map' && phase ? 'hidden' : ''}>
      ${Array.from({ length: phase.weeks }, (_, i) => i + 1).map((w) => {
        const ss = phase.sessions.filter((s) => s.week_no === w).sort((a, b) => a.day_no - b.day_no);
        const start = sessionDate(phase.start_date, w, 1);
        const end = addDays(start, 6);
        const adhocWeek = adhocAll.filter((a) => a.scheduled_on >= start && a.scheduled_on <= end);
        if (!ss.length && !adhocWeek.length) {
          return `<div class="card week-empty-row" style="padding:10px 14px">
            <div class="row row--between small muted" style="gap:8px;flex-wrap:wrap">
              <span>Tuần ${w} trống · ${dm(start)}–${dm(end)}</span>
              <span class="row" style="gap:6px">
                <button type="button" class="btn btn--ghost small" data-add="${w}">+ Buổi</button>
                ${w > 1 ? `<button type="button" class="btn btn--ghost small" data-copy="${w}">Chép tuần trước</button>` : ''}
              </span>
            </div>
          </div>`;
        }
        return `<div class="card plan-week-card"><div class="row row--between" style="flex-wrap:wrap;gap:6px;margin-bottom:6px"><strong>Tuần ${w}${w === phase.weeks && phase.weeks > 1 ? ' <span class="small muted">(deload nếu sinh\u00A0tự\u00A0động)</span>' : ''}</strong>
          <span class="small muted">${dm(start)}–${dm(end)}</span></div>
          <div class="plan-week-grid">${Array.from({ length: 7 }, (_, di) => {
            const d = di + 1;
            const daySs = ss.filter((s) => s.day_no === d);
            const dayDate = addDays(start, di);
            return `<div class="plan-day-col${daySs.length ? '' : ' plan-day-col--empty'}">
              <div class="plan-day-head"><strong>${DAY_VI[di]}</strong><span class="muted">${dm(dayDate)}</span></div>
              ${daySs.map((s) => `<a class="plan-day-card" href="#/coach/session/${s.id}">
                <div class="plan-day-card__top"><strong><span class="plan-day-mob">${DAY_VI[s.day_no - 1]} · </span>${esc(s.title || 'Buổi tập')}</strong><span class="small muted plan-day-mob">${dm(s.scheduled_on)}</span></div>
                <div class="small muted">${s.mode === 'pt' ? '<b style="color:var(--tint)">PT</b> · ' : ''}${SESSION_TYPE_VI[s.session_type] ? `${esc(SESSION_TYPE_VI[s.session_type])} · ` : ''}${s.blocks.length} khối · ${s.blocks.reduce((n, b) => n + b.items.length, 0)} bài</div>
              </a>`).join('') || `<button type="button" class="btn btn--ghost small plan-day-add" data-add="${w}" data-day="${d}">+ Thêm</button>`}
            </div>`;
          }).join('')}</div>
          ${adhocWeek.length ? `
            <div style="margin-top:8px;padding-top:6px;border-top:1px dashed var(--line)">
              <div class="small muted" style="margin-bottom:4px">Buổi ngoài lịch (${adhocWeek.length}):</div>
              <ul class="list">${adhocWeek.map((s) => `
                <li><a href="#/coach/review/${s.id}" style="flex:1;color:var(--text);text-decoration:none">
                  <strong>${dm(s.scheduled_on)} · ${esc(s.title || 'Buổi tự do')}</strong>
                  <span class="badge">Ngoài lịch</span>
                  <div class="small muted">${s.mode === 'pt' ? '<b style="color:var(--tint)">PT</b> · ' : ''}${SESSION_TYPE_VI[s.session_type] ? `${esc(SESSION_TYPE_VI[s.session_type])} · ` : ''}${(s.blocks || []).reduce((n, b) => n + (b.items?.length || 0), 0)} bài</div>
                </a></li>
              `).join('')}</ul>
            </div>
          ` : ''}
          <div class="row" style="flex-wrap:wrap;gap:6px;margin-top:8px"><button class="btn btn--ghost small" data-add="${w}">+ Buổi</button>
            <a class="btn btn--ghost small" href="#/client/adhoc/new?client=${clientId}&date=${start}">+ Buổi ngoài lịch</a>
            ${w > 1 ? `<button class="btn btn--ghost small" data-copy="${w}">Chép tuần ${w - 1} sang</button>` : ''}</div></div>`;
      }).join('')}</div>` : '<div class="card"><p class="muted">Chưa có giai đoạn. Bấm "+ Giai đoạn".</p></div>'}`}

    <dialog id="dph"><form method="dialog" id="fph">
      <h2 id="tph">Giai đoạn mới</h2>
      <label class="field"><span>Tên giai đoạn</span><input class="input" name="name" required placeholder="Ví dụ: Nền tảng, Tích lũy, Tăng cường…"></label>
      <div class="row"><label class="field" style="flex:1"><span>Số tuần</span><input class="input" name="weeks" type="number" min="1" max="16" value="4" required></label>
        <label class="field" style="flex:1"><span>Mục tiêu</span><select name="goal"><option value="">—</option>${opts(GOAL_VI)}</select></label></div>
      <label class="field"><span>Ngày bắt đầu</span><input class="input" type="date" name="start" required></label>
      <label class="field"><span>Ghi chú bàn giao cho khách</span><textarea name="note" rows="3"></textarea></label>
      <label class="field" id="tplRow"><span>Bắt đầu từ mẫu</span>${tplSelect}</label>
      <div class="row"><button type="button" class="btn btn--ghost" data-close>Hủy</button><button class="btn btn--primary" style="flex:1">Lưu</button></div>
    </form></dialog>

    <dialog id="dtp"><form method="dialog" id="ftp">
      <h2>Lưu tuần 1 thành mẫu</h2>
      <label class="field"><span>Tên mẫu (trùng tên mẫu cũ sẽ ghi đè)</span><input class="input" name="name" required></label>
      <div class="row"><button type="button" class="btn btn--ghost" data-close>Hủy</button><button class="btn btn--primary" style="flex:1">Lưu mẫu</button></div>
    </form></dialog>

    <dialog id="dss"><form method="dialog" id="fss">
      <h2>Thêm buổi — tuần <span id="sw"></span></h2>
      <label class="field"><span>Ngày</span><select name="day">${DAY_VI.map((d, i) => `<option value="${i + 1}">${d}</option>`).join('')}</select></label>
      <label class="field"><span>Tên buổi</span><input class="input" name="title" placeholder="Ví dụ: Upper – Nặng" required></label>
      <label class="field"><span>Loại</span><select name="type">${opts(SESSION_TYPE_VI, 'strength')}</select></label>
      <div class="row"><button type="button" class="btn btn--ghost" data-close>Hủy</button><button class="btn btn--primary" style="flex:1">Thêm & soạn</button></div>
    </form></dialog>

    <dialog id="dgen"><form method="dialog" id="fgen" class="stack">
      <h2 id="tgen">Sinh tuần</h2>
      <p class="small muted" id="mgen" style="margin:0"></p>
      <label class="row small" style="gap:8px;align-items:center"><input type="checkbox" name="deload" checked><span>Tuần cuối giảm tải (deload)</span></label>
      <div class="row"><button type="button" class="btn btn--ghost" data-close>Huỷ</button><button type="submit" class="btn btn--primary" id="bgen" style="flex:1">Sinh tuần</button></div>
    </form></dialog>`);

  document.querySelectorAll('dialog [data-close]').forEach((b) => (b.onclick = () => b.closest('dialog').close()));
  const exList = await loadExercises();
  const exByName = new Map();
  for (const e of exList) {
    if (e.name_vi) exByName.set(norm(e.name_vi), e);
    if (e.name_en) exByName.set(norm(e.name_en), e);
  }
  const fromTemplate = (tplId) => { const t = templates.find((x) => x.id === tplId); return t ? templateToTree(t.payload, exByName, norm) : null; };
  const cleanTree = (sessions) => sessions.map((s) => ({ ...s, blocks: s.blocks.map((b) => ({ ...b, items: b.items.filter((i) => i.exercise_id) })) }));

  const exById = new Map(exList.map((e) => [e.id, e]));
  const openMapTab = async () => {
    const mapHost = $('#planProgMapHost');
    const weeksHost = $('#planWeeksHost');
    if (!phase || !mapHost || !weeksHost) return;
    weeksHost.hidden = true;
    mapHost.hidden = false;
    const { renderProgressionMapTab } = await import('./progMapView.js');
    renderProgressionMapTab(mapHost, {
      phase,
      clientId,
      exById,
      onReload: (pid, opts) => reload(pid, opts?.tab === 'map' ? 'tab=map' : ''),
    });
  };
  document.querySelectorAll('[data-plan-view]').forEach((b) => {
    b.onclick = () => {
      planViewTab = b.dataset.planView === 'map' ? 'map' : 'weeks';
      document.querySelectorAll('[data-plan-view]').forEach((x) => {
        const on = x.dataset.planView === planViewTab;
        x.classList.toggle('active', on);
        x.setAttribute('aria-selected', String(on));
      });
      if (planViewTab === 'map') openMapTab();
      else { $('#planProgMapHost').hidden = true; $('#planWeeksHost').hidden = false; }
    };
  });
  if (planViewTab === 'map' && phase) openMapTab();

  // ---- Dọn nháp rỗng / Huỷ chương trình nháp ----
  $('#btnCleanEmptyDrafts')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const ok = await confirmModal({
      title: `Xoá ${emptyDrafts.length} chương trình nháp rỗng?`,
      body: `Sẽ xoá ${emptyDrafts.length} chương trình nháp chưa có buổi tập nào.`,
      confirmText: `Xoá ${emptyDrafts.length} nháp rỗng`,
      cancelText: 'Giữ lại',
      danger: true,
    });
    if (!ok) return;
    await busy(btn, async () => {
      try {
        for (const dp of emptyDrafts) await deleteProgram(dp.id);
        toast(`Đã xoá ${emptyDrafts.length} chương trình nháp rỗng.`);
        reload(null);
      } catch (err) { toast(viError(err), 'error'); }
    });
  });
  $('#delProg')?.addEventListener('click', async (e) => {
    if (program.status !== 'draft') return;
    const sessCount = progSessions(program);
    const btn = e.currentTarget;
    const ok = await confirmModal({
      title: `Huỷ chương trình nháp "${program.name}"?`,
      body: `Sẽ xoá ${sessCount} buổi và ${phases.length} giai đoạn trong chương trình nháp này. Không hoàn tác được.`,
      confirmText: 'Huỷ chương trình nháp',
      cancelText: 'Giữ lại',
      danger: true,
    });
    if (!ok) return;
    await busy(btn, async () => {
      try { await deleteProgram(program.id); toast('Đã huỷ chương trình nháp.'); reload(null); }
      catch (err) { toast(viError(err), 'error'); }
    });
  });

  // ---- Tạo giáo án lần đầu (tất cả hoặc không, chống bấm trùng) ----
  let applying = false;
  const checkTemplate = (tplId) => {
    const tree = fromTemplate(tplId);
    if (tplId && !tree) throw new Error('Không tìm thấy mẫu giáo án đã chọn.');
    if (tree?.missing?.length) {
      throw new Error(`Không áp được mẫu — không tìm thấy ${tree.missing.length} bài: ${tree.missing.slice(0, 5).join(', ')}`);
    }
    return tree;
  };
  $('#np')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (applying) return;
    applying = true;
    const f = e.target;
    const submitBtn = e.submitter || f.querySelector('[type=submit]');
    try {
      await busy(submitBtn, async () => {
        let createdPr = null;
        let createdPh = null;
        try {
          const tree = checkTemplate(f.tpl.value);
          const reusePr = emptyDrafts[0] || null;
          let pr = reusePr;
          if (pr) {
            await updateProgram(pr.id, { name: f.name.value.trim(), model: tree?.model || f.model.value, start_date: f.start.value });
            for (const oldPh of (pr.phases || [])) {
              if (!oldPh.sessions?.length) await deletePhase(oldPh.id);
            }
          } else {
            pr = await createProgram(clientId, { name: f.name.value.trim(), model: tree?.model || f.model.value, start_date: f.start.value });
            createdPr = pr;
          }
          const wks = Number(tree?.phase.weeks) || 4;
          const ph = await createPhase(clientId, { ...pr, phases: [] }, {
            name: tree?.phase.name || 'Giai đoạn 1',
            goal: tree?.phase.goal,
            weeks: wks,
            start_date: f.start.value,
            handover_note: tree?.phase.handover_note,
          });
          createdPh = ph;
          if (tree) {
            const w1 = cleanTree(tree.sessions);
            if (!w1.length) throw new Error('Mẫu chưa có buổi tập nào.');
            await insertSessions(clientId, ph, w1);
            if (f.gen.checked && ph.weeks > 1) {
              await insertSessions(clientId, ph, generateWeeks(w1, ph.weeks, { deload: f.deload ? f.deload.checked : true, phaseStart: ph.start_date }));
            }
          }
          toast('Đã tạo giáo án.');
          reload(ph.id);
        } catch (err) {
          if (createdPh) await deletePhase(createdPh.id).catch(() => {});
          if (createdPr) await deleteProgram(createdPr.id).catch(() => {});
          toast(viError(err), 'error');
        }
      });
    } finally { applying = false; }
  });

  // ---- Giai đoạn: thêm / sửa ----
  const dph = $('#dph'), fph = $('#fph');
  let editingPhase = null;
  let applyingTplToDraft = false;
  const openNewPhase = ({ replaceDraft = false } = {}) => {
    editingPhase = null; applyingTplToDraft = replaceDraft;
    fph.reset(); $('#tph').textContent = replaceDraft ? 'Áp mẫu vào nháp hiện tại' : 'Giai đoạn mới'; $('#tplRow').hidden = false;
    const last = phases[phases.length - 1];
    fph.start.value = replaceDraft ? (program.start_date || nextMonday()) : (last?.end_date ? addDays(last.end_date, 1) : (program.start_date || nextMonday()));
    fph.name.value = replaceDraft ? 'Giai đoạn 1' : `Giai đoạn ${phases.length + 1}`;
    dph.showModal();
  };
  $('#addPh')?.addEventListener('click', () => openNewPhase({ replaceDraft: false }));
  $('#applyTplToDraft')?.addEventListener('click', () => openNewPhase({ replaceDraft: true }));
  $('#edPh')?.addEventListener('click', () => {
    editingPhase = phase; applyingTplToDraft = false; $('#tph').textContent = 'Sửa giai đoạn'; $('#tplRow').hidden = true;
    fph.name.value = phase.name; fph.weeks.value = phase.weeks; fph.goal.value = phase.goal || ''; fph.start.value = phase.start_date || ''; fph.note.value = phase.handover_note || '';
    dph.showModal();
  });
  let fphBusy = false;
  fph.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (fphBusy) return;
    fphBusy = true;
    const v = { name: fph.name.value.trim(), weeks: +fph.weeks.value, goal: fph.goal.value || null, start_date: fph.start.value, handover_note: fph.note.value.trim() || null };
    try {
      await busy(e.submitter || fph.querySelector('[type=submit]'), async () => {
        let createdPh = null;
        try {
          if (editingPhase) {
            const over = editingPhase.sessions.filter((s) => s.week_no > v.weeks);
            if (over.length && !(await confirmModal({ title: `Giảm còn ${v.weeks} tuần?`, body: `Sẽ xóa ${over.length} buổi ở các tuần sau. Không hoàn tác được.`, confirmText: 'Xóa và lưu', cancelText: 'Giữ lại' }))) return;
            if (over.length) await deleteSessions(over.map((s) => s.id));
            await updatePhase(editingPhase, v); dph.close(); toast('Đã lưu giai đoạn.'); reload(editingPhase.id);
          } else {
            const tree = checkTemplate(fph.tpl.value);
            if (applyingTplToDraft && isEmptyDraft(program)) {
              for (const oldPh of phases) { if (!oldPh.sessions?.length) await deletePhase(oldPh.id); }
              if (tree?.model) await updateProgram(program.id, { model: tree.model, name: tree.phase.name || program.name, start_date: v.start_date });
            }
            const wks = Number(tree?.phase.weeks) || v.weeks;
            const ph = await createPhase(clientId, program, { ...v, name: tree?.phase.name || v.name, weeks: wks, handover_note: v.handover_note || tree?.phase.handover_note, goal: v.goal || tree?.phase.goal });
            createdPh = ph;
            if (tree) {
              const w1 = cleanTree(tree.sessions);
              if (!w1.length) throw new Error('Mẫu chưa có buổi tập nào.');
              await insertSessions(clientId, ph, w1);
              if (ph.weeks > 1) await insertSessions(clientId, ph, generateWeeks(w1, ph.weeks, { phaseStart: ph.start_date }));
            }
            dph.close(); toast('Đã thêm giai đoạn.'); reload(ph.id);
          }
        } catch (err) {
          if (createdPh) await deletePhase(createdPh.id).catch(() => {});
          toast(viError(err), 'error');
        }
      });
    } finally { fphBusy = false; }
  });

  // Menu "…" giai đoạn
  const btnMore = $('#btnPhMore'), popMore = $('#phMorePop');
  if (btnMore && popMore) {
    btnMore.onclick = (e) => {
      e.stopPropagation();
      const willOpen = popMore.hidden;
      popMore.hidden = !willOpen;
      btnMore.setAttribute('aria-expanded', String(willOpen));
    };
    document.addEventListener('click', (e) => {
      if (!popMore.hidden && !e.target.closest?.('.more-menu')) {
        popMore.hidden = true;
        btnMore.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // ---- Thêm buổi / chép tuần ----
  const dss = $('#dss'), fss = $('#fss');
  let addWeek = 1;
  document.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => {
    addWeek = +b.dataset.add;
    $('#sw').textContent = addWeek;
    fss.reset();
    if (b.dataset.day) fss.day.value = b.dataset.day;
    dss.showModal();
  }));
  fss.addEventListener('submit', async (e) => {
    e.preventDefault();
    await busy(e.submitter, async () => {
      try {
        const [s] = await insertSessions(clientId, phase, [{ week_no: addWeek, day_no: +fss.day.value, title: fss.title.value.trim(), session_type: fss.type.value, blocks: [] }]);
        dss.close(); location.hash = `#/coach/session/${s.id}`;
      } catch (err) { toast(viError(err), 'error'); }
    });
  });
  document.querySelectorAll('[data-copy]').forEach((b) => (b.onclick = async () => {
    const w = +b.dataset.copy;
    const src = phase.sessions.filter((s) => s.week_no === w - 1), dst = phase.sessions.filter((s) => s.week_no === w);
    if (!src.length) return toast(`Tuần ${w - 1} chưa có buổi.`, 'error');
    if (dst.length && !(await confirmModal({ title: `Ghi đè tuần ${w}?`, body: `Tuần ${w} đã có ${dst.length} buổi. Các buổi này sẽ bị thay bằng bản chép của tuần ${w - 1}.`, confirmText: 'Ghi đè', cancelText: 'Giữ lại' }))) return;
    await busy(b, async () => {
      try {
        await deleteSessions(dst.map((s) => s.id));
        await insertSessions(clientId, phase, src.map((s) => ({ ...s, id: undefined, week_no: w, scheduled_on: sessionDate(phase.start_date, w, s.day_no) })));
        toast(`Đã chép tuần ${w - 1} sang tuần ${w}.`); reload(phase.id);
      } catch (err) { toast(viError(err), 'error'); }
    });
  }));

  // ---- Sinh tuần 2…N ----
  const dgen = $('#dgen'), fgen = $('#fgen');
  let genBusy = false;
  $('#gen')?.addEventListener('click', () => {
    const w1 = phase.sessions.filter((s) => s.week_no === 1);
    if (!w1.length) return toast('Soạn tuần 1 trước.', 'error');
    if (phase.weeks < 2) return toast('Giai đoạn cần ít nhất 2 tuần.', 'error');
    const later = phase.sessions.filter((s) => s.week_no > 1);
    $('#tgen').textContent = later.length ? `Ghi đè ${later.length} buổi đã soạn?` : `Sinh tuần 2–${phase.weeks} từ tuần 1`;
    $('#mgen').textContent = later.length
      ? `Đang có ${later.length} buổi ở tuần 2–${phase.weeks}. Sinh lại sẽ thay các buổi này theo tuần 1.`
      : `Tăng tải theo quy tắc của từng bài cho tuần 2–${phase.weeks}.`;
    fgen.deload.checked = true;
    const submitBtn = $('#bgen');
    submitBtn.textContent = later.length ? `Ghi đè ${later.length} buổi đã soạn` : `Sinh tuần 2–${phase.weeks}`;
    submitBtn.className = `btn ${later.length ? 'btn--danger' : 'btn--primary'}`;
    dgen.showModal();
  });
  fgen?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (genBusy) return;
    const w1 = phase.sessions.filter((s) => s.week_no === 1);
    const later = phase.sessions.filter((s) => s.week_no > 1);
    const deload = Boolean(fgen.deload.checked);
    genBusy = true;
    try {
      await busy(e.submitter || $('#bgen'), async () => {
        try {
          await deleteSessions(later.map((s) => s.id));
          await insertSessions(clientId, phase, generateWeeks(w1, phase.weeks, { deload, phaseStart: phase.start_date }));
          dgen.close();
          toast(`Đã sinh tuần 2–${phase.weeks}${deload ? ', tuần cuối deload' : ''}.`);
          reload(phase.id);
        } catch (err) { toast(viError(err), 'error'); }
      });
    } finally { genBusy = false; }
  });

  // ---- Phát hành / thu hồi / mẫu / xóa ----
  $('#pub')?.addEventListener('click', async (e) => {
    const toPub = phase.status === 'draft';
    if (toPub && !phase.sessions.length) return toast('Giai đoạn chưa có buổi nào.', 'error');
    const pubBtn = e.currentTarget;
    if (!toPub && !(await confirmModal({ title: 'Thu hồi giai đoạn?', body: 'Khách sẽ không thấy giai đoạn này nữa cho tới khi phát hành lại.', confirmText: 'Thu hồi', cancelText: 'Giữ lại' }))) return;
    await busy(pubBtn, async () => {
      try { await setPhaseStatus(phase, program, toPub ? 'published' : 'draft'); if (toPub) notifyEvent('new_plan', program.id); toast(toPub ? 'Đã phát hành — khách thấy lịch tập.' : 'Đã thu hồi.'); reload(phase.id); }
      catch (err) { toast(viError(err), 'error'); }
    });
  });
  $('#tplSave')?.addEventListener('click', () => {
    const w1 = phase.sessions.filter((s) => s.week_no === 1);
    if (!w1.length) return toast('Tuần 1 chưa có buổi.', 'error');
    ftp.name.value = phase.name; dtp.showModal(); ftp.name.select();
  });
  const dtp = $('#dtp'), ftp = $('#ftp');
  ftp?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = ftp.name.value.trim(); if (!name) return;
    const w1 = phase.sessions.filter((s) => s.week_no === 1);
    await busy(e.submitter, async () => {
      try { await saveTemplate(profile.id, treeToTemplate({ ...phase, name }, program.model, w1, new Map(exList.map((x) => [x.id, x])))); dtp.close(); toast(`Đã lưu mẫu "${name}".`); reload(phase.id); }
      catch (err) { toast(viError(err), 'error'); }
    });
  });
  $('#delPh')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!(await confirmDelete(`giai đoạn "${phase.name}"`, `Xóa cả ${phase.sessions.length} buổi trong giai đoạn. Không hoàn tác được.`))) return;
    await busy(btn, async () => { try { await deletePhase(phase.id); toast('Đã xóa giai đoạn.'); reload(null); } catch (err) { toast(viError(err), 'error'); } });
  });
}

export { phaseEnd };
