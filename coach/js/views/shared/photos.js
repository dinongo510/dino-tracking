// DINO-007 + DINO-060 — Ảnh tiến trình 3 góc + trình xem toàn màn hình & so sánh (phía coach)
import { $, esc, toast, busy, fmtDate, confirmDelete, icon } from '../../ui.js';
import { sb, viError } from '../../supabaseClient.js';
import { uploadClientImage, signedUrls, removeImages } from '../../lib/files.js';
import { openPhotoGuideSheet, hasSeenPhotoGuide } from '../../lib/photoGuide.js';
import { openPhotoCameraOverlay } from '../../lib/photoCamera.js';
import { computeAlignedCropStyles } from '../../lib/poseCheck.js';

const ANGLES = [['front', 'Trước'], ['side', 'Nghiêng'], ['back', 'Sau']];
const ANGLE_SLUG = { front: 'truoc', side: 'nghieng', back: 'sau' };
const today = () => new Date().toISOString().slice(0, 10);

export const PHOTO_CMP_MODE_KEY = 'dcoach_photo_cmp_mode';

/** Đọc chế độ so sánh ảnh đã lưu ('side' mặc định | 'slider'). */
export function readPhotoCmpMode(storage = globalThis.localStorage) {
  try {
    return storage?.getItem?.(PHOTO_CMP_MODE_KEY) === 'slider' ? 'slider' : 'side';
  } catch {
    return 'side';
  }
}

/** Lưu chế độ so sánh ảnh vào localStorage. */
export function writePhotoCmpMode(mode, storage = globalThis.localStorage) {
  const val = mode === 'slider' ? 'slider' : 'side';
  try { storage?.setItem?.(PHOTO_CMP_MODE_KEY, val); } catch { /* */ }
  return val;
}

/** Tính % vị trí đường chia (0..100) từ tọa độ pointer clientX và khung hình chữ nhật. */
export function calcSliderPercentFromClientX(clientX, rect) {
  const w = Number(rect?.width);
  const x = Number(clientX);
  const left = Number(rect?.left) || 0;
  if (!(w > 0) || !Number.isFinite(x)) return 50;
  const pct = ((x - left) / w) * 100;
  return Math.round(Math.max(0, Math.min(100, pct)) * 10) / 10;
}

/** Tên file tải ảnh gốc không dấu: <ten-khach>_<goc>_<yyyy-mm-dd>.jpg */
export function photoDownloadName(clientName = 'khach', angle = 'front', takenOn = '') {
  const slug = String(clientName || 'khach')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'khach';
  const a = ANGLE_SLUG[angle] || String(angle || 'anh').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'anh';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(takenOn || '')) ? takenOn : today();
  return `${slug}_${a}_${d}.jpg`;
}

function groupByDate(rows) {
  const g = {};
  for (const r of rows) { const d = (g[r.taken_on] ||= {}); if (!d[r.angle]) d[r.angle] = r; } // giữ ảnh mới nhất mỗi góc
  return Object.entries(g).sort((a, b) => (a[0] < b[0] ? 1 : -1)); // mới nhất trước
}

const img = (url, alt, idx = -1, extraStyle = '') => url
  ? `<div style="width:100%;aspect-ratio:3/4;border-radius:10px;overflow:hidden;background:var(--surface-2)"><img src="${esc(url)}" alt="${esc(alt)}"${idx >= 0 ? ` data-photo-open="${idx}"` : ' loading="lazy"'} style="width:100%;height:100%;object-fit:cover;display:block;${idx >= 0 ? 'cursor:zoom-in;' : ''}${extraStyle}"></div>`
  : `<div class="small muted" style="aspect-ratio:3/4;display:flex;align-items:center;justify-content:center;border:1px dashed var(--line);border-radius:10px">Chưa có</div>`;

function openPhotoViewer({ items, startIndex = 0, clientName = 'khach', urlMap = {} }) {
  if (!items.length || typeof document === 'undefined') return;
  document.getElementById('photoViewerOverlay')?.remove();
  let cur = Math.max(0, Math.min(items.length - 1, startIndex));
  let scale = 1;
  let tx = 0;
  let ty = 0;

  const ov = document.createElement('div');
  ov.id = 'photoViewerOverlay';
  ov.className = 'photo-viewer-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Xem ảnh tiến trình');
  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const renderFrame = () => {
    const it = items[cur];
    const url = urlMap[it.storage_path] || it.url || '';
    const angleLabel = ANGLES.find(([k]) => k === it.angle)?.[1] || it.angle || '';
    ov.innerHTML = `
      <div class="pv-top">
        <div class="pv-meta">
          <strong>${esc(angleLabel)}</strong>
          <span class="small muted">${esc(fmtDate(it.taken_on))} · ${cur + 1}/${items.length}</span>
        </div>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn--ghost small" id="pvDownload">${icon('download', 14)} Tải ảnh gốc</button>
          <button type="button" class="btn btn--ghost small" id="pvClose" aria-label="Đóng">${icon('close', 18)}</button>
        </div>
      </div>
      <div class="pv-stage" id="pvStage">
        <img id="pvImg" src="${esc(url)}" alt="${esc(`${angleLabel} ${it.taken_on}`)}" draggable="false">
      </div>
      <div class="pv-bot">
        <button type="button" class="btn btn--ghost small" id="pvPrev" aria-label="Ảnh trước" ${cur === 0 ? 'disabled' : ''}>‹</button>
        <button type="button" class="btn btn--ghost small" id="pvZoomOut" aria-label="Thu nhỏ">−</button>
        <button type="button" class="btn btn--ghost small" id="pvZoomReset">100%</button>
        <button type="button" class="btn btn--ghost small" id="pvZoomIn" aria-label="Phóng to">+</button>
        <button type="button" class="btn btn--ghost small" id="pvNext" aria-label="Ảnh sau" ${cur === items.length - 1 ? 'disabled' : ''}>›</button>
      </div>
    `;
    const imgEl = ov.querySelector('#pvImg');
    const resetEl = ov.querySelector('#pvZoomReset');
    const applyTransform = () => {
      if (scale <= 1) { scale = 1; tx = 0; ty = 0; }
      imgEl.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
      resetEl.textContent = `${Math.round(scale * 100)}%`;
    };
    const setZoom = (next) => { scale = Math.max(1, Math.min(4, Math.round(next * 100) / 100)); applyTransform(); };

    ov.querySelector('#pvClose').onclick = cleanup;
    ov.querySelector('#pvPrev').onclick = () => { if (cur > 0) { cur -= 1; scale = 1; tx = 0; ty = 0; renderFrame(); } };
    ov.querySelector('#pvNext').onclick = () => { if (cur < items.length - 1) { cur += 1; scale = 1; tx = 0; ty = 0; renderFrame(); } };
    ov.querySelector('#pvZoomIn').onclick = () => setZoom(scale + 0.5);
    ov.querySelector('#pvZoomOut').onclick = () => setZoom(scale - 0.5);
    resetEl.onclick = () => { scale = 1; tx = 0; ty = 0; applyTransform(); };

    ov.querySelector('#pvDownload').onclick = async () => {
      const filename = photoDownloadName(clientName, it.angle, it.taken_on);
      try {
        const freshMap = await signedUrls([it.storage_path], 3600).catch(() => ({}));
        const dlUrl = freshMap[it.storage_path] || url;
        let href = dlUrl;
        let revoke = null;
        try {
          const resp = await fetch(dlUrl);
          if (resp.ok) {
            const blob = await resp.blob();
            href = URL.createObjectURL(blob);
            revoke = href;
          }
        } catch { /* fallback direct signedUrl */ }
        const a = document.createElement('a');
        a.href = href;
        a.download = filename;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (revoke) setTimeout(() => URL.revokeObjectURL(revoke), 1500);
        toast(`Đang tải ${filename}`);
      } catch (err) {
        toast(viError(err), 'error');
      }
    };

    const stage = ov.querySelector('#pvStage');
    stage.addEventListener('wheel', (e) => {
      e.preventDefault();
      setZoom(scale + (e.deltaY < 0 ? 0.25 : -0.25));
    }, { passive: false });

    let dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
    stage.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      if (scale <= 1) return;
      dragging = true; sx = e.clientX; sy = e.clientY; stx = tx; sty = ty;
    });
    stage.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      tx = stx + (e.clientX - sx);
      ty = sty + (e.clientY - sy);
      applyTransform();
    });
    stage.addEventListener('pointerup', () => { dragging = false; });

    let lastTap = 0, pinchStartDist = 0, pinchStartScale = 1, swipeX0 = null;
    stage.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) {
        const [t1, t2] = e.touches;
        pinchStartDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        pinchStartScale = scale;
      } else if (e.touches.length === 1) {
        const now = Date.now();
        if (now - lastTap < 280) {
          e.preventDefault();
          if (scale > 1.05) { scale = 1; tx = 0; ty = 0; applyTransform(); }
          else setZoom(2.2);
          lastTap = 0;
          return;
        }
        lastTap = now;
        swipeX0 = e.touches[0].clientX;
        sx = e.touches[0].clientX; sy = e.touches[0].clientY; stx = tx; sty = ty;
      }
    }, { passive: false });
    stage.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault();
        const [t1, t2] = e.touches;
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        setZoom(pinchStartScale * (dist / pinchStartDist));
      } else if (e.touches.length === 1 && scale > 1.05) {
        e.preventDefault();
        tx = stx + (e.touches[0].clientX - sx);
        ty = sty + (e.touches[0].clientY - sy);
        applyTransform();
      }
    }, { passive: false });
    stage.addEventListener('touchend', (e) => {
      if (scale <= 1.05 && swipeX0 != null && e.changedTouches?.length) {
        const dx = e.changedTouches[0].clientX - swipeX0;
        if (dx < -48 && cur < items.length - 1) { cur += 1; scale = 1; tx = 0; ty = 0; renderFrame(); }
        else if (dx > 48 && cur > 0) { cur -= 1; scale = 1; tx = 0; ty = 0; renderFrame(); }
      }
      swipeX0 = null;
      pinchStartDist = 0;
    });
    applyTransform();
  };

  const onKey = (e) => {
    if (e.key === 'Escape') cleanup();
    else if (e.key === 'ArrowLeft' && cur > 0) { cur -= 1; scale = 1; tx = 0; ty = 0; renderFrame(); }
    else if (e.key === 'ArrowRight' && cur < items.length - 1) { cur += 1; scale = 1; tx = 0; ty = 0; renderFrame(); }
  };
  function cleanup() {
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOv;
    ov.remove();
  }
  document.addEventListener('keydown', onKey);
  document.body.appendChild(ov);
  renderFrame();
}

/** Vẽ phần ảnh tiến trình vào `el`. myId: người đang xem (để biết ai được xóa). opts.isCoach bật trình xem & so sánh coach. */
export async function renderPhotos(el, clientId, myId, opts = {}) {
  const isCoach = Boolean(opts?.isCoach);
  const clientName = opts?.clientName || 'khach';
  const db = await sb();
  const { data: rows, error } = await db.from('progress_photos').select('*').eq('client_id', clientId)
    .order('taken_on', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw error;
  const groups = groupByDate(rows);
  const urls = await signedUrls(rows.map((r) => r.storage_path)).catch(() => ({}));
  const dates = groups.map(([d]) => d);
  const [d1, d2] = [dates[dates.length - 1], dates[0]]; // mặc định: đầu tiên ↔ mới nhất

  // Danh sách tuần tự để mở trình xem ảnh theo thứ tự ngày & góc (chỉ dùng phía coach)
  const viewerItems = [];
  const idxById = new Map();
  for (const [, byAngle] of groups) {
    for (const [k] of ANGLES) {
      const r = byAngle[k];
      if (r && urls[r.storage_path]) {
        idxById.set(r.id, viewerItems.length);
        viewerItems.push(r);
      }
    }
  }

  // Ảnh mới nhất theo từng góc để phủ bóng mờ & căn vạch vai/hông khi chụp
  const latestByAngle = {};
  for (const r of rows) {
    if (!latestByAngle[r.angle] && urls[r.storage_path]) {
      latestByAngle[r.angle] = { url: urls[r.storage_path], landmarks: r.pose_landmarks || null, taken_on: r.taken_on };
    }
  }

  const initialCmpMode = readPhotoCmpMode();
  el.innerHTML = `
    <div class="row row--between" style="flex-wrap:wrap;gap:8px">
      <div class="row" style="gap:6px;align-items:center">
        <h2 style="margin:0">Ảnh tiến trình</h2>
        <button type="button" class="btn btn--ghost small cam-help-btn" id="btnPhotoGuide" aria-label="Hướng dẫn chụp ảnh chuẩn">?</button>
      </div>
      <div class="row" style="gap:6px">
        ${!isCoach ? `<button type="button" class="btn btn--primary small" id="btnPhotoCam">${icon('camera', 14)} Chụp bằng camera</button>` : ''}
        <button type="button" class="btn small" id="addP">+ Chụp / tải ảnh</button>
      </div>
    </div>
    ${!groups.length ? '<div class="card"><p class="muted small">Chưa có ảnh. Mỗi giai đoạn chụp 3 góc: trước, nghiêng, sau.</p></div>' : `
    ${dates.length >= 2 ? `<div class="card"><div class="row row--between" style="gap:8px"><strong>So sánh</strong><button type="button" class="btn btn--ghost small" id="btnCmpAlign" hidden style="min-height:30px;font-size:12px">Đã căn</button></div>
      <div class="seg photo-cmp-seg" id="cmpModeSeg" role="tablist" aria-label="Chế độ so sánh ảnh">
        <button type="button" class="seg-btn${initialCmpMode === 'side' ? ' active' : ''}" role="tab" aria-selected="${initialCmpMode === 'side'}" data-cmp-mode="side">Cạnh nhau</button>
        <button type="button" class="seg-btn${initialCmpMode === 'slider' ? ' active' : ''}" role="tab" aria-selected="${initialCmpMode === 'slider'}" data-cmp-mode="slider">Kéo so sánh</button>
      </div>
      <div class="row" style="margin:8px 0">
        <select id="cmpA" style="flex:1">${dates.map((d) => `<option value="${d}"${d === d1 ? ' selected' : ''}>${fmtDate(d)}</option>`).join('')}</select>
        <span class="muted">↔</span>
        <select id="cmpB" style="flex:1">${dates.map((d) => `<option value="${d}"${d === d2 ? ' selected' : ''}>${fmtDate(d)}</option>`).join('')}</select>
      </div><div id="cmp"></div></div>` : ''}
    ${groups.map(([d, byAngle]) => `<div class="card"><div class="row row--between"><strong>${fmtDate(d)}</strong></div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px">
      ${ANGLES.map(([k, l]) => { const r = byAngle[k]; const idx = isCoach && r && idxById.has(r.id) ? idxById.get(r.id) : -1;
        return `<div><div class="small muted" style="margin-bottom:4px">${l}</div>${img(r && urls[r.storage_path], l, idx)}
        ${r && r.entered_by === myId ? `<button class="btn btn--ghost small btn--danger-ghost" style="min-height:32px;width:100%;margin-top:4px" data-del="${r.id}">Xóa</button>` : ''}</div>`; }).join('')}
      </div></div>`).join('')}`}

    <dialog id="dp"><form method="dialog">
      <h2>Ảnh tiến trình</h2>
      <p class="small muted">Đứng thẳng, cùng nền, cùng ánh sáng, cùng giờ trong ngày (nên buổi sáng). Mặc đồ bó hoặc đồ tập.</p>
      <label class="field"><span>Ngày chụp</span><input class="input" type="date" name="taken_on" required></label>
      ${ANGLES.map(([k, l]) => `<label class="field"><span>${l}</span><input type="file" accept="image/*" name="${k}" data-angle="${k}" class="input" style="padding:8px"></label><div id="pv_${k}" class="small muted" style="margin:-8px 0 12px"></div>`).join('')}
      <div class="row"><button type="button" class="btn btn--ghost" data-close>Hủy</button><button class="btn btn--primary" style="flex:1">Tải lên</button></div>
    </form></dialog>`;

  // So sánh 2 mốc: mặc định "Cạnh nhau" (2 cột kể cả mobile 390px) hoặc "Kéo so sánh" (kéo trực tiếp trên ảnh); nhớ lựa chọn vào localStorage
  let alignMode = true;
  let cmpMode = initialCmpMode;
  const drawCmp = () => {
    const a = $('#cmpA', el)?.value, b = $('#cmpB', el)?.value;
    if (!a || !b) return;
    const A = Object.fromEntries(groups)[a] || {}, B = Object.fromEntries(groups)[b] || {};
    const useSlider = cmpMode === 'slider';
    const aligns = Object.fromEntries(ANGLES.map(([k]) => [k, computeAlignedCropStyles(A[k]?.pose_landmarks, B[k]?.pose_landmarks)]));
    const anyAligned = Object.values(aligns).some((x) => x.canAlign);
    const alignBtn = $('#btnCmpAlign', el);
    if (alignBtn) {
      alignBtn.hidden = !anyAligned;
      alignBtn.textContent = alignMode ? 'Đã căn' : 'Ảnh gốc';
      alignBtn.setAttribute('aria-pressed', String(alignMode));
    }
    el.querySelectorAll('[data-cmp-mode]').forEach((btn) => {
      const on = btn.dataset.cmpMode === cmpMode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });
    $('#cmp', el).innerHTML = ANGLES.map(([k, l]) => {
      const ra = A[k], rb = B[k];
      const ua = ra && urls[ra.storage_path], ub = rb && urls[rb.storage_path];
      const ia = isCoach && ra && idxById.has(ra.id) ? idxById.get(ra.id) : -1;
      const ib = isCoach && rb && idxById.has(rb.id) ? idxById.get(rb.id) : -1;
      const al = alignMode && aligns[k]?.canAlign ? aligns[k] : { styleA: '', styleB: '' };
      if (useSlider && ua && ub) {
        return `<div class="photo-cmp-head row row--between" style="margin:10px 0 4px">
          <span class="small muted">${l}: ${fmtDate(a)} ↔ ${fmtDate(b)}</span>
          ${ib >= 0 ? `<button type="button" class="btn btn--ghost small" data-photo-open="${ib}" style="font-size:11px;min-height:28px">Phóng to</button>` : ''}
        </div>
        <div class="photo-cmp-slider" data-cmp-slider>
          <img class="photo-cmp-base" src="${esc(ub)}" alt="${esc(`${l} ${b}`)}" draggable="false" style="${al.styleB}">
          <div class="photo-cmp-top" style="clip-path:inset(0 50% 0 0)">
            <img src="${esc(ua)}" alt="${esc(`${l} ${a}`)}" draggable="false" style="${al.styleA}">
          </div>
          <div class="photo-cmp-line" style="left:50%">
            <span class="photo-cmp-handle" aria-hidden="true"><svg viewBox="0 0 20 20" width="18" height="18"><path d="M7.5 6L3.5 10L7.5 14M12.5 6L16.5 10L12.5 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          </div>
          <span class="photo-cmp-tag photo-cmp-tag--a">${esc(fmtDate(a))}</span>
          <span class="photo-cmp-tag photo-cmp-tag--b">${esc(fmtDate(b))}</span>
          <input class="photo-cmp-range" type="range" min="0" max="100" value="50" aria-label="Kéo so sánh ${esc(l)}">
        </div>`;
      }
      return `<p class="small muted" style="margin:8px 0 4px">${l}</p>
        <div class="photo-cmp-side-grid">
          <div class="photo-cmp-side-col">${img(ua, l + ' ' + a, ia, al.styleA)}<div class="photo-cmp-side-date small muted">${esc(fmtDate(a))}</div></div>
          <div class="photo-cmp-side-col">${img(ub, l + ' ' + b, ib, al.styleB)}<div class="photo-cmp-side-date small muted">${esc(fmtDate(b))}</div></div>
        </div>`;
    }).join('');

    if (useSlider) {
      el.querySelectorAll('[data-cmp-slider]').forEach((box) => {
        const range = box.querySelector('.photo-cmp-range');
        const top = box.querySelector('.photo-cmp-top');
        const line = box.querySelector('.photo-cmp-line');
        const setPct = (rawPct) => {
          const v = Math.max(0, Math.min(100, Number(rawPct) || 0));
          top.style.clipPath = `inset(0 ${100 - v}% 0 0)`;
          line.style.left = `${v}%`;
          if (range) range.value = String(Math.round(v));
        };
        range?.addEventListener('input', () => setPct(range.value));

        let activeId = null;
        let startX = 0;
        let startY = 0;
        let axis = null;

        box.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          activeId = e.pointerId;
          startX = e.clientX;
          startY = e.clientY;
          axis = e.pointerType === 'touch' ? null : 'x';
          if (e.pointerType !== 'touch') {
            e.preventDefault();
            try { box.setPointerCapture?.(e.pointerId); } catch { /* */ }
            setPct(calcSliderPercentFromClientX(e.clientX, box.getBoundingClientRect()));
          }
        });
        box.addEventListener('pointermove', (e) => {
          if (activeId !== e.pointerId || axis === 'y') return;
          if (axis === null) {
            const dx = Math.abs(e.clientX - startX);
            const dy = Math.abs(e.clientY - startY);
            if (dx < 3 && dy < 3) return;
            if (dy > dx) { axis = 'y'; return; }
            axis = 'x';
            try { box.setPointerCapture?.(e.pointerId); } catch { /* */ }
          }
          setPct(calcSliderPercentFromClientX(e.clientX, box.getBoundingClientRect()));
        });
        const endDrag = (e) => {
          if (activeId !== e.pointerId) return;
          if (e.type === 'pointerup' && axis === null && Math.hypot(e.clientX - startX, e.clientY - startY) < 8) {
            setPct(calcSliderPercentFromClientX(e.clientX, box.getBoundingClientRect()));
          }
          try { if (box.hasPointerCapture?.(e.pointerId)) box.releasePointerCapture(e.pointerId); } catch { /* */ }
          activeId = null;
          axis = null;
        };
        box.addEventListener('pointerup', endDrag);
        box.addEventListener('pointercancel', endDrag);
      });
    }
  };
  el.querySelectorAll('[data-cmp-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cmpMode = writePhotoCmpMode(btn.dataset.cmpMode);
      drawCmp();
    });
  });
  $('#btnCmpAlign', el)?.addEventListener('click', () => { alignMode = !alignMode; drawCmp(); });
  $('#cmpA', el)?.addEventListener('change', drawCmp);
  $('#cmpB', el)?.addEventListener('change', drawCmp);
  drawCmp();

  if (isCoach && viewerItems.length) {
    el.addEventListener('click', (ev) => {
      const target = ev.target.closest?.('[data-photo-open]');
      if (!target) return;
      const idx = Number(target.dataset.photoOpen);
      if (Number.isInteger(idx) && idx >= 0) {
        openPhotoViewer({ items: viewerItems, startIndex: idx, clientName, urlMap: urls });
      }
    });
  }

  // Xóa ảnh do chính mình tải lên
  el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    const r = rows.find((x) => x.id === b.dataset.del);
    if (!(await confirmDelete('ảnh này', 'Ảnh tiến độ sẽ bị xóa vĩnh viễn, không hoàn tác được.'))) return;
    await busy(b, async () => {
      try {
        await removeImages([r.storage_path]);
        const { error: e } = await db.from('progress_photos').delete().eq('id', r.id);
        if (e) throw e;
        toast('Đã xóa ảnh.'); renderPhotos(el, clientId, myId, opts);
      } catch (err) { toast(viError(err), 'error'); }
    });
  }));

  // Tải ảnh & chụp camera
  const dlg = $('#dp', el), f = dlg.querySelector('form');
  const openFilePicker = () => {
    f.reset();
    f.taken_on.value = today();
    ANGLES.forEach(([k]) => ($('#pv_' + k, el).textContent = ''));
    dlg.showModal();
  };
  $('#addP', el).onclick = openFilePicker;
  $('#btnPhotoGuide', el).onclick = () => openPhotoGuideSheet();
  const camBtn = $('#btnPhotoCam', el);
  if (camBtn) {
    const startCamera = () => openPhotoCameraOverlay({
      clientId,
      latestByAngle,
      onSaved: () => renderPhotos(el, clientId, myId, opts),
      onFallbackFile: openFilePicker,
    });
    camBtn.onclick = () => {
      // iOS Safari yêu cầu xin quyền cảm biến hướng ngay trong tap mở camera
      try {
        if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
          DeviceOrientationEvent.requestPermission().catch(() => {});
        }
      } catch { /* */ }
      if (!hasSeenPhotoGuide()) {
        openPhotoGuideSheet({ confirmLabel: 'Đã hiểu, mở camera', onConfirm: startCamera });
      } else {
        startCamera();
      }
    };
  }
  dlg.querySelector('[data-close]').onclick = () => dlg.close();
  f.querySelectorAll('input[type=file]').forEach((inp) => inp.addEventListener('change', () => {
    const file = inp.files[0];
    $('#pv_' + inp.dataset.angle, el).textContent = file ? `${file.name} · ${(file.size / 1024 / 1024).toFixed(1)} MB → sẽ nén còn khoảng 0,2 MB` : '';
  }));
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const picks = ANGLES.map(([k]) => [k, f[k].files[0]]).filter(([, file]) => file);
    if (!picks.length) return toast('Chọn ít nhất 1 ảnh.', 'error');
    await busy(e.submitter, async () => {
      let done = 0;
      try {
        for (const [angle, file] of picks) {
          const { path } = await uploadClientImage(clientId, file, { prefix: `${f.taken_on.value}_${angle}` });
          const { error: e2 } = await db.from('progress_photos').insert({ client_id: clientId, taken_on: f.taken_on.value, angle, storage_path: path });
          if (e2) { await removeImages([path]).catch(() => {}); throw e2; }
          done++;
        }
        dlg.close(); toast(`Đã tải ${done} ảnh.`); renderPhotos(el, clientId, myId, opts);
      } catch (err) { toast((done ? `Đã tải ${done} ảnh, lỗi ở ảnh tiếp theo: ` : '') + (err.message?.startsWith('Không') ? err.message : viError(err)), 'error'); }
    });
  });
}
