// DINO-070 — Phía khách: Quay/chụp kiểm tra tư thế 4 bước (CHỈ gửi coach, KHÔNG hiển thị kết quả AI)
import { render, $, esc, icon, toast, busy } from '../../ui.js';
import { clientTabs } from './home.js';
import { exName, loadExercises } from '../../lib/exercises.js';
import { warmupPlan, STEP_META } from '../../lib/prehab.js';
import {
  POSTURE_CAPTURE_STEPS,
  analyzeStandingFront,
  analyzeStandingSide,
  analyzeSquatFront,
  analyzeSquatSide,
  pickBottomSquatSample,
  evaluatePostureMetrics,
  compactLandmarks,
} from '../../lib/postureAssess.js';
import { loadClientPostureState, submitClientPosture } from '../../lib/postureStore.js';
import { hasCameraSupport } from '../../lib/photoCamera.js';
import { createPoseChecker, requestOrientationPermissionIfNeeded } from '../../lib/poseCheck.js';

const OHSA_LABELS = {
  feet_turn_out: 'Bàn chân xoay ngoài',
  knees_in: 'Gối đổ vào trong',
  forward_lean: 'Đổ người trước quá mức',
  low_back_arch: 'Võng lưng dưới',
  arms_forward: 'Tay đổ về trước',
};

const MAX_VIDEO_SEC = 15;

function openStanceGuideSheet() {
  document.getElementById('postureHelpOverlay')?.remove();
  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  const ov = document.createElement('div');
  ov.id = 'postureHelpOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:17px">Cách đứng &amp; thực hiện bài kiểm tra</strong>
        <button type="button" class="btn btn--ghost small" id="btnPostureHelpClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body stack" style="gap:10px">
        ${POSTURE_CAPTURE_STEPS.map((st) => `
          <div class="card photo-guide-step" style="margin:0">
            <div class="photo-guide-step__art">${st.svg}</div>
            <div class="photo-guide-step__copy">
              <strong>${esc(st.title)}</strong>
              <p class="small muted" style="margin:3px 0 0">${esc(st.desc)}</p>
            </div>
          </div>`).join('')}
        <div class="card" style="margin:0;padding:10px 12px">
          <strong style="font-size:13.5px">Lưu ý tư thế chuẩn Overhead Squat</strong>
          <p class="small muted" style="margin:4px 0 0">Chân rộng bằng vai, mũi chân hướng thẳng, tay duỗi thẳng qua đầu. Thực hiện tự nhiên, không gồng ép quá mức. Dữ liệu chỉ gửi cho Coach của bạn xem.</p>
        </div>
        <button type="button" class="btn btn--primary btn--block" id="btnPostureHelpOk">Đã hiểu</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  const close = () => { ov.remove(); document.body.style.overflow = prevOv; };
  ov.querySelector('#btnPostureHelpClose').onclick = close;
  ov.querySelector('#btnPostureHelpOk').onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };
}

async function compressFrameCanvas(videoOrCanvas, maxW = 720) {
  const vw = videoOrCanvas.videoWidth || videoOrCanvas.width || 480;
  const vh = videoOrCanvas.videoHeight || videoOrCanvas.height || 640;
  const scale = Math.min(1, maxW / Math.max(1, vw));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(vw * scale));
  c.height = Math.max(1, Math.round(vh * scale));
  const ctx = c.getContext('2d');
  try { ctx.drawImage(videoOrCanvas, 0, 0, c.width, c.height); } catch { /* */ }
  const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.84));
  return { blob, width: c.width, height: c.height };
}

async function runPoseOnStepOverlay(step) {
  await requestOrientationPermissionIfNeeded();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1080 }, height: { ideal: 1440 } },
      audio: false,
    });
  } catch {
    toast('Không mở được camera. Hãy dùng nút chọn ảnh/video từ máy.', 'warn');
    return null;
  }

  return new Promise((resolve) => {
    document.getElementById('postureCamOverlay')?.remove();
    const prevOv = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const isVideo = step.mode === 'video';
    const ov = document.createElement('div');
    ov.id = 'postureCamOverlay';
    ov.className = 'photo-cam-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = `
      <div class="cam-topbar">
        <button type="button" class="btn btn--ghost small cam-icon-btn" id="pcClose" aria-label="Đóng">${icon('close', 18)}</button>
        <div class="small" style="font-weight:700;text-align:center;flex:1">${esc(step.title)}</div>
        <button type="button" class="btn btn--ghost small cam-icon-btn" id="pcGuide" aria-label="Hướng dẫn">?</button>
      </div>
      <div class="cam-body">
        <div class="cam-stage">
          <video id="pcVideo" autoplay playsinline muted></video>
          <div class="cam-guides" aria-hidden="true">
            <div class="cam-guide-v"></div>
          </div>
          <div class="cam-countdown" id="pcCountdown" hidden></div>
          <div class="cam-pose-bar" id="camPoseBar" hidden>
            <span class="cam-pose-dot" id="camPoseDot"></span>
            <span id="camPoseMsg">Đang kiểm tra khung hình…</span>
          </div>
        </div>
      </div>
      <div class="cam-controls">
        <div class="row row--between" style="gap:8px;align-items:center">
          <span class="small" style="color:#e4e4e7">${isVideo ? `Quay tối đa ${MAX_VIDEO_SEC} giây (5 nhịp squat)` : 'Đứng gọn trong khung 3:4'}</span>
          <label class="cam-ai-toggle" id="camPoseWrap" hidden>
            <input type="checkbox" id="camPoseChk" checked>
            <span>Kiểm tra tự động</span>
          </label>
        </div>
        <div class="cam-row-shutter" style="justify-content:center;gap:14px">
          <button type="button" class="cam-shutter" id="pcActionBtn" aria-label="${isVideo ? 'Bắt đầu hoặc dừng quay' : 'Chụp ảnh'}">
            <span class="cam-shutter__ring"></span>
          </button>
        </div>
      </div>`;
    document.body.appendChild(ov);

    const videoEl = ov.querySelector('#pcVideo');
    const countdownEl = ov.querySelector('#pcCountdown');
    const actionBtn = ov.querySelector('#pcActionBtn');
    let closed = false;
    let poseRunner = null;
    let recTimer = null;
    let sampleTimer = null;
    let mediaRecorder = null;
    let recording = false;
    const samples = [];

    videoEl.srcObject = stream;
    try { Promise.resolve(videoEl.play()).catch(() => {}); } catch { /* */ }

    const finish = (result) => {
      if (closed) return;
      closed = true;
      if (recTimer) clearInterval(recTimer);
      if (sampleTimer) clearInterval(sampleTimer);
      try { if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop(); } catch { /* */ }
      try { poseRunner?.close?.(); } catch { /* */ }
      try { stream?.getTracks().forEach((t) => t.stop()); } catch { /* */ }
      videoEl.srcObject = null;
      window.removeEventListener('dino:route-leave', onLeave);
      document.body.style.overflow = prevOv;
      ov.remove();
      resolve(result);
    };
    const onLeave = () => finish(null);
    window.addEventListener('dino:route-leave', onLeave);
    ov.querySelector('#pcClose').onclick = () => finish(null);
    ov.querySelector('#pcGuide').onclick = openStanceGuideSheet;

    createPoseChecker({
      overlay: ov,
      videoEl,
      getAngle: () => step.angle,
      isPreview: () => false,
    }).then((runner) => {
      if (closed) { runner?.close?.(); return; }
      poseRunner = runner;
    }).catch(() => {});

    const collectSample = async () => {
      const lm = poseRunner?.getRawLandmarks?.() || (await poseRunner?.detectOnce?.()) || null;
      const { blob } = await compressFrameCanvas(videoEl);
      if (blob) samples.push({ blob, landmarks: lm });
    };

    const stopVideoFlow = async () => {
      if (recTimer) { clearInterval(recTimer); recTimer = null; }
      if (sampleTimer) { clearInterval(sampleTimer); sampleTimer = null; }
      if (!samples.length) await collectSample();
      const picked = pickBottomSquatSample(samples);
      if (!picked?.blob) {
        toast('Không lấy được khung hình từ video.', 'error');
        finish(null);
        return;
      }
      // Trả về khung đáy squat + landmark đã nén (TUYỆT ĐỐI không giữ/tải video gốc lên server)
      finish({
        key: step.key,
        blob: picked.blob,
        landmarks: picked.landmarks || null,
        sampleLandmarks: samples.map((s) => s.landmarks).filter(Boolean),
      });
    };

    actionBtn.onclick = async () => {
      if (!isVideo) {
        let left = 3;
        actionBtn.disabled = true;
        countdownEl.hidden = false;
        countdownEl.textContent = String(left);
        recTimer = setInterval(async () => {
          left -= 1;
          if (left <= 0) {
            clearInterval(recTimer); recTimer = null;
            countdownEl.hidden = true;
            const lm = poseRunner?.getRawLandmarks?.() || (await poseRunner?.detectOnce?.()) || null;
            const { blob } = await compressFrameCanvas(videoEl);
            if (!blob) { finish(null); return; }
            finish({ key: step.key, blob, landmarks: lm, sampleLandmarks: lm ? [lm] : [] });
          } else {
            countdownEl.textContent = String(left);
          }
        }, 1000);
        return;
      }

      if (!recording) {
        recording = true;
        actionBtn.classList.add('is-recording');
        if (typeof MediaRecorder !== 'undefined' && typeof stream.getVideoTracks === 'function' && stream.getVideoTracks().length) {
          try {
            mediaRecorder = new MediaRecorder(stream);
            mediaRecorder.start(500);
          } catch { mediaRecorder = null; }
        }
        await collectSample();
        sampleTimer = setInterval(() => {
          if (!closed && samples.length < 25) collectSample();
        }, 150);
        let left = MAX_VIDEO_SEC;
        countdownEl.hidden = false;
        countdownEl.textContent = `${left}s`;
        recTimer = setInterval(() => {
          left -= 1;
          if (left <= 0) {
            stopVideoFlow();
          } else {
            countdownEl.textContent = `${left}s`;
          }
        }, 1000);
      } else {
        stopVideoFlow();
      }
    };
  });
}

async function sampleVideoFileFallback(file, step) {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    await new Promise((res, rej) => {
      v.onloadeddata = res;
      v.onerror = () => rej(new Error('Không đọc được video.'));
      setTimeout(res, 2500);
    });
    try { v.currentTime = Math.min(2, (v.duration || 3) * 0.45); } catch { /* */ }
    await new Promise((res) => setTimeout(res, 200));
    const { blob } = await compressFrameCanvas(v);
    return { key: step.key, blob, landmarks: null, sampleLandmarks: [] };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function clientAssessmentView({ profile }) {
  clientTabs();
  render('<div class="card center"><p class="muted">Đang tải…</p></div>');

  const [state, exList] = await Promise.all([
    loadClientPostureState(profile.id).catch(() => ({ submission: null, confirmedSub: null, confirmedAssessment: null })),
    loadExercises().catch(() => []),
  ]);

  const draftCaptures = new Map();
  let forceNewWizard = false;

  const paint = () => {
    const pendingSub = state.submission && state.submission.status === 'submitted' && !state.submission.coach_confirmed;
    const confirmed = !forceNewWizard && (state.confirmedSub || state.confirmedAssessment);

    // 1. Màn hình đã gửi, chờ coach xem (TUYỆT ĐỐI KHÔNG hiện số AI)
    if (pendingSub && !forceNewWizard) {
      render(`
        <div class="row row--between" style="margin-bottom:8px">
          <h1 style="margin:0">Kiểm tra tư thế</h1>
          <a class="btn btn--ghost small" href="#/client/body">Hồ sơ</a>
        </div>
        <div class="card" id="clientPostureSentCard">
          <strong>Đã gửi cho coach</strong>
          <p class="muted" style="margin:8px 0 0">Đã gửi cho coach. Coach sẽ xem và gửi bài sửa tư thế cho bạn.</p>
          <div style="margin-top:14px">
            <button type="button" class="btn btn--ghost small" id="btnRetakePosture">Quay / chụp lại lần mới</button>
          </div>
        </div>
      `);
      $('#btnRetakePosture').onclick = () => { forceNewWizard = true; paint(); };
      return;
    }

    // 2. Kết quả đã được Coach xác nhận + khối bài sửa tư thế
    if (confirmed && draftCaptures.size === 0 && state.submission?.status !== 'requested') {
      const ohsa = state.confirmedSub?.coach_ohsa || state.confirmedAssessment?.ohsa || {};
      const coachNote = state.confirmedSub?.coach_summary || state.confirmedAssessment?.coach_summary || state.confirmedAssessment?.note || '';
      const flaggedLabels = Object.entries(ohsa).filter(([, v]) => Boolean(v)).map(([k]) => OHSA_LABELS[k] || k);
      const corrSteps = Object.values(ohsa).some(Boolean)
        ? warmupPlan({ ohsa, sessionType: 'corrective', exercises: exList })
        : [];

      render(`
        <div class="row row--between" style="margin-bottom:8px">
          <h1 style="margin:0">Kiểm tra tư thế</h1>
          <a class="btn btn--ghost small" href="#/client/body">Hồ sơ</a>
        </div>
        <div class="card" id="clientCoachConfirmedCard">
          <strong>Kết quả đánh giá của coach</strong>
          ${coachNote ? `<p style="margin:8px 0 0">${esc(coachNote)}</p>` : '<p class="small muted" style="margin:6px 0 0">Coach đã xem và cập nhật định hướng bài sửa tư thế cho bạn.</p>'}
          ${flaggedLabels.length ? `<div class="chips" style="margin-top:10px">${flaggedLabels.map((l) => `<span class="badge">${esc(l)}</span>`).join('')}</div>` : ''}
        </div>
        ${corrSteps.length ? `
          <div class="card" id="clientCorrectiveBlockCard">
            <strong>Khối bài sửa tư thế gợi ý</strong>
            <p class="small muted" style="margin:4px 0 8px">Tập trước buổi chính 5–8 phút theo 4 bước (Ức chế → Kéo giãn → Kích hoạt → Tích hợp).</p>
            <div class="stack" style="gap:8px">
              ${corrSteps.map((st) => `
                <div>
                  <div class="small"><strong>${esc(STEP_META[st.step]?.label || st.label)}</strong></div>
                  <div class="small muted">${(st.items || []).map((it) => `${esc(exName(it))} (${esc(it.dose)})`).join(' · ')}</div>
                </div>`).join('')}
            </div>
          </div>` : ''}
        <button type="button" class="btn btn--primary btn--block" id="btnStartNewPosture">Thực hiện kiểm tra tư thế mới</button>
      `);
      $('#btnStartNewPosture').onclick = () => { forceNewWizard = true; paint(); };
      return;
    }

    // 3. Wizard 4 bước quay/chụp (KHÔNG hiển thị bất kỳ chỉ số/kết luận AI nào)
    const doneCount = draftCaptures.size;
    const camSupported = hasCameraSupport();
    render(`
      <div class="row row--between" style="margin-bottom:8px;gap:8px">
        <div class="row" style="gap:6px;align-items:center">
          <h1 style="margin:0">Kiểm tra tư thế</h1>
          <button type="button" class="btn btn--ghost small cam-help-btn" id="btnPostureStanceHelp" aria-label="Hướng dẫn cách đứng">?</button>
        </div>
        <a class="btn btn--ghost small" href="#/client/body">Hồ sơ</a>
      </div>
      ${state.submission?.status === 'requested' ? '<div class="card card--flag" id="postureRequestedBanner"><strong>Coach đang chờ bài kiểm tra tư thế của bạn</strong><p class="small muted" style="margin:4px 0 0">Hoàn thành đủ 4 bước bên dưới (~2 phút) để gửi cho Coach xem.</p></div>' : ''}
      <div class="card">
        <p class="small muted" style="margin:0">Hoàn thành đủ 4 bước: đứng thẳng (trước, nghiêng) và squat tay giơ cao (5 lần mỗi góc). Chỉ khung hình tĩnh &amp; số liệu kỹ thuật được gửi kín cho Coach.</p>
      </div>
      <div class="stack" style="gap:10px" id="postureStepList">
        ${POSTURE_CAPTURE_STEPS.map((st) => {
          const cap = draftCaptures.get(st.key);
          const acceptAttr = st.mode === 'video' ? 'video/*' : 'image/*';
          const capAttr = st.mode === 'video' ? ' capture="environment"' : ' capture="user"';
          return `
            <div class="card photo-guide-step" data-posture-step="${st.key}" style="margin:0;align-items:flex-start">
              <div class="photo-guide-step__art">${st.svg}</div>
              <div class="photo-guide-step__copy">
                <div class="row row--between" style="gap:6px;align-items:center">
                  <strong>${esc(st.title)}</strong>
                  ${cap ? '<span class="badge badge--ok">Đã lấy</span>' : ''}
                </div>
                <p class="small muted" style="margin:3px 0 8px">${esc(st.desc)}</p>
                <div class="row" style="gap:8px;flex-wrap:wrap">
                  ${camSupported ? `<button type="button" class="btn btn--primary small" data-capture-step="${st.key}">${st.mode === 'video' ? 'Quay bằng camera' : 'Chụp bằng camera'}</button>` : ''}
                  <label class="btn btn--ghost small" style="margin:0;cursor:pointer">
                    Chọn file
                    <input type="file" accept="${acceptAttr}"${capAttr} data-file-step="${st.key}" style="display:none">
                  </label>
                </div>
              </div>
            </div>`;
        }).join('')}
      </div>
      <button type="button" class="btn btn--primary btn--block" id="btnSubmitPosture" style="margin-top:14px" ${doneCount < 4 ? 'disabled' : ''}>
        ${doneCount < 4 ? `Hoàn thành đủ 4 bước (${doneCount}/4)` : 'Gửi cho coach'}
      </button>
    `);

    $('#btnPostureStanceHelp').onclick = openStanceGuideSheet;

    document.querySelectorAll('[data-capture-step]').forEach((btn) => {
      btn.onclick = async () => {
        const step = POSTURE_CAPTURE_STEPS.find((s) => s.key === btn.dataset.captureStep);
        if (!step) return;
        const res = await runPoseOnStepOverlay(step);
        if (res?.blob) {
          draftCaptures.set(step.key, res);
          paint();
        }
      };
    });

    document.querySelectorAll('[data-file-step]').forEach((inp) => {
      inp.onchange = async () => {
        const f = inp.files?.[0];
        if (!f) return;
        const step = POSTURE_CAPTURE_STEPS.find((s) => s.key === inp.dataset.fileStep);
        if (!step) return;
        try {
          if (step.mode === 'video') {
            const res = await sampleVideoFileFallback(f, step);
            draftCaptures.set(step.key, res);
          } else {
            draftCaptures.set(step.key, { key: step.key, blob: f, landmarks: null, sampleLandmarks: [] });
          }
          paint();
        } catch (err) {
          toast(err?.message || 'Không đọc được tệp.', 'error');
        }
      };
    });

    $('#btnSubmitPosture').onclick = async () => {
      if (draftCaptures.size < 4) return;
      const btn = $('#btnSubmitPosture');
      await busy(btn, async () => {
        try {
          const cStandF = draftCaptures.get('stand_front');
          const cStandS = draftCaptures.get('stand_side');
          const cSqF = draftCaptures.get('squat_front');
          const cSqS = draftCaptures.get('squat_side');

          const standFront = analyzeStandingFront(cStandF?.landmarks);
          const standSide = analyzeStandingSide(cStandS?.landmarks);
          const squatFront = analyzeSquatFront(cSqF?.landmarks);
          const squatSide = analyzeSquatSide(cSqS?.landmarks);
          const { metrics, flags } = evaluatePostureMetrics({ standFront, standSide, squatFront, squatSide });

          const landmarksSummary = {};
          for (const [k, cap] of draftCaptures.entries()) {
            const comp = compactLandmarks(cap.landmarks);
            if (comp) landmarksSummary[k] = comp;
          }

          await submitClientPosture({
            clientId: profile.id,
            existingRequestedId: state.submission?.status === 'requested' ? state.submission.id : null,
            frames: [...draftCaptures.values()].map((c) => ({ key: c.key, blob: c.blob })),
            metrics,
            landmarksSummary,
            flags,
          });

          draftCaptures.clear();
          state.submission = { status: 'submitted', coach_confirmed: false };
          forceNewWizard = false;
          toast('Đã gửi cho coach.');
          paint();
        } catch (err) {
          toast(err?.message || 'Không gửi được đánh giá tư thế.', 'error');
        }
      });
    };
  };

  paint();
}
