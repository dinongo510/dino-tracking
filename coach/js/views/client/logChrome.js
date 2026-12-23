// DINO-077 — Ghi hiệp kiểu Chrome: mỗi hiệp một đồng xu, chạm là xong; chạm số tạ để sửa.
// Bảng hiệp gốc vẫn nằm ẩn trong DOM và là nguồn dữ liệu duy nhất (nháp, mất mạng, kỷ lục, đồng hồ nghỉ dùng lại y nguyên).
import { esc, icon } from '../../ui.js';
import { fmtKgVi } from '../../lib/progression.js';

const val = (tr, k) => tr.querySelector(`[data-k="${k}"]`)?.value ?? '';
const isDone = (tr) => Boolean(tr.querySelector('[data-done]')?.classList.contains('btn--primary'));
const kgTxt = (v) => (v === '' || v == null ? '–' : fmtKgVi(Number(v)));
export const SWAP_ICON = '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/></svg>';

/** Trạng thái hiển thị từ các dòng hiệp: số tạ chính = hiệp kế tiếp chưa xong (hoặc hiệp cuối). */
export function coinState(rows) {
  const next = rows.find((r) => !r.done) || rows[rows.length - 1] || { kg: '' };
  return { kg: next.kg, coins: rows.map((r) => ({ no: r.no, reps: r.reps === '' ? '–' : r.reps, done: r.done, kg: r.kg !== next.kg && r.kg !== '' ? r.kg : '' })) };
}

const rowsFromDom = (item) => [...item.querySelectorAll('tr[data-set]')].map((tr) => ({ no: tr.dataset.set, kg: val(tr, 'load_kg'), reps: val(tr, 'reps'), done: isDone(tr) }));

export function mainHtml(rows, lastText, { readonly = false } = {}) {
  const st = coinState(rows);
  return `<button type="button" class="cx-kg" data-cx-edit aria-label="Sửa tạ, rep, RPE">${st.kg === '' || st.kg == null ? '<b class="cx-empty">Nhập tạ</b>' : `<b>${esc(kgTxt(st.kg))}</b><i>kg</i>`}${lastText ? `<span>${esc(lastText)}</span>` : ''}</button>
    <div class="cx-coins" data-n="${st.coins.length}">${st.coins.map((c) => `<div><button type="button" class="cx-coin${c.done ? ' is-done' : ''}" data-cx-coin="${c.no}" aria-pressed="${c.done}" aria-label="Hiệp ${c.no}, ${c.reps} rep"${readonly ? ' disabled' : ''}>${esc(c.reps)}</button>${c.kg ? `<small>${esc(kgTxt(c.kg))}</small>` : ''}</div>`).join('')}</div>`;
}

export function paintItem(item, flipNo = null) {
  const host = item?.querySelector('.cx-main');
  if (!host) return;
  host.innerHTML = mainHtml(rowsFromDom(item), host.dataset.last || '');
  if (flipNo != null) host.querySelector(`[data-cx-coin="${flipNo}"].is-done`)?.classList.add('is-flip');
}

/** Gắn chạm đồng xu / sửa số. onEdited(trs): các dòng đã xong vừa bị sửa số → màn tập lưu lại. */
export function bindChromeLog(root, { onDraft, onEdited }) {
  root.addEventListener('click', (e) => {
    const coin = e.target.closest('[data-cx-coin]');
    if (coin) {
      const item = coin.closest('[data-item]');
      item.querySelector(`tr[data-set="${coin.dataset.cxCoin}"] [data-done]`)?.click();
      paintItem(item, coin.dataset.cxCoin);
      return;
    }
    const kg = e.target.closest('[data-cx-edit]');
    if (kg) openEdit(kg.closest('[data-item]'), { onDraft, onEdited });
  });
}

function sheet(html) {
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

const FIELDS = [['load_kg', 'kg'], ['reps', 'rep'], ['rpe', 'RPE']];

/** Gõ một phím vào ô: lần gõ đầu thay số cũ, sau đó nối tiếp. */
export function typeKey(cur, key, fresh) {
  if (key === 'back') return fresh ? '' : cur.slice(0, -1);
  const base = fresh ? '' : cur;
  if (key === ',') return base.includes('.') ? base : `${base || '0'}.`;
  const next = base === '0' ? key : base + key;
  if (next.replace('.', '').length > 5 || /\.\d{3}/.test(next)) return cur;
  return next;
}

/** Sửa hiệp n: các hiệp sau chưa xong đang cùng số cũ sẽ đổi theo. */
export function cascade(rows, idx, key, value) {
  const old = rows[idx][key];
  rows[idx][key] = value;
  if (key === 'rpe') return rows;
  for (let i = idx + 1; i < rows.length; i++) {
    if (rows[i].done || rows[i][key] !== old) break;
    rows[i][key] = value;
  }
  return rows;
}

function openEdit(item, { onDraft, onEdited }) {
  const trs = [...item.querySelectorAll('tr[data-set]')];
  if (!trs.length) return;
  const rows = trs.map((tr) => ({ load_kg: val(tr, 'load_kg'), reps: val(tr, 'reps'), rpe: val(tr, 'rpe'), done: isDone(tr) }));
  let at = Math.max(0, rows.findIndex((r) => !r.done)), key = 'load_kg', fresh = true;
  if (rows.every((r) => r.done)) at = rows.length - 1;
  const name = item.querySelector('.item-title span')?.textContent || 'Bài tập';
  const last = item.querySelector('.cx-main')?.dataset.last || '';
  const show = (v) => (v === '' ? '–' : String(v).replace('.', ','));
  const { ov, close } = sheet(`<div class="sheet-handle" style="margin:0 auto 14px"></div>
    <div class="cx-sheet__h"><strong>${esc(name)}</strong><span class="small muted">${esc(last)}</span></div>
    <div class="cx-big" id="cxBig" aria-live="polite"></div><div class="cx-grid" id="cxGrid"></div>
    <div class="cx-keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'back'].map((k) => `<button type="button" data-key="${k}"${k === 'back' ? ' aria-label="Xóa"' : ''}>${k === 'back' ? '<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5h11v14H9l-6-7zM12 9.5l5 5M17 9.5l-5 5"/></svg>' : k}</button>`).join('')}</div>
    <button type="button" class="cx-cta" id="cxOk">Xong</button>`);
  const paint = () => {
    ov.querySelector('#cxBig').innerHTML = `<b>${esc(show(rows[at][key]))}</b>`;
    ov.querySelector('#cxGrid').innerHTML = `<span></span>${FIELDS.map(([, l]) => `<span>${l}</span>`).join('')}`
      + rows.map((r, i) => `<span>${i + 1}</span>${FIELDS.map(([k]) => `<button type="button" data-cell="${i}:${k}" class="${i === at && k === key ? 'on' : ''}">${esc(show(r[k]))}</button>`).join('')}`).join('');
  };
  paint();
  ov.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cell]');
    if (c) { const [i, k] = c.dataset.cell.split(':'); at = Number(i); key = k; fresh = true; paint(); return; }
    const b = e.target.closest('[data-key]');
    if (b) {
      if (key === 'reps' && b.dataset.key === ',') return;
      cascade(rows, at, key, typeKey(rows[at][key], b.dataset.key, fresh));
      fresh = false; paint();
    }
  });
  const okKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); close(); return; }
    const k = /^\d$/.test(e.key) ? e.key : (e.key === '.' || e.key === ',') ? ',' : e.key === 'Backspace' ? 'back' : null;
    if (k) { e.preventDefault(); ov.querySelector(`[data-key="${k}"]`)?.click(); }
  };
  addEventListener('keydown', okKey);
  ov.querySelector('#cxOk').onclick = close;
  ov.onclosed = () => {
    removeEventListener('keydown', okKey);
    const changedDone = [];
    trs.forEach((tr, i) => {
      let ch = false;
      for (const [k] of FIELDS) {
        const el = tr.querySelector(`[data-k="${k}"]`);
        if (!el) continue;
        let v = String(rows[i][k]).replace(/\.$/, '');
        if (k === 'rpe' && v !== '') v = String(Math.min(10, Math.max(1, Math.round(Number(v) * 2) / 2)));
        if (el.value === v) continue;
        if (el.tagName === 'SELECT' && v !== '' && ![...el.options].some((o) => o.value === v)) el.add(new Option(v, v));
        el.value = v; ch = true;
      }
      if (ch && rows[i].done) changedDone.push(tr);
    });
    paintItem(item); onDraft?.();
    if (changedDone.length) onEdited?.(changedDone);
  };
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
    ov.querySelector('#cxList').innerHTML = l.map((e) => { const t = rowText(e); return `<button type="button" class="cx-pick" data-pick-ex="${esc(e.id)}"><span class="cx-pick__n"><b>${esc(t.name)}</b><span>${esc(t.sub)}</span></span>${kgs.get(e.id) != null ? `<span class="cx-pick__kg">${esc(fmtKgVi(kgs.get(e.id)))} <small>kg</small></span>` : ''}</button>`; }).join('') || '<p class="muted" style="padding:20px 0;text-align:center">Không có bài nào khớp.</p>';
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
