// DINO-070 — Đọc/ghi bài đánh giá tư thế (chỉ coach đọc kết quả & khung hình AI; khách chỉ thấy kết luận đã xác nhận)
import { sb } from '../supabaseClient.js';
import { warmupPlan } from './prehab.js';
import { notifyEvent } from './push.js';
import { emitBadgeRefresh } from './appBadge.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
const uid = () => crypto.randomUUID?.() || `${Date.now()}_${Math.random().toString(16).slice(2)}`;

/** Tải trạng thái đánh giá tư thế phía khách (TUYỆT ĐỐI không query bảng posture_ai_results hay khung hình AI). */
export async function loadClientPostureState(clientId) {
  if (!clientId) return { submission: null, confirmedAssessment: null };
  const db = await sb();
  const [{ data: subs }, { data: ass }] = await Promise.all([
    db.from('posture_submissions').select('id, client_id, status, coach_confirmed, coach_summary, coach_ohsa, confirmed_assessment_id, confirmed_at, created_at').eq('client_id', clientId).order('created_at', { ascending: false }).limit(5),
    db.from('assessments').select('id, assessed_on, ohsa, note, coach_confirmed, coach_summary').eq('client_id', clientId).order('assessed_on', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const list = subs || [];
  const submission = list[0] || null;
  const confirmedSub = list.find((s) => s.coach_confirmed) || null;
  const confirmedAssessment = (ass && ass.coach_confirmed !== false) ? ass : null;
  return { submission, confirmedSub, confirmedAssessment };
}

/** Upload 1 khung hình tĩnh đã nén (JPEG/WebP) lên bucket riêng tư posture_frames (KHÔNG upload video). */
export async function uploadPostureFrame(clientId, submissionId, slotKey, blob) {
  const db = await sb();
  const path = `${clientId}/posture_${submissionId}_${slotKey}_${Date.now()}.jpg`;
  const { error } = await db.storage.from('posture_frames').upload(path, blob, {
    contentType: blob.type || 'image/jpeg',
    upsert: false,
  });
  if (error) throw error;
  return path;
}

/** Khách nộp bài đánh giá tư thế: upload 3–4 ảnh khung tĩnh + chỉ số AI rút gọn (tuyệt đối không lưu video). */
export async function submitClientPosture({
  clientId,
  existingRequestedId = null,
  frames = [], // [{ key, blob }]
  metrics = {},
  landmarksSummary = {},
  flags = {},
} = {}) {
  const db = await sb();
  const submissionId = existingRequestedId || uid();

  if (existingRequestedId) {
    must(await db.from('posture_submissions').update({
      status: 'submitted',
      coach_confirmed: false,
      updated_at: new Date().toISOString(),
    }).eq('id', existingRequestedId).eq('client_id', clientId));
  } else {
    must(await db.from('posture_submissions').insert({
      id: submissionId,
      client_id: clientId,
      status: 'submitted',
      coach_confirmed: false,
    }));
  }

  const uploadedPaths = [];
  for (const fr of frames || []) {
    if (!fr?.blob || !fr?.key) continue;
    const path = await uploadPostureFrame(clientId, submissionId, fr.key, fr.blob);
    uploadedPaths.push({ key: fr.key, path });
  }

  must(await db.from('posture_ai_results').insert({
    submission_id: submissionId,
    client_id: clientId,
    metrics,
    landmarks_summary: landmarksSummary,
    frame_paths: uploadedPaths.map((x) => `${x.key}:${x.path}`),
    flags,
    coach_overrides: {},
  }));

  notifyEvent('assessment_submitted', submissionId);
  return submissionId;
}

/** Coach bấm "Yêu cầu khách đánh giá tư thế" trên hồ sơ khách. */
export async function requestPostureFromClient(clientId, coachId) {
  const db = await sb();
  const row = must(await db.from('posture_submissions').insert({
    client_id: clientId,
    status: 'requested',
    coach_confirmed: false,
    requested_by: coachId,
  }).select().single());
  notifyEvent('assessment_requested', row.id);
  return row;
}

/** Coach đọc chi tiết các bài gửi + kết quả AI + signed URL các khung hình tĩnh. */
export async function loadCoachPostureBundle(clientId) {
  const db = await sb();
  const [{ data: subs }, { data: aiRows }] = await Promise.all([
    db.from('posture_submissions').select('*').eq('client_id', clientId).order('created_at', { ascending: false }).limit(10),
    db.from('posture_ai_results').select('*').eq('client_id', clientId).order('created_at', { ascending: false }).limit(10),
  ]);
  const aiBySub = new Map((aiRows || []).map((r) => [r.submission_id, r]));
  const rawPaths = [];
  for (const ai of aiRows || []) {
    for (const entry of ai.frame_paths || []) {
      const idx = String(entry).indexOf(':');
      const p = idx >= 0 ? entry.slice(idx + 1) : entry;
      if (p) rawPaths.push(p);
    }
  }
  const urlMap = {};
  if (rawPaths.length) {
    const { data: signed } = await db.storage.from('posture_frames').createSignedUrls(rawPaths, 3600).catch(() => ({ data: [] }));
    for (const x of signed || []) {
      if (x?.path && x?.signedUrl) urlMap[x.path] = x.signedUrl;
    }
  }
  return { submissions: subs || [], aiBySub, urlMap };
}

/** Coach xác nhận đánh giá: điền vào phiếu OHSA (assessments) + lưu coach_summary cho khách xem. */
export async function confirmCoachPosture({
  submissionId = null,
  aiResultId = null,
  clientId,
  ohsa = {},
  coachSummary = '',
  coachOverrides = {},
} = {}) {
  const db = await sb();
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const assRow = must(await db.from('assessments').insert({
    client_id: clientId,
    assessed_on: today,
    ohsa,
    note: coachSummary || null,
    coach_confirmed: true,
    coach_summary: coachSummary || null,
    submission_id: submissionId || null,
  }).select().single());

  if (submissionId) {
    must(await db.from('posture_submissions').update({
      status: 'confirmed',
      coach_confirmed: true,
      coach_summary: coachSummary || null,
      coach_ohsa: ohsa,
      confirmed_assessment_id: assRow?.id || null,
      confirmed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', submissionId).eq('client_id', clientId));
  }
  if (aiResultId) {
    await db.from('posture_ai_results').update({ coach_overrides: coachOverrides }).eq('id', aiResultId);
  }
  if (submissionId) notifyEvent('assessment_confirmed', submissionId);
  emitBadgeRefresh();
  return assRow;
}

/** Danh sách bài đánh giá tư thế đang chờ coach xem trong Hộp việc. */
export async function pendingPostureSubmissions(coachId) {
  const db = await sb();
  const { data } = await db.from('posture_submissions')
    .select('id, client_id, status, created_at')
    .eq('status', 'submitted')
    .eq('coach_confirmed', false)
    .order('created_at', { ascending: false });
  return (data || []).filter((r) => r.client_id && r.client_id !== coachId);
}

/** Dùng logic corrective NASM CEx 4 bước (inhibit/lengthen/activate/integrate) để tạo khối khởi động vào buổi. */
export async function addCorrectiveBlockToSession({ clientId, sessionId, ohsa = {}, exercises = [] } = {}) {
  if (!clientId || !sessionId) throw new Error('Thiếu buổi tập mục tiêu.');
  const planSteps = warmupPlan({ ohsa, sessionType: 'corrective', exercises });
  const flatItems = [];
  for (const st of planSteps) {
    for (const it of st.items || []) {
      flatItems.push({ ...it, step: st.step });
    }
  }
  if (!flatItems.length) throw new Error('Không tìm thấy bài corrective phù hợp trong thư viện.');

  const db = await sb();
  const blkId = uid();
  must(await db.from('session_blocks').insert({
    id: blkId,
    client_id: clientId,
    session_id: sessionId,
    order_no: 0,
    block_type: 'corrective',
    label: 'Khởi động sửa tư thế',
    notes: 'Tạo từ đánh giá tư thế OHSA (Inhibit → Lengthen → Activate → Integrate)',
  }));

  const rows = flatItems.map((it, idx) => ({
    id: uid(),
    client_id: clientId,
    block_id: blkId,
    exercise_id: it.exercise_id,
    order_no: idx + 1,
    sets: 1,
    reps_min: it.step === 'activate' || it.step === 'integrate' ? 10 : 1,
    reps_max: it.step === 'activate' ? 12 : (it.step === 'integrate' ? 10 : 1),
    duration_sec: it.step === 'inhibit' ? 45 : (it.step === 'lengthen' ? 30 : null),
    rest_sec: 15,
    note: `${it.dose} (${it.step})`,
    progression_rule: { type: 'none' },
  }));
  must(await db.from('block_items').insert(rows));
  return { blockId: blkId, steps: planSteps, count: rows.length };
}
