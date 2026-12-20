// DINO-064 (+ hook DINO-067) — Màn chụp ảnh tiến độ toàn màn hình (3:4, bóng mờ, vạch căn, hẹn giờ)
import { esc, toast, busy, icon } from '../ui.js';
import { sb, viError } from '../supabaseClient.js';
import { uploadClientImage, removeImages } from './files.js';
import { haptic } from './haptics.js';
import { playSfx, soundOn } from './sfx.js';
import { openPhotoGuideSheet } from './photoGuide.js';

export const PHOTO_ANGLES = [['front', 'Trước'], ['side', 'Nghiêng'], ['back', 'Sau']];
export const TIMER_OPTIONS = [0, 3, 5, 10];
export const DEFAULT_GHOST_OPACITY = 30;

const todayISO = () => new Date().toISOString().slice(0, 10);

export function clampGhostOpacity(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return DEFAULT_GHOST_OPACITY;
  return Math.max(0, Math.min(60, Math.round(n)));
}

export function guideLinesFromLandmarks(lm) {
  if (!lm || typeof lm !== 'object') return null;
  const pickAvg = (a, b, single) => {
    const vals = [a, b, single].map(Number).filter((x) => Number.isFinite(x) && x > 0 && x < 1);
    if (!vals.length) return null;
    if (Number.isFinite(Number(a)) && Number.isFinite(Number(b))) return (Number(a) + Number(b)) / 2;
    return vals[0];
  };
  const sy = pickAvg(lm.leftShoulderY ?? lm.lsY, lm.rightShoulderY ?? lm.rsY, lm.shoulderY);
  const hy = pickAvg(lm.leftHipY ?? lm.lhY, lm.rightHipY ?? lm.rhY, lm.hipY);
  if (sy == null && hy == null) return null;
  const toPct = (v) => (v == null ? null : Math.max(5, Math.min(95, Math.round(v * 1000) / 10)));
  return { shoulderPct: toPct(sy), hipPct: toPct(hy) };
}

export function computeCenterCrop34(videoWidth, videoHeight, maxOutWidth = 1200) {
  const vw = Math.max(1, Number(videoWidth) || 0);
  const vh = Math.max(1, Number(videoHeight) || 0);
  const targetRatio = 3 / 4;
  const srcRatio = vw / vh;
  let sx = 0, sy = 0, sw = vw, sh = vh;
  if (srcRatio > targetRatio) {
    sw = Math.round(vh * targetRatio);
    sx = Math.round((vw - sw) / 2);
  } else if (srcRatio < targetRatio) {
    sh = Math.round(vw / targetRatio);
    sy = Math.round((vh - sh) / 2);
  }
  const outW = Math.min(sw, maxOutWidth);
  const outH = Math.round(outW * 4 / 3);
  return { sx, sy, sw, sh, outW, outH };
}

export function hasCameraSupport(nav = (typeof navigator !== 'undefined' ? navigator : null)) {
  return Boolean(nav?.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function');
}

function tickSound(isFinal = false) {
  if (!soundOn()) return;
  const name = isFinal ? 'ui-set-done' : 'timer-beep';
  playSfx(name, { volume: isFinal ? 0.8 : 0.45 }).then((ok) => {
    if (ok) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const a = new AC();
      if (a.state === 'suspended') a.resume();
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(isFinal ? 1046 : 740, a.currentTime);
      g.gain.setValueAtTime(0.22, a.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + (isFinal ? 0.25 : 0.12));
      o.connect(g);
      g.connect(a.destination);
      o.start(a.currentTime);
      o.stop(a.currentTime + (isFinal ? 0.25 : 0.12));
    } catch { /* */ }
  });
}

/**
 * Mở màn camera toàn màn hình để khách tự chụp ảnh tiến độ 3 góc.
 * latestByAngle: { front?: { url, landmarks? }, side?: {...}, back?: {...} }
 */
export async function openPhotoCameraOverlay({
  clientId,
  initialAngle = 'front',
  latestByAngle = {},
  onSaved = null,
  onFallbackFile = null,
  poseHooks = null,
} = {}) {
  if (typeof document === 'undefined') return null;
  if (!hasCameraSupport()) {
    toast('Thiết bị chưa hỗ trợ mở camera trực tiếp — chọn ảnh từ máy.', 'info');
    onFallbackFile?.();
    return null;
  }

  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, aspectRatio: { ideal: 3 / 4 }, width: { ideal: 1080 }, height: { ideal: 1440 } },
      audio: false,
    });
  } catch {
    toast('Không có quyền mở camera — chuyển sang chọn ảnh từ máy.', 'info');
    onFallbackFile?.();
    return null;
  }

  document.getElementById('photoCamOverlay')?.remove();
  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  let angle = PHOTO_ANGLES.some(([k]) => k === initialAngle) ? initialAngle : 'front';
  let ghostOn = true;
  let ghostOpacity = DEFAULT_GHOST_OPACITY;
  let timerSec = 0;
  let countdownId = null;
  let capturedBlob = null;
  let capturedPreviewUrl = null;
  let capturedLandmarks = null;
  let closed = false;
  let poseRunner = null;

  const ov = document.createElement('div');
  ov.id = 'photoCamOverlay';
  ov.className = 'photo-cam-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Chụp ảnh tiến độ');
  ov.innerHTML = `
    <div class="cam-topbar">
      <button type="button" class="btn btn--ghost small cam-icon-btn" id="camCloseBtn" aria-label="Đóng camera">${icon('close', 18)}</button>
      <div class="cam-angles" id="camAngleBar" role="tablist" aria-label="Chọn góc chụp">
        ${PHOTO_ANGLES.map(([k, label]) => `<button type="button" class="cam-pill ${k === angle ? 'is-on' : ''}" data-cam-angle="${k}" role="tab" aria-selected="${k === angle}">${esc(label)}</button>`).join('')}
      </div>
      <button type="button" class="btn btn--ghost small cam-icon-btn" id="camGuideBtn" aria-label="Hướng dẫn chụp ảnh chuẩn">?</button>
    </div>

    <div class="cam-body">
      <div class="cam-stage" id="camStage">
        <video id="camVideo" autoplay playsinline muted></video>
        <img id="camGhostImg" class="cam-ghost" alt="" hidden>
        <div class="cam-guides" id="camGuides" aria-hidden="true">
          <div class="cam-guide-v"></div>
          <div class="cam-guide-h cam-guide-h--shoulder" id="camGuideShoulder" hidden><span>Vai</span></div>
          <div class="cam-guide-h cam-guide-h--hip" id="camGuideHip" hidden><span>Hông</span></div>
        </div>
        <img id="camCapturedImg" class="cam-captured" alt="Ảnh vừa chụp" hidden>
        <div id="camCountdown" class="cam-countdown" hidden></div>
        <div id="camPoseBar" class="cam-pose-bar" hidden>
          <span class="cam-pose-dot" id="camPoseDot"></span>
          <span id="camPoseMsg">Đang khởi tạo kiểm tra…</span>
        </div>
      </div>
    </div>

    <div class="cam-controls" id="camLiveControls">
      <div class="cam-row-tools">
        <button type="button" class="cam-tool-btn" id="camGhostToggle" aria-pressed="true">Bóng mờ: Bật</button>
        <label class="cam-opacity-wrap">
          <span class="small" id="camGhostVal">30%</span>
          <input type="range" id="camGhostOpacity" min="0" max="60" step="5" value="30" aria-label="Độ mờ bóng mờ">
        </label>
        <label class="cam-ai-toggle" id="camPoseWrap" hidden>
          <input type="checkbox" id="camPoseChk" checked>
          <span>Kiểm tra tự động</span>
        </label>
      </div>
      <div class="cam-row-shutter">
        <div class="cam-timers" id="camTimerBar" aria-label="Hẹn giờ chụp">
          ${TIMER_OPTIONS.map((s) => `<button type="button" class="cam-pill ${s === timerSec ? 'is-on' : ''}" data-cam-timer="${s}">${s === 0 ? 'Tắt' : s + 's'}</button>`).join('')}
        </div>
        <button type="button" class="cam-shutter" id="camShutter" aria-label="Chụp ảnh">
          <span class="cam-shutter__ring"></span>
        </button>
        <button type="button" class="btn btn--ghost small cam-fallback-btn" id="camPickFile">Chọn file</button>
      </div>
    </div>

    <div class="cam-controls" id="camPreviewControls" hidden>
      <label class="cam-date-row">
        <span class="small">Ngày chụp</span>
        <input type="date" id="camTakenOn" class="input" value="${todayISO()}">
      </label>
      <div class="row" style="gap:10px">
        <button type="button" class="btn btn--ghost" id="camRetake" style="flex:1">Chụp lại</button>
        <button type="button" class="btn btn--primary" id="camSave" style="flex:1.4">Lưu ảnh</button>
      </div>
    </div>
  `;
  document.body.appendChild(ov);

  const videoEl = ov.querySelector('#camVideo');
  const ghostImg = ov.querySelector('#camGhostImg');
  const ghostToggle = ov.querySelector('#camGhostToggle');
  const ghostSlider = ov.querySelector('#camGhostOpacity');
  const ghostVal = ov.querySelector('#camGhostVal');
  const shoulderLine = ov.querySelector('#camGuideShoulder');
  const hipLine = ov.querySelector('#camGuideHip');
  const countdownEl = ov.querySelector('#camCountdown');
  const capturedImg = ov.querySelector('#camCapturedImg');
  const liveControls = ov.querySelector('#camLiveControls');
  const previewControls = ov.querySelector('#camPreviewControls');
  const shutterBtn = ov.querySelector('#camShutter');

  videoEl.srcObject = stream;
  // Không await play() để nút đóng/chụp không bị treo khi stream đang khởi tạo trên Safari iOS
  try { Promise.resolve(videoEl.play()).catch(() => {}); } catch { /* autoplay muted handles most browsers */ }

  const syncGhost = () => {
    const ref = latestByAngle[angle];
    const hasRef = Boolean(ref?.url);
    ghostImg.hidden = !(ghostOn && hasRef && !capturedBlob);
    if (hasRef) {
      if (ghostImg.getAttribute('src') !== ref.url) ghostImg.src = ref.url;
      ghostImg.style.opacity = String(clampGhostOpacity(ghostOpacity) / 100);
    }
    ghostToggle.textContent = hasRef ? `Bóng mờ: ${ghostOn ? 'Bật' : 'Tắt'}` : 'Chưa có ảnh cũ';
    ghostToggle.disabled = !hasRef;
    ghostToggle.setAttribute('aria-pressed', String(ghostOn && hasRef));
    ghostSlider.disabled = !(ghostOn && hasRef);
    ghostVal.textContent = `${ghostOpacity}%`;

    const guides = guideLinesFromLandmarks(ref?.landmarks);
    if (guides?.shoulderPct != null) {
      shoulderLine.hidden = false;
      shoulderLine.style.top = `${guides.shoulderPct}%`;
    } else {
      shoulderLine.hidden = true;
    }
    if (guides?.hipPct != null) {
      hipLine.hidden = false;
      hipLine.style.top = `${guides.hipPct}%`;
    } else {
      hipLine.hidden = true;
    }
  };

  const stopCountdown = () => {
    if (countdownId) { clearInterval(countdownId); countdownId = null; }
    countdownEl.hidden = true;
    countdownEl.textContent = '';
    shutterBtn.disabled = false;
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    stopCountdown();
    try { poseRunner?.close?.(); } catch { /* */ }
    poseRunner = null;
    try { stream?.getTracks().forEach((t) => t.stop()); } catch { /* */ }
    videoEl.srcObject = null;
    if (capturedPreviewUrl) { try { URL.revokeObjectURL(capturedPreviewUrl); } catch { /* */ } }
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('dino:route-leave', onRouteLeave);
    document.body.style.overflow = prevOv;
    ov.remove();
  };

  const onKey = (e) => { if (e.key === 'Escape') cleanup(); };
  const onRouteLeave = () => cleanup();
  document.addEventListener('keydown', onKey);
  window.addEventListener('dino:route-leave', onRouteLeave);

  ov.querySelector('#camCloseBtn').onclick = cleanup;
  ov.querySelector('#camGuideBtn').onclick = () => openPhotoGuideSheet();
  ov.querySelector('#camPickFile').onclick = () => { cleanup(); onFallbackFile?.(); };

  ov.querySelectorAll('[data-cam-angle]').forEach((btn) => {
    btn.onclick = () => {
      if (capturedBlob) return;
      angle = btn.dataset.camAngle;
      ov.querySelectorAll('[data-cam-angle]').forEach((b) => {
        const on = b.dataset.camAngle === angle;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-selected', String(on));
      });
      syncGhost();
      poseRunner?.setAngle?.(angle);
    };
  });

  ghostToggle.onclick = () => { ghostOn = !ghostOn; syncGhost(); };
  ghostSlider.oninput = () => { ghostOpacity = clampGhostOpacity(ghostSlider.value); syncGhost(); };

  ov.querySelectorAll('[data-cam-timer]').forEach((btn) => {
    btn.onclick = () => {
      timerSec = Number(btn.dataset.camTimer) || 0;
      ov.querySelectorAll('[data-cam-timer]').forEach((b) => b.classList.toggle('is-on', Number(b.dataset.camTimer) === timerSec));
    };
  });

  const captureFrame = async () => {
    const vw = videoEl.videoWidth || 720;
    const vh = videoEl.videoHeight || 960;
    const crop = computeCenterCrop34(vw, vh);
    const canvas = document.createElement('canvas');
    canvas.width = crop.outW;
    canvas.height = crop.outH;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(videoEl, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.outW, crop.outH);

    capturedLandmarks = poseRunner?.getLastLandmarks?.({ ...crop, vw, vh }) || null;

    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
    if (!blob) { toast('Không chụp được khung hình.', 'error'); return; }
    capturedBlob = blob;
    if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
    capturedPreviewUrl = URL.createObjectURL(blob);
    capturedImg.src = capturedPreviewUrl;
    capturedImg.hidden = false;
    videoEl.hidden = true;
    ghostImg.hidden = true;
    liveControls.hidden = true;
    previewControls.hidden = false;
    haptic('medium');
    tickSound(true);
  };

  shutterBtn.onclick = () => {
    if (capturedBlob || countdownId) return;
    if (timerSec <= 0) {
      captureFrame();
      return;
    }
    let left = timerSec;
    shutterBtn.disabled = true;
    countdownEl.hidden = false;
    countdownEl.textContent = String(left);
    tickSound(false);
    haptic('light');
    countdownId = setInterval(() => {
      left -= 1;
      if (left <= 0) {
        stopCountdown();
        captureFrame();
        return;
      }
      countdownEl.textContent = String(left);
      tickSound(false);
      haptic('light');
    }, 1000);
  };

  ov.querySelector('#camRetake').onclick = () => {
    capturedBlob = null;
    capturedLandmarks = null;
    capturedImg.hidden = true;
    videoEl.hidden = false;
    previewControls.hidden = true;
    liveControls.hidden = false;
    syncGhost();
  };

  ov.querySelector('#camSave').onclick = async (ev) => {
    if (!capturedBlob) return;
    const takenOn = ov.querySelector('#camTakenOn').value || todayISO();
    const file = new File([capturedBlob], `${takenOn}_${angle}.jpg`, { type: capturedBlob.type || 'image/jpeg' });
    await busy(ev.currentTarget, async () => {
      let uploadedPath = null;
      try {
        const { path } = await uploadClientImage(clientId, file, { prefix: `${takenOn}_${angle}` });
        uploadedPath = path;
        const db = await sb();
        const row = { client_id: clientId, taken_on: takenOn, angle, storage_path: path };
        if (capturedLandmarks) row.pose_landmarks = capturedLandmarks;
        let { error } = await db.from('progress_photos').insert(row);
        if (error && capturedLandmarks && /pose_landmarks|column/i.test(error.message || '')) {
          // Nếu DB chưa chạy migration 0033, lưu lại không có cột pose_landmarks để không mất ảnh
          delete row.pose_landmarks;
          ({ error } = await db.from('progress_photos').insert(row));
        }
        if (error) throw error;
        toast('Đã lưu ảnh.');
        cleanup();
        await onSaved?.();
      } catch (err) {
        if (uploadedPath) await removeImages([uploadedPath]).catch(() => {});
        toast(err?.message?.startsWith('Không') ? err.message : viError(err), 'error');
      }
    });
  };

  syncGhost();

  // Hook cho DINO-067 (AI kiểm tra tư thế trên máy — tải lười, lỗi tự bỏ qua êm)
  if (typeof poseHooks?.init === 'function') {
    try {
      poseRunner = await poseHooks.init({
        overlay: ov,
        videoEl,
        getAngle: () => angle,
        isPreview: () => Boolean(capturedBlob),
      });
    } catch { poseRunner = null; }
  } else {
    import('./poseCheck.js')
      .then(({ createPoseChecker }) => {
        if (closed) return null;
        return createPoseChecker({
          overlay: ov,
          videoEl,
          getAngle: () => angle,
          isPreview: () => Boolean(capturedBlob),
        });
      })
      .then((runner) => {
        if (closed) { runner?.close?.(); return; }
        poseRunner = runner;
      })
      .catch(() => {});
  }

  return { close: cleanup };
}
