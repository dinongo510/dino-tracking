// DINO-029 — Bảng chia sẻ 3 kiểu (Chi tiết 1080×1920, Sticker 1080×1080 PNG trong suốt, Ảnh của bạn 1080×1920)
import { esc, icon, toast } from '../../ui.js';
import {
  buildSharePayload,
  renderShareCardCanvas,
  shareOrDownloadCard,
  preparePhotoForStory,
  canCopySticker,
  copyStickerPng,
} from '../../lib/shareCard.js';

const STYLES = [
  ['detailed', 'Chi tiết'],
  ['sticker', 'Sticker'],
  ['photo', 'Ảnh của bạn'],
];

const PHOTO_LAYOUTS = [
  ['bottom', 'Dưới'],
  ['center', 'Giữa'],
  ['minimal', 'Tối giản'],
];

export async function openShareSheet({
  summary = null,
  sessionSummary = null,
  fullName = '',
  onClose = null,
} = {}) {
  document.getElementById('sharePreviewOverlay')?.remove();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  let style = 'detailed';
  let hideName = false;
  let stickerDarkCard = false;
  let photoData = null; // { img, width, height, revoke }
  let offsetX = 0;
  let offsetY = 0;
  let zoom = 1;
  let photoLayout = 'bottom';
  let showSafeGuide = true;
  let currentRendered = null;
  let currentPayload = null;
  let closed = false;
  let drawSeq = 0;

  const modal = document.createElement('div');
  modal.id = 'sharePreviewOverlay';
  modal.className = 'tools-overlay share-sheet-overlay';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Chia sẻ thành tích DINOMET');

  modal.innerHTML = `
    <div class="tools-overlay__panel share-sheet__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:16px">Chia sẻ thành tích</strong>
        <button type="button" class="btn btn--ghost small" id="btnShareClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>

      <div class="seg share-tabs" role="tablist" aria-label="Kiểu thẻ chia sẻ" style="flex:none">
        ${STYLES.map(([k, lbl]) => `<button type="button" class="seg-btn${k === style ? ' active' : ''}" role="tab" data-share-style="${k}" aria-selected="${k === style}">${lbl}</button>`).join('')}
      </div>

      <div class="share-sheet__body">
        <div class="share-preview-frame" id="sharePreviewFrame">
          <div class="share-stage" id="shareStage">
            <img id="sharePreviewImg" class="share-preview-img" alt="Xem trước thẻ DINOMET">
            <div class="share-safe-guide" id="shareSafeGuide" hidden aria-hidden="true">
              <div class="share-safe-guide__top">Vùng che (250px)</div>
              <div class="share-safe-guide__mid"></div>
              <div class="share-safe-guide__bot">Vùng che dưới (340px)</div>
            </div>
          </div>
        </div>

        <div id="shareStickerOpts" class="share-subopts" hidden>
          <label class="row share-privacy-toggle" style="gap:8px;cursor:pointer">
            <input type="checkbox" id="chkStickerDark">
            <span class="small">Nền tối bo góc (mặc định trong suốt PNG)</span>
          </label>
        </div>

        <div id="sharePhotoOpts" class="share-subopts" hidden>
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <label class="btn btn--primary small" style="cursor:pointer">
              Chọn ảnh
              <input type="file" id="inpSharePhoto" accept="image/*" hidden>
            </label>
            <div class="chips" style="margin:0">
              ${PHOTO_LAYOUTS.map(([k, lbl]) => `<button type="button" class="chip" data-photo-layout="${k}" aria-pressed="${k === photoLayout}">${lbl}</button>`).join('')}
            </div>
          </div>
          <label class="field" style="margin:8px 0 4px">
            <span class="small muted">Phóng to (<span id="lblPhotoZoom">1,0</span>×) · Kéo trực tiếp trên ảnh để dời</span>
            <input type="range" id="rngPhotoZoom" min="1" max="3" step="0.05" value="1">
          </label>
          <label class="row share-privacy-toggle" style="gap:8px;cursor:pointer">
            <input type="checkbox" id="chkSafeGuide" checked>
            <span class="small">Hiện khung vùng an toàn Story (không xuất ra ảnh)</span>
          </label>
        </div>

        <label class="row share-privacy-toggle" style="gap:8px;margin-top:8px;cursor:pointer">
          <input type="checkbox" id="chkHideShareName">
          <span class="small">Ẩn tên khỏi thẻ</span>
        </label>
      </div>

      <div class="share-sheet__actions">
        <button type="button" class="btn btn--primary small" id="btnDoShare" disabled>Chia sẻ</button>
        <button type="button" class="btn btn--ghost small" id="btnDoSave" disabled>Lưu ảnh</button>
        <button type="button" class="btn btn--ghost small" id="btnDoCopy" hidden>Sao chép</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const stage = modal.querySelector('#shareStage');
  const previewImg = modal.querySelector('#sharePreviewImg');
  const safeGuide = modal.querySelector('#shareSafeGuide');
  const stickerOpts = modal.querySelector('#shareStickerOpts');
  const photoOpts = modal.querySelector('#sharePhotoOpts');
  const btnShare = modal.querySelector('#btnDoShare');
  const btnSave = modal.querySelector('#btnDoSave');
  const btnCopy = modal.querySelector('#btnDoCopy');

  let dragCleanup = null;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    try { dragCleanup?.(); } catch { /* */ }
    try { photoData?.revoke?.(); } catch { /* */ }
    document.body.style.overflow = document.getElementById('wrappedOverlay') ? 'hidden' : prevOverflow;
    modal.remove();
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  modal.querySelector('#btnShareClose').onclick = close;
  modal.onclick = (e) => { if (e.target === modal) close(); };

  const syncUiMode = () => {
    modal.querySelectorAll('[data-share-style]').forEach((b) => {
      const on = b.dataset.shareStyle === style;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    stage.classList.toggle('is-square', style === 'sticker');
    stage.classList.toggle('is-transparent', style === 'sticker' && !stickerDarkCard);
    stickerOpts.hidden = style !== 'sticker';
    photoOpts.hidden = style !== 'photo';
    safeGuide.hidden = !(style === 'photo' && showSafeGuide);
    btnCopy.hidden = !(style === 'sticker' && canCopySticker());
  };

  const drawPreview = async () => {
    const seq = ++drawSeq;
    btnShare.disabled = true;
    btnSave.disabled = true;
    btnCopy.disabled = true;
    syncUiMode();
    try {
      currentPayload = buildSharePayload({
        summary,
        sessionSummary,
        fullName,
        hideName,
      });
      if (typeof window !== 'undefined') window.__lastSharePayload = currentPayload;
      const res = await renderShareCardCanvas(currentPayload, {
        style,
        stickerDarkCard,
        photo: photoData,
        offsetX,
        offsetY,
        zoom,
        photoLayout,
      });
      if (closed || seq !== drawSeq) return;
      currentRendered = res;
      previewImg.src = res.dataUrl;
      btnShare.disabled = false;
      btnSave.disabled = false;
      btnCopy.disabled = false;
    } catch (err) {
      console.error('renderShareCardCanvas', err);
      toast('Không tạo được ảnh chia sẻ.', 'error');
    }
  };

  modal.querySelectorAll('[data-share-style]').forEach((b) => {
    b.onclick = () => {
      style = b.dataset.shareStyle;
      drawPreview();
    };
  });
  modal.querySelector('#chkHideShareName').onchange = (e) => {
    hideName = e.target.checked;
    drawPreview();
  };
  modal.querySelector('#chkStickerDark').onchange = (e) => {
    stickerDarkCard = e.target.checked;
    drawPreview();
  };
  modal.querySelector('#chkSafeGuide').onchange = (e) => {
    showSafeGuide = e.target.checked;
    syncUiMode();
  };
  modal.querySelectorAll('[data-photo-layout]').forEach((b) => {
    b.onclick = () => {
      photoLayout = b.dataset.photoLayout;
      modal.querySelectorAll('[data-photo-layout]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.photoLayout === photoLayout)));
      drawPreview();
    };
  });
  modal.querySelector('#rngPhotoZoom').oninput = (e) => {
    zoom = Number(e.target.value) || 1;
    modal.querySelector('#lblPhotoZoom').textContent = zoom.toFixed(1).replace('.', ',');
    drawPreview();
  };
  modal.querySelector('#inpSharePhoto').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const next = await preparePhotoForStory(file);
      try { photoData?.revoke?.(); } catch { /* */ }
      photoData = next;
      offsetX = 0;
      offsetY = 0;
      zoom = 1;
      modal.querySelector('#rngPhotoZoom').value = '1';
      modal.querySelector('#lblPhotoZoom').textContent = '1,0';
      await drawPreview();
    } catch (err) {
      toast(err.message || 'Không đọc được ảnh.', 'error');
    }
  };

  // Kéo trên preview ở tab "Ảnh của bạn" để dời vị trí ảnh (lắng nghe trên window để tránh quirk setPointerCapture trên iOS Safari)
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let baseOx = 0;
  let baseOy = 0;
  stage.addEventListener('pointerdown', (e) => {
    if (style !== 'photo' || !photoData) return;
    dragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    baseOx = offsetX;
    baseOy = offsetY;
  });
  const onDragMove = (e) => {
    if (!dragging) return;
    const rect = stage.getBoundingClientRect();
    const scale = 1080 / Math.max(120, rect.width);
    offsetX = Math.round(baseOx + (e.clientX - dragStartX) * scale);
    offsetY = Math.round(baseOy + (e.clientY - dragStartY) * scale);
  };
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    drawPreview();
  };
  window.addEventListener('pointermove', onDragMove);
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  dragCleanup = () => {
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
  };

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
      if (ok) toast('Đã sao chép Sticker PNG — dán thẳng vào Instagram Story nhé!');
    } catch {
      toast('Trình duyệt không hỗ trợ sao chép ảnh vào khay nhớ tạm.', 'error');
    }
  };

  await drawPreview();
}
