// DINO-067 — AI kiểm tra chất lượng ảnh trên máy (@mediapipe/tasks-vision Pose Lite, Apache-2.0) & tự căn so sánh
export const POSE_BUNDLE_URL = '/coach/vendor/mediapipe/vision_bundle.mjs';
export const POSE_WASM_URL = '/coach/vendor/mediapipe/wasm';
export const POSE_MODEL_URL = '/coach/vendor/mediapipe/pose_landmarker_lite.task';

export const POSE_AUTO_CHECK_KEY = 'dcoach_pose_auto_check';

export function isPoseAutoCheckEnabled(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { return store?.getItem(POSE_AUTO_CHECK_KEY) !== 'off'; } catch { return true; }
}

export function setPoseAutoCheckEnabled(on, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { store?.setItem(POSE_AUTO_CHECK_KEY, on ? 'on' : 'off'); } catch { /* */ }
}

/**
 * Độ sáng trung bình (luma BT.601) từ mảng RGBA (stride 4 pixel để nhanh trên di động).
 */
export function computeMeanLuma(rgbaData) {
  if (!rgbaData || rgbaData.length < 4) return null;
  let sum = 0;
  let count = 0;
  const step = 16; // mỗi 4 pixel (4 kênh RGBA)
  for (let i = 0; i + 2 < rgbaData.length; i += step) {
    sum += 0.299 * rgbaData[i] + 0.587 * rgbaData[i + 1] + 0.114 * rgbaData[i + 2];
    count += 1;
  }
  return count ? Math.round((sum / count) * 10) / 10 : null;
}

/** Góc nghiêng đường nối hai vai so với phương ngang (độ, 0..90). */
export function shoulderTiltDeg(leftShoulder, rightShoulder) {
  if (!leftShoulder || !rightShoulder) return 0;
  const dx = Math.abs(Number(rightShoulder.x) - Number(leftShoulder.x));
  const dy = Math.abs(Number(rightShoulder.y) - Number(leftShoulder.y));
  if (dx < 1e-6 && dy < 1e-6) return 0;
  return Math.round((Math.atan2(dy, dx) * 180 / Math.PI) * 10) / 10;
}

/** Kiểm tra điện thoại dựng thẳng: beta 90±8° (trả về true nếu cảm biến chưa có dữ liệu). */
export function isUprightBeta(beta, toleranceDeg = 8) {
  if (beta == null || !Number.isFinite(Number(beta))) return true;
  return Math.abs(Number(beta) - 90) <= toleranceDeg;
}

/** Kiểm tra đủ toàn thân từ đầu (0) tới mắt cá (27, 28) với visibility > minVis. */
export function hasFullBody(landmarks, minVis = 0.6) {
  if (!Array.isArray(landmarks) || landmarks.length < 29) return false;
  const required = [0, 11, 12, 23, 24, 27, 28];
  for (const idx of required) {
    const p = landmarks[idx];
    if (!p) return false;
    const vis = p.visibility ?? 1;
    if (vis <= minVis) return false;
    if (p.x < 0.01 || p.x > 0.99 || p.y < 0.01 || p.y > 0.99) return false;
  }
  return true;
}

export function isCentered(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 25) return true;
  const ls = landmarks[11], rs = landmarks[12], lh = landmarks[23], rh = landmarks[24];
  if (!ls || !rs || !lh || !rh) return true;
  const cx = (ls.x + rs.x + lh.x + rh.x) / 4;
  return cx >= 0.3 && cx <= 0.7;
}

export function checkArmsPose(landmarks, angle = 'front') {
  if (!Array.isArray(landmarks) || landmarks.length < 17) return true;
  const ls = landmarks[11], rs = landmarks[12], lw = landmarks[15], rw = landmarks[16];
  const lh = landmarks[23], rh = landmarks[24];
  if (!ls || !rs || !lw || !rw || !lh || !rh) return true;
  const armsDown = lw.y > ls.y + 0.05 && rw.y > rs.y + 0.05;
  if (!armsDown) return false;
  if (angle === 'front') {
    const shoulderSpan = Math.abs(ls.x - rs.x);
    const wristSpan = Math.abs(lw.x - rw.x);
    // Trước: hai tay thả lỏng và hơi mở nhẹ (~15°), không chéo trước bụng
    return shoulderSpan < 0.05 || wristSpan >= shoulderSpan * 0.75;
  }
  return true;
}

/**
 * Hàm thuần đánh giá chất lượng ảnh thời gian thực. Trả về { ok, level, message, issues }.
 */
export function evaluatePoseQuality({ landmarks = null, luma = null, beta = null, angle = 'front' } = {}) {
  const issues = [];
  if (!isUprightBeta(beta)) issues.push('Dựng thẳng máy');
  if (luma != null && Number.isFinite(Number(luma))) {
    if (luma < 60) issues.push('Thiếu sáng');
    else if (luma > 210) issues.push('Hơi chói sáng');
  }
  if (!landmarks || !hasFullBody(landmarks)) {
    issues.push('Lùi 1 bước');
  } else {
    if (!isCentered(landmarks)) issues.push('Đứng vào giữa');
    if (shoulderTiltDeg(landmarks[11], landmarks[12]) > 5) issues.push('Giữ vai thẳng');
    if (!checkArmsPose(landmarks, angle)) {
      issues.push(angle === 'front' ? 'Mở nhẹ hai tay ~15°' : 'Xuôi tay tự nhiên');
    }
  }
  if (issues.length) {
    return { ok: false, level: 'warn', message: issues[0], issues };
  }
  return { ok: true, level: 'ok', message: 'Khung hình đạt chuẩn — sẵn sàng chụp', issues: [] };
}

/**
 * Trích xuất tọa độ vai/hông chuẩn hóa 0..1 (KHÔNG chứa ảnh phụ).
 */
export function extractNormalizedLandmarks(landmarks, crop = null, videoWidth = 0, videoHeight = 0) {
  if (!Array.isArray(landmarks) || landmarks.length < 25) return null;
  const ls = landmarks[11], rs = landmarks[12], lh = landmarks[23], rh = landmarks[24];
  if (!ls || !rs || !lh || !rh) return null;
  const mapX = (nx) => {
    if (!crop || !videoWidth || !crop.sw) return nx;
    return (nx * videoWidth - crop.sx) / crop.sw;
  };
  const mapY = (ny) => {
    if (!crop || !videoHeight || !crop.sh) return ny;
    return (ny * videoHeight - crop.sy) / crop.sh;
  };
  const clamp01 = (v) => Math.max(0.01, Math.min(0.99, Math.round(v * 10000) / 10000));
  const leftShoulderY = clamp01(mapY(ls.y));
  const rightShoulderY = clamp01(mapY(rs.y));
  const leftHipY = clamp01(mapY(lh.y));
  const rightHipY = clamp01(mapY(rh.y));
  const shoulderY = clamp01((leftShoulderY + rightShoulderY) / 2);
  const hipY = clamp01((leftHipY + rightHipY) / 2);
  const shoulderX = clamp01((mapX(ls.x) + mapX(rs.x)) / 2);
  const hipX = clamp01((mapX(lh.x) + mapX(rh.x)) / 2);
  return {
    shoulderY,
    hipY,
    leftShoulderY,
    rightShoulderY,
    leftHipY,
    rightHipY,
    shoulderX,
    hipX,
    span: Math.round(Math.abs(hipY - shoulderY) * 10000) / 10000,
  };
}

/**
 * Tính CSS transform để căn khớp cao độ vai/hông của ảnh B theo ảnh A.
 */
export function computeAlignedCropStyles(lmA, lmB) {
  if (!lmA || !lmB) return { canAlign: false, styleA: '', styleB: '' };
  const syA = Number(lmA.shoulderY), hyA = Number(lmA.hipY);
  const syB = Number(lmB.shoulderY), hyB = Number(lmB.hipY);
  if (![syA, hyA, syB, hyB].every((n) => Number.isFinite(n) && n > 0 && n < 1)) {
    return { canAlign: false, styleA: '', styleB: '' };
  }
  const spanA = hyA - syA;
  const spanB = hyB - syB;
  if (spanA < 0.05 || spanB < 0.05) {
    return { canAlign: false, styleA: '', styleB: '' };
  }
  const rawScale = spanA / spanB;
  const scale = Math.max(0.7, Math.min(1.5, Math.round(rawScale * 1000) / 1000));
  const cxA = Number.isFinite(Number(lmA.shoulderX)) ? Number(lmA.shoulderX) : 0.5;
  const cxB = Number.isFinite(Number(lmB.shoulderX)) ? Number(lmB.shoulderX) : 0.5;
  const tyPct = Math.max(-25, Math.min(25, Math.round((syA - syB * scale) * 1000) / 10));
  const txPct = Math.max(-20, Math.min(20, Math.round((cxA - cxB * scale) * 1000) / 10));
  return {
    canAlign: true,
    scale,
    txPct,
    tyPct,
    styleA: 'transform-origin:0 0;',
    styleB: `transform-origin:0 0;transform:translate(${txPct}%, ${tyPct}%) scale(${scale});`,
  };
}

/** Xin quyền cảm biến hướng máy trên iOS 13+ (phải gọi ngay trong tap handler). */
export async function requestOrientationPermissionIfNeeded() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      return await DeviceOrientationEvent.requestPermission().catch(() => 'denied');
    }
  } catch { /* */ }
  return 'granted';
}

/**
 * Khởi tạo Pose Landmarker Lite (tải lười, GPU fallback CPU, .close() khi đóng).
 * Nếu máy yếu hoặc không tải được model -> bỏ qua êm, không làm gián đoạn chụp ảnh.
 */
export async function createPoseChecker({ overlay, videoEl, getAngle = () => 'front', isPreview = () => false, onStatus = null } = {}) {
  if (typeof window === 'undefined' || !overlay || !videoEl) return null;
  let closed = false;
  let enabled = isPoseAutoCheckEnabled();
  let landmarker = null;
  let loading = false;
  let loadFailed = false;
  let rafId = null;
  let lastRunAt = 0;
  let curBeta = null;
  let lastLandmarks = null;

  const poseBar = overlay.querySelector('#camPoseBar');
  const poseDot = overlay.querySelector('#camPoseDot');
  const poseMsg = overlay.querySelector('#camPoseMsg');
  const poseWrap = overlay.querySelector('#camPoseWrap');
  const poseChk = overlay.querySelector('#camPoseChk');

  if (poseWrap) poseWrap.hidden = false;
  if (poseChk) poseChk.checked = enabled;

  const setBar = (ok, text, show = true) => {
    if (poseBar) poseBar.hidden = !show;
    if (poseDot) poseDot.classList.toggle('is-ok', Boolean(ok));
    if (poseMsg) poseMsg.textContent = text;
    onStatus?.({ ok, text });
  };

  const onOrient = (e) => {
    if (e && typeof e.beta === 'number' && Number.isFinite(e.beta)) curBeta = e.beta;
  };
  window.addEventListener('deviceorientation', onOrient, { passive: true });

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = 96;
  sampleCanvas.height = 128;
  const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

  const ensureModel = async () => {
    if (landmarker || loading || loadFailed || closed) return;
    loading = true;
    setBar(false, 'Đang bật kiểm tra tư thế…', true);
    try {
      const mp = await import(POSE_BUNDLE_URL);
      if (closed) return;
      const vision = await mp.FilesetResolver.forVisionTasks(POSE_WASM_URL);
      if (closed) return;
      try {
        landmarker = await mp.PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
        });
      } catch {
        landmarker = await mp.PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
        });
      }
      if (closed) {
        try { landmarker?.close?.(); } catch { /* */ }
        landmarker = null;
      }
    } catch {
      loadFailed = true;
      setBar(false, 'Kiểm tra tự động tạm tắt — vẫn chụp bình thường', true);
    } finally {
      loading = false;
    }
  };

  const tick = (now) => {
    if (closed) return;
    rafId = requestAnimationFrame(tick);
    if (!enabled || loadFailed || isPreview() || !videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) return;
    if (now - lastRunAt < 220) return;
    lastRunAt = now;

    let luma = null;
    try {
      sampleCtx.drawImage(videoEl, 0, 0, sampleCanvas.width, sampleCanvas.height);
      const px = sampleCtx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height).data;
      luma = computeMeanLuma(px);
    } catch { /* */ }

    let lm = null;
    if (landmarker) {
      try {
        const res = landmarker.detectForVideo(videoEl, performance.now());
        lm = res?.landmarks?.[0] || null;
        if (lm) lastLandmarks = lm;
      } catch { /* */ }
    }
    if (landmarker || luma != null) {
      const q = evaluatePoseQuality({ landmarks: lm, luma, beta: curBeta, angle: getAngle() });
      setBar(q.ok, q.message, true);
    }
  };

  if (poseChk) {
    poseChk.onchange = () => {
      enabled = poseChk.checked;
      setPoseAutoCheckEnabled(enabled);
      if (enabled) {
        ensureModel();
      } else {
        setBar(false, '', false);
      }
    };
  }

  if (enabled) ensureModel();
  else setBar(false, '', false);
  rafId = requestAnimationFrame(tick);

  return {
    getLastLandmarks: (crop) => extractNormalizedLandmarks(lastLandmarks, crop, videoEl.videoWidth, videoEl.videoHeight),
    getRawLandmarks: () => lastLandmarks,
    detectOnce: async () => {
      if (!landmarker && !loadFailed) await ensureModel();
      if (landmarker && videoEl && videoEl.readyState >= 2 && videoEl.videoWidth) {
        try {
          const res = landmarker.detectForVideo(videoEl, performance.now());
          if (res?.landmarks?.[0]) lastLandmarks = res.landmarks[0];
        } catch { /* */ }
      }
      return lastLandmarks;
    },
    setAngle: () => {},
    close: () => {
      if (closed) return;
      closed = true;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('deviceorientation', onOrient);
      try { landmarker?.close?.(); } catch { /* */ }
      landmarker = null;
    },
  };
}
