// DINO-070 — Unit tests: góc bàn chân, FPPA, góc thân/cẳng chân, tai-vai, ngưỡng đánh dấu, phân quyền client/coach
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');

const {
  POSTURE_THRESHOLDS,
  calcFootTurnoutDeg,
  calcFppaDeg,
  calcWeightShiftPct,
  calcTrunkShinLeanDeg,
  calcForwardHeadDeg,
  calcStandingTiltDeg,
  calcArmsForwardDeg,
  evaluatePostureMetrics,
  applyCoachOverridesToOhsa,
  pickBottomSquatSample,
} = await import('../../coach/js/lib/postureAssess.js');

test('DINO-070: calcFootTurnoutDeg tính chính xác góc bàn chân xoay ngoài & ngưỡng > 15°', () => {
  // Thẳng trục (dx = 0) -> 0°
  assert.equal(calcFootTurnoutDeg({ x: 0.4, y: 0.85 }, { x: 0.4, y: 0.95 }), 0);
  // 45° -> tan(45°) = 1 (dx = 0.05, dy = 0.05) -> 45°
  assert.equal(calcFootTurnoutDeg({ x: 0.4, y: 0.85 }, { x: 0.45, y: 0.90 }), 45);
  // ~18.4° (> 15° ngưỡng): dx = 0.033, dy = 0.1
  const deg = calcFootTurnoutDeg({ x: 0.4, y: 0.80 }, { x: 0.433, y: 0.90 });
  assert.ok(deg > POSTURE_THRESHOLDS.footTurnoutDeg && deg < 22, `got ${deg}`);
});

test('DINO-070: calcFppaDeg (FPPA) phát hiện gối đổ vào > 10° và phân biệt trục thẳng', () => {
  // Thẳng hàng -> ~0°
  assert.equal(calcFppaDeg({ x: 0.4, y: 0.5 }, { x: 0.4, y: 0.7 }, { x: 0.4, y: 0.9 }, 'left', 0.5), 0);

  // Gối trái lệch vào phía đường giữa (midHipX = 0.5): knee.x = 0.46 (> 0.4) -> FPPA dương > 10°
  const fppaIn = calcFppaDeg({ x: 0.38, y: 0.5 }, { x: 0.46, y: 0.7 }, { x: 0.38, y: 0.9 }, 'left', 0.5);
  assert.ok(fppaIn > POSTURE_THRESHOLDS.fppaValgusDeg && fppaIn < 50, `expected FPPA > 10, got ${fppaIn}`);

  // Gối lệch ra ngoài (varus): âm
  const fppaOut = calcFppaDeg({ x: 0.38, y: 0.5 }, { x: 0.33, y: 0.7 }, { x: 0.38, y: 0.9 }, 'left', 0.5);
  assert.ok(fppaOut < 0, `expected negative varus, got ${fppaOut}`);
});

test('DINO-070: calcTrunkShinLeanDeg & calcForwardHeadDeg tính đúng góc thân/cẳng chân và tai-vai', () => {
  // Thân song song cẳng chân (cùng độ nghiêng 20°) -> diff = 0°
  const parallel = calcTrunkShinLeanDeg(
    { x: 0.54, y: 0.3 }, { x: 0.50, y: 0.5 },
    { x: 0.54, y: 0.7 }, { x: 0.50, y: 0.9 },
  );
  assert.equal(parallel, 0);

  // Thân đổ nhiều về trước (45°) trong khi cẳng chân dựng đứng (~5°) -> diff ~40° > 12°
  const leaning = calcTrunkShinLeanDeg(
    { x: 0.70, y: 0.3 }, { x: 0.50, y: 0.5 },
    { x: 0.52, y: 0.7 }, { x: 0.50, y: 0.9 },
  );
  assert.ok(leaning > POSTURE_THRESHOLDS.trunkShinDiffDeg, `expected > 12, got ${leaning}`);

  // Tai thẳng hàng vai -> ~0°
  assert.equal(calcForwardHeadDeg({ x: 0.50, y: 0.15 }, { x: 0.50, y: 0.30 }), 0);
  // Tai đưa trước mạnh (~26.6° > 20°)
  const fh = calcForwardHeadDeg({ x: 0.55, y: 0.20 }, { x: 0.50, y: 0.30 });
  assert.ok(fh > POSTURE_THRESHOLDS.forwardHeadDeg, `expected > 20, got ${fh}`);

  // Vai lệch & cánh tay đổ trước
  assert.ok(calcStandingTiltDeg({ x: 0.3, y: 0.25 }, { x: 0.7, y: 0.25 }) === 0);
  assert.ok(calcArmsForwardDeg({ x: 0.5, y: 0.3 }, { x: 0.65, y: 0.3 }, { x: 0.5, y: 0.5 }) > 60);
  assert.equal(calcWeightShiftPct({ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }, { x: 0.4, y: 0.9 }, { x: 0.6, y: 0.9 }), 0);
});

test('DINO-070: evaluatePostureMetrics gắn cờ theo POSTURE_THRESHOLDS & applyCoachOverridesToOhsa hoạt động đúng', () => {
  const res = evaluatePostureMetrics({
    standFront: { shoulderTiltDeg: 5.0, pelvicTiltDeg: 1.5, weightShiftPct: 2, confidence: 0.9 },
    standSide: { forwardHeadDeg: 25.0, confidence: 0.85 },
    squatFront: { footLeftDeg: 18, footRightDeg: 10, fppaLeftDeg: 14, fppaRightDeg: 5, weightShiftPct: 10, confidence: 0.88 },
    squatSide: { trunkShinDiffDeg: 16, lowBackArchDeg: 4, armsForwardDeg: 25, confidence: 0.8 },
  });

  assert.equal(res.flags.feet_turn_out, true);
  assert.equal(res.flags.knees_in, true);
  assert.equal(res.flags.asymmetric_shift, true);
  assert.equal(res.flags.forward_lean, true);
  assert.equal(res.flags.low_back_arch, false);
  assert.equal(res.flags.arms_forward, true);
  assert.equal(res.flags.shoulder_tilt, true);
  assert.equal(res.flags.pelvic_tilt, false);
  assert.equal(res.flags.forward_head, true);

  // Coach phủ quyết "Sai" cho knees_in và xác nhận lại
  const finalOhsa = applyCoachOverridesToOhsa(res.flags, { knees_in: { verdict: 'wrong', checked: false } });
  assert.equal(finalOhsa.knees_in, false);
  assert.equal(finalOhsa.feet_turn_out, true);

  // pickBottomSquatSample chọn khung có hông hạ thấp nhất (y lớn nhất so với gối)
  const topSample = { id: 'top', landmarks: Array.from({ length: 30 }, () => ({ x: 0.5, y: 0.5 })) };
  topSample.landmarks[23] = { x: 0.4, y: 0.50 }; topSample.landmarks[24] = { x: 0.6, y: 0.50 };
  topSample.landmarks[25] = { x: 0.4, y: 0.72 }; topSample.landmarks[26] = { x: 0.6, y: 0.72 };
  const botSample = { id: 'bot', landmarks: Array.from({ length: 30 }, () => ({ x: 0.5, y: 0.5 })) };
  botSample.landmarks[23] = { x: 0.4, y: 0.73 }; botSample.landmarks[24] = { x: 0.6, y: 0.73 };
  botSample.landmarks[25] = { x: 0.4, y: 0.74 }; botSample.landmarks[26] = { x: 0.6, y: 0.74 };
  assert.equal(pickBottomSquatSample([topSample, botSample]).id, 'bot');
});

test('DINO-070: Bảo mật — client UI không query bảng AI & SQL migration 0034 khóa SELECT của khách', () => {
  const clientViewSrc = fs.readFileSync(path.join(ROOT, 'coach/js/views/client/assessment.js'), 'utf8');
  assert.ok(!clientViewSrc.includes('posture_ai_results'), 'Client view must NEVER read posture_ai_results');
  assert.ok(!clientViewSrc.includes('renderPoseOverlaySvg'), 'Client view must NOT draw AI skeleton');
  assert.ok(!clientViewSrc.includes('POSTURE_AI_METRICS_META'), 'Client view must NOT reference coach AI metrics table');
  assert.ok(!clientViewSrc.includes('service_role'), 'Must not use service_role');

  const sql = fs.readFileSync(path.join(ROOT, 'supabase/migrations/0034_assessments.sql'), 'utf8');
  assert.ok(sql.includes('posture_ai_results_client_insert'));
  assert.ok(!sql.includes('posture_ai_results_client_select'), 'Client must have ZERO select policy on posture_ai_results');
  assert.ok(sql.includes('posture_frames_client_insert'));
  assert.ok(!sql.includes('posture_frames_client_select'));
  assert.ok(sql.includes("case when bucket_id = 'posture_frames' and private.is_coach()"), '0034 posture_frames_coach_all must use CASE');

  const storeSrc = fs.readFileSync(path.join(ROOT, 'coach/js/lib/postureStore.js'), 'utf8');
  assert.ok(storeSrc.includes('upsert: false'), 'uploadPostureFrame must use upsert: false');
  assert.ok(storeSrc.includes('Date.now()'), 'uploadPostureFrame must use unique timestamped filename');
  const submitBlock = storeSrc.slice(storeSrc.indexOf('export async function submitClientPosture'), storeSrc.indexOf('export async function requestPostureFromClient'));
  assert.ok(submitBlock.includes("from('posture_ai_results').insert("));
  assert.ok(!submitBlock.includes('.select('), 'submitClientPosture must not chain .select() after insert');

  for (const m of ['0033_photo_landmarks.sql', '0034_assessments.sql', '0035_monthly_reports.sql']) {
    const mSrc = fs.readFileSync(path.join(ROOT, 'supabase/migrations', m), 'utf8');
    assert.ok(mSrc.includes('Đã chạy trên production 19–20/12/2026 — không chạy lại.'), `${m} missing production header`);
  }
});
