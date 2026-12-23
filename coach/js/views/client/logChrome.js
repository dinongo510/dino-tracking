// DINO-077/079 — Đồ dùng chung của màn tập kính: bảng trượt, gõ số, đổi bài.
import { esc, icon } from '../../ui.js';
import { fmtKgVi } from '../../lib/progression.js';
import { artImg, glassNum } from '../../lib/glass.js';

export const SWAP_ICON = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/></svg>';

/** Bảng trượt từ dưới lên, đóng khi chạm nền, Esc hoặc rời trang. */
export function sheet(html) {
  document.getElementById('cxOverlay')?.remove();
  const ov = document.createElement('div');
  ov.id = 'cxOverlay'; ov.className = 'cx-ov';
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="cx-sheet">${html}</div>`;
  const prev = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  document.body.appendChild(ov);
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    ov.remove(); document.body.style.overflow = prev;
    removeEventListener('keydown', onKey); removeEventListener('hashchange', close);
    ov.onclosed?.();
  };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  addEventListener('keydown', onKey); addEventListener('hashchange', close);
  ov.addEventListener('click', (ev) => { if (ev.target === ov) close(); });
  return { ov, close };
}

/** Gõ một phím vào ô: lần gõ đầu thay số cũ, sau đó nối tiếp. */
export function typeKey(cur, key, fresh) {
  if (key === 'back') return fresh ? '' : cur.slice(0, -1);
  const base = fresh ? '' : cur;
  if (key === ',') return base.includes('.') ? base : `${base || '0'}.`;
  const next = base === '0' ? key : base + key;
  if (next.replace('.', '').length > 5 || /\.\d{3}/.test(next)) return cur;
  return next;
}

/** Đổi bài: chọn một dòng là xong, không hỏi lý do. lastKg(ids) trả Map id → kg lần trước. */
export function openChromeSwap({ name, list, search, rowText, lastKg, onPick }) {
  const { ov, close } = sheet(`<div class="sheet-handle" style="margin:0 auto 14px"></div>
    <div class="cx-sheet__h"><strong style="font-size:24px">Đổi ${esc(name)}</strong><button type="button" class="cx-ib" data-x aria-label="Đóng">${icon('close', 20)}</button></div>
    <input class="input" id="cxQ" placeholder="Tìm bài" autocomplete="off" aria-label="Tìm bài" style="margin:14px 0 6px"><div id="cxList"></div>`);
  const kgs = new Map();
  const draw = () => {
    const q = ov.querySelector('#cxQ').value.trim();
    const l = q ? search(q).slice(0, 20) : list.slice(0, 7);
    ov.querySelector('#cxList').innerHTML = l.map((e) => { const t = rowText(e); return `<button type="button" class="cx-pick" data-pick-ex="${esc(e.id)}">${t.art ? `<span class="th">${artImg(t.art)}</span>` : ''}<span class="cx-pick__n"><b>${esc(t.name)}</b><span>${esc(t.sub)}</span></span>${kgs.get(e.id) != null ? `<span class="cx-pick__kg">${glassNum(fmtKgVi(kgs.get(e.id)), `${fmtKgVi(kgs.get(e.id))} kg`)}</span>` : ''}</button>`; }).join('') || '<p class="muted" style="padding:20px 0;text-align:center">Không có bài nào khớp.</p>';
    const need = l.map((e) => e.id).filter((id) => !kgs.has(id));
    if (need.length) lastKg(need).then((m) => { need.forEach((id) => kgs.set(id, m.get(id) ?? null)); if (ov.isConnected && [...m.values()].some((v) => v != null)) draw(); }).catch(() => {});
  };
  draw();
  ov.querySelector('#cxQ').oninput = draw;
  ov.addEventListener('click', (e) => {
    if (e.target.closest('[data-x]')) { close(); return; }
    const p = e.target.closest('[data-pick-ex]');
    if (p) { close(); onPick(p.dataset.pickEx); }
  });
}
