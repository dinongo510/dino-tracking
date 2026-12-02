// DINO-023 — Kho công thức healthy: tìm (không dấu) + lọc nhóm, chi tiết món, "Thêm vào bữa".
import { render, $, esc, icon } from '../../ui.js';
import { sb } from '../../supabaseClient.js';
import { clientTabs } from '../client/home.js';
import { todayISO } from '../../lib/plan.js';
import { selfMode } from '../../lib/packages.js';
import { listRecipes, getRecipe } from '../../lib/recipeStore.js';
import { RECIPE_CATS, TAG_VI, searchRecipes, recipeArt, catVi, scaleIngredients } from '../../lib/recipes.js';
import { openAddFood } from './addFood.js';

const PAGE = 30;
const fmt = (n) => String(Math.round(Number(n) * 10) / 10).replace('.', ',');
const canEat = (profile) => profile.role !== 'coach' || selfMode();

export async function recipesView({ profile }) {
  if (canEat(profile)) clientTabs();
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  let q = qs.get('q') || '', cat = qs.get('cat') || '', shown = PAGE;
  render(`<div id="rv">
    <a class="small" href="${canEat(profile) ? '#/client/eat' : '#/coach'}">← ${canEat(profile) ? 'Ăn' : 'Trang chủ'}</a>
    <h1 style="margin-top:6px">Công thức healthy</h1>
    <p class="small muted" style="margin-top:-6px">Bí món? Chọn 1 món, nấu theo từng bước, rồi bấm "Thêm vào bữa" để tính calo.</p>
    <input class="input" id="rq" type="search" placeholder="Tìm món, nguyên liệu… (vd: uc ga, bo xao, pho)" value="${esc(q)}" autocomplete="off">
    <div class="chips" style="overflow-x:auto;flex-wrap:nowrap;-webkit-overflow-scrolling:touch;margin:10px 0 4px;padding-bottom:4px" data-noswipe>
      <button class="chip" data-cat="" aria-pressed="${!cat}" style="flex:none;white-space:nowrap">Tất cả</button>
      ${RECIPE_CATS.map((c) => `<button class="chip" data-cat="${c.key}" aria-pressed="${cat === c.key}" style="flex:none;white-space:nowrap">${esc(c.vi)}</button>`).join('')}
    </div>
    <p class="small muted" id="rcount" style="margin:6px 0"></p>
    <div id="rlist" class="recipe-grid"><p class="small muted">Đang tải công thức…</p></div>
    <button class="btn btn--block" id="rmore" hidden style="margin-top:12px">Xem thêm</button>
  </div>`);
  const all = await listRecipes();
  const draw = () => {
    const res = searchRecipes(all, { q, cat });
    $('#rcount').textContent = `${res.length} món${cat ? ' · ' + catVi(cat) : ''}`;
    $('#rlist').innerHTML = res.slice(0, shown).map((r) => `<a class="recipe-card card" href="#/recipes/${r.id}">
      <div class="art-frame recipe-card__art"><img src="${recipeArt(r.category)}" width="88" height="88" alt="" loading="lazy"></div>
      <div class="recipe-card__body"><strong class="recipe-card__name">${esc(r.name_vi)}</strong>
        <div class="small muted">${esc(catVi(r.category))} · ${(r.prep_min || 0) + (r.cook_min || 0)} phút</div>
        <div class="recipe-card__macro num">${Math.round(r.kcal)} kcal · P ${fmt(r.protein_g)}</div></div></a>`).join('')
      || `<div class="card" style="text-align:center"><p class="muted">Không có món khớp "${esc(q)}". Thử từ khác ngắn hơn.</p></div>`;
    $('#rmore').hidden = res.length <= shown;
  };
  draw();
  let t;
  $('#rq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { q = e.target.value; shown = PAGE; draw(); }, 120); };
  document.querySelectorAll('#rv [data-cat]').forEach((b) => { b.onclick = () => {
    cat = b.dataset.cat; shown = PAGE;
    document.querySelectorAll('#rv [data-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    draw();
  }; });
  $('#rmore').onclick = () => { shown += PAGE; draw(); };
}

export async function recipeView({ params, profile }) {
  if (canEat(profile)) clientTabs();
  const r = await getRecipe(params.id);
  let servings = r.servings || 1;
  const draw = () => {
    const ings = scaleIngredients(r, servings);
    render(`<div id="rd">
      <a class="small" href="#/recipes">← Công thức</a>
      <div class="card recipe-hero" style="margin-top:8px">
        <div class="art-frame recipe-hero__art"><img src="${recipeArt(r.category)}" width="160" height="160" alt=""></div>
        <h1 style="margin:10px 0 4px;text-align:center">${esc(r.name_vi)}</h1>
        <p class="small muted" style="text-align:center;margin:0">${esc(catVi(r.category))} · Chuẩn bị ${r.prep_min || 0}′ · Nấu ${r.cook_min || 0}′</p>
        ${(r.tags || []).length ? `<div class="row" style="gap:6px;justify-content:center;flex-wrap:wrap;margin-top:8px">${r.tags.map((t) => `<span class="badge">${esc(TAG_VI[t] || t)}</span>`).join('')}</div>` : ''}
        <div class="recipe-macros">
          ${[['kcal', Math.round(r.kcal), 'kcal'], ['Đạm', fmt(r.protein_g), 'g'], ['Tinh bột', fmt(r.carb_g), 'g'], ['Béo', fmt(r.fat_g), 'g']].map(([k, v, u]) => `<div><strong class="num">${v}</strong><span class="small muted">${k === 'kcal' ? 'kcal' : `${k} (${u})`}</span></div>`).join('')}
        </div>
        <p class="small muted" style="text-align:center;margin:6px 0 0">/ 1 phần · dinh dưỡng ước tính</p>
      </div>
      ${canEat(profile) ? `<button class="btn btn--primary btn--block" id="addEat" style="display:inline-flex;align-items:center;justify-content:center;gap:6px">+ Thêm vào bữa</button>` : ''}
      <div class="card">
        <div class="row row--between" style="align-items:center"><h2 style="margin:0">Nguyên liệu</h2>
          <div class="row" style="gap:6px;align-items:center"><span class="small muted">Số phần nấu</span><button class="btn small" id="sMinus" aria-label="Bớt 1 phần">−</button>
            <strong class="num" style="min-width:64px;text-align:center">${servings} phần</strong><button class="btn small" id="sPlus" aria-label="Thêm 1 phần">+</button></div></div>
        <ul class="list" style="margin-top:8px">${ings.map((i) => `<li class="row row--between"><span>${esc(i.name)}</span><strong class="num">${i.grams} g</strong></li>`).join('')}</ul>
      </div>
      <div class="card"><h2 style="margin-top:0">Cách làm</h2>
        <ol class="recipe-steps">${(r.steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>
    </div>`);
    $('#sMinus').onclick = () => { if (servings > 1) { servings--; draw(); } };
    $('#sPlus').onclick = () => { if (servings < 12) { servings++; draw(); } };
    const add = $('#addEat');
    if (add) add.onclick = async () => {
      const slots = await (await sb()).from('meal_slots').select('id, name, order_no').eq('client_id', profile.id).order('order_no').then((x) => x.data || []);
      const row = await openAddFood({ clientId: profile.id, date: todayISO(), slots, recipe: r });
      if (row) location.hash = '#/client/eat';
    };
  };
  draw();
}
