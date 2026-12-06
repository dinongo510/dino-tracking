// DINO-029c — Bảng chia sẻ kiểu Strava: Chi tiết (đầy đủ) · Sticker (PNG trong suốt cắt sát) · Ảnh của bạn (kéo khối chữ, hít 6 vị trí)
import { esc, icon, toast } from '../../ui.js';
import {
  buildSharePayload,
  renderShareCardCanvas,
  renderBlockImage,
  photoBlockInfo,
  snapBlockPos,
  clampBlockPos,
  toggleMetric,
  shareOrDownloadCard,
  preparePhotoForStory,
  canCopySticker,
  copyStickerPng,
  BLOCK_LAYOUTS,
  METRIC_MAX,
  CARD_W,
} from '../../lib/shareCard.js';

const STYLES = [
  ['detailed', 'Chi tiết'],
  ['sticker', 'Sticker'],
  ['photo', 'Ảnh của bạn'],
];
const COLORS_STICKER = [['white', 'Chữ trắng'], ['black', 'Chữ đen']];
const COLORS_PHOTO = [['auto', 'Tự động'], ['white', 'Trắng'], ['black', 'Đen']];

export async function openShareSheet({ summary = null, sessionSummary = null, fullName = '', onClose = null } = {}) {
  document.getElementById('sharePreviewOverlay')?.remove();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  let style = 'detailed';
  let hideName = false;
  let photoData = null; // { img, width, height, revoke }
  let offsetX = 0;
  let offsetY = 0;
  let zoom = 1;
  let blockLayout = 'stack';
  let blockPos = null; // null = mặc định dưới-trái
  let stickerColor = 'white';
  let photoColor = 'auto';
  let scrim = true;
  let showSafeGuide = true;
  let currentRendered = null;
  let currentPayload = buildSharePayload({ summary, sessionSummary, fullName, hideName });
  let metricKeys = [...(currentPayload.defaultMetricKeys || [])];
  let closed = false;
  let drawSeq = 0;

  const modal = document.createElement('div');
  modal.id = 'sharePreviewOverlay';
  modal.className = 'tools-overlay share-sheet-overlay';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Chia sẻ thành tích DINOMET');

  const chip = (attr, k, lbl, on) => `<button type="button" class="chip" ${attr}="${k}" aria-pressed="${on}">${esc(lbl)}</button>`;

  modal.innerHTML = `
    <div class="tools-overlay__panel share-sheet__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:16px">Chia sẻ thành tích</strong>
        <button type="button" class="btn btn--ghost small" id="btnShareClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>

      <div class="seg share-tabs" data-tour="share-tabs" role="tablist" aria-label="Kiểu thẻ chia sẻ" style="flex:none">
        ${STYLES.map(([k, lbl]) => `<button type="button" class="seg-btn${k === style ? ' active' : ''}" role="tab" data-share-style="${k}" aria-selected="${k === style}">${lbl}</button>`).join('')}
      </div>

      <div class="share-sheet__body">
        <div class="share-preview-frame" id="sharePreviewFrame">
          <div class="share-stage" id="shareStage" data-tour="share-stage">
            <img id="sharePreviewImg" class="share-preview-img" alt="Xem trước thẻ DINOMET" draggable="false">
            <img id="shareBlockImg" class="share-block-img" alt="" hidden draggable="false">
            <div class="share-safe-guide" id="shareSafeGuide" hidden aria-hidden="true">
              <div class="share-safe-guide__top">Vùng bị che (160px)</div>
              <div class="share-safe-guide__mid"></div>
              <div class="share-safe-guide__bot">Vùng bị che (220px)</div>
            </div>
          </div>
        </div>

        <div id="shareBlockOpts" class="share-subopts" hidden>
          <div class="small muted" style="margin-bottom:4px">Chỉ số hiển thị (tối đa ${METRIC_MAX})</div>
          <div class="chips share-metric-chips" id="shareMetricChips" data-tour="share-metrics" style="margin:0 0 8px"></div>
          <div class="seg share-layout-seg" role="group" aria-label="Kiểu sắp xếp">
            ${BLOCK_LAYOUTS.map(([k, lbl]) => `<button type="button" class="seg-btn${k === blockLayout ? ' active' : ''}" data-block-layout="${k}" aria-pressed="${k === blockLayout}">${lbl}</button>`).join('')}
          </div>
        </div>

        <div id="shareStickerOpts" class="share-subopts" hidden>
          <div class="chips" style="margin:0">${COLORS_STICKER.map(([k, l]) => chip('data-sticker-color', k, l, k === stickerColor)).join('')}</div>
          <p class="small muted" style="margin:6px 0 0">Nền trong suốt — bấm Sao chép rồi dán vào Story ảnh của bạn.</p>
        </div>

        <div id="sharePhotoOpts" class="share-subopts" hidden>
          <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
            <label class="btn btn--primary small" style="cursor:pointer">
              Chọn ảnh
              <input type="file" id="inpSharePhoto" accept="image/*" hidden>
            </label>
            <span class="small muted">Màu chữ</span>
            <div class="chips" style="margin:0">${COLORS_PHOTO.map(([k, l]) => chip('data-photo-color', k, l, k === photoColor)).join('')}</div>
          </div>
          <p class="small muted" style="margin:6px 0 4px">Kéo khối chữ trên ảnh để dời — thả gần góc sẽ tự hít vào chỗ đẹp. Kéo chỗ khác để dời ảnh.</p>
          <label class="field" style="margin:4px 0">
            <span class="small muted">Phóng to ảnh (<span id="lblPhotoZoom">1,0</span>×)</span>
            <input type="range" id="rngPhotoZoom" min="1" max="3" step="0.05" value="1">
          </label>
          <label class="row share-privacy-toggle" style="gap:8px;cursor:pointer">
            <input type="checkbox" id="chkScrim" checked>
            <span class="small">Bóng tối mờ phía sau chữ</span>
          </label>
          <label class="row share-privacy-toggle" style="gap:8px;cursor:pointer">
            <input type="checkbox" id="chkSafeGuide" checked>
            <span class="small">Hiện vùng bị che khi đăng Story (không in vào ảnh)</span>
          </label>
        </div>

        <label class="row share-privacy-toggle" id="rowHideName" style="gap:8px;margin-top:8px;cursor:pointer">
          <input type="checkbox" id="chkHideShareName">
          <span class="small">Ẩn tên khỏi thẻ</span>
        </label>
      </div>

      <div class="share-sheet__actions" data-tour="share-actions">
        <button type="button" class="btn btn--primary small" id="btnDoShare" disabled>Chia sẻ</button>
        <button type="button" class="btn btn--ghost small" id="btnDoSave" disabled>Lưu ảnh</button>
        <button type="button" class="btn btn--ghost small" id="btnDoCopy" hidden>Sao chép</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const $m = (sel) => modal.querySelector(sel);
  const stage = $m('#shareStage');
  const previewImg = $m('#sharePreviewImg');
  const blockImg = $m('#shareBlockImg');
  const safeGuide = $m('#shareSafeGuide');
  const btnShare = $m('#btnDoShare');
  const btnSave = $m('#btnDoSave');
  const btnCopy = $m('#btnDoCopy');

  let cleanupFns = [];
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    cleanupFns.forEach((f) => { try { f(); } catch { /* */ } });
    try { photoData?.revoke?.(); } catch { /* */ }
    document.body.style.overflow = document.getElementById('wrappedOverlay') ? 'hidden' : prevOverflow;
    modal.remove();
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $m('#btnShareClose').onclick = close;
  modal.onclick = (e) => { if (e.target === modal) close(); };

  const renderMetricChips = () => {
    const box = $m('#shareMetricChips');
    box.innerHTML = (currentPayload.metrics || []).map((m) => {
      const on = metricKeys.includes(m.key);
      const full = !on && metricKeys.length >= METRIC_MAX;
      return `<button type="button" class="chip${full ? ' chip--muted' : ''}" data-metric="${esc(m.key)}" aria-pressed="${on}">${esc(m.label.split(' · ')[0])}</button>`;
    }).join('');
    box.querySelectorAll('[data-metric]').forEach((b) => {
      b.onclick = () => {
        const before = metricKeys.length;
        const next = toggleMetric(metricKeys, b.dataset.metric);
        if (next.length === before && !metricKeys.includes(b.dataset.metric)) toast(`Chọn tối đa ${METRIC_MAX} chỉ số`);
        metricKeys = next;
        blockPos = null;
        renderMetricChips();
        drawPreview();
      };
    });
  };

  const syncUiMode = () => {
    modal.querySelectorAll('[data-share-style]').forEach((b) => {
      const on = b.dataset.shareStyle === style;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    stage.classList.toggle('is-sticker', style === 'sticker');
    stage.classList.toggle('is-transparent', style === 'sticker');
    stage.classList.toggle('is-photo', style === 'photo');
    $m('#shareBlockOpts').hidden = style === 'detailed';
    $m('#shareStickerOpts').hidden = style !== 'sticker';
    $m('#sharePhotoOpts').hidden = style !== 'photo';
    $m('#rowHideName').hidden = style !== 'detailed';
    safeGuide.hidden = !(style === 'photo' && showSafeGuide);
    btnCopy.hidden = !(style === 'sticker' && canCopySticker());
    if (style !== 'photo') blockImg.hidden = true;
  };

  const renderOpts = () => ({
    style,
    metricKeys,
    blockLayout,
    blockPos,
    textColor: style === 'sticker' ? stickerColor : photoColor,
    scrim,
    photo: photoData,
    offsetX,
    offsetY,
    zoom,
  });

  const drawPreview = async () => {
    const seq = ++drawSeq;
    btnShare.disabled = true;
    btnSave.disabled = true;
    btnCopy.disabled = true;
    syncUiMode();
    try {
      currentPayload = buildSharePayload({ summary, sessionSummary, fullName, hideName });
      if (typeof window !== 'undefined') {
        window.__lastSharePayload = currentPayload;
        window.__shareState = { style, metricKeys: [...metricKeys], blockLayout, blockPos, photoColor, stickerColor, scrim };
      }
      const res = await renderShareCardCanvas(currentPayload, renderOpts());
      if (closed || seq !== drawSeq) return;
      currentRendered = res;
      previewImg.src = res.dataUrl;
      if (style === 'photo' && res.block) {
        blockPos = { x: res.block.x, y: res.block.y };
        if (typeof window !== 'undefined') window.__shareState.blockPos = blockPos;
      }
      btnShare.disabled = false;
      btnSave.disabled = false;
      btnCopy.disabled = false;
    } catch (err) {
      console.error('renderShareCardCanvas', err);
      toast('Không tạo được ảnh chia sẻ.', 'error');
    }
  };

  modal.querySelectorAll('[data-share-style]').forEach((b) => {
    b.onclick = () => { style = b.dataset.shareStyle; drawPreview(); };
  });
  modal.querySelectorAll('[data-block-layout]').forEach((b) => {
    b.onclick = () => {
      blockLayout = b.dataset.blockLayout;
      blockPos = null;
      modal.querySelectorAll('[data-block-layout]').forEach((x) => {
        const on = x.dataset.blockLayout === blockLayout;
        x.classList.toggle('active', on);
        x.setAttribute('aria-pressed', String(on));
      });
      drawPreview();
    };
  });
  modal.querySelectorAll('[data-sticker-color]').forEach((b) => {
    b.onclick = () => {
      stickerColor = b.dataset.stickerColor;
      modal.querySelectorAll('[data-sticker-color]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.stickerColor === stickerColor)));
      drawPreview();
    };
  });
  modal.querySelectorAll('[data-photo-color]').forEach((b) => {
    b.onclick = () => {
      photoColor = b.dataset.photoColor;
      modal.querySelectorAll('[data-photo-color]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.photoColor === photoColor)));
      drawPreview();
    };
  });
  $m('#chkHideShareName').onchange = (e) => { hideName = e.target.checked; drawPreview(); };
  $m('#chkScrim').onchange = (e) => { scrim = e.target.checked; drawPreview(); };
  $m('#chkSafeGuide').onchange = (e) => { showSafeGuide = e.target.checked; syncUiMode(); };
  $m('#rngPhotoZoom').oninput = (e) => {
    zoom = Number(e.target.value) || 1;
    $m('#lblPhotoZoom').textContent = zoom.toFixed(1).replace('.', ',');
    drawPreview();
  };
  $m('#inpSharePhoto').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const next = await preparePhotoForStory(file);
      try { photoData?.revoke?.(); } catch { /* */ }
      photoData = next;
      offsetX = 0;
      offsetY = 0;
      zoom = 1;
      $m('#rngPhotoZoom').value = '1';
      $m('#lblPhotoZoom').textContent = '1,0';
      await drawPreview();
    } catch (err) {
      toast(err.message || 'Không đọc được ảnh.', 'error');
    }
  };

  // ---- Kéo thả trên bản xem trước (tab Ảnh của bạn) ----
  // Lắng nghe trên window (tránh quirk setPointerCapture của iOS Safari).
  let drag = null; // { kind: 'block'|'photo', sx, sy, bx, by, ox, oy, w, h }
  const k = () => CARD_W / Math.max(120, stage.getBoundingClientRect().width);
  const placeBlockImg = (x, y, w, h) => {
    const s = k();
    blockImg.style.left = `${x / s}px`;
    blockImg.style.top = `${y / s}px`;
    blockImg.style.width = `${w / s}px`;
    blockImg.style.height = `${h / s}px`;
  };
  stage.addEventListener('pointerdown', async (e) => {
    if (style !== 'photo' || !currentRendered?.block) return;
    const rect = stage.getBoundingClientRect();
    const s = k();
    const cx = (e.clientX - rect.left) * s;
    const cy = (e.clientY - rect.top) * s;
    const b = currentRendered.block;
    const onBlock = cx >= b.x - 30 && cx <= b.x + b.w + 30 && cy >= b.y - 30 && cy <= b.y + b.h + 30;
    if (!onBlock && !photoData) return;
    e.preventDefault();
    drag = { kind: onBlock ? 'block' : 'photo', sx: e.clientX, sy: e.clientY, bx: b.x, by: b.y, ox: offsetX, oy: offsetY, w: b.w, h: b.h };
    if (drag.kind === 'block') {
      stage.classList.add('is-dragging');
      const seq = drawSeq;
      const [bg, blk] = await Promise.all([
        renderShareCardCanvas(currentPayload, { ...renderOpts(), omitBlock: true, scrim: false }),
        renderBlockImage(currentPayload, { ...renderOpts(), color: currentRendered.textColor }),
      ]);
      if (closed || seq !== drawSeq || !drag) return;
      previewImg.src = bg.dataUrl;
      blockImg.src = blk.dataUrl;
      const cur = drag.cur || { x: b.x, y: b.y };
      placeBlockImg(cur.x, cur.y, b.w, b.h);
      blockImg.hidden = false;
    }
  });
  const onMove = (e) => {
    if (!drag) return;
    const s = k();
    const dx = (e.clientX - drag.sx) * s;
    const dy = (e.clientY - drag.sy) * s;
    if (drag.kind === 'block') {
      drag.cur = clampBlockPos(drag.bx + dx, drag.by + dy, drag.w, drag.h);
      if (!blockImg.hidden) placeBlockImg(drag.cur.x, drag.cur.y, drag.w, drag.h);
    } else {
      offsetX = Math.round(drag.ox + dx);
      offsetY = Math.round(drag.oy + dy);
    }
  };
  const onUp = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    stage.classList.remove('is-dragging');
    if (d.kind === 'block') {
      const cur = d.cur || { x: d.bx, y: d.by };
      const snapped = snapBlockPos(cur.x, cur.y, d.w, d.h);
      blockPos = { x: snapped.x, y: snapped.y };
      placeBlockImg(snapped.x, snapped.y, d.w, d.h);
      if (snapped.snap && navigator.vibrate) { try { navigator.vibrate(8); } catch { /* */ } }
    }
    drawPreview().then(() => { if (!drag) blockImg.hidden = true; });
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
  cleanupFns.push(() => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
  });

  // Cho test e2e: đặt khối chữ bằng tọa độ thẻ (1080×1920) như khi người dùng kéo thả
  if (typeof window !== 'undefined') {
    window.__shareDropBlock = async (x, y) => {
      const info = photoBlockInfo(currentPayload, renderOpts());
      const sn = snapBlockPos(x, y, info.w, info.h);
      blockPos = { x: sn.x, y: sn.y };
      await drawPreview();
      return sn;
    };
  }

  btnShare.onclick = async () => {
    if (!currentRendered?.blob || !currentPayload) return;
    btnShare.disabled = true;
    try { await shareOrDownloadCard(currentRendered, currentPayload.title); }
    finally { if (!closed) btnShare.disabled = false; }
  };
  btnSave.onclick = async () => {
    if (!currentRendered?.blob || !currentPayload) return;
    btnSave.disabled = true;
    try { await shareOrDownloadCard(currentRendered, currentPayload.title, { forceDownload: true }); }
    finally { if (!closed) btnSave.disabled = false; }
  };
  btnCopy.onclick = async () => {
    if (!currentRendered?.blob) return;
    try {
      const ok = await copyStickerPng(currentRendered);
      if (ok) toast('Đã sao chép Sticker — mở Instagram Story và dán vào nhé!');
    } catch {
      toast('Trình duyệt không hỗ trợ sao chép ảnh — bấm Lưu ảnh rồi thêm vào Story.', 'error');
    }
  };

  renderMetricChips();
  await drawPreview();
  import('../../lib/tour.js').then(async ({ maybeRenderScreenHint }) => {
    await import('../../lib/tourSteps.js');
    maybeRenderScreenHint(modal.querySelector('.share-sheet__body'), { screen: 'share', tourId: 'client_share' });
  }).catch(() => {});
}
