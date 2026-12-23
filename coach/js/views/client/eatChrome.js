// DINO-078 — Màn Ăn bản Chrome: mỗi bữa một dòng, chạm đồng xu là xong; chạm tên bữa mới mở đầy đủ
import { esc, icon } from '../../ui.js';

const LVL = { near: 'Gần đúng', off: 'Lệch' };

/** Vật thể kính theo tên bữa. */
export const mealArt = (name) => { const n = String(name || '').toLowerCase(); return /sáng/.test(n) ? 'glass/cup' : /phụ|xế|nhẹ|vặt/.test(n) ? 'chrome/apple' : /tối|khuya/.test(n) ? 'glass/ach/meal_streak-3' : 'glass/bowl'; };

/** Một bữa: tên món đã chọn, kcal và đồng xu "đã ăn đúng" */
export function mealRowHtml({ s, c, label, tot, items, extra }, flip = false) {
  const lvl = c?.level || '';
  const mark = lvl === 'on' ? icon('check', 24) : lvl === 'near' ? '≈' : lvl === 'off' ? icon('close', 20) : '';
  const say = lvl === 'on' ? 'đã ăn đúng' : LVL[lvl]?.toLowerCase() || 'chưa ghi';
  const main = label || items.join(', ') || 'Chưa có phương án';
  return `<div class="cx-meal" data-meal="${s.id}" data-lvl="${lvl}"><span class="cx-meal__o"><img src="/coach/img/${mealArt(s.name)}.webp" alt="" loading="lazy"></span>
    <button type="button" class="cx-meal__t" data-mealopen="${s.id}" aria-label="${esc(s.name)}: đổi món, ảnh, ghi chú">
      <span>${esc(s.name)}${LVL[lvl] ? `, ${LVL[lvl].toLowerCase()}` : ''}</span><b>${esc(main)}</b>
      <span>${tot ? `${tot.kcal} kcal, ${String(tot.proteinG).replace('.', ',')} g đạm` : ''}${extra ? `, thêm ${extra} món` : ''}${s.options.length > 1 ? ` <i>${s.options.length} món để đổi</i>` : ''}</span></button>
    <button type="button" class="cx-coin${lvl === 'on' ? ' is-done' : ''}${flip ? ' is-flip' : ''}" data-mealcoin="${s.id}" aria-label="${esc(s.name)}: ${say}">${mark}</button></div>`;
}

/** Đồng xu = "Đúng"; đã ghi rồi thì mở bảng để sửa. Dùng lại đúng các nút của thẻ gốc nên lưu y như cũ. */
export function bindChromeEat(root) {
  let back = null;
  const ovOf = (id) => root.querySelector(`[data-mealov="${id}"]`);
  const open = (id, from) => { const ov = ovOf(id); if (!ov) return; back = from; ov.hidden = false; document.body.style.overflow = 'hidden'; ov.querySelector('[data-mealclose]').focus({ preventScroll: true }); };
  const close = () => { const ov = root.querySelector('.cx-mealov:not([hidden])'); if (!ov) return; ov.hidden = true; document.body.style.overflow = ''; if (back?.isConnected) back.focus({ preventScroll: true }); };
  root.addEventListener('click', (e) => {
    const coin = e.target.closest('[data-mealcoin]');
    if (coin) {
      const id = coin.dataset.mealcoin;
      if (coin.closest('.cx-meal').dataset.lvl || !ovOf(id)?.querySelector('input[type=radio]')) open(id, coin);
      else ovOf(id).querySelector('[data-level="on"]').click();
      return;
    }
    const t = e.target.closest('[data-mealopen]');
    if (t) { open(t.dataset.mealopen, t); return; }
    if (e.target.closest('[data-mealclose]') || e.target.classList.contains('cx-mealov')) close();
    else if (e.target.closest('[data-add-extra]')) close();
  });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  window.addEventListener('hashchange', () => { document.body.style.overflow = ''; }, { once: true });
}
