// DINO-079 — Màn tập kính: một bài mở lớn, các bài khác thu gọn. Lăn tay cầm hoặc gõ để chỉnh tạ,
// chạm một bánh tạ 6–10 là xong hiệp và chấm RPE luôn.
// Bảng hiệp gốc vẫn nằm ẩn trong DOM và là nguồn dữ liệu duy nhất (nháp, mất mạng, kỷ lục, đồng hồ nghỉ dùng lại y nguyên).
import { esc, icon } from '../../ui.js';
import { fmtKgVi } from '../../lib/progression.js';
import { glassNum, glassClock, artImg, clink, tick } from '../../lib/glass.js';
import { haptic } from '../../lib/haptics.js';
import { sheet, typeKey, SWAP_ICON } from './logChrome.js';

export const LEFT = { 6: 'còn 4+', 7: 'còn 3', 8: 'còn 2', 9: 'còn 1', 10: 'hết sức' };
const SIZE = [52, 57, 62, 67, 72];
const NOTCH = 12; // px mỗi nấc
const show = (v) => (v === '' || v == null ? '' : fmtKgVi(Number(v)));
const val = (tr, k) => tr.querySelector(`[data-k="${k}"]`)?.value ?? '';
const isDone = (tr) => Boolean(tr.querySelector('[data-done]')?.classList.contains('btn--primary'));
const rowsOf = (item) => [...item.querySelectorAll('tr[data-set]')].map((tr) => ({ tr, no: Number(tr.dataset.set), kg: val(tr, 'load_kg'), reps: val(tr, 'reps'), rpe: val(tr, 'rpe'), done: isDone(tr) }));

/** Một nấc lăn: kg nhảy 0,5 (giữ được số lẻ 0,25), lần nhảy 1. */
export function nudge(value, delta, kind) {
  const v = Number(value) || 0;
  if (kind === 'reps') return Math.max(1, Math.round(v + delta));
  return Math.max(0, Math.round((v + delta) * 4) / 4);
}

/** Sửa hiệp idx: các hiệp sau chưa xong đang cùng số cũ sẽ đổi theo. Trả về các vị trí đã đổi. */
export function cascadeIdx(rows, idx, key, value) {
  const old = rows[idx][key], out = [idx];
  for (let i = idx + 1; i < rows.length; i++) {
    if (rows[i].done || String(rows[i][key]) !== String(old)) break;
    out.push(i);
  }
  return value === old ? [] : out;
}

/** Tập xong một hiệp thì tới bài nào: trong cặp/vòng thì xoay sang bài kế ít hiệp hơn, còn lại tập hết bài rồi mới qua bài sau. */
export function nextItem(list, curId) {
  const at = list.findIndex((x) => x.id === curId);
  const cur = list[at];
  if (!cur) return list.find((x) => x.left > 0)?.id ?? null;
  if (cur.group != null) {
    const g = list.filter((x) => x.group === cur.group), k = g.indexOf(cur);
    const turn = [...g.slice(k + 1), ...g.slice(0, k + 1)].filter((x) => x.left > 0);
    if (turn.length) return turn.reduce((a, b) => (b.done < a.done ? b : a)).id;
  } else if (cur.left > 0) return cur.id;
  return ([...list.slice(at + 1), ...list.slice(0, at)].find((x) => x.left > 0))?.id ?? null;
}

let ctl = null;
/** Đồng hồ nghỉ vừa tắt (hết giờ hoặc bấm Tập tiếp). */
export const glassRestGone = () => ctl?.restGone();
export const glassMountRest = (el, owned) => { if (ctl) ctl.mountRest(el, owned); else document.body.append(el); };
export const glassPr = (text) => { if (!ctl) return false; ctl.pr(text); return true; };
/** Chấm sẵn sàng xong thì đưa bài đang tập lên đầu màn hình. */
export const glassToStage = () => ctl?.toStage();
export const glassRefresh = (id) => ctl?.refresh(id);
export const restMarkup = (sec, title, sound) => `<div id="restbar" class="gx-rest" role="timer" aria-label="${esc(title)}">
  <div class="gx-dial" id="rring"><div class="t" id="rleft">${glassClock(sec)}</div><p id="rnote">${esc(title)}</p></div>
  <button type="button" class="gx-snd" id="rsound" aria-label="Bật hoặc tắt âm thanh">${icon(sound ? 'bell' : 'bellOff', 20)}</button>
  <div class="gx-pills"><button type="button" class="gx-pill" id="rplus">+15 giây</button><button type="button" class="gx-pill" id="rskip">Tập tiếp</button></div></div>`;

/** Khung một bài trong DOM: mặt kính + bảng gốc ẩn. */
export const glassShell = (id, table) => `<div data-item="${id}" class="gx-item"><div class="gx-face"></div>${table}</div>`;

/**
 * root: #log · meta(id) → { name, exId, art, bw, last, target, note, prefNote, swapped, video, suggest, hist, cue, word, total, group, step }
 * onDraft(tr) lưu nháp · onEdited(trs) lưu lại hiệp đã xong vừa sửa · onAllDone() hết bài
 */
export function bindGlassLog(root, { meta, readonly = false, onDraft, onEdited, onAllDone }) {
  const st = { cur: null, sel: 'kg', view: 'set', fix: null, dirty: false, off: 0, pr: '', restId: null, fresh: null };
  const box = (id) => root.querySelector(`[data-item="${CSS.escape(String(id))}"]`);
  const all = () => [...root.querySelectorAll('.gx-item')];
  const list = () => all().map((el) => {
    const rows = rowsOf(el), m = meta(el.dataset.item);
    return { id: el.dataset.item, group: m.group, done: rows.filter((r) => r.done).length, left: rows.filter((r) => !r.done).length };
  });
  const active = (rows) => (st.fix != null ? rows.find((r) => r.no === st.fix) : rows.find((r) => !r.done)) || null;

  const setsHtml = (rows, m, live) => `<ul class="gx-sets">${rows.map((r) => {
    const txt = r.kg !== '' && Number(r.kg) > 0 ? `${show(r.kg)} × ${r.reps || '–'}` : `${r.reps || '–'} lần`;
    if (r.done) return `<li><button type="button" class="gx-disc is-on${st.fresh === r.no ? ' is-new' : ''}" data-gx-fix="${r.no}"${readonly ? ' disabled' : ''} aria-label="${m.word} ${r.no}: ${txt}${r.rpe !== '' ? `, RPE ${show(r.rpe)}` : ', chưa chấm RPE'}${readonly ? '' : ', chạm để sửa'}">${r.rpe !== '' ? glassNum(show(r.rpe)) : ''}</button>${txt}</li>`;
    return `<li><i class="gx-disc${live && r.no === live.no ? ' is-live' : ''}"></i>${live && r.kg !== live.kg && r.kg !== '' ? txt : `${m.word} ${r.no}`}</li>`;
  }).join('')}</ul>`;

  const heroHtml = (m) => `<div class="gx-hero">${artImg(m.art, 'gx-hero__img')}
      <a class="item-title gx-hero__n" data-len="${m.name.length > 26 ? 'xl' : m.name.length > 16 ? 'l' : 's'}" href="#/exercise/${m.exId}" data-tour="log-ex-info"><span>${esc(m.name)}</span></a>
      ${m.swapped ? `<p>Thay cho ${esc(m.swapped)}</p>` : ''}
      ${m.last || !readonly ? `<p class="gx-last">${m.last ? m.last.map(esc).join('<br>') : 'Lần đầu tập'}</p>` : ''}
      ${m.target ? `<p>Coach giao ${esc(m.target)}</p>` : ''}</div>
    ${m.note ? `<p class="gx-note">${esc(m.note)}</p>` : ''}${m.prefNote ? `<p class="gx-note gx-mute">${esc(m.prefNote)}</p>` : ''}`;

  const footHtml = (id, m) => `<div class="gx-foot">
      <button type="button" data-swap="${id}" data-tour="log-swap">${SWAP_ICON}Đổi bài</button>
      ${m.hist.length || m.cue ? '<button type="button" data-gx-view="info">Lần trước</button>' : ''}${m.video || ''}</div>`;

  function loadHtml(r, m) {
    const hasKg = !m.bw || r.kg !== '';
    const kgS = show(r.kg);
    const kg = hasKg
      ? `<button type="button" class="kg" data-gx-sel="kg" data-w="${kgS.length > 4 ? 'xl' : kgS.length > 3 ? 'l' : ''}" aria-pressed="${st.sel === 'kg'}">${kgS === '' ? '<b>Nhập tạ</b>' : `${glassNum(kgS)}<span>kg</span>`}</button>`
      : '<button type="button" class="add" data-gx-addkg>Thêm tạ</button>';
    const reps = `<button type="button" class="rp" data-gx-sel="reps" aria-pressed="${st.sel === 'reps'}">${r.reps === '' ? '<b>Số lần</b>' : `${glassNum(r.reps)}<span>${m.total ? 'lần tổng' : 'lần'}</span>`}</button>`;
    return `<div class="gx-load${hasKg ? '' : ' is-bw'}" data-tour="log-prog">${hasKg ? kg + reps : reps + kg}</div>`;
  }

  function stageHtml(id, el) {
    const m = meta(id), rows = rowsOf(el), r = active(rows);
    if (readonly) return `${heroHtml(m)}${setsHtml(rows, m, null)}`;
    if (st.view === 'info') {
      return `${heroHtml(m)}${m.hist.length ? `<h3>Những lần trước</h3><ul class="gx-hist">${m.hist.map((h) => `<li><span>${esc(h.day)}</span><b>${h.kg != null ? `${glassNum(show(h.kg))}<span>kg × ${h.reps ?? '–'}</span>` : `${glassNum(h.reps ?? 0)}<span>lần</span>`}</b><i class="gx-disc${h.rpe != null ? ' is-on' : ''}">${h.rpe != null ? glassNum(show(h.rpe)) : ''}</i></li>`).join('')}</ul>` : ''}
        ${m.cue ? `<h3>Nhớ</h3><p class="gx-note">${esc(m.cue)}</p>` : ''}<div class="gx-foot"><button type="button" data-gx-view="set">Quay lại</button>${m.video || ''}</div>`;
    }
    const resting = document.getElementById('restbar') && st.restId === id && st.fix == null;
    if (resting) {
      return `${heroHtml(m)}${st.pr ? `<div class="gx-pr"><img src="/coach/img/chrome/medal.webp" alt=""><div><b>Kỷ lục mới</b><span>${esc(st.pr)}</span></div></div>` : ''}<div class="gx-slot"></div><h3>Đã tập</h3>${setsHtml(rows, m, null)}${footHtml(id, m)}`;
    }
    if (!r) return `${heroHtml(m)}<h3>Xong bài này</h3>${setsHtml(rows, m, null)}${footHtml(id, m)}`;
    if (m.bw && r.kg === '' && st.sel === 'kg') st.sel = 'reps';
    const cap = st.sel === 'kg' ? m.step : 1;
    const sug = st.fix == null && m.suggest != null && Number(r.kg || 0) < m.suggest ? `<button type="button" class="gx-try" data-gx-try="${m.suggest}">Thử ${show(m.suggest)} kg</button>` : '<span></span>';
    return `${heroHtml(m)}${loadHtml(r, m)}
      <div class="gx-wheel"><button type="button"${show(cap).length > 1 ? ' class="is-long"' : ''} data-gx-step="-1" aria-label="Giảm ${show(cap)}">−${show(cap)}</button>
        <div role="slider" tabindex="0" data-gx-wheel aria-label="Lăn để chỉnh" aria-valuenow="${Number(st.sel === 'kg' ? r.kg : r.reps) || 0}" style="background-position-x:${st.off}px"></div>
        <button type="button"${show(cap).length > 1 ? ' class="is-long"' : ''} data-gx-step="1" aria-label="Tăng ${show(cap)}">+${show(cap)}</button></div>
      <div class="gx-hint"><span>${st.sel === 'kg' ? 'Lăn từng 0,5 kg, chạm số để gõ' : 'Lăn từng 1 lần, chạm số để gõ'}</span>${sug}</div>
      <h3 data-tour="log-hint">${st.fix != null ? `Sửa ${m.word.toLowerCase()} ${r.no}, nặng cỡ nào?` : `Xong ${m.total ? 'cả khối' : `${m.word.toLowerCase()} ${r.no}`}, nặng cỡ nào?`}</h3>
      <div class="gx-rpe" role="group" aria-label="Độ nặng RPE" data-tour="log-set-rpe">${[6, 7, 8, 9, 10].map((v, i) => `<button type="button" data-gx-rpe="${v}" aria-label="RPE ${v}, ${LEFT[v]}"${st.fix != null && Math.round(Number(r.rpe)) === v ? ' aria-pressed="true"' : ''}><i class="gx-disc" style="width:${SIZE[i]}px;height:${SIZE[i]}px">${glassNum(v)}</i><span>${LEFT[v]}</span></button>`).join('')}</div>
      ${st.fix != null ? `<div class="gx-foot"><button type="button" data-gx-undo>Bỏ hiệp này</button><button type="button" data-gx-cancel>Thôi</button></div>` : ''}
      ${m.total ? '' : `<h3>Các ${m.word.toLowerCase()}</h3>${setsHtml(rows, m, r)}`}${st.fix != null ? '' : footHtml(id, m)}`;
  }

  function rowHtml(id, el) {
    const m = meta(id), rows = rowsOf(el), d = rows.filter((r) => r.done).length, r = active(rows) || rows[rows.length - 1];
    const sub = d === rows.length ? 'Đã xong' : d ? `Còn ${rows.length - d} ${m.word.toLowerCase()}` : m.total ? 'Một lượt' : `${rows.length} ${m.word.toLowerCase()}, ${r?.reps || '–'} lần`;
    return `<button type="button" class="gx-row${d === rows.length ? ' is-done' : ''}" data-gx-go="${id}"><span class="th">${artImg(m.art)}</span><span class="x"><b>${esc(m.name)}</b>${sub}</span>${r?.kg ? glassNum(show(r.kg), `${show(r.kg)} kg`) : ''}</button>`;
  }

  function paint(id) {
    const el = box(id), face = el?.querySelector('.gx-face');
    if (!face) return;
    const bar = document.getElementById('restbar');
    if (bar && face.contains(bar)) bar.remove(); // giữ nút sống, gắn lại bên dưới
    const on = readonly || id === st.cur;
    el.classList.toggle('is-open', on);
    face.innerHTML = on ? stageHtml(id, el) : rowHtml(id, el);
    if (bar) seat(bar);
  }
  function seat(bar) {
    const slot = root.querySelector('.gx-slot');
    bar.classList.toggle('is-mini', !slot);
    (slot || document.body).append(bar);
    const note = bar.querySelector('#rnote');
    if (slot && note) {
      const n = nextItem(list(), st.cur), m = n != null ? meta(n) : null;
      const r = n != null ? rowsOf(box(n)).find((x) => !x.done) : null;
      note.textContent = !m ? 'Xong bài cuối' : n === st.cur ? `Nghỉ, tới ${m.word.toLowerCase()} ${r.no}` : `Tới ${m.name}`;
    }
  }
  /** Rời chế độ sửa: hiệp đã xong mà đổi số thì lưu lại. */
  function leaveFix() {
    if (st.fix == null) return;
    const tr = box(st.cur)?.querySelector(`tr[data-set="${st.fix}"]`), dirty = st.dirty;
    st.fix = null; st.dirty = false;
    if (dirty && tr && isDone(tr)) onEdited?.([tr]);
  }
  const top = (el) => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    try { window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 14), behavior: calm ? 'auto' : 'smooth' }); } catch { /* */ }
  };
  function open(id, { scroll = true } = {}) {
    leaveFix();
    const old = st.cur;
    st.cur = id; st.view = 'set'; st.sel = 'kg';
    if (old != null && old !== id) paint(old);
    paint(id);
    if (scroll && box(id)) top(box(id));
  }
  function advance() {
    // Khối chạy hoặc đếm giây nằm chen giữa thì cuộn tới đó trước
    const els = [...root.querySelectorAll('[data-item]')], at = els.findIndex((x) => x.dataset.item === st.cur);
    const id = nextItem(list(), st.cur);
    if (id === st.cur) { paint(id); return; }
    const plain = els.slice(at + 1).find((x) => [...x.querySelectorAll('[data-done]')].some((b) => !b.classList.contains('btn--primary')));
    if (plain && !plain.classList.contains('gx-item') && meta(st.cur)?.group == null) { paint(st.cur); top(plain); return; }
    if (id == null) { paint(st.cur); onAllDone?.(); return; }
    open(id);
  }

  function write(id, key, value) {
    const el = box(id), rows = rowsOf(el), r = active(rows);
    if (!r) return null;
    const k = key === 'kg' ? 'load_kg' : 'reps', at = rows.indexOf(r);
    for (const i of st.fix != null ? [at] : cascadeIdx(rows, at, key, String(value))) {
      const inp = rows[i].tr.querySelector(`[data-k="${k}"]`);
      if (inp) inp.value = String(value);
    }
    if (st.fix != null) st.dirty = true;
    return r.tr;
  }
  let draftT = 0;
  const draftSoon = (tr) => { clearTimeout(draftT); draftT = setTimeout(() => { if (root.isConnected) onDraft?.(tr); }, 250); };
  function step(n, size) {
    const r = active(rowsOf(box(st.cur)));
    if (!r) return;
    const v = nudge(st.sel === 'kg' ? r.kg : r.reps, n * size, st.sel);
    const tr = write(st.cur, st.sel, v);
    tick(); haptic('light');
    const load = box(st.cur).querySelector('.gx-load'), b = load?.querySelector(`[data-gx-sel="${st.sel}"]`), s = show(v);
    if (b?.querySelector('.gx-n')) { b.querySelector('.gx-n').outerHTML = glassNum(s); if (st.sel === 'kg') b.dataset.w = s.length > 4 ? 'xl' : s.length > 3 ? 'l' : ''; } else paint(st.cur);
    box(st.cur).querySelector('[data-gx-wheel]')?.setAttribute('aria-valuenow', String(v));
    draftSoon(tr);
  }
  const roll = (dx) => { st.off += dx; const w = box(st.cur)?.querySelector('[data-gx-wheel]'); if (w) w.style.backgroundPositionX = `${st.off}px`; };

  function pad() {
    const id = st.cur, key = st.sel, r = active(rowsOf(box(id)));
    if (!r) return;
    let buf = '', ok = false;
    const { ov, close } = sheet(`<div class="gx-v" aria-live="polite"></div>
      <div class="gx-keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'back'].map((k) => `<button type="button" class="gx-disc" data-key="${k}"${k === ',' && key === 'reps' ? ' disabled style="visibility:hidden"' : ''} aria-label="${k === 'back' ? 'Xóa' : k === ',' ? 'Phẩy' : k}">${k === 'back' ? 'Xóa' : glassNum(k)}</button>`).join('')}</div>
      <button type="button" class="gx-pill" data-ok>Dùng số này</button>`);
    ov.classList.add('gx-pad'); ov.setAttribute('aria-label', key === 'kg' ? 'Gõ số kg' : 'Gõ số lần');
    const draw = () => { ov.querySelector('.gx-v').innerHTML = `${glassNum(buf === '' ? show(key === 'kg' ? r.kg : r.reps) || '0' : buf)}<span>${key === 'kg' ? 'kg' : 'lần'}</span>`; ov.querySelector('.gx-v').classList.toggle('is-old', buf === ''); };
    const press = (k) => { if (key === 'reps' && (k === ',' || (k !== 'back' && buf.length >= 3))) return; buf = typeKey(buf, k, false); tick(); draw(); };
    draw();
    ov.addEventListener('click', (e) => {
      const k = e.target.closest('[data-key]');
      if (k) press(k.dataset.key);
      else if (e.target.closest('[data-ok]')) { ok = true; close(); }
    });
    const onKey = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); ok = true; close(); return; }
      const k = /^\d$/.test(e.key) ? e.key : e.key === '.' || e.key === ',' ? ',' : e.key === 'Backspace' ? 'back' : null;
      if (k) { e.preventDefault(); press(k); }
    };
    addEventListener('keydown', onKey);
    ov.onclosed = () => {
      removeEventListener('keydown', onKey);
      const v = Number(buf);
      if (!ok || buf === '' || !Number.isFinite(v) || (key === 'reps' && v < 1)) return;
      const tr = write(id, key, v);
      clink(); paint(id); if (tr) onDraft?.(tr);
    };
  }

  function finishSet(btn) {
    const el = box(st.cur), r = active(rowsOf(el));
    if (!r || btn.dataset.busy) return;
    btn.dataset.busy = '1'; btn.classList.add('is-hit');
    const s = r.tr.querySelector('[data-k="rpe"]'), v = btn.dataset.gxRpe;
    if (s && ![...s.options].some((o) => o.value === v)) s.add(new Option(v, v));
    if (s) s.value = v;
    if (st.fix != null) {
      clink(); haptic('light'); st.dirty = true;
      setTimeout(() => { leaveFix(); onDraft?.(r.tr); paint(st.cur); }, 170);
      return;
    }
    st.pr = ''; st.fresh = r.no; setTimeout(() => { st.fresh = null; }, 700);
    r.tr.querySelector('[data-done]').click(); // lưu, kỷ lục, đồng hồ nghỉ: dùng nguyên phần cũ
    setTimeout(() => {
      if (!root.isConnected) return;
      const bar = document.getElementById('restbar');
      const any = [...root.querySelectorAll('[data-done]')].some((b) => !b.classList.contains('btn--primary'));
      if (bar && !any) { bar.querySelector('#rskip')?.click(); return; } // hiệp cuối của buổi: không bắt ngồi chờ
      if (bar) { paint(st.cur); top(box(st.cur)); } else advance();
    }, 190);
  }

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || !b.closest('.gx-item')) return;
    const d = b.dataset;
    if (d.gxRpe) finishSet(b);
    else if (d.gxGo) open(d.gxGo);
    else if (d.gxStep) { step(Number(d.gxStep), st.sel === 'kg' ? meta(st.cur).step : 1); roll(Number(d.gxStep) * 14); }
    else if (d.gxSel) { if (st.sel === d.gxSel || !b.querySelector('.gx-n')) { st.sel = d.gxSel; pad(); } else { st.sel = d.gxSel; paint(st.cur); } }
    else if ('gxAddkg' in d) { st.sel = 'kg'; write(st.cur, 'kg', 0); paint(st.cur); pad(); }
    else if (d.gxTry) { const tr = write(st.cur, 'kg', Number(d.gxTry)); clink(); paint(st.cur); if (tr) onDraft?.(tr); }
    else if (d.gxFix) { const id = b.closest('.gx-item').dataset.item; if (id !== st.cur) open(id, { scroll: false }); leaveFix(); st.fix = Number(d.gxFix); st.view = 'set'; st.sel = 'kg'; paint(st.cur); top(box(st.cur)); }
    else if ('gxCancel' in d) { leaveFix(); paint(st.cur); }
    else if ('gxUndo' in d) { const tr = box(st.cur).querySelector(`tr[data-set="${st.fix}"]`); st.fix = null; st.dirty = false; const s = tr.querySelector('[data-k="rpe"]'); if (s) s.value = ''; tr.querySelector('[data-done]').click(); paint(st.cur); }
    else if (d.gxView) { leaveFix(); st.view = d.gxView; paint(st.cur); }
  });

  let px = null, acc = 0;
  root.addEventListener('pointerdown', (e) => { const w = e.target.closest('[data-gx-wheel]'); if (!w) return; px = e.clientX; acc = 0; try { w.setPointerCapture(e.pointerId); } catch { /* */ } });
  root.addEventListener('pointermove', (e) => {
    if (px === null) return;
    const dx = e.clientX - px; px = e.clientX; acc += dx; roll(dx);
    while (Math.abs(acc) >= NOTCH) { const s = Math.sign(acc); step(s, st.sel === 'kg' ? 0.5 : 1); acc -= s * NOTCH; }
  });
  for (const n of ['pointerup', 'pointercancel']) root.addEventListener(n, () => { px = null; });
  root.addEventListener('keydown', (e) => { if (e.target.matches?.('[data-gx-wheel]') && /^Arrow(Left|Right|Up|Down)$/.test(e.key)) { e.preventDefault(); step(/Right|Up/.test(e.key) ? 1 : -1, st.sel === 'kg' ? 0.5 : 1); } });

  ctl = {
    restGone() { if (!root.isConnected) return; const mine = st.restId === st.cur; st.restId = null; st.pr = ''; if (mine && st.fix == null && st.view === 'set') advance(); else if (mine) paint(st.cur); },
    mountRest(el, owned) { st.restId = owned && !readonly ? st.cur : null; if (st.restId != null && st.fresh == null) paint(st.cur); seat(el); },
    pr(t) { st.pr = t; },
    toStage() { const el = box(st.cur); if (el) top(el); },
    refresh(id) { st.view = 'set'; paint(id); },
  };
  const l = list();
  st.cur = readonly ? null : (l.find((x) => x.done && x.left) || l.find((x) => x.left) || l[0])?.id ?? null;
  for (const x of l) paint(x.id);
  return ctl;
}
