// DINO-070 — Phía Coach: Xem kết quả AI đánh giá tư thế, sửa Đúng/Sai/Sửa mức, xác nhận OHSA & tạo khối corrective
import { $, esc, fmtDate, toast, busy } from '../../ui.js';
import { exName, loadExercises } from '../../lib/exercises.js';
import { warmupPlan, STEP_META } from '../../lib/prehab.js';
import {
  POSTURE_AI_METRICS_META,
  OVERRIDE_LEVELS,
  renderPoseOverlaySvg,
  applyCoachOverridesToOhsa,
} from '../../lib/postureAssess.js';
import {
  loadCoachPostureBundle,
  requestPostureFromClient,
  confirmCoachPosture,
  addCorrectiveBlockToSession,
} from '../../lib/postureStore.js';

const FRAME_LABELS = {
  stand_front: 'Đứng trước',
  stand_side: 'Đứng nghiêng',
  squat_front: 'Squat trước (đáy)',
  squat_side: 'Squat nghiêng (đáy)',
};

const LEVEL_VI = { mild: 'Nhẹ', moderate: 'Vừa', severe: 'Nặng' };

function confLabel(v) {
  if (v == null) return '—';
  const pct = Math.round(Number(v) * 100);
  if (pct >= 75) return `${pct}% (Cao)`;
  if (pct >= 50) return `${pct}% (TB)`;
  return `${pct}% (Thấp)`;
}

export async function renderCoachAssessmentTab({
  panel,
  client,
  profile,
  latestAssessment,
  sessions = [],
  ohsaMeta = [],
  onConfirmed = null,
}) {
  if (!panel || !client?.id) return;
  panel.innerHTML = '<div class="card center"><p class="muted">Đang tải dữ liệu đánh giá tư thế…</p></div>';

  const [{ submissions, aiBySub, urlMap }, exList] = await Promise.all([
    loadCoachPostureBundle(client.id).catch(() => ({ submissions: [], aiBySub: new Map(), urlMap: {} })),
    loadExercises().catch(() => []),
  ]);

  const latestSub = submissions[0] || null;
  const aiRow = latestSub ? aiBySub.get(latestSub.id) : null;
  const overrides = { ...(aiRow?.coach_overrides || {}) };
  const initialOhsa = (latestSub?.coach_confirmed && latestSub?.coach_ohsa)
    ? { ...latestSub.coach_ohsa }
    : (aiRow?.flags
      ? applyCoachOverridesToOhsa(aiRow.flags, overrides)
      : { ...(latestAssessment?.ohsa || {}) });

  const upcomingSessions = (sessions || [])
    .filter((s) => !s.adhoc)
    .sort((a, b) => String(b.scheduled_on || '').localeCompare(String(a.scheduled_on || '')))
    .slice(0, 12);

  const renderInner = () => {
    const confirmedOhsa = applyCoachOverridesToOhsa(aiRow?.flags || initialOhsa, overrides);
    for (const [k] of ohsaMeta) {
      if (overrides[k]?.checked === undefined && aiRow == null) {
        confirmedOhsa[k] = Boolean(initialOhsa[k]);
      }
    }

    const framesHtml = aiRow?.frame_paths?.length ? `
      <div class="posture-frames-grid">
        ${aiRow.frame_paths.map((entry) => {
          const idx = String(entry).indexOf(':');
          const slot = idx >= 0 ? entry.slice(0, idx) : 'frame';
          const path = idx >= 0 ? entry.slice(idx + 1) : entry;
          const imgUrl = urlMap[path] || '';
          const lm = aiRow.landmarks_summary?.[slot] || null;
          return `
            <div class="posture-frame-card">
              <div class="posture-frame-stage">
                ${imgUrl ? `<img src="${esc(imgUrl)}" alt="${esc(FRAME_LABELS[slot] || slot)}">` : '<div class="muted small center">Không có ảnh</div>'}
                ${renderPoseOverlaySvg(lm)}
              </div>
              <div class="small" style="font-weight:600;margin-top:4px">${esc(FRAME_LABELS[slot] || slot)}</div>
            </div>`;
        }).join('')}
      </div>` : '<p class="small muted">Chưa có khung hình nào được gửi.</p>';

    const metrics = aiRow?.metrics || {};
    const flags = aiRow?.flags || {};

    panel.innerHTML = `
      <div class="row row--between" style="gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <div>
          <h2 style="margin:0">Đánh giá tư thế &amp; OHSA</h2>
          <div class="small muted">${latestSub ? `Lần gửi: ${fmtDate(latestSub.created_at?.slice(0, 10))}` : 'Chưa có bài quay/chụp từ khách'}</div>
        </div>
        <button type="button" class="btn btn--ghost small" id="btnReqPosture">Yêu cầu khách đánh giá</button>
      </div>

      ${aiRow ? `
        <div class="card card--flag posture-ai-warn" id="coachAiWarnBanner">
          <strong style="color:var(--danger)">AI chỉ tham khảo — Coach xác nhận</strong>
          <p class="small muted" style="margin:2px 0 0">Kiểm tra lại từng mục bên dưới trước khi xác nhận cho khách.</p>
        </div>
        <div class="card">
          <strong style="display:block;margin-bottom:8px">Khung hình &amp; trục khớp MediaPipe</strong>
          ${framesHtml}
        </div>
        <div class="card">
          <strong style="display:block;margin-bottom:8px">Chỉ số AI &amp; xác nhận từng mục</strong>
          <div class="stack" style="gap:8px" id="coachAiMetricsList">
            ${POSTURE_AI_METRICS_META.map((item) => {
              const flagged = Boolean(flags[item.key]);
              const ov = overrides[item.key] || {};
              const verdict = ov.verdict || '';
              const lvl = ov.level || 'moderate';
              const conf = confLabel(metrics.confidence?.[item.confKey]);
              return `
                <div class="posture-metric-row" data-metric-key="${item.key}">
                  <div class="row row--between" style="gap:8px;align-items:flex-start">
                    <div style="min-width:0;flex:1">
                      <div style="font-weight:600;font-size:13.5px">${esc(item.label)} ${flagged ? '<span class="badge badge--hot">Cờ AI</span>' : ''}</div>
                      <div class="small muted">${esc(item.view)} · Đo: <b class="num">${esc(item.readMetric(metrics))}</b> (ngưỡng ${esc(item.thresholdLabel)}) · Tin cậy ${esc(conf)}</div>
                    </div>
                    <div class="row" style="gap:4px;flex:none">
                      <button type="button" class="btn btn--ghost small ${verdict === 'ok' ? 'is-on' : ''}" data-verdict="${item.key}" data-val="ok">Đúng</button>
                      <button type="button" class="btn btn--ghost small ${verdict === 'wrong' ? 'is-on' : ''}" data-verdict="${item.key}" data-val="wrong">Sai</button>
                      <button type="button" class="btn btn--ghost small ${verdict === 'edit' ? 'is-on' : ''}" data-verdict="${item.key}" data-val="edit">Sửa mức</button>
                    </div>
                  </div>
                  ${verdict === 'edit' ? `
                    <div class="row" style="gap:6px;margin-top:6px">
                      <span class="small muted">Mức độ:</span>
                      ${OVERRIDE_LEVELS.map((lv) => `<button type="button" class="chip ${lvl === lv ? 'chip--on' : ''}" data-edit-level="${item.key}" data-lv="${lv}">${LEVEL_VI[lv]}</button>`).join('')}
                    </div>` : ''}
                </div>`;
            }).join('')}
          </div>
        </div>
      ` : ''}

      <form id="coachPostureConfirmForm" class="card stack" style="gap:8px">
        <strong style="font-size:15px">Xác nhận phiếu OHSA ${latestAssessment ? `<span class="small muted">(gần nhất ${fmtDate(latestAssessment.assessed_on)})</span>` : ''}</strong>
        ${ohsaMeta.map(([k, l]) => `<label class="row" style="min-height:40px"><input type="checkbox" name="${k}"${confirmedOhsa[k] ? ' checked' : ''}> ${esc(l)}</label>`).join('')}
        <label class="field" style="margin:0">
          <span>Kết luận của coach (khách sẽ thấy nội dung này)</span>
          <textarea class="input" name="coach_summary" rows="2" placeholder="Ví dụ: Gối hơi đổ vào ở nhịp xuống sâu, ưu tiên kích hoạt mông nhỡ...">${esc(latestSub?.coach_summary || latestAssessment?.coach_summary || latestAssessment?.note || '')}</textarea>
        </label>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button type="submit" class="btn btn--primary" id="btnConfirmPostureOhsa" style="flex:1">Xác nhận &amp; lưu vào phiếu OHSA</button>
        </div>
      </form>

      <div class="card stack" id="coachCorrectiveCard" style="gap:10px">
        <strong style="font-size:15px">Tạo khối khởi động sửa tư thế</strong>
        <div id="coachCorrectivePreview" class="small"></div>
        ${upcomingSessions.length ? `
          <div class="row" style="gap:8px;flex-wrap:wrap">
            <select class="input" id="selCorrectiveSession" style="flex:1;min-width:160px">
              ${upcomingSessions.map((s) => `<option value="${esc(s.id)}">${esc(fmtDate(s.scheduled_on))} · ${esc(s.title || 'Buổi tập')}</option>`).join('')}
            </select>
            <button type="button" class="btn btn--primary small" id="btnCreateCorrectiveBlock">Tạo khối khởi động sửa tư thế</button>
          </div>` : '<p class="small muted" style="margin:0">Chưa có buổi tập trong giáo án để gắn khối khởi động.</p>'}
      </div>
    `;

    const drawCorrectivePreview = () => {
      const box = panel.querySelector('#coachCorrectivePreview');
      if (!box) return;
      const form = panel.querySelector('#coachPostureConfirmForm');
      const curOhsa = Object.fromEntries(ohsaMeta.map(([k]) => [k, Boolean(form?.[k]?.checked)]));
      if (!Object.values(curOhsa).some(Boolean)) {
        box.innerHTML = '<span class="muted">Chọn ít nhất 1 bù trừ OHSA để xem 4 bước khởi động gợi ý.</span>';
        return;
      }
      const steps = warmupPlan({ ohsa: curOhsa, sessionType: 'corrective', exercises: exList });
      box.innerHTML = steps.map((st) => `
        <div style="margin-bottom:6px">
          <strong>${esc(STEP_META[st.step]?.label || st.label)}</strong>
          <div class="muted">${(st.items || []).map((it) => `${esc(exName(it))} (${esc(it.dose)})`).join(' · ') || '—'}</div>
        </div>`).join('');
    };
    drawCorrectivePreview();

    panel.querySelectorAll('#coachPostureConfirmForm input[type="checkbox"]').forEach((chk) => {
      chk.onchange = drawCorrectivePreview;
    });

    panel.querySelectorAll('[data-verdict]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.verdict;
        const val = btn.dataset.val;
        const checked = val === 'wrong' ? false : true;
        overrides[key] = { ...(overrides[key] || {}), verdict: val, checked };
        const meta = POSTURE_AI_METRICS_META.find((m) => m.key === key);
        if (meta?.ohsaKey) {
          overrides[meta.ohsaKey] = overrides[key];
          const chk = panel.querySelector(`#coachPostureConfirmForm input[name="${meta.ohsaKey}"]`);
          if (chk) chk.checked = checked;
        }
        renderInner();
      };
    });

    panel.querySelectorAll('[data-edit-level]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.editLevel;
        overrides[key] = { ...(overrides[key] || {}), verdict: 'edit', level: btn.dataset.lv, checked: true };
        renderInner();
      };
    });

    panel.querySelector('#btnReqPosture')?.addEventListener('click', async (ev) => {
      await busy(ev.currentTarget, async () => {
        try {
          await requestPostureFromClient(client.id, profile.id);
          toast('Đã gửi yêu cầu kiểm tra tư thế cho khách.');
        } catch (err) {
          toast(err?.message || 'Không gửi được yêu cầu.', 'error');
        }
      });
    });

    panel.querySelector('#coachPostureConfirmForm')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      const ohsa = Object.fromEntries(ohsaMeta.map(([k]) => [k, Boolean(f[k]?.checked)]));
      const summary = String(f.coach_summary?.value || '').trim();
      await busy(ev.submitter, async () => {
        try {
          await confirmCoachPosture({
            submissionId: latestSub?.id || null,
            aiResultId: aiRow?.id || null,
            clientId: client.id,
            ohsa,
            coachSummary: summary,
            coachOverrides: overrides,
          });
          toast('Đã xác nhận & lưu vào phiếu OHSA.');
          onConfirmed?.();
        } catch (err) {
          toast(err?.message || 'Không lưu được phiếu OHSA.', 'error');
        }
      });
    });

    panel.querySelector('#btnCreateCorrectiveBlock')?.addEventListener('click', async (ev) => {
      const form = panel.querySelector('#coachPostureConfirmForm');
      const ohsa = Object.fromEntries(ohsaMeta.map(([k]) => [k, Boolean(form?.[k]?.checked)]));
      const sessionId = panel.querySelector('#selCorrectiveSession')?.value;
      if (!sessionId) return toast('Chọn một buổi tập trong giáo án.', 'error');
      await busy(ev.currentTarget, async () => {
        try {
          const res = await addCorrectiveBlockToSession({ clientId: client.id, sessionId, ohsa, exercises: exList });
          toast(`Đã thêm khối khởi động sửa tư thế (${res.count} bài).`);
        } catch (err) {
          toast(err?.message || 'Không tạo được khối sửa tư thế.', 'error');
        }
      });
    });
  };

  renderInner();
}
