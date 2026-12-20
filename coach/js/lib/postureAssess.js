// DINO-070 — Phân tích góc & chỉ số tư thế trên MediaPipe Pose landmarks (hàm thuần, KHÔNG dùng mạng)

export const POSTURE_THRESHOLDS = Object.freeze({
  footTurnoutDeg: 15,      // > 15° xoay ngoài
  fppaValgusDeg: 10,       // > 10° gối đổ vào (FPPA)
  weightShiftPct: 8,       // > 8% lệch trọng tâm ngang
  trunkShinDiffDeg: 12,    // thân đổ trước nhiều hơn cẳng chân > 12°
  lowBackExtensionDeg: 15, // lệch góc cột sống - đùi / võng lưng proxy > 15°
  armsForwardDeg: 20,      // cánh tay rơi về trước so với thân > 20°
  shoulderTiltDeg: 3.5,    // lệch vai đứng thẳng > 3.5°
  pelvicTiltDeg: 3.5,      // lệch hông đứng thẳng > 3.5°
  forwardHeadDeg: 20,      // đầu đưa trước (tai-vai so với phương đứng) > 20°
});

export const CONFIDENCE_MIN_VIS = 0.45;
export const OVERRIDE_LEVELS = ['mild', 'moderate', 'severe'];

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function round1(n) {
  return Math.round(Number(n) * 10) / 10;
}

function validPt(p) {
  if (!p || typeof p !== 'object') return false;
  const x = num(p.x);
  const y = num(p.y);
  if (x == null || y == null) return false;
  if (p.visibility != null && Number(p.visibility) < CONFIDENCE_MIN_VIS) return false;
  return true;
}

function avgConfidence(pts = []) {
  const vals = pts.map((p) => (p?.visibility != null ? Number(p.visibility) : (validPt(p) ? 0.85 : 0)))
    .filter((v) => Number.isFinite(v));
  if (!vals.length) return 0;
  return round1(Math.max(0, Math.min(1, vals.reduce((a, b) => a + b, 0) / vals.length)) * 100) / 100;
}

function clampDeg(deg, max = 90) {
  if (!Number.isFinite(deg)) return null;
  return Math.max(-max, Math.min(max, round1(deg)));
}

/**
 * Góc bàn chân xoay ngoài (độ) trong góc nhìn trước từ cổ chân -> mũi chân.
 * Trong ảnh nhìn trước (MediaPipe): mũi chân xoay ngoài hướng ra xa đường giữa cơ thể (góc lệch so với trục đứng).
 */
export function calcFootTurnoutDeg(ankle, footIndex) {
  if (!validPt(ankle) || !validPt(footIndex)) return null;
  const dx = Math.abs(footIndex.x - ankle.x);
  const dy = Math.max(0.02, Math.abs(footIndex.y - ankle.y));
  const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
  return clampDeg(Math.min(45, deg), 45);
}

/**
 * Frontal Plane Projection Angle (FPPA, độ) cho khớp gối:
 * Góc lệch trong mặt phẳng trán giữa đùi (hip -> knee) và cẳng chân (knee -> ankle).
 * Dương (> 0) = gối đổ vào trong (valgus); 0 = thẳng trục.
 * `side`: 'left' | 'right', `midHipX`: X đường giữa hông để xác định hướng vào trong (medial).
 */
export function calcFppaDeg(hip, knee, ankle, side = 'left', midHipX = null) {
  if (!validPt(hip) || !validPt(knee) || !validPt(ankle)) return null;
  const v1x = hip.x - knee.x;
  const v1y = hip.y - knee.y;
  const v2x = ankle.x - knee.x;
  const v2y = ankle.y - knee.y;
  const n1 = Math.hypot(v1x, v1y);
  const n2 = Math.hypot(v2x, v2y);
  if (n1 < 1e-4 || n2 < 1e-4) return null;

  // Khi duỗi thẳng, v1 và v2 ngược hướng (góc 180°). Độ lệch = 180° - angle(v1, v2)
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (n1 * n2)));
  const interiorDeg = (Math.acos(cos) * 180) / Math.PI;
  const deflection = Math.max(0, 180 - interiorDeg);

  // Kiểm tra gối có lệch vào phía đường giữa so với đoạn thẳng hip-ankle không
  const denomY = ankle.y - hip.y;
  const t = Math.abs(denomY) > 1e-4 ? (knee.y - hip.y) / denomY : 0.5;
  const lineX = hip.x + t * (ankle.x - hip.x);
  const centerX = num(midHipX) ?? (side === 'left' ? lineX - 0.1 : lineX + 0.1);
  const toCenterBefore = Math.abs(lineX - centerX);
  const toCenterKnee = Math.abs(knee.x - centerX);
  const isValgus = toCenterKnee <= toCenterBefore + 1e-4;
  return round1(isValgus ? deflection : -deflection);
}

/**
 * Độ lệch trọng tâm ngang (%) khi squat nhìn trước:
 * Chênh giữa tâm 2 hông và tâm 2 cổ chân chia cho khoảng cách 2 cổ chân.
 * > 0: lệch sang phải ảnh (bên trái người tập); < 0: lệch sang trái ảnh.
 */
export function calcWeightShiftPct(leftHip, rightHip, leftAnkle, rightAnkle) {
  if (!validPt(leftHip) || !validPt(rightHip) || !validPt(leftAnkle) || !validPt(rightAnkle)) return null;
  const hipMidX = (leftHip.x + rightHip.x) / 2;
  const ankleMidX = (leftAnkle.x + rightAnkle.x) / 2;
  const stanceW = Math.max(0.05, Math.abs(leftAnkle.x - rightAnkle.x), Math.abs(leftHip.x - rightHip.x));
  return round1(((hipMidX - ankleMidX) / stanceW) * 100);
}

/**
 * Độ chênh góc thân và cẳng chân khi squat nhìn nghiêng (độ):
 * trunkLean - shinLean (> 0 nghĩa là thân đổ trước nhiều hơn cẳng chân).
 */
export function calcTrunkShinLeanDeg(shoulder, hip, knee, ankle) {
  if (!validPt(shoulder) || !validPt(hip) || !validPt(knee) || !validPt(ankle)) return null;
  const trunkAngle = (Math.atan2(Math.abs(shoulder.x - hip.x), Math.max(1e-4, hip.y - shoulder.y)) * 180) / Math.PI;
  const shinAngle = (Math.atan2(Math.abs(knee.x - ankle.x), Math.max(1e-4, ankle.y - knee.y)) * 180) / Math.PI;
  return round1(trunkAngle - shinAngle);
}

/**
 * Góc ước lượng võng / gập thắt lưng từ góc hông-thân-tai khi squat nghiêng.
 * Dương lớn: gập hông sâu kết hợp dựng ngực quá mức (anterior pelvic tilt / võng lưng).
 */
export function calcLowBackArchProxyDeg(shoulder, hip, knee) {
  if (!validPt(shoulder) || !validPt(hip) || !validPt(knee)) return null;
  const trunkTilt = (Math.atan2(Math.abs(shoulder.x - hip.x), Math.max(1e-4, hip.y - shoulder.y)) * 180) / Math.PI;
  const hipAngleRad = Math.atan2(Math.abs(knee.x - hip.x), Math.max(1e-4, knee.y - hip.y));
  const thighTilt = (hipAngleRad * 180) / Math.PI;
  // Khi thân gập sâu tương đối nhưng lưng trên vươn thẳng (thighTilt >> trunkTilt với góc gập nhỏ)
  return round1(Math.max(0, thighTilt - trunkTilt - 15));
}

/**
 * Góc cánh tay đổ về trước so với đường trục thân ở vị trí dưới/đỉnh squat (độ).
 */
export function calcArmsForwardDeg(shoulder, elbow, hip) {
  if (!validPt(shoulder) || !validPt(elbow) || !validPt(hip)) return null;
  // Vector ngược trục thân (hip -> shoulder hướng lên qua đầu)
  const ux = shoulder.x - hip.x;
  const uy = shoulder.y - hip.y;
  // Vector cánh tay (shoulder -> elbow)
  const ax = elbow.x - shoulder.x;
  const ay = elbow.y - shoulder.y;
  const nu = Math.hypot(ux, uy);
  const na = Math.hypot(ax, ay);
  if (nu < 1e-4 || na < 1e-4) return null;
  const cos = Math.max(-1, Math.min(1, (ux * ax + uy * ay) / (nu * na)));
  return round1((Math.acos(cos) * 180) / Math.PI);
}

/** Độ nghiêng vai hoặc khung chậu (độ so với phương ngang). */
export function calcStandingTiltDeg(leftPt, rightPt) {
  if (!validPt(leftPt) || !validPt(rightPt)) return null;
  const dx = Math.abs(leftPt.x - rightPt.x);
  const dy = Math.abs(leftPt.y - rightPt.y);
  if (dx < 0.02) return null;
  return round1((Math.atan2(dy, dx) * 180) / Math.PI);
}

/** Góc đầu đưa về trước (tai so với vai theo phương thẳng đứng, ảnh nghiêng). */
export function calcForwardHeadDeg(ear, shoulder) {
  if (!validPt(ear) || !validPt(shoulder)) return null;
  const dx = Math.abs(ear.x - shoulder.x);
  const dy = Math.max(0.02, shoulder.y - ear.y);
  return round1((Math.atan2(dx, dy) * 180) / Math.PI);
}

function pickSideLandmarks(lm) {
  if (!Array.isArray(lm) || lm.length < 29) return null;
  const rScore = (lm[12]?.visibility ?? 0) + (lm[24]?.visibility ?? 0) + (lm[26]?.visibility ?? 0);
  const lScore = (lm[11]?.visibility ?? 0) + (lm[23]?.visibility ?? 0) + (lm[25]?.visibility ?? 0);
  const useRight = rScore >= lScore;
  return {
    ear: useRight ? lm[8] : lm[7],
    shoulder: useRight ? lm[12] : lm[11],
    elbow: useRight ? lm[14] : lm[13],
    hip: useRight ? lm[24] : lm[23],
    knee: useRight ? lm[26] : lm[25],
    ankle: useRight ? lm[28] : lm[27],
    footIndex: useRight ? lm[32] : lm[31],
  };
}

export function analyzeStandingFront(lm) {
  if (!Array.isArray(lm) || lm.length < 29) return null;
  const shoulderTiltDeg = calcStandingTiltDeg(lm[11], lm[12]);
  const pelvicTiltDeg = calcStandingTiltDeg(lm[23], lm[24]);
  const weightShiftPct = calcWeightShiftPct(lm[23], lm[24], lm[27], lm[28]);
  return {
    shoulderTiltDeg,
    pelvicTiltDeg,
    weightShiftPct,
    confidence: avgConfidence([lm[11], lm[12], lm[23], lm[24], lm[27], lm[28]]),
  };
}

export function analyzeStandingSide(lm) {
  const s = pickSideLandmarks(lm);
  if (!s) return null;
  const forwardHeadDeg = calcForwardHeadDeg(s.ear, s.shoulder);
  return {
    forwardHeadDeg,
    confidence: avgConfidence([s.ear, s.shoulder, s.hip]),
  };
}

function hipDepthScore(lm) {
  if (!Array.isArray(lm) || lm.length < 27) return -1;
  const lhY = num(lm[23]?.y);
  const rhY = num(lm[24]?.y);
  const lkY = num(lm[25]?.y);
  const rkY = num(lm[26]?.y);
  if (lhY == null || rhY == null || lkY == null || rkY == null) return -1;
  const hipY = (lhY + rhY) / 2;
  const kneeY = (lkY + rkY) / 2;
  // Giá trị Y lớn nghĩa là hông hạ thấp gần đầu gối hơn (đáy squat)
  return hipY / Math.max(0.1, kneeY);
}

/** Chọn khung hình đáy squat (hông thấp nhất) hoặc đỉnh squat từ danh sách mẫu { landmarks, dataUrl }. */
export function pickBottomSquatSample(samples = []) {
  const valid = (samples || []).filter((s) => Array.isArray(s?.landmarks));
  if (!valid.length) return samples[0] || null;
  return valid.reduce((best, cur) => (hipDepthScore(cur.landmarks) > hipDepthScore(best.landmarks) ? cur : best), valid[0]);
}

export function analyzeSquatFront(lm) {
  if (!Array.isArray(lm) || lm.length < 29) return null;
  const midHipX = (validPt(lm[23]) && validPt(lm[24])) ? (lm[23].x + lm[24].x) / 2 : null;
  const footLeftDeg = calcFootTurnoutDeg(lm[27], lm[31]);
  const footRightDeg = calcFootTurnoutDeg(lm[28], lm[32]);
  const fppaLeftDeg = calcFppaDeg(lm[23], lm[25], lm[27], 'left', midHipX);
  const fppaRightDeg = calcFppaDeg(lm[24], lm[26], lm[28], 'right', midHipX);
  const weightShiftPct = calcWeightShiftPct(lm[23], lm[24], lm[27], lm[28]);
  return {
    footLeftDeg,
    footRightDeg,
    fppaLeftDeg,
    fppaRightDeg,
    weightShiftPct,
    confidence: avgConfidence([lm[23], lm[24], lm[25], lm[26], lm[27], lm[28]]),
  };
}

export function analyzeSquatSide(lm) {
  const s = pickSideLandmarks(lm);
  if (!s) return null;
  const trunkShinDiffDeg = calcTrunkShinLeanDeg(s.shoulder, s.hip, s.knee, s.ankle);
  const lowBackArchDeg = calcLowBackArchProxyDeg(s.shoulder, s.hip, s.knee);
  const armsForwardDeg = calcArmsForwardDeg(s.shoulder, s.elbow, s.hip);
  return {
    trunkShinDiffDeg,
    lowBackArchDeg,
    armsForwardDeg,
    confidence: avgConfidence([s.shoulder, s.elbow, s.hip, s.knee, s.ankle]),
  };
}

/** Tổng hợp toàn bộ chỉ số & gắn cờ theo POSTURE_THRESHOLDS cho Coach xem. */
export function evaluatePostureMetrics({ standFront = null, standSide = null, squatFront = null, squatSide = null } = {}) {
  const T = POSTURE_THRESHOLDS;
  const sf = standFront || {};
  const ss = standSide || {};
  const qf = squatFront || {};
  const qs = squatSide || {};

  const maxFoot = Math.max(qf.footLeftDeg ?? 0, qf.footRightDeg ?? 0);
  const maxFppa = Math.max(qf.fppaLeftDeg ?? 0, qf.fppaRightDeg ?? 0);
  const absShift = Math.abs(qf.weightShiftPct ?? sf.weightShiftPct ?? 0);

  const flags = {
    feet_turn_out: (qf.footLeftDeg != null || qf.footRightDeg != null) && maxFoot > T.footTurnoutDeg,
    knees_in: (qf.fppaLeftDeg != null || qf.fppaRightDeg != null) && maxFppa > T.fppaValgusDeg,
    asymmetric_shift: (qf.weightShiftPct != null || sf.weightShiftPct != null) && absShift > T.weightShiftPct,
    forward_lean: qs.trunkShinDiffDeg != null && qs.trunkShinDiffDeg > T.trunkShinDiffDeg,
    low_back_arch: qs.lowBackArchDeg != null && qs.lowBackArchDeg > T.lowBackExtensionDeg,
    arms_forward: qs.armsForwardDeg != null && qs.armsForwardDeg > T.armsForwardDeg,
    shoulder_tilt: sf.shoulderTiltDeg != null && sf.shoulderTiltDeg > T.shoulderTiltDeg,
    pelvic_tilt: sf.pelvicTiltDeg != null && sf.pelvicTiltDeg > T.pelvicTiltDeg,
    forward_head: ss.forwardHeadDeg != null && ss.forwardHeadDeg > T.forwardHeadDeg,
  };

  const metrics = {
    foot_left_deg: qf.footLeftDeg ?? null,
    foot_right_deg: qf.footRightDeg ?? null,
    fppa_left_deg: qf.fppaLeftDeg ?? null,
    fppa_right_deg: qf.fppaRightDeg ?? null,
    weight_shift_pct: qf.weightShiftPct ?? sf.weightShiftPct ?? null,
    trunk_shin_diff_deg: qs.trunkShinDiffDeg ?? null,
    low_back_arch_deg: qs.lowBackArchDeg ?? null,
    arms_forward_deg: qs.armsForwardDeg ?? null,
    shoulder_tilt_deg: sf.shoulderTiltDeg ?? null,
    pelvic_tilt_deg: sf.pelvicTiltDeg ?? null,
    forward_head_deg: ss.forwardHeadDeg ?? null,
    confidence: {
      stand_front: sf.confidence ?? null,
      stand_side: ss.confidence ?? null,
      squat_front: qf.confidence ?? null,
      squat_side: qs.confidence ?? null,
    },
  };

  const ohsaDefaults = {
    feet_turn_out: Boolean(flags.feet_turn_out),
    knees_in: Boolean(flags.knees_in),
    forward_lean: Boolean(flags.forward_lean),
    low_back_arch: Boolean(flags.low_back_arch),
    arms_forward: Boolean(flags.arms_forward),
  };

  return { metrics, flags, ohsaDefaults };
}

/** Nén 33 landmark xuống chỉ 12 khớp chính (x, y làm tròn 3 chữ số) để tiết kiệm dung lượng. */
export function compactLandmarks(lm) {
  if (!Array.isArray(lm)) return null;
  const keep = [0, 7, 8, 11, 12, 13, 14, 23, 24, 25, 26, 27, 28, 31, 32];
  const out = {};
  for (const idx of keep) {
    const p = lm[idx];
    if (!p) continue;
    out[idx] = {
      x: Math.round(Number(p.x) * 1000) / 1000,
      y: Math.round(Number(p.y) * 1000) / 1000,
      v: p.visibility != null ? Math.round(Number(p.visibility) * 100) / 100 : 1,
    };
  }
  return out;
}

const BONE_PAIRS = [
  [7, 11], [8, 12], [11, 12], [11, 13], [12, 14],
  [11, 23], [12, 24], [23, 24], [23, 25], [24, 26],
  [25, 27], [26, 28], [27, 31], [28, 32],
];

/** Vẽ SVG đường trục khớp đè lên ảnh khung hình phía Coach. */
export function renderPoseOverlaySvg(compactLm) {
  if (!compactLm || typeof compactLm !== 'object') return '';
  const getPt = (idx) => compactLm[idx] || compactLm[String(idx)] || null;
  const lines = [];
  for (const [a, b] of BONE_PAIRS) {
    const pa = getPt(a);
    const pb = getPt(b);
    if (!pa || !pb || (pa.v != null && pa.v < 0.35) || (pb.v != null && pb.v < 0.35)) continue;
    lines.push(`<line x1="${pa.x * 100}" y1="${pa.y * 100}" x2="${pb.x * 100}" y2="${pb.y * 100}" stroke="#38bdf8" stroke-width="0.9" stroke-linecap="round"/>`);
  }
  const dots = Object.values(compactLm)
    .filter((p) => p && (p.v == null || p.v >= 0.35))
    .map((p) => `<circle cx="${p.x * 100}" cy="${p.y * 100}" r="1.4" fill="#facc15"/>`)
    .join('');
  return `<svg class="posture-lm-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines.join('')}${dots}</svg>`;
}

const STEP_SVG_ATTR = 'viewBox="0 0 88 68" width="80" height="62" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const POSTURE_CAPTURE_STEPS = [
  {
    key: 'stand_front',
    mode: 'photo',
    angle: 'front',
    title: '1. Ảnh đứng thẳng mặt trước',
    desc: 'Chân rộng bằng vai, mũi chân hướng thẳng, tay thả lỏng tự nhiên.',
    svg: `<svg ${STEP_SVG_ATTR}><circle cx="44" cy="12" r="5"/><path d="M32 22h24l2 18h-6v20h-5V42h-6v18h-5V40h-6z"/></svg>`,
  },
  {
    key: 'stand_side',
    mode: 'photo',
    angle: 'side',
    title: '2. Ảnh đứng thẳng nghiêng phải',
    desc: 'Quay người sang phải 90°, nhìn thẳng phía trước, thả lỏng hai tay.',
    svg: `<svg ${STEP_SVG_ATTR}><circle cx="45" cy="12" r="5"/><path d="M40 21h9l1 18-1 21h-8l1-21z"/><path d="M49 24l4 15"/></svg>`,
  },
  {
    key: 'squat_front',
    mode: 'video',
    angle: 'front',
    title: '3. Video Squat mặt trước (5 lần · ≤ 15s)',
    desc: 'Hai tay duỗi thẳng qua đầu, squat tự nhiên 5 nhịp chậm rãi trong 15 giây.',
    svg: `<svg ${STEP_SVG_ATTR}><path d="M34 6l4 16M54 6l-4 16"/><circle cx="44" cy="18" r="4.5"/><path d="M37 25h14l4 14-8 8v13h-6V47l-8-8z"/></svg>`,
  },
  {
    key: 'squat_side',
    mode: 'video',
    angle: 'side',
    title: '4. Video Squat nghiêng phải (5 lần · ≤ 15s)',
    desc: 'Quay nghiêng 90°, tay giơ cao qua đầu, squat 5 nhịp hết biên độ tự nhiên.',
    svg: `<svg ${STEP_SVG_ATTR}><path d="M48 6l-4 16"/><circle cx="44" cy="17" r="4.5"/><path d="M40 24h7l6 15-8 8v13h-5V47l-5-9z"/></svg>`,
  },
];

export const POSTURE_AI_METRICS_META = [
  { key: 'feet_turn_out', label: 'Bàn chân xoay ngoài', view: 'Squat trước', unit: '°', thresholdLabel: `> ${POSTURE_THRESHOLDS.footTurnoutDeg}°`, ohsaKey: 'feet_turn_out', readMetric: (m) => `T ${m.foot_left_deg ?? '–'}° / P ${m.foot_right_deg ?? '–'}°`, confKey: 'squat_front' },
  { key: 'knees_in', label: 'Gối đổ vào (FPPA)', view: 'Squat trước', unit: '°', thresholdLabel: `> ${POSTURE_THRESHOLDS.fppaValgusDeg}°`, ohsaKey: 'knees_in', readMetric: (m) => `T ${m.fppa_left_deg ?? '–'}° / P ${m.fppa_right_deg ?? '–'}°`, confKey: 'squat_front' },
  { key: 'asymmetric_shift', label: 'Dồn trọng tâm lệch bên', view: 'Squat trước', unit: '%', thresholdLabel: `> ${POSTURE_THRESHOLDS.weightShiftPct}%`, ohsaKey: null, readMetric: (m) => m.weight_shift_pct != null ? `${m.weight_shift_pct}%` : '–', confKey: 'squat_front' },
  { key: 'forward_lean', label: 'Thân đổ trước so với cẳng chân', view: 'Squat nghiêng', unit: '°', thresholdLabel: `> ${POSTURE_THRESHOLDS.trunkShinDiffDeg}°`, ohsaKey: 'forward_lean', readMetric: (m) => m.trunk_shin_diff_deg != null ? `+${m.trunk_shin_diff_deg}°` : '–', confKey: 'squat_side' },
  { key: 'low_back_arch', label: 'Võng / gập thắt lưng', view: 'Squat nghiêng', unit: '°', thresholdLabel: `> ${POSTURE_THRESHOLDS.lowBackExtensionDeg}°`, ohsaKey: 'low_back_arch', readMetric: (m) => m.low_back_arch_deg != null ? `${m.low_back_arch_deg}°` : '–', confKey: 'squat_side' },
  { key: 'arms_forward', label: 'Tay đổ về trước', view: 'Squat nghiêng', unit: '°', thresholdLabel: `> ${POSTURE_THRESHOLDS.armsForwardDeg}°`, ohsaKey: 'arms_forward', readMetric: (m) => m.arms_forward_deg != null ? `${m.arms_forward_deg}°` : '–', confKey: 'squat_side' },
  { key: 'shoulder_tilt', label: 'Vai lệch đứng thẳng', view: 'Đứng trước', unit: '°', thresholdLabel: `> ${POSTURE_THRESHOLDS.shoulderTiltDeg}°`, ohsaKey: null, readMetric: (m) => m.shoulder_tilt_deg != null ? `${m.shoulder_tilt_deg}°` : '–', confKey: 'stand_front' },
  { key: 'pelvic_tilt', label: 'Khung chậu lệch đứng thẳng', view: 'Đứng trước', unit: '°', thresholdLabel: `> ${POSTURE_THRESHOLDS.pelvicTiltDeg}°`, ohsaKey: null, readMetric: (m) => m.pelvic_tilt_deg != null ? `${m.pelvic_tilt_deg}°` : '–', confKey: 'stand_front' },
  { key: 'forward_head', label: 'Đầu đưa trước (tai–vai)', view: 'Đứng nghiêng', unit: '°', thresholdLabel: `> ${POSTURE_THRESHOLDS.forwardHeadDeg}°`, ohsaKey: null, readMetric: (m) => m.forward_head_deg != null ? `${m.forward_head_deg}°` : '–', confKey: 'stand_side' },
];

export function applyCoachOverridesToOhsa(flags = {}, overrides = {}) {
  const keys = ['feet_turn_out', 'knees_in', 'forward_lean', 'low_back_arch', 'arms_forward'];
  const out = {};
  for (const k of keys) {
    const ov = overrides?.[k];
    if (ov && typeof ov.checked === 'boolean') out[k] = ov.checked;
    else if (ov?.verdict === 'wrong') out[k] = false;
    else if (ov?.verdict === 'ok') out[k] = true;
    else if (ov?.verdict === 'edit') out[k] = true;
    else out[k] = Boolean(flags?.[k]);
  }
  return out;
}
