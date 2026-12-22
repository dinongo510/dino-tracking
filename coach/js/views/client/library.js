// DINO-031 — Kho bài tập riêng cho khách: tìm Anh/Việt không dấu, lọc, yêu thích, tải từng trang 40 bài
import { muscleThumbHtml, paintMuscleThumbs } from '../../lib/bodyFigure.js';
import { render, $, esc, toast, icon, pulseOk } from '../../ui.js';
import { clientTabs } from './home.js';
import {
  loadExercises, filterExercises, exName, norm,
  CATEGORY_VI, MUSCLE_VI, EQUIP_VI, vi,
} from '../../lib/exercises.js';
import { loadPrefs, toggleFavorite, sortWithFavorites, isPrefsAvailable } from '../../lib/exercisePrefs.js';

const PAGE = 40;
const opts = (map) => Object.entries(map).map(([k, l]) => `<option value="${esc(k)}">${esc(l)}</option>`).join('');

export async function clientLibraryView({ profile }) {
  clientTabs();
  const [list, prefs] = await Promise.all([
    loadExercises(),
    loadPrefs(profile.id),
  ]);
  const canPrefs = isPrefsAvailable(profile.id);
  const st = { q: '', favOnly: false, category: '', muscle: '', equipment: '', shown: PAGE };

  render(`
    <div class="row row--between" style="margin-bottom:8px">
      <h1 style="margin:0">Kho bài tập</h1>
      <a class="btn btn--ghost small" href="#/tools">Công cụ →</a>
    </div>
    <p class="small muted" style="margin:0 0 10px">Tra cứu bài tập, lưu bài yêu thích, ghi chú và gắn link clip riêng của bạn.</p>

    <div style="position:relative;margin:8px 0">
      <span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--muted);pointer-events:none;display:inline-flex">
        ${icon('search', 18)}
      </span>
      <input class="input" id="libQ" data-tour="lib-search" type="search" placeholder="Tìm bài (Anh hoặc Việt không dấu: day nguc, squat…)" autocomplete="off" style="padding-left:38px">
    </div>

    <div class="chips" data-tour="lib-filters" style="overflow-x:auto;padding-bottom:4px;flex-wrap:nowrap;-webkit-overflow-scrolling:touch">
      <button type="button" class="chip" id="libAll" aria-pressed="true" style="flex:none">Tất cả</button>
      ${canPrefs ? `<button type="button" class="chip" id="libFav" aria-pressed="false" style="display:inline-flex;align-items:center;gap:4px;flex:none">${icon('starFill', 13)} Yêu thích</button>` : ''}
      <select id="libCat" class="chip" style="cursor:pointer;flex:none"><option value="">Nhóm: Tất cả</option>${opts(CATEGORY_VI)}</select>
      <select id="libMus" class="chip" style="cursor:pointer;flex:none"><option value="">Cơ: Tất cả</option>${opts(MUSCLE_VI)}</select>
      <select id="libEq" class="chip" style="cursor:pointer;flex:none"><option value="">Dụng cụ: Tất cả</option>${opts(Object.fromEntries(Object.entries(EQUIP_VI).filter(([k]) => k !== 'medicine_ball')))}</select>
    </div>

    <p class="small muted" id="libCnt" style="margin:4px 0"></p>
    <div class="card" data-tour="lib-list" style="padding:4px 12px"><ul class="list" id="libLs"></ul></div>
    <p class="center" style="padding:12px 0"><button type="button" class="btn" id="libMore" hidden>Xem thêm</button></p>
  `);

  let io = null;
  const syncFilterChips = () => {
    const isAll = !st.favOnly && !st.category && !st.muscle && !st.equipment;
    $('#libAll')?.setAttribute('aria-pressed', isAll ? 'true' : 'false');
    $('#libFav')?.setAttribute('aria-pressed', st.favOnly ? 'true' : 'false');
  };

  const getFilteredRows = () => {
    let rows = filterExercises(list, {
      q: st.q,
      category: st.category,
      muscle: st.muscle,
      equipment: st.equipment,
    });
    if (st.favOnly && canPrefs) {
      rows = rows.filter((e) => prefs.get(e.id)?.favorite);
    }
    return canPrefs ? sortWithFavorites(rows, prefs) : rows;
  };

  const draw = () => {
    syncFilterChips();
    const rows = getFilteredRows();
    $('#libCnt').textContent = `${rows.length} bài${rows.length !== list.length ? ` / ${list.length}` : ''}`;
    $('#libLs').innerHTML = rows.slice(0, st.shown).map((e, ri) => {
      const p = prefs.get(e.id);
      const isFav = Boolean(p?.favorite);
      const subVi = e.name_en && e.name_vi && norm(e.name_en) !== norm(e.name_vi) ? e.name_vi : '';
      const muscles = (e.primary_muscles || []).map((m) => vi(MUSCLE_VI, m)).join(', ');
      const meta = [subVi, muscles].filter(Boolean).join(' · ');
      return `
        <li style="justify-content:flex-start">
          ${e.image_urls?.[0]
            ? `<img src="${esc(e.image_urls[0])}" alt="" loading="lazy" style="width:52px;height:52px;object-fit:cover;border-radius:12px;background:#fff;flex:none">`
            : (muscleThumbHtml(e, { size: 52 }) || `<div class="bf-thumb bf-thumb--txt" style="width:52px;height:52px">${esc(vi(CATEGORY_VI, e.category) || '')}</div>`)}
          <a href="#/exercise/${esc(e.id)}" style="flex:1;color:var(--text);text-decoration:none;min-width:0">
            <strong style="display:flex;align-items:center;gap:4px">
              ${isFav ? `<span style="color:var(--tint);display:inline-flex;flex:none">${icon('starFill', 13)}</span>` : ''}
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(exName(e))}</span>
            </strong>
            <div class="small muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(meta || vi(CATEGORY_VI, e.category) || '')}</div>
            ${p?.note ? `<div class="small" style="color:var(--tint);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.note)}</div>` : ''}
          </a>
          ${canPrefs ? `<button type="button" class="btn btn--ghost btn-icon small" ${ri === 0 ? 'data-tour="lib-fav" ' : ''}data-lib-fav="${esc(e.id)}" aria-pressed="${isFav ? 'true' : 'false'}" aria-label="Yêu thích ${esc(exName(e))}" style="color:${isFav ? 'var(--tint)' : 'var(--muted)'};flex:none">${icon(isFav ? 'starFill' : 'star', 16)}</button>` : ''}
        </li>`;
    }).join('') || `<li class="muted">${st.favOnly ? 'Chưa có bài yêu thích nào. Chạm biểu tượng ngôi sao để lưu bài hay dùng.' : 'Không có bài tập nào khớp.'}</li>`;
    paintMuscleThumbs($('#libLs'));

    const moreBtn = $('#libMore');
    if (moreBtn) {
      moreBtn.hidden = rows.length <= st.shown;
      if (io) {
        io.disconnect();
        if (!moreBtn.hidden) io.observe(moreBtn);
      }
    }
  };

  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver((entries) => {
      if (entries.some((en) => en.isIntersecting)) {
        const moreBtn = $('#libMore');
        if (moreBtn && !moreBtn.hidden) {
          st.shown += PAGE;
          draw();
        }
      }
    }, { rootMargin: '160px' });
  }

  $('#libLs').addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-lib-fav]');
    if (!btn) return;
    ev.preventDefault();
    const id = btn.dataset.libFav;
    if (btn.dataset.busy === '1') return;
    btn.dataset.busy = '1';
    // DINO-043: đổi ngay trên màn (lạc quan), lưu chạy ngầm; lỗi thì trả lại như cũ
    const wasFav = btn.getAttribute('aria-pressed') === 'true';
    const paint = (fav) => {
      btn.setAttribute('aria-pressed', fav ? 'true' : 'false');
      btn.style.color = fav ? 'var(--tint)' : 'var(--muted)';
      btn.innerHTML = icon(fav ? 'starFill' : 'star', 16);
      btn.classList.remove('icon-swap'); void btn.offsetWidth; btn.classList.add('icon-swap');
    };
    paint(!wasFav);
    if (!wasFav) pulseOk(btn);
    try {
      const updated = await toggleFavorite(profile.id, id);
      toast(updated.favorite ? 'Đã thêm vào Yêu thích' : 'Đã bỏ Yêu thích');
      draw();
    } catch {
      paint(wasFav);
      toast('Không lưu được trạng thái yêu thích lúc này.', 'error');
    } finally {
      btn.dataset.busy = '';
    }
  });

  $('#libQ').addEventListener('input', (e) => { st.q = e.target.value; st.shown = PAGE; draw(); });
  $('#libAll').onclick = () => {
    st.favOnly = false; st.category = ''; st.muscle = ''; st.equipment = ''; st.shown = PAGE;
    $('#libCat').value = ''; $('#libMus').value = ''; $('#libEq').value = '';
    draw();
  };
  const favBtn = $('#libFav');
  if (favBtn) favBtn.onclick = () => { st.favOnly = !st.favOnly; st.shown = PAGE; draw(); };
  [['#libCat', 'category'], ['#libMus', 'muscle'], ['#libEq', 'equipment']].forEach(([sel, key]) => {
    $(sel).addEventListener('change', (e) => { st[key] = e.target.value; st.shown = PAGE; draw(); });
  });
  $('#libMore').onclick = () => { st.shown += PAGE; draw(); };

  window.addEventListener('dino:route-leave', () => { io?.disconnect(); }, { once: true });
  draw();
  import('../../lib/tour.js').then(async ({ maybeRenderScreenHint }) => {
    await import('../../lib/tourSteps.js');
    maybeRenderScreenHint(document.querySelector('main'), { screen: 'library', tourId: 'client_library' });
  }).catch(() => {});
}
