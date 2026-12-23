// DINO-011 — Tab "Ăn" (Khách): mục tiêu ngày, chọn phương án mỗi bữa, check Đúng / Gần đúng / Lệch + ảnh + ghi chú
import { glassNum } from '../../lib/glass.js';
import { render, $, esc, toast, icon, skeleton } from '../../ui.js';
import { viError } from '../../supabaseClient.js';
import { clientTabs } from './home.js';
import { addDays, todayISO, DAY_VI } from '../../lib/plan.js';
import { LEVEL_VI, slotTargets, totalsOf, adherenceRange } from '../../lib/nutrition.js';
import { loadNutrition, listChecks, saveCheck } from '../../lib/nutritionStore.js';
import { uploadClientImage, signedUrls } from '../../lib/files.js';
import { listExtras, deleteExtra } from '../../lib/recipeStore.js';
import { dayTotals, pctOf } from '../../lib/recipes.js';
import { openAddFood } from '../shared/addFood.js';
import { playSfx } from '../../lib/sfx.js';
import { confirmModal, pulseOk } from '../../ui.js';
import { maybeRenderScreenHint } from '../../lib/tour.js';
import { isChrome } from '../../lib/skin.js';
import { mealRowHtml, bindChromeEat } from './eatChrome.js';
import '../../lib/tourSteps.js';

const LEVEL_ICON_MAP = { on: 'check', near: '', off: 'close' };
const fmtQty = (q) => String(q).replace('.', ',');
const dowVi = (iso) => { const d = new Date(iso + 'T00:00:00Z').getUTCDay(); return DAY_VI[(d + 6) % 7]; };

export async function clientEatView({ profile }) {
  clientTabs();
  render(skeleton('cards'));
  const today = todayISO();
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const day = qs.get('d') && qs.get('d') <= today ? qs.get('d') : today;
  const [N, checks7, extras] = await Promise.all([loadNutrition(profile.id, { approvedOnly: true }), listChecks(profile.id, addDays(today, -6), today),
    listExtras(profile.id, day, day).catch(() => [])]);
  const reload = () => clientEatView({ profile });
  // DINO-023: món tự thêm (từ thư viện / công thức / tự nhập)
  const extraRow = (e) => `<li class="row" style="gap:8px;align-items:center;padding:6px 0">
      <span style="flex:1;min-width:0"><strong>${esc(e.name)}</strong>${Number(e.qty) !== 1 ? ` <span class="small muted">×${fmtQty(e.qty)}</span>` : ''}
        <div class="small muted">${e.kcal != null ? Math.round(e.kcal) + ' kcal' : 'chưa rõ kcal'}${e.protein_g != null ? ` · P ${fmtQty(e.protein_g)}` : ''}${e.carb_g != null ? ` · C ${fmtQty(e.carb_g)}` : ''}${e.fat_g != null ? ` · F ${fmtQty(e.fat_g)}` : ''} · ${{ recipe: 'công thức', food: 'thực phẩm', custom: 'tự nhập' }[e.source]}</div></span>
      <button class="btn btn--ghost small" data-del-extra="${e.id}" aria-label="Xóa ${esc(e.name)}">${icon('close', 14)}</button></li>`;
  const extrasOf = (slotId) => extras.filter((e) => (e.slot_id || null) === slotId);
  const addBtn = (slotId, label = '+ Thêm món') => `<button class="btn btn--ghost small" data-add-extra="${slotId || ''}">${label}</button>`;
  const freeCard = `<div class="card" data-free data-tour="eat-free-card">
      <div class="row row--between" style="align-items:center"><strong>Ăn thêm ngoài bữa</strong>${addBtn(null)}</div>
      ${extrasOf(null).length ? `<ul class="list">${extrasOf(null).map(extraRow).join('')}</ul>` : '<p class="small muted" style="margin:6px 0 0">Ăn vặt, uống trà sữa, món ngoài thực đơn… thêm vào đây để Coach biết.</p>'}</div>`;
  const recipesBtn = `<a class="btn btn--block" href="#/recipes" data-tour="eat-recipes-btn" style="display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:12px"><img src="/coach/img/art/food/com.webp" width="28" height="28" alt="" style="object-fit:contain"> Công thức nấu ăn healthy — 350 món</a>`;
  const wireExtras = (root) => {
    root.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-add-extra]');
      if (a) { const row = await openAddFood({ clientId: profile.id, date: day, slots: N.slots, slotId: a.dataset.addExtra || null }); if (row) reload(); return; }
      const d = e.target.closest('[data-del-extra]');
      if (d && await confirmModal({ title: 'Xóa món này?', body: 'Món sẽ bị xóa khỏi nhật ký ăn của ngày.', confirmText: 'Xóa', cancelText: 'Giữ lại' })) {
        try { await deleteExtra(d.dataset.delExtra); reload(); } catch (err) { toast(viError(err), 'error'); }
      }
    });
  };
  if (!N.target || !N.slots.length) {
    render(`<div id="ev"><h1>Ăn</h1>${recipesBtn}<div class="card" data-tour="eat-empty" data-tour-empty="1"><p style="margin:0 0 4px"><strong>Chưa có bữa ăn — Coach sẽ giao thực đơn.</strong></p><p class="small muted" style="margin:0">Coach đang tính mục tiêu calo và thực đơn cho bạn. Trong lúc chờ, bạn vẫn có thể xem công thức hoặc ghi món đã ăn bên dưới.</p></div>
      ${freeCard}${extras.length ? `<p class="small muted">Tổng món tự thêm: <strong>${dayTotals({ extras }).kcal} kcal</strong></p>` : ''}</div>`);
    wireExtras($('#ev'));
    maybeRenderScreenHint($('#ev'), { screen: 'eat', tourId: 'client_eat', hasContent: false });
    return;
  }
  const foodById = new Map(N.foods.map((f) => [f.id, f]));
  const st = slotTargets(N.target, N.slots);
  const checks = checks7.filter((c) => c.check_date === day);
  const urls = await signedUrls(checks.map((c) => c.photo_path)).catch(() => ({}));
  const adh = adherenceRange(checks7, N.slots.length, 7);
  const t = N.target;
  // Đã ăn trong ngày = phương án đã check (Đúng / Gần đúng) + món tự thêm
  const eaten = dayTotals({ checks, slots: N.slots, extras, optionTotalsFn: (o) => totalsOf(o.items, foodById) });
  const bar = (macro, label, v, goal, unit) => { const p = pctOf(v, goal) ?? 0; const lvl = p >= 80 ? 'high' : p >= 34 ? 'mid' : 'low'; return `<div class="eat-bar" data-macro="${macro}"><div class="small row row--between"><span>${label}</span><span class="num"><strong>${chrome ? (macro === 'kcal' ? glassNum(Math.round(v || 0)) : Math.round(v || 0)) : fmtQty(v)}</strong> / ${goal}\u00A0${unit}</span></div>
    <div class="eat-bar__track"><div class="eat-bar__fill${p > 110 ? ' eat-bar__fill--over' : ''}" data-prog-lvl="${lvl}" style="width:${Math.min(p, 100)}%"></div></div></div>`; };
  const chrome = isChrome();
  const barsHtml = (eaten) => `
    ${bar('kcal', 'Calo', eaten.kcal, t.kcal, 'kcal')}
    <div class="eat-day__macros">${bar('p', 'Đạm', eaten.protein_g, t.protein_g, 'g')}${bar('c', 'Tinh bột', eaten.carb_g, t.carb_g, 'g')}${bar('f', 'Béo', eaten.fat_g, t.fat_g, 'g')}</div>`;
  const eatenHtml = `<div data-tour="eat-bars">${barsHtml(eaten)}</div>`;
  const rowOf = (s) => { const c = checks.find((x) => x.slot_id === s.id); const o = s.options.find((x) => x.id === (c?.option_id || s.options[0]?.id)); return { s, c, label: o?.label || '', tot: o ? totalsOf(o.items, foodById) : null, items: o ? o.items.map((it) => foodById.get(it.food_id)?.name_vi).filter(Boolean) : [], extra: extrasOf(s.id).length }; };

  render(`<div id="ev">
    <h1>Ăn</h1>
    <div class="row row--between" data-tour="eat-date-nav" style="margin-bottom:8px">
      <a class="btn btn--ghost small" href="#/client/eat?d=${addDays(day, -1)}">← Hôm trước</a>
      <strong>${day === today ? 'Hôm nay' : dowVi(day)} ${day.slice(8, 10)}/${day.slice(5, 7)}</strong>
      ${day < today ? `<a class="btn btn--ghost small" href="#/client/eat?d=${addDays(day, 1)}">Hôm sau →</a>` : '<span style="width:90px"></span>'}
    </div>
    <div class="card eat-day" data-tour="eat-targets">
      <div class="row row--between small muted" style="margin-bottom:6px"><span>Đã ăn ${day === today ? 'hôm nay' : 'ngày này'} (ước\u00A0tính)</span>${adh != null ? `<span>Ăn đúng 7\u00A0ngày <strong style="color:var(--text)">${adh}%</strong></span>` : ''}</div>
      ${eatenHtml}
    </div>
    ${recipesBtn}
    ${chrome ? `<div class="cx-meals">${N.slots.map((s) => mealRowHtml(rowOf(s))).join('')}</div>` : ''}
    <p class="small muted eat-how">Chọn phương án bạn ăn, rồi bấm <strong>Đúng</strong>, <strong>Gần đúng</strong> hoặc <strong>Lệch</strong>.</p>
    ${N.slots.map((s, i) => { const c = checks.find((x) => x.slot_id === s.id), chosen = c?.option_id || s.options[0]?.id; return `${chrome ? `<div class="cx-ov cx-mealov" data-mealov="${s.id}" role="dialog" aria-modal="true" aria-label="${esc(s.name)}" hidden><div class="cx-sheet"><div class="sheet-handle"></div>` : ''}<div class="card" data-slot="${s.id}">
      <div class="row row--between"><strong>${esc(s.name)}</strong><span class="small muted">~${st[i].kcal} kcal · đạm ${st[i].proteinG} g</span></div>
      <div class="stack" style="margin-top:6px">${s.options.map((o) => { const tot = totalsOf(o.items, foodById); return `<label class="row" style="gap:8px;align-items:flex-start;padding:6px;border-radius:8px;${o.id === chosen ? 'background:var(--bg)' : ''}">
        <input type="radio" name="opt-${s.id}" value="${o.id}"${o.id === chosen ? ' checked' : ''} style="margin-top:4px">
        <span><strong>${esc(o.label || 'Phương án')}</strong><div class="small">${o.items.map((it) => `${esc(foodById.get(it.food_id)?.name_vi || '')} ×${fmtQty(it.qty)}${foodById.get(it.food_id)?.serving ? ` <span class="muted">(${esc(foodById.get(it.food_id).serving)})</span>` : ''}`).join(' · ')}</div>
          <div class="small muted">${tot.kcal} kcal · P ${tot.proteinG} · C ${tot.carbG} · F ${tot.fatG}</div></span></label>`; }).join('') || '<p class="small muted">Coach chưa thêm phương án cho bữa này.</p>'}</div>
      <div class="row" ${i === 0 ? 'data-tour="eat-slot-levels" ' : ''}style="gap:6px;margin-top:8px">${['on', 'near', 'off'].map((l) => `<button class="btn small${c?.level === l ? ' lvl--' + l : ''}" data-level="${l}" aria-pressed="${c?.level === l}" style="flex:1 1 auto;white-space:nowrap;padding:6px 8px;display:inline-flex;align-items:center;justify-content:center;gap:4px">${LEVEL_ICON_MAP[l] ? icon(LEVEL_ICON_MAP[l], 14) : '≈'} ${LEVEL_VI[l]}</button>`).join('')}</div>
      <div class="row" style="gap:6px;margin-top:6px;align-items:center">
        <label class="btn btn--ghost small" style="cursor:pointer;display:inline-flex;align-items:center;gap:4px">${icon('camera', 14)} Ảnh<input type="file" accept="image/*" capture="environment" data-photo hidden></label>
        ${c?.photo_path && urls[c.photo_path] ? `<img src="${urls[c.photo_path]}" alt="Ảnh bữa ${esc(s.name)}" style="width:48px;height:48px;object-fit:cover;border-radius:6px">` : ''}
        <input class="input" data-note placeholder="Ghi chú (ăn thêm gì, đổi món…)" value="${esc(c?.note || '')}" style="flex:1">
      </div>
      ${extrasOf(s.id).length ? `<ul class="list" style="margin-top:6px">${extrasOf(s.id).map(extraRow).join('')}</ul>` : ''}
      <div style="margin-top:6px">${addBtn(s.id, '+ Thêm món tự ăn / tự nấu')}</div>
    </div>${chrome ? '<button type="button" class="cx-cta" data-mealclose>Xong</button></div></div>' : ''}`; }).join('')}
    ${freeCard}</div>`);
  wireExtras($('#ev'));
  if (chrome) bindChromeEat($('#ev'));
  maybeRenderScreenHint($('#ev'), { screen: 'eat', tourId: 'client_eat' });

  const ctx = (el) => { const card = el.closest('[data-slot]'); const s = N.slots.find((x) => x.id === card.dataset.slot);
    return { card, s, c: checks.find((x) => x.slot_id === s.id), opt: card.querySelector('input[type=radio]:checked')?.value || null }; };
  async function save(el, patch, msg) {
    const { s, c, opt } = ctx(el);
    const row = { client_id: profile.id, check_date: day, slot_id: s.id, option_id: opt, level: c?.level, photo_path: c?.photo_path ?? null, note: c?.note ?? null, ...patch };
    if (!row.level) { toast('Bấm Đúng / Gần đúng / Lệch trước nhé.', 'error'); return false; }
    const saved = await saveCheck(row);
    const i = checks.findIndex((x) => x.slot_id === s.id); if (i >= 0) checks[i] = saved; else checks.push(saved);
    const bars = $('#ev [data-tour="eat-bars"]');
    if (bars) bars.innerHTML = barsHtml(dayTotals({ checks, slots: N.slots, extras, optionTotalsFn: (o) => totalsOf(o.items, foodById) }));
    if (chrome) { const row = $(`#ev [data-meal="${s.id}"]`); if (row) row.outerHTML = mealRowHtml(rowOf(s), true); }
    if (msg) toast(msg);
    return true;
  }
  $('#ev').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-level]'); if (!b) return;
    const l = b.dataset.level;
    b.parentElement.querySelectorAll('[data-level]').forEach((x) => { const on = x === b; x.classList.remove('lvl--on', 'lvl--near', 'lvl--off'); if (on) x.classList.add('lvl--' + l); x.setAttribute('aria-pressed', String(on)); });
    pulseOk(b);
    try { await save(b, { level: l }); } catch (err) { toast(viError(err), 'error'); }
  });
  $('#ev').addEventListener('change', async (e) => {
    const el = e.target;
    try {
      if (el.type === 'radio') { const { c } = ctx(el); if (c) await save(el, { option_id: el.value }); }
      else if (el.matches('[data-note]')) await save(el, { note: el.value.trim() || null }, 'Đã lưu ghi chú.');
      else if (el.matches('[data-photo]') && el.files[0]) {
        if (!ctx(el).c) { toast('Bấm Đúng / Gần đúng / Lệch trước, rồi thêm ảnh.', 'error'); el.value = ''; return; }
        toast('Đang tải ảnh…');
        const { path } = await uploadClientImage(profile.id, el.files[0], { subdir: 'meals', prefix: day });
        await save(el, { photo_path: path }, 'Đã lưu ảnh bữa ăn.');
        clientEatView({ profile });
      }
    } catch (err) { toast(viError(err), 'error'); }
  });
}
