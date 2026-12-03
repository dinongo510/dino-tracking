// DINO-023 — Bảng "Thêm món" (dùng ở tab Ăn và trang Công thức).
// 3 nguồn: Thư viện thực phẩm · Công thức · Tự nhập (tên + kcal + đạm/tinh bột/béo, macro có thể để trống).
import { esc, toast, icon, skeleton } from '../../ui.js';
import { viError } from '../../supabaseClient.js';
import { listFoods } from '../../lib/nutritionStore.js';
import { listRecipes, addExtra } from '../../lib/recipeStore.js';
import { searchRecipes, extraFromRecipe, extraFromFood, extraCustom, customError, recipeMacros, normVi, recipeArt, catVi } from '../../lib/recipes.js';
import { playSfx } from '../../lib/sfx.js';

const QTY = [0.5, 1, 1.5, 2, 3];
const fmt = (n) => String(n).replace('.', ',');
const macroLine = (m) => `${Math.round(m.kcal || 0)} kcal · P ${fmt(m.protein_g ?? 0)} · C ${fmt(m.carb_g ?? 0)} · F ${fmt(m.fat_g ?? 0)}`;

/**
 * Mở bảng thêm món. Trả Promise<row|null> (row = dòng meal_extras vừa lưu).
 * opts: { clientId, date, slots: [{id,name}], slotId, recipe (mở thẳng 1 công thức), tab: 'food'|'recipe'|'custom' }
 */
export function openAddFood({ clientId, date, slots = [], slotId = null, recipe = null, tab = 'recipe' }) {
  return new Promise((resolve) => {
    let dlg = document.getElementById('addFoodSheet');
    if (!dlg) { dlg = document.createElement('dialog'); dlg.id = 'addFoodSheet'; dlg.className = 'sheet sheet--bottom'; document.body.appendChild(dlg); }
    let picked = recipe ? { kind: 'recipe', item: recipe } : null;
    let qty = 1;
    let cur = recipe ? 'recipe' : tab;
    let foods = null, recipes = null;
    let done = false;
    const finish = (v) => { if (done) return; done = true; try { dlg.close(); } catch { /* */ } resolve(v); };

    const slotSel = () => `<label class="field" style="flex:1"><span class="small muted">Bữa</span>
      <select id="afSlot"><option value="">Ngoài bữa / ăn thêm</option>${slots.map((s) => `<option value="${s.id}"${s.id === slotId ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>`;
    const qtyBtns = () => `<div class="row" style="gap:6px;flex-wrap:wrap">${QTY.map((q) => `<button type="button" class="btn small${q === qty ? ' btn--primary' : ''}" data-qty="${q}" style="flex:1;min-width:48px">${fmt(q)}</button>`).join('')}</div>`;

    function pickedHtml() {
      const it = picked.item;
      const m = picked.kind === 'recipe' ? recipeMacros(it, qty) : extraFromFood(it, { qty });
      return `<div class="card stack" style="gap:10px">
        <div class="row" style="gap:12px;align-items:center">
          ${picked.kind === 'recipe' ? `<div class="art-frame" style="width:56px;height:56px;flex:none"><img src="${recipeArt(it.category)}" width="56" height="56" alt="" style="width:100%;height:100%;object-fit:contain"></div>` : ''}
          <div style="min-width:0;flex:1"><strong>${esc(it.name_vi)}</strong>
            <div class="small muted">${picked.kind === 'recipe' ? `${esc(catVi(it.category))} · 1 phần = ${Math.round(it.kcal)} kcal` : `1 phần = ${esc(it.serving || '')} · ${Math.round(it.kcal)} kcal`}</div></div>
          ${recipe ? '' : '<button type="button" class="btn btn--ghost small" id="afBack">Đổi món</button>'}
        </div>
        <div><div class="small muted" style="margin-bottom:6px">Bạn ăn bao nhiêu phần?</div>${qtyBtns()}</div>
        <div class="row" style="gap:8px">${slotSel()}</div>
        <div class="card" style="padding:10px 12px;text-align:center"><strong class="num" style="font-size:20px">${macroLine(m)}</strong><div class="small muted">Dinh dưỡng ước tính</div></div>
        <button type="button" class="btn btn--primary btn--block" id="afSave">Thêm vào bữa</button>
      </div>`;
    }
    function listHtml() {
      if (cur === 'custom') {
        return `<form id="afCustom" class="stack" style="gap:10px">
          <label class="field"><span>Tên món</span><input class="input" name="name" maxlength="120" placeholder="vd: Bún bò mua ngoài" required></label>
          <div class="row" style="gap:8px">
            <label class="field" style="flex:1"><span class="small muted">Calo (kcal)</span><input class="input num" name="kcal" type="number" inputmode="decimal" min="0" max="10000" placeholder="—"></label>
            <label class="field" style="flex:1"><span class="small muted">Đạm (g)</span><input class="input num" name="protein_g" type="number" inputmode="decimal" min="0" placeholder="—"></label></div>
          <div class="row" style="gap:8px">
            <label class="field" style="flex:1"><span class="small muted">Tinh bột (g)</span><input class="input num" name="carb_g" type="number" inputmode="decimal" min="0" placeholder="—"></label>
            <label class="field" style="flex:1"><span class="small muted">Béo (g)</span><input class="input num" name="fat_g" type="number" inputmode="decimal" min="0" placeholder="—"></label></div>
          <div class="row" style="gap:8px">${slotSel()}</div>
          <p class="small muted" style="margin:0">Không biết macro thì để trống — Coach vẫn thấy món bạn ăn.</p>
          <button class="btn btn--primary btn--block">Thêm vào bữa</button></form>`;
      }
      return `<input class="input" id="afQ" placeholder="${cur === 'recipe' ? 'Tìm công thức (gà, bò, phở, chay…)' : 'Tìm thực phẩm (không cần dấu)…'}" autocomplete="off">
        <ul class="list" id="afRes" style="max-height:46vh;overflow:auto;margin-top:8px"><li class="skel-inline">${skeleton('list')}</li></ul>`;
    }
    function draw() {
      dlg.innerHTML = `<div class="sheet-handle"></div>
        <div class="row row--between" style="margin-bottom:10px"><h3 style="margin:0">Thêm món</h3><button type="button" class="btn btn--ghost small" id="afClose" aria-label="Đóng">${icon('close', 16)}</button></div>
        ${picked ? '' : `<div class="row" role="tablist" style="gap:6px;margin-bottom:10px">${[['recipe', 'Công thức'], ['food', 'Thực phẩm'], ['custom', 'Tự nhập']].map(([k, v]) => `<button type="button" role="tab" class="btn small${cur === k ? ' btn--primary' : ''}" data-tab="${k}" aria-selected="${cur === k}" style="flex:1">${v}</button>`).join('')}</div>`}
        <div id="afBody">${picked ? pickedHtml() : listHtml()}</div>`;
      wire();
    }
    async function fillList() {
      const box = dlg.querySelector('#afRes'); if (!box) return;
      const q = dlg.querySelector('#afQ')?.value || '';
      try {
        if (cur === 'recipe') {
          recipes ||= await listRecipes();
          const res = searchRecipes(recipes, { q }).slice(0, 40);
          box.innerHTML = res.map((r) => `<li><button type="button" class="row" data-pick="${r.id}" style="all:unset;cursor:pointer;display:flex;gap:10px;align-items:center;width:100%;padding:6px 0">
            <img src="${recipeArt(r.category)}" width="40" height="40" alt="" style="flex:none;object-fit:contain">
            <span style="min-width:0;flex:1"><strong style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name_vi)}</strong>
            <span class="small muted">${Math.round(r.kcal)} kcal · P ${fmt(r.protein_g)} / phần</span></span></button></li>`).join('') || '<li class="small muted">Không tìm thấy món phù hợp.</li>';
        } else {
          foods ||= await listFoods();
          const w = normVi(q);
          const res = foods.filter((f) => !w || normVi(f.name_vi).includes(w)).slice(0, 40);
          box.innerHTML = res.map((f) => `<li><button type="button" data-pick="${f.id}" style="all:unset;cursor:pointer;display:block;width:100%;padding:6px 0">
            <strong>${esc(f.name_vi)}</strong> <span class="small muted">(${esc(f.serving)})</span>
            <div class="small muted">${Math.round(f.kcal)} kcal · P ${fmt(f.protein_g ?? 0)} · C ${fmt(f.carb_g ?? 0)} · F ${fmt(f.fat_g ?? 0)}</div></button></li>`).join('') || '<li class="small muted">Không tìm thấy — dùng "Tự nhập".</li>';
        }
      } catch (err) { box.innerHTML = `<li class="small" style="color:var(--danger)">${esc(viError(err))}</li>`; }
    }
    async function save(row) {
      try {
        const saved = await addExtra(row);
        playSfx('whoosh', { volume: 0.5 });
        toast(`Đã thêm: ${row.name}`);
        finish(saved);
      } catch (err) { toast(viError(err), 'error'); }
    }
    function wire() {
      dlg.querySelector('#afClose').onclick = () => finish(null);
      dlg.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { cur = b.dataset.tab; draw(); }; });
      const q = dlg.querySelector('#afQ');
      if (q) { let t; q.oninput = () => { clearTimeout(t); t = setTimeout(fillList, 120); }; fillList(); }
      dlg.querySelector('#afRes')?.addEventListener('click', (e) => {
        const b = e.target.closest('[data-pick]'); if (!b) return;
        const item = (cur === 'recipe' ? recipes : foods).find((x) => x.id === b.dataset.pick);
        if (item) { picked = { kind: cur, item }; qty = 1; draw(); }
      });
      dlg.querySelectorAll('[data-qty]').forEach((b) => { b.onclick = () => { qty = Number(b.dataset.qty); draw(); }; });
      const back = dlg.querySelector('#afBack'); if (back) back.onclick = () => { picked = null; draw(); };
      const slotOf = () => dlg.querySelector('#afSlot')?.value || null;
      const sv = dlg.querySelector('#afSave');
      if (sv) sv.onclick = () => {
        const ctx = { clientId, date, slotId: slotOf(), qty };
        save(picked.kind === 'recipe' ? extraFromRecipe(picked.item, ctx) : extraFromFood(picked.item, ctx));
      };
      const fc = dlg.querySelector('#afCustom');
      if (fc) fc.onsubmit = (e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(fc));
        const err = customError(v); if (err) { toast(err, 'error'); return; }
        save(extraCustom(v, { clientId, date, slotId: slotOf() }));
      };
    }
    dlg.oncancel = (e) => { e.preventDefault(); finish(null); };
    dlg.onclick = (e) => { if (e.target === dlg) finish(null); };
    draw();
    try { dlg.showModal(); } catch { /* */ }
  });
}
