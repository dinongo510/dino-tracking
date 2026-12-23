// DINO-010 / DINO-015 — Phiếu buổi tập (Khách): ghi từng hiệp, readiness & khởi động, đồng hồ nghỉ / khối, hoàn thành buổi, chat với coach
import { render, $, esc, toast, busy, icon, skeleton, pulseOk } from '../../ui.js';
import { sb, viError } from '../../supabaseClient.js';
import { clientTabs } from './home.js';
import { loadExercises, suggestExerciseSwaps, filterExercises, exerciseNameHtml, exName, MUSCLE_VI, EQUIP_VI } from '../../lib/exercises.js';
import { loadPrefs, sortWithFavorites, effectiveVideo, videoEmbedUrl } from '../../lib/exercisePrefs.js';
import { DAY_VI, SESSION_TYPE_VI, itemSummary, blockSummary, sessionTypeArt } from '../../lib/plan.js';
import { clientWeekFocusLine } from '../../lib/progMap.js';
import { loadSession, latestOhsa } from '../../lib/planStore.js';
import { sessionStats, buildRows, rowKind, toClock, fromClock, pace, timerPlan, cuesAt, elapsedSecAt, PAIN_AREAS, TOTAL_BLOCKS, hasBlockTimer, timerStations, createTimerState, pauseTimerState, resumeTimerState, timerSnapshot } from '../../lib/sessionLog.js';
import { e1rm } from '../../lib/formulas.js';
import { openSharePreviewModal } from '../shared/wrapped.js';
import { loadRunImportForSession, renderRunImportCardHtml, cadenceSpm, normalizeSplits } from '../../lib/runSyncCard.js';
import { tonnageEquivalent, distanceEquivalent, animateCounter } from '../../lib/equivalents.js';
import { deductForSession } from '../../lib/ptDeduct.js';
import { coachTabs } from '../coach/home.js';
import { loadLogs, saveLog, flushPending, pendingCount, loadFeedback, saveFeedback, loadExerciseHistory } from '../../lib/logStore.js';
import { computeProgression, stepForEquipment, fmtKgVi, lastSessionSet } from '../../lib/progression.js';
import {
  voiceOn, setVoice, fsCountOn, setFsCount, fsMusicOn, setFsMusic,
  speak, unlockFsAudio, selectNextMusicTrack, syncFsMusic, stopFsMusic, playFsCues, cancelPendingCues,
} from '../../lib/voice.js';
import { renderChat } from '../shared/chat.js';
import { readinessScore, readinessLevel, adjustment, LEVEL_LABEL_VI } from '../../lib/readiness.js';
import { warmupPlan } from '../../lib/prehab.js';
import { setLeaveGuard, resolve as rerender } from '../../router.js';
import { playSfx, eqSound, soundOn, setSound, stopAllSfx } from '../../lib/sfx.js';
import { haptic } from '../../lib/haptics.js';
import { keepAwake, releaseAwake } from '../../lib/wakeLock.js';
import { showPrBite, isPR } from '../../lib/prBite.js';
import { isChrome } from '../../lib/skin.js';
import { titleLen } from './homeChrome.js';
import { openChromeSwap } from './logChrome.js';
import { bindGlassLog, glassShell, glassRestGone, glassMountRest, glassPr, glassRefresh, glassToStage, restMarkup } from './logGlass.js';
import { artOf, artImg, glassClock, isBodyweight, clink } from '../../lib/glass.js';
import { refreshAchievements } from '../../lib/achievements.js';
import { mountTools } from '../shared/tools.js';
import {
  saveActiveSession, loadActiveSession, clearActiveSession,
  MINIBAR_HIDDEN_KEY, syncMiniBar,
} from '../../lib/activeSession.js';
import {
  notifyEvent, getSubscriptionStatus, shouldShowPushPrompt, markPushPrompted, subscribe as subscribePush,
} from '../../lib/push.js';

export const SWAP_REASONS = [
  { code: 'busy', label: 'Kẹt máy' },
  { code: 'equipment', label: 'Không có dụng cụ' },
  { code: 'pain', label: 'Đau/khó chịu' },
  { code: 'other', label: 'Khác' },
];
export const REASON_VI = {
  busy: 'Kẹt máy',
  equipment: 'Không có dụng cụ',
  pain: 'Đau/khó chịu',
  other: 'Khác',
};
export const swapReasonLabel = (code) => REASON_VI[code] || code || 'Khác';

const dm = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');
const RPES = ['', '6', '6.5', '7', '7.5', '8', '8.5', '9', '9.5', '10'];
// DINO-022d: đồng hồ tính theo giờ thật (Date.now) → khóa màn hình / chuyển app / sang trang khác vẫn đếm đúng.
let blockTick = null; // đồng hồ khối (circuit / EMOM / AMRAP / for time) — dừng khi rời trang buổi tập
let restTick = null;  // đồng hồ nghỉ — đồng bộ qua activeSession khi sang tab khác
let toolsOpenHandler = null;
let toolsDocBound = false;
let toolsTouchTs = 0;
let savedBodyOverflow = '';
let toolsEscHandler = null;
let fsTimerCleanup = null;

function closeToolsSheet() {
  const sheet = document.getElementById('toolsSheet');
  if (sheet) {
    sheet.remove();
    document.body.style.overflow = savedBodyOverflow;
    savedBodyOverflow = '';
  }
  if (toolsEscHandler) {
    document.removeEventListener('keydown', toolsEscHandler);
    toolsEscHandler = null;
  }
}

function bindToolsDelegation() {
  if (toolsDocBound || typeof document === 'undefined') return;
  toolsDocBound = true;
  const trigger = (e) => {
    const btn = e.target?.closest?.('#btnLogTools');
    if (!btn || !toolsOpenHandler) return;
    if (e.type === 'touchend') {
      toolsTouchTs = Date.now();
      e.preventDefault();
      toolsOpenHandler();
      return;
    }
    if (Date.now() - toolsTouchTs < 450) return;
    toolsOpenHandler();
  };
  document.addEventListener('click', trigger);
  document.addEventListener('touchend', trigger, { passive: false });
}

function hideRestBar() { clearInterval(restTick); restTick = null; document.getElementById('restbar')?.remove(); }
addEventListener('dino:route-leave', (e) => {
  if (!e?.detail?.path?.startsWith('/client/session/')) {
    clearInterval(blockTick); blockTick = null; hideRestBar();
    releaseAwake();
    toolsOpenHandler = null;
    closeToolsSheet();
    stopFsMusic();
    fsTimerCleanup?.(true);
  }
});
export function stopRest(keepEndsAt = false) {
  hideRestBar();
  if (!keepEndsAt) {
    const cur = loadActiveSession();
    if (cur && cur.restEndsAt != null) {
      saveActiveSession({ ...cur, restEndsAt: null, updatedAt: Date.now() });
      syncMiniBar();
    }
  }
  glassRestGone();
}

function beep() {
  haptic('warning');
  if (!soundOn()) return;
  // DINO-050: Neon dùng âm bass ui-rest-end; không phát được thì quay về tiếng bíp tổng hợp
  playSfx('ui-rest-end', { volume: 0.9 }).then((ok) => { if (!ok) oscBeep(); });
}
function oscBeep() {
  try {
    const a = new (window.AudioContext || window.webkitAudioContext)();
    if (a.state === 'suspended') a.resume();
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(880, a.currentTime);
    g.gain.setValueAtTime(0.3, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.35);
    o.connect(g);
    g.connect(a.destination);
    o.start(a.currentTime);
    o.stop(a.currentTime + 0.35);
  } catch { /* */ }
}

export async function clientSessionView({ params, profile }) {
  if (params.id === 'today') {
    const [{ todayISO }, { sessionsOn }] = await Promise.all([
      import('../../lib/plan.js'),
      import('../../lib/planStore.js'),
    ]);
    const list = await sessionsOn(profile.id, todayISO()).catch(() => []);
    const picked = list.find((x) => !x.adhoc) || list[0];
    if (!picked) {
      clientTabs();
      render('<div class="card"><h2>Hôm nay chưa có buổi tập theo lịch</h2><p class="muted small">Bạn có thể thêm buổi tự do hoặc xem lại lịch tuần.</p><div class="row" style="gap:8px;margin-top:12px"><a class="btn btn--primary" href="#/client/adhoc/new">Thêm buổi tự do</a><a class="btn btn--ghost" href="#/client/plan">Lịch tập</a></div></div>');
      return;
    }
    params = { ...params, id: picked.id };
  }
  const [{ session: s, phase }, exList] = await Promise.all([loadSession(params.id), loadExercises()]);
  // Coach chỉ ghi phiếu ở buổi PT tại chỗ hoặc buổi của chính mình ("Tập của tôi"); buổi khác → trang xem kết quả
  const isCoach = profile.role === 'coach', own = s.client_id === profile.id, coachPT = isCoach && !own && s.mode === 'pt';
  if (isCoach && !own && !coachPT) { location.hash = `#/coach/review/${params.id}`; return; }
  if (coachPT) coachTabs(); else clientTabs();
  if (phase && phase.status === 'draft') { render('<div class="card"><p>Buổi tập này chưa được phát hành.</p><a href="#/client/plan">← Lịch tập</a></div>'); return; }
  render(skeleton('session'));
  const flushP = flushPending().catch(() => 0); // DINO-048: không chờ đồng bộ mới vẽ (loadLogs đã gộp hàng chờ)
  const exById = new Map(exList.map((e) => [e.id, e]));
  const items = s.blocks.flatMap((b) => b.items);
  const [logs, fb, aOhsa, historyByEx, runImport, prefs] = await Promise.all([
    loadLogs(items.map((i) => i.id)),
    loadFeedback(s.id),
    latestOhsa(s.client_id).catch(() => null),
    loadExerciseHistory(s.client_id, s.id, items.map((i) => i.exercise_id)).catch(() => new Map()),
    loadRunImportForSession(s.id).catch(() => null),
    loadPrefs(s.client_id).catch(() => new Map()),
  ]);
  const ohsa = aOhsa?.ohsa || {};
  let readiness = fb?.readiness || null;
  const offKey = 'dcoach_rd_' + s.id;
  if (!readiness) {
    try { const off = localStorage.getItem(offKey); if (off) readiness = JSON.parse(off).readiness; } catch { /* */ }
  }
  let skipped = sessionStorage.getItem('dcoach_skip_rd_' + s.id) === '1';
  const hasCorrectiveBlock = s.blocks.some((b) => b.block_type === 'corrective');
  const clientName = coachPT ? ((await (await sb()).from('profiles').select('full_name').eq('id', s.client_id).maybeSingle()).data?.full_name || 'Khách') : '';
  const coachName = profile.coach_id ? ((await (await sb()).from('profiles').select('full_name').eq('id', profile.coach_id).maybeSingle()).data?.full_name || 'Coach') : 'Coach';

  // DINO-020: Đổi bài trong buổi tập
  const swaps = {}; // it.id -> { exercise_id, swapped_from, swap_reason }
  for (const it of items) {
    const swRow = (logs[it.id] || []).find((l) => l.swapped_from && l.exercise_id);
    if (swRow) swaps[it.id] = { exercise_id: swRow.exercise_id, swapped_from: swRow.swapped_from, swap_reason: swRow.swap_reason };
  }

  // Khôi phục nháp nếu có
  const draftKey = 'dcoach_draft_' + s.id;
  let draft = null;
  if (!fb?.completed) {
    try { const raw = localStorage.getItem(draftKey); if (raw) draft = JSON.parse(raw); } catch { /* */ }
  }
  if (draft?.swaps) Object.assign(swaps, draft.swaps);

  const glassMeta = new Map(); // DINO-079: dữ liệu hiển thị từng bài cho màn kính
  const rowsOf = {};
  for (const b of s.blocks) {
    for (const it of b.items) {
      rowsOf[it.id] = buildRows(b, it, logs[it.id]);
      if (draft?.inputs?.[it.id]) {
        for (const r of rowsOf[it.id]) {
          const dRow = draft.inputs[it.id][r.set_no];
          if (dRow) {
            if (dRow.reps !== undefined && dRow.reps !== null) r.reps = dRow.reps;
            if (dRow.load_kg !== undefined && dRow.load_kg !== null) r.load_kg = dRow.load_kg;
            if (dRow.rpe !== undefined && dRow.rpe !== null) r.rpe = dRow.rpe;
            if (dRow.distance_m !== undefined && dRow.distance_m !== null) r.distance_m = dRow.distance_m;
            if (dRow.duration_sec !== undefined && dRow.duration_sec !== null) r.duration_sec = dRow.duration_sec;
            if (dRow.avg_hr !== undefined && dRow.avg_hr !== null) r.avg_hr = dRow.avg_hr;
            if (dRow.done !== undefined && dRow.done !== null) r.done = dRow.done;
          }
        }
      }
    }
  }

  let curPlan = [];
  function renderReadinessBox() {
    if (readiness) {
      curPlan = warmupPlan({ ohsa, sessionType: s.session_type, pain: readiness.pain || [], exercises: exList });
      const totalMin = Math.max(5, Math.min(8, Math.round(curPlan.reduce((n, p) => n + p.sec, 0) / 60)));
      return `
        <div class="card ${readiness.level === 'red' ? 'card--flag' : readiness.level === 'yellow' ? 'lvl--near' : 'lvl--on'}" id="rdSummaryCard" data-tour="log-readiness">
          <div class="row row--between">
            <strong style="font-size:15px;display:flex;align-items:center;gap:6px">Readiness: ${readiness.score}/100 · <span class="rd-dot rd-dot--${readiness.level}"></span> ${esc(LEVEL_LABEL_VI[readiness.level] || '')}</strong>
          </div>
          <p style="margin:6px 0 3px"><strong>Gợi ý:</strong> ${esc(adjustment(readiness.level))}</p>
          <div class="small muted">Ngủ ${readiness.sleep}/5 · Mỏi ${readiness.soreness}/5 · Stress ${readiness.stress}/5 · Năng lượng ${readiness.energy}/5${readiness.pain?.length ? ' · <span style="color:var(--danger)">Đau: ' + esc(readiness.pain.join(', ')) + '</span>' : ''}</div>
          ${readiness.pain?.length ? `<p class="pain-safety" id="painSafety">Bạn đang đau ở ${esc(readiness.pain.join(', '))}. ${isChrome() ? 'Bài nào làm đau tăng thì dừng ngay và đổi bài khác. Cuối buổi nhớ chọn chỗ đau để Coach biết.' : 'Bài nào làm đau tăng thì dừng ngay, bấm đổi bài và chọn "Đau/khó chịu". Coach sẽ được báo.'}</p>` : ''}
        </div>
        ${!hasCorrectiveBlock ? `
        <div class="card" id="warmupCard" style="margin-top:10px">
          <div class="row row--between">
            <strong>Khởi động & chỉnh tư thế (~${totalMin} phút)</strong>
            <label class="row small" style="cursor:pointer;gap:6px">
              <input type="checkbox" id="warmupDone" ${readiness.warmup_done ? 'checked' : ''}>
              <span id="warmupDoneTxt">${readiness.warmup_done ? 'Đã khởi động xong' : 'Đã khởi động xong'}</span>
            </label>
          </div>
          <div class="stack" style="margin-top:10px;gap:8px">
            ${curPlan.map((st, i) => `
              <div class="card" style="padding:10px;background:var(--bg)">
                <div class="row row--between">
                  <strong>${esc(st.label)}</strong>
                  <button type="button" class="btn btn--ghost small" data-wtimer="${i}" style="display:inline-flex;align-items:center;gap:4px">${icon('timer', 14)} ${st.sec}s</button>
                </div>
                <ul class="list small" style="margin-top:4px">
                  ${st.items.map((it) => `<li><span>${esc(exName(it))}</span><span class="muted">${esc(it.dose)}</span></li>`).join('')}
                </ul>
              </div>
            `).join('')}
          </div>
        </div>` : ''}
      `;
    }
    if (!skipped && !fb?.completed) {
      return `
        <div class="card" id="rdCard" data-tour="log-readiness" style="border:1.5px solid var(--tint)">
          <div class="row row--between"><strong style="font-size:15px;color:var(--tint)">Sẵn sàng chưa?</strong><button type="button" class="btn btn--ghost small" id="rdSkip">Bỏ qua</button></div>
          <p class="small muted" style="margin:0 0 10px">Thấy bình thường thì vào tập luôn. Mệt hay ê ẩm thì chấm\u00A0chi\u00A0tiết.</p>
          <div class="rd-quick" id="rdQuick">
            <button type="button" class="btn btn--primary rd-quick__ok" id="rdOk">Ổn, vào tập</button>
            <button type="button" class="btn btn--ghost rd-quick__more" id="rdMore">Chấm chi tiết</button>
          </div>
          <div class="stack" style="gap:10px;display:none" id="rdQuestions">
            <div>
              <div class="row row--between small"><span>Giấc ngủ đêm qua</span><strong id="v_sleep">3</strong></div>
              <div class="row" style="gap:4px;margin-top:4px" data-score-row="sleep">
                ${[1, 2, 3, 4, 5].map((v) => `<button type="button" class="btn small ${v === 3 ? 'btn--primary' : 'btn--ghost'}" style="flex:1" data-val="${v}">${v}</button>`).join('')}
              </div>
              <div class="row row--between" style="font-size:10.5px;color:var(--muted);margin-top:2px"><span>Rất tệ (1)</span><span>Sâu giấc (5)</span></div>
            </div>
            <div>
              <div class="row row--between small"><span>Mức mỏi cơ / ê ẩm</span><strong id="v_soreness">3</strong></div>
              <div class="row" style="gap:4px;margin-top:4px" data-score-row="soreness">
                ${[1, 2, 3, 4, 5].map((v) => `<button type="button" class="btn small ${v === 3 ? 'btn--primary' : 'btn--ghost'}" style="flex:1" data-val="${v}">${v}</button>`).join('')}
              </div>
              <div class="row row--between" style="font-size:10.5px;color:var(--muted);margin-top:2px"><span>Không mỏi (1)</span><span>Rất mỏi (5)</span></div>
            </div>
            <div>
              <div class="row row--between small"><span>Căng thẳng thần kinh</span><strong id="v_stress">3</strong></div>
              <div class="row" style="gap:4px;margin-top:4px" data-score-row="stress">
                ${[1, 2, 3, 4, 5].map((v) => `<button type="button" class="btn small ${v === 3 ? 'btn--primary' : 'btn--ghost'}" style="flex:1" data-val="${v}">${v}</button>`).join('')}
              </div>
              <div class="row row--between" style="font-size:10.5px;color:var(--muted);margin-top:2px"><span>Thoải mái (1)</span><span>Rất căng thẳng (5)</span></div>
            </div>
            <div>
              <div class="row row--between small"><span>Mức năng lượng</span><strong id="v_energy">3</strong></div>
              <div class="row" style="gap:4px;margin-top:4px" data-score-row="energy">
                ${[1, 2, 3, 4, 5].map((v) => `<button type="button" class="btn small ${v === 3 ? 'btn--primary' : 'btn--ghost'}" style="flex:1" data-val="${v}">${v}</button>`).join('')}
              </div>
              <div class="row row--between" style="font-size:10.5px;color:var(--muted);margin-top:2px"><span>Kiệt sức (1)</span><span>Sung sức (5)</span></div>
            </div>
            <div style="margin-top:4px">
              <div class="small" style="margin-bottom:4px">Có vùng đau nào không? (nếu có, chọn bên\u00A0dưới):</div>
              <div class="row" style="flex-wrap:wrap;gap:6px">
                ${PAIN_AREAS.map((a) => `<label class="badge pain-chip"><input type="checkbox" data-rd-pain="${esc(a)}"> ${esc(a)}</label>`).join('')}
              </div>
            </div>
            <button type="button" class="btn btn--primary" id="rdDone" style="margin-top:8px">Xong</button>
          </div>
        </div>
      `;
    }
    return '';
  }

    const finRpe = draft?.fin?.rpe != null && draft.fin.rpe !== '' ? draft.fin.rpe : (fb?.session_rpe != null ? String(fb.session_rpe) : '');
    const finNote = draft?.fin?.note != null ? draft.fin.note : (fb?.note || '');
    const finPainList = draft?.fin?.pain || fb?.pain || [];

    const completedStats = fb?.completed ? sessionStats(s, rowsOf, exById) : null;
    const eqTonnage = completedStats && completedStats.volume > 0 ? tonnageEquivalent(completedStats.volume) : null;
    const eqDist = completedStats && completedStats.km > 0 ? distanceEquivalent(completedStats.km) : null;
    const weekFocus = !s.adhoc && phase ? clientWeekFocusLine(phase, s.week_no, [s]) : '';

    render(`<div id="log">
    <div class="row row--between" style="align-items:center;gap:8px;margin-bottom:4px">
      <p class="small" style="margin:0" data-tour="log-back-plan">${coachPT ? `<a href="#/coach/client/${s.client_id}/plan${phase ? '?phase=' + phase.id : ''}">← Giáo án ${esc(clientName)}</a>` : `<a href="#/client/plan${phase ? `?phase=${phase.id}&w=${s.week_no}` : ''}">← Lịch tập</a>`}</p>
      <button type="button" class="btn btn--ghost small" id="btnLogTools" data-tour="log-tools-btn" style="display:inline-flex;align-items:center;gap:5px;min-height:36px">${icon('tool', 15)} Công cụ</button>
    </div>
    ${s.mode === 'pt' ? `<div class="card card--hi small"><strong style="color:var(--tint)">Buổi PT tại chỗ</strong> — ${coachPT ? `bạn ghi kết quả cho ${esc(clientName)}. Bấm "Hoàn thành" sẽ trừ 1 buổi trong gói của khách.` : 'tập cùng Coach, Coach ghi kết quả.'}</div>` : ''}
    ${isChrome() ? `<div class="cx-top${fb?.completed ? '' : ' is-slim'}">
      <h1 data-len="${titleLen(s.title || "")}">${esc(s.title || 'Buổi tập')}</h1><div class="cx-top__meta">${DAY_VI[s.day_no - 1] || DAY_VI[(new Date(`${s.scheduled_on}T00:00:00Z`).getUTCDay() + 6) % 7] || ''} ${dm(s.scheduled_on)} · ${s.adhoc ? 'Ngoài lịch' : 'tuần ' + s.week_no}${SESSION_TYPE_VI[s.session_type] ? ` · ${esc(SESSION_TYPE_VI[s.session_type])}` : ''}${fb?.completed ? ` · <strong style="color:var(--tint);display:inline-flex;align-items:center;gap:3px">${icon('check', 12)} Đã hoàn thành</strong>` : ''}</div><span id="sync" class="badge" style="display:none"></span>
      ${weekFocus ? `<p class="small" id="clientWeekFocus" style="margin:6px 0 0">${esc(weekFocus)}</p>` : ''}</div>` : `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
      <div style="flex:1;min-width:0">
        <div class="row row--between"><h1 style="margin:0">${esc(s.title || 'Buổi tập')}</h1><span id="sync" class="badge" style="display:none;color:var(--warn);border-color:var(--warn)"></span></div>
        <p class="muted small">${DAY_VI[s.day_no - 1] || DAY_VI[(new Date(`${s.scheduled_on}T00:00:00Z`).getUTCDay() + 6) % 7] || ''} ${dm(s.scheduled_on)} · ${s.adhoc ? 'Ngoài lịch' : 'tuần ' + s.week_no}${SESSION_TYPE_VI[s.session_type] ? ` · ${esc(SESSION_TYPE_VI[s.session_type])}` : ''}${fb?.completed ? ` · <strong style="color:var(--tint);display:inline-flex;align-items:center;gap:3px">${icon('check', 12)} Đã hoàn thành</strong>` : ''}</p>
        ${weekFocus ? `<p class="small" id="clientWeekFocus" style="margin:2px 0 0;color:var(--tint)">${esc(weekFocus)}</p>` : ''}
      </div>
      <div class="art-frame" style="width:52px;height:52px;flex-shrink:0">
        <img src="${sessionTypeArt(s.session_type, s.adhoc)}" width="52" height="52" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
      </div>
    </div>`}
    ${s.coach_note ? `<div class="card"><strong>Coach dặn:</strong> ${esc(s.coach_note).replace(/\n/g, '<br>')}</div>` : ''}
    ${fb?.completed && completedStats ? (() => {
      const eqImg = eqTonnage?.milestone?.image || eqDist?.milestone?.image || '/coach/img/art/eq/huy-chuong.webp';
      let confettiHtml = '';
      for (let i = 0; i < 18; i++) {
        const left = Math.floor(Math.random() * 90) + 5;
        const dur = (Math.random() * 1.5 + 1.2).toFixed(2);
        const delay = (Math.random() * 0.4).toFixed(2);
        const colors = ['#ff3b30', '#ff9500', '#ffcc00', '#ff2d55', '#ffffff'];
        const col = colors[i % colors.length];
        confettiHtml += `<span class="badge-confetti" style="left:${left}%;animation:badgeFall ${dur}s ease-out ${delay}s infinite;background:${col}"></span>`;
      }
      return `
        <div class="card card--hi center" id="workoutCelebration" style="margin-bottom:14px;padding:24px 16px;position:relative;overflow:hidden">
          ${confettiHtml}
          <div class="celebrate-label small muted" style="letter-spacing:0.08em;text-transform:uppercase;margin-bottom:14px;font-weight:700;color:var(--tint)">
            Buổi tập đã hoàn thành!
          </div>
          <div class="art-frame center" style="margin: 0 auto; display:flex; justify-content:center;">
            <img src="${eqImg}" alt="Hoàn thành buổi tập" class="art-eq-celebrate eq-replay" id="eqReplayImg" width="200" height="200" style="width:58%;max-width:220px;aspect-ratio:1/1;object-fit:contain;margin:0 auto">
          </div>
          ${eqSound(eqTonnage?.milestone?.key || eqDist?.milestone?.key) ? '<div class="eq-replay-hint">Bấm vào hình để nghe lại</div>' : ''}
          ${completedStats.volume > 0 ? `
            <div class="num" id="animTonnage" style="margin-top:24px;font-size:36px;font-weight:800;color:var(--tint);line-height:1.1">
              ${completedStats.volume.toLocaleString('vi-VN')} <span style="font-size:18px;font-weight:500;color:var(--text)">kg</span>
            </div>
            <div class="celebrate-title" id="tonnageEqText" style="margin-top:12px;font-size:16px;font-weight:600;color:var(--text);line-height:1.4">
              — bằng <strong>${esc(eqTonnage.text)}</strong>
            </div>
          ` : ''}
          ${completedStats.km > 0 ? `
            <div class="num" id="animDistance" style="margin-top:${completedStats.volume > 0 ? '20px' : '24px'};font-size:32px;font-weight:800;color:var(--tint);line-height:1.1">
              ${completedStats.km.toLocaleString('vi-VN')} <span style="font-size:16px;font-weight:500;color:var(--text)">km</span>
            </div>
            <div class="celebrate-title" style="margin-top:12px;font-size:16px;font-weight:600;color:var(--text);line-height:1.4">
              — bằng <strong>${esc(eqDist.text)}</strong>
            </div>
          ` : ''}
          ${completedStats.volume <= 0 && completedStats.km <= 0 ? `
            <div class="celebrate-label" style="margin-top:24px;font-size:24px;font-weight:800;color:var(--tint)">Xuất sắc!</div>
            <div class="celebrate-desc" style="margin-top:12px;font-size:15px;color:var(--text);line-height:1.4">Bạn đã hoàn thành trọn vẹn buổi tập hôm nay.</div>
          ` : ''}
          ${!coachPT && !isCoach ? `<div style="margin-top:16px"><button type="button" class="btn btn--primary small" id="btnShareSession" data-tour="log-share-btn">Chia sẻ buổi này</button></div>` : ''}
        </div>
      `;
    })() : ''}
    ${(() => {
      if (!fb?.completed || coachPT || isCoach) return '';
      return '<div id="pushPromptSlot"></div>';
    })()}
    ${runImport ? renderRunImportCardHtml(runImport) : ''}
    <div id="rdBox" style="margin-bottom:12px">${renderReadinessBox()}</div>
    ${isChrome() ? '' : '<p class="small muted" data-tour="log-hint">Số điền sẵn là mục tiêu. Làm khác thì sửa rồi bấm\u00A0xong.</p>'}
    ${s.blocks.map((b, bi) => blockHtml(b, bi)).join('') || '<div class="card"><p class="muted">Buổi này chưa có bài.</p></div>'}

    <h2>Kết thúc buổi</h2>
    <form id="fin" class="card stack" data-tour="log-finish-form">
      <label class="field"><span>Cả buổi nặng cỡ nào? (RPE 1–10)</span>
        <input type="hidden" name="rpe" value="${esc(finRpe ?? '')}">
        <div class="rpe-pick" role="group" aria-label="RPE cả buổi">${Array.from({ length: 10 }, (_, i) => i + 1).map((v) => `<button type="button" class="rpe-pick__b${finRpe !== '' && Math.round(Number(finRpe)) === v ? ' is-on' : ''}" data-fin-rpe="${v}" aria-pressed="${finRpe !== '' && Math.round(Number(finRpe)) === v}">${v}</button>`).join('')}</div>
        <div class="rpe-pick__legend small muted"><span>1 rất nhẹ</span><span>10 tối đa</span></div></label>
      <div class="field"><span>Có đau / khó chịu chỗ nào không?</span>
        <div class="row" style="flex-wrap:wrap;gap:6px">${PAIN_AREAS.map((a) => { const p = finPainList.find((x) => x.area === a); return `<label class="badge pain-chip"><input type="checkbox" data-pain="${esc(a)}"${p ? ' checked' : ''}> ${esc(a)}
          <select data-lvl="${esc(a)}" ${p ? '' : 'hidden'}>${[1, 2, 3, 4, 5].map((n) => `<option${p?.level === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`; }).join('')}</div>
        <span class="small muted">Mức đau 1 (nhẹ) – 5 (rất đau). Có đau thì Coach sẽ liên hệ.</span></div>
      <label class="field"><span>Ghi chú cho Coach</span><textarea name="note" rows="2">${esc(finNote)}</textarea></label>
      <button class="btn btn--primary" data-tour="log-finish-btn">${fb?.completed ? 'Cập nhật' : coachPT ? 'Hoàn thành & trừ 1 buổi' : 'Hoàn thành buổi'}</button>
    </form>
    <div id="chat"></div></div>`);
    if (!coachPT && !isCoach) {
      import('../../lib/tour.js').then(async ({ maybeRenderScreenHint }) => {
        await import('../../lib/tourSteps.js');
        maybeRenderScreenHint(document.getElementById('log'), { screen: 'session', tourId: 'client_session' });
      }).catch(() => {});
    }

    if (fb?.completed && completedStats) {
      const elT = document.getElementById('animTonnage');
      if (elT && completedStats.volume > 0) animateCounter(elT, completedStats.volume, 900, (n) => `${n.toLocaleString('vi-VN')} kg`);
      const elD = document.getElementById('animDistance');
      if (elD && completedStats.km > 0) animateCounter(elD, completedStats.km, 900, (n) => `${n.toLocaleString('vi-VN')} km`);
      // DINO-022c: vừa bấm Hoàn thành → cuộn lên màn chúc mừng + tiếng (cổ vũ, rồi tiếng của mốc quy đổi)
      let justDone = false;
      try { justDone = sessionStorage.getItem('dcoach_celebrate') === s.id; if (justDone) sessionStorage.removeItem('dcoach_celebrate'); } catch { /* */ }
      if (justDone) {
        document.getElementById('workoutCelebration')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        const key = eqTonnage?.milestone?.key || eqDist?.milestone?.key;
        if (eqSound(key)) {
          // DINO-029d: tiếng vỗ tay nhỏ + ngắn để không át tiếng thành tựu (xe máy, tàu hỏa…)
          playSfx('hoan-thanh', { volume: 0.4, maxMs: 900 });
          playSfx(eqSound(key), { delay: 1000, volume: 1 });
        } else {
          playSfx('hoan-thanh', { volume: 0.55, maxMs: 2200 });
        }
        // Huy hiệu mới (buổi tập, km chạy, PR…) hiện sau khi tiếng thành tựu phát xong
        if (own && !isCoach) setTimeout(() => { refreshAchievements(profile.id); }, eqSound(key) ? 3200 : 2600);
      }
      const replayKey = eqTonnage?.milestone?.key || eqDist?.milestone?.key;
      document.getElementById('eqReplayImg')?.addEventListener('click', () => {
        if (!soundOn()) { toast('Âm thanh đang tắt'); return; }
        stopAllSfx();
        playSfx(eqSound(replayKey) || 'hoan-thanh', { volume: 1, maxMs: eqSound(replayKey) ? 0 : 2200 });
      });
      document.getElementById('btnShareSession')?.addEventListener('click', () => {
        // DINO-029c: dữ liệu đầy đủ cho thẻ chia sẻ kiểu Strava (từng hiệp, tổng hiệp/rep, bài chính, buổi chạy từ đồng hồ)
        let topPr = null;
        let topSet = null;
        let totalRunSec = 0;
        let totalSets = 0;
        let totalReps = 0;
        const stamps = [];
        const shareItems = [];
        for (const it of items) {
          const exObj = exById.get(swaps[it.id]?.exercise_id || it.exercise_id);
          const nm = exName(exObj) || 'Exercise';
          const doneLogs = (logs[it.id] || []).filter((lg) => lg.done !== false).sort((a, b) => (a.set_no || 0) - (b.set_no || 0));
          if (!doneLogs.length) continue;
          let exVol = 0, topKg = 0, topReps = 0, distM = 0, durS = 0;
          const setsDetail = [];
          for (const lg of doneLogs) {
            const reps = Number(lg.reps) || 0;
            const kg = Number(lg.load_kg) || 0;
            if (lg.logged_at) stamps.push(Date.parse(lg.logged_at));
            if (reps > 0 && kg > 0) {
              exVol += reps * kg;
              if (kg > topKg || (kg === topKg && reps > topReps)) { topKg = kg; topReps = reps; }
              const val = Math.round(e1rm(kg, reps) * 10) / 10;
              if (!topPr || val > topPr.e1rm) topPr = { name: nm, e1rm: val };
              if (!topSet || val > topSet.e1rm) topSet = { name: nm, kg, reps, e1rm: val };
            } else if (reps > topReps) {
              topReps = reps;
            }
            distM += Number(lg.distance_m) || 0;
            durS += Number(lg.duration_sec) || 0;
            if (!(Number(lg.distance_m) > 0)) setsDetail.push({ reps, kg, sec: Number(lg.duration_sec) || 0 });
          }
          if (distM > 0) totalRunSec += durS;
          else { totalSets += doneLogs.length; totalReps += setsDetail.reduce((a, x) => a + x.reps, 0); }
          shareItems.push({
            name: nm,
            sets: doneLogs.length,
            topReps,
            topKg,
            volumeKg: exVol,
            isRun: distM > 0,
            distanceKm: Math.round(distM / 10) / 100,
            durationSec: durS,
            setsDetail,
          });
        }
        // Thời gian tập kháng lực: từ hiệp đầu tới hiệp cuối (chỉ khi >= 5 phút, có dữ liệu giờ thật)
        const valid = stamps.filter(Number.isFinite).sort((a, b) => a - b);
        const spanSec = valid.length > 1 ? Math.round((valid[valid.length - 1] - valid[0]) / 1000) : 0;
        const run = runImport ? {
          name: runImport.name || '',
          distM: Number(runImport.distance_m) || 0,
          movingS: Number(runImport.moving_s) || 0,
          elapsedS: Number(runImport.elapsed_s) || 0,
          avgHr: Number(runImport.avg_hr) || null,
          maxHr: Number(runImport.max_hr) || null,
          elevM: runImport.elev_gain_m != null ? Number(runImport.elev_gain_m) : null,
          calories: Number(runImport.calories) || null,
          cadence: cadenceSpm(runImport.avg_cadence),
          device: runImport.device_name || '',
          timeLabel: runImport.started_at ? new Date(runImport.started_at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) : '',
          splits: normalizeSplits(runImport.splits),
        } : null;
        openSharePreviewModal({
          fullName: profile.full_name,
          sessionSummary: {
            title: s.title || 'Buổi tập DINOMET',
            date: s.scheduled_on || '',
            dateLabel: dm(s.scheduled_on || ''),
            durationSec: !run && totalSets > 0 && spanSec >= 300 ? spanSec : 0,
            runSec: totalRunSec,
            totalSets,
            totalReps,
            items: shareItems,
            volumeKg: completedStats.volume || 0,
            volumeSub: eqTonnage?.text ? `Bằng ${eqTonnage.text}` : '',
            km: completedStats.km || 0,
            distSub: eqDist?.text ? `Bằng ${eqDist.text}` : '',
            topPr,
            topSet,
            run,
            artPath: eqTonnage?.milestone?.image || eqDist?.milestone?.image || '/coach/img/art/eq/huy-chuong.webp',
          },
        });
      });
    }

    const promptSlot = document.getElementById('pushPromptSlot');
    if (promptSlot && !coachPT && !isCoach) {
      getSubscriptionStatus().then((st) => {
        if (!document.getElementById('pushPromptSlot')) return;
        if (!shouldShowPushPrompt({
          isClient: true,
          completed: true,
          supported: st.supported,
          iosNotInstalled: st.iosNotInstalled,
          permission: st.permission,
          subscribed: st.subscribed,
        })) return;
        promptSlot.innerHTML = `
          <div class="card card--hi stack" id="pushPromptCard" style="margin-bottom:12px;gap:8px">
            <div class="row row--between" style="align-items:flex-start;gap:8px">
              <div style="display:flex;align-items:center;gap:8px">${icon('bell', 16)}<strong>Bật thông báo để không lỡ tin nhắn của Coach</strong></div>
              <button type="button" class="btn btn--ghost small" id="btnPushPromptClose" aria-label="Đóng">${icon('close', 14)}</button>
            </div>
            ${st.iosNotInstalled
              ? '<p class="small muted" style="margin:0">Trên iPhone/iPad: bấm Chia sẻ trong Safari → Thêm vào MH chính, mở app từ biểu tượng rồi bật trong Tài khoản.</p>'
              : '<button type="button" class="btn btn--primary small" id="btnPushPromptEnable">Bật thông báo</button>'}
          </div>`;
        const dismiss = () => { markPushPrompted(); promptSlot.innerHTML = ''; };
        const closeBtn = document.getElementById('btnPushPromptClose');
        if (closeBtn) closeBtn.onclick = dismiss;
        const enableBtn = document.getElementById('btnPushPromptEnable');
        if (enableBtn) {
          enableBtn.onclick = async () => {
            enableBtn.disabled = true;
            try {
              const r = await subscribePush();
              markPushPrompted();
              promptSlot.innerHTML = '';
              if (r.ok) toast('Đã bật thông báo.');
              else if (r.reason === 'denied') toast('Bạn có thể bật lại trong Cài đặt trình duyệt.', 'error');
            } catch {
              enableBtn.disabled = false;
              toast('Không bật được thông báo lúc này.', 'error');
            }
          };
        }
      }).catch(() => {});
    }

  function blockHtml(b, bi) {
    const tp = timerPlan(b), timed = hasBlockTimer(b);
    return `<div class="card" data-blk="${bi}">
      <div class="${isChrome() ? 'cx-blk' : 'row row--between'}"${isChrome() ? (b.block_type === 'straight' && !timed ? ' hidden' : '') : ' style="flex-wrap:wrap;gap:6px"'}><strong>${esc(b.label ? b.label + '. ' : '')}${esc(blockSummary(b))}</strong>
        ${timed ? `<div class="row" style="gap:6px"><button type="button" class="btn btn--ghost small" data-timer="${bi}" style="display:inline-flex;align-items:center;gap:4px">${icon('timer', 14)} Bấm giờ</button><button type="button" class="btn btn--ghost small" data-fs-timer="${bi}" data-tour="log-fs-timer" style="display:inline-flex;align-items:center;gap:4px">${icon('play', 14)} Toàn màn hình</button></div>` : ''}</div>
      ${b.note ? `<p class="small muted">${esc(b.note)}</p>` : ''}
      ${timed ? `<div data-tpanel="${bi}" hidden class="card" style="text-align:center;background:var(--bg)">
        <div class="small muted" data-tlabel></div><div data-tclock style="font-size:48px;font-weight:700;font-variant-numeric:tabular-nums">${tp.countUp ? '0:00' : toClock(tp.segments[0]?.sec || 0)}</div>
        <div class="row" style="justify-content:center;gap:6px"><button type="button" class="btn btn--primary small" data-tgo>Bắt đầu</button><button type="button" class="btn btn--ghost small" data-treset>Đặt lại</button></div></div>` : ''}
      ${b.items.map((it) => itemHtml(b, it)).join('')}
    </div>`;
  }
  function progressionHtml(it, ex) {
    const hist = historyByEx.get(ex?.id || it.exercise_id) || [];
    const prog = computeProgression({ item: it, exercise: ex, historySessions: hist, kind: 'reps' });
    if (!prog || prog.kind === 'none') return { prog, html: '' };
    let chip = '';
    if (prog.kind === 'prescribed') {
      chip = `<div class="prog-row"><span class="prog-chip prog-chip--prescribed">${esc(prog.chipText)}</span></div>`;
    } else if (prog.kind === 'weight' || prog.kind === 'bodyweight') {
      const sugReps = prog.suggestedReps ?? prog.repsTarget ?? '';
      chip = `<div class="prog-row">
        <button type="button" class="prog-chip" data-apply-sug="${it.id}" data-sug-kg="${prog.suggestedKg ?? ''}" data-sug-reps="${sugReps}">${esc(prog.chipText)}</button>
        <button type="button" class="prog-info-btn" data-sug-info="${it.id}" aria-label="Giải thích gợi ý" aria-expanded="false">ⓘ</button>
      </div>
      <div class="prog-reason small muted" data-sug-reason="${it.id}" hidden>${esc(prog.reason)}</div>`;
    }
    const last = prog.historySummary ? `<div class="prog-last small muted">${esc(prog.historySummary)}</div>` : '';
    if (!chip && !last) return { prog, html: '' };
    return { prog, html: `<div class="prog-box" data-tour="log-prog">${chip}${last}</div>` };
  }
  function itemHtml(b, it) {
    const origEx = exById.get(it.exercise_id);
    const sw = swaps[it.id];
    const ex = sw ? (exById.get(sw.exercise_id) || origEx) : origEx;
    const isPainSwap = sw && (sw.swap_reason === 'pain' || sw.swap_reason === 'Đau/khó chịu');
    const kind = rowKind(b, it, ex), total = TOTAL_BLOCKS.has(b.block_type);
    const { prog, html: progHtml } = (kind === 'reps') ? progressionHtml(it, ex) : { prog: null, html: '' };
    const eqStep = prog?.step ?? stepForEquipment(ex?.equipment, it.load_kg ?? null);
    const setHdr = b.block_type === 'circuit' || b.block_type === 'hyrox' ? 'Vòng' : 'Hiệp';
    const head = kind === 'run'
      ? `<tr class="small muted"><th style="width:44px">${setHdr}</th><th>Cự ly (m)</th><th>Thời gian</th><th>HR TB</th><th>Pace</th><th style="width:52px"></th></tr>`
      : kind === 'timed'
        ? `<tr class="small muted"><th style="width:44px">${setHdr}</th><th>Giây</th><th style="width:52px"></th></tr>`
        : `<tr class="small muted set-hdr"><th>${setHdr}</th><th>${total ? 'Tổng rep' : 'Rep'}</th><th>Kg</th><th>RPE</th><th></th></tr>`;
    const curPref = ex ? prefs.get(ex.id) : null;
    const vInfo = ex ? effectiveVideo(ex, curPref) : { url: null };
    const vidAction = vInfo.url
      ? (videoEmbedUrl(vInfo.url)
        ? `<button type="button" class="btn btn--ghost small" data-ex-video="${esc(ex.id)}" data-vid-url="${esc(vInfo.url)}" data-vid-title="${esc(exName(ex))}" style="padding:4px 8px;font-size:12px;display:inline-flex;align-items:center;gap:4px">${icon('video', 11)} Clip</button>`
        : `<a class="btn btn--ghost small" data-ex-video="${esc(ex.id)}" href="${esc(vInfo.url)}" target="_blank" rel="noopener" style="padding:4px 8px;font-size:12px;display:inline-flex;align-items:center;gap:4px">${icon('video', 11)} Clip</a>`)
      : '';
    if (isChrome() && kind === 'reps') return chromeItemHtml({ b, it, ex, origEx, sw, prog, eqStep, vInfo, curPref });
    return `<div data-item="${it.id}" style="margin-top:12px">
      <div class="row row--between${isChrome() ? ' cx-timed' : ''}" style="align-items:center;gap:6px">${isChrome() ? `<span class="th">${artImg('stopwatch')}</span>` : ''}
        <a href="#/exercise/${ex?.id || it.exercise_id}" class="item-title" data-tour="log-ex-info" style="color:var(--text);text-decoration:none;font-size:17px;font-weight:700;display:inline-flex;align-items:center;gap:6px;min-width:0">
          <span>${esc(exName(ex) || 'Bài tập')}</span>
          <span class="muted" style="font-size:13px;font-weight:400;opacity:.7">ⓘ</span>
        </a>
        <div class="row" style="gap:4px;flex:none">
          ${kind === 'timed' && Number(it.duration_sec) > 0 && !fb?.completed ? `<button type="button" class="btn btn--ghost small" data-timed-go="${it.id}" style="padding:4px 8px;font-size:12px;display:inline-flex;align-items:center;gap:4px">${icon('timer', 12)} ${Number(it.duration_sec)}s</button>` : ''}
          ${vidAction}
          ${!fb?.completed ? `<button type="button" class="btn btn--ghost small" data-swap="${it.id}" data-tour="log-swap" style="padding:4px 10px;font-size:12px">Đổi bài</button>` : ''}
        </div>
      </div>
      ${curPref?.note ? `<button type="button" class="pref-note-preview" data-pref-note aria-expanded="false">${esc(curPref.note)}</button>` : ''}
      ${sw ? `<div style="margin:2px 0 4px"><span class="badge ${isPainSwap ? 'badge--flag' : ''}" style="font-size:11px">Đã đổi từ ${esc(exName(origEx))} (${esc(swapReasonLabel(sw.swap_reason))})</span></div>` : ''}
      <div class="small muted">${esc(itemSummary(it))}${it.note ? ' · ' + esc(it.note) : ''}</div>
      ${progHtml}
      <table class="set-tbl" style="width:100%;border-collapse:collapse;margin-top:4px"><thead>${head}</thead>
      <tbody>${rowsOf[it.id].map((r) => {
        const hist = historyByEx.get(ex?.id || it.exercise_id) || [];
        const prevSet = kind === 'reps' && !fb?.completed ? lastSessionSet(hist, r.set_no) : null;
        return rowHtml(kind, r, eqStep, prevSet);
      }).join('')}</tbody></table></div>`;
  }
  /** DINO-079: một bài kiểu kính. Hiệp chưa có tạ được điền sẵn theo lần trước; mặt kính do logGlass.js vẽ. */
  function chromeItemHtml({ b, it, ex, origEx, sw, prog, eqStep, vInfo, curPref }) {
    const hist = historyByEx.get(ex?.id || it.exercise_id) || [];
    const best = (h) => (h?.sets || []).filter((x) => x.done !== false).reduce((m, x) => (!m || Number(x.load_kg || 0) > Number(m.load_kg || 0) ? x : m), null);
    const rows = rowsOf[it.id];
    if (!fb?.completed) {
      for (const r of rows) {
        if (r.done || r.load_kg != null) continue;
        const kg = lastSessionSet(hist, r.set_no)?.load_kg ?? best(hist[0])?.load_kg; // chỉ điền tạ lần trước; tăng tạ là gợi ý, người tập tự quyết
        if (kg != null) r.load_kg = kg;
      }
    }
    const ls = best(hist[0]);
    const rpeTxt = (v) => (v != null && v !== '' ? `RPE ${fmtKgVi(v)}` : null);
    const emb = vInfo.url ? videoEmbedUrl(vInfo.url) : null;
    const range = it.reps_min != null && it.reps_max != null && it.reps_max !== it.reps_min ? `${it.reps_min} đến ${it.reps_max} lần` : null;
    glassMeta.set(String(it.id), {
      name: exName(ex) || 'Bài tập', exId: ex?.id || it.exercise_id, art: artOf(ex), bw: isBodyweight(ex) && it.load_kg == null && ls?.load_kg == null,
      last: ls ? ['Lần trước', [ls.load_kg != null ? `${fmtKgVi(ls.load_kg)} kg` : null, ls.reps != null ? `${ls.reps} lần` : null].filter(Boolean).join(', '), rpeTxt(ls.rpe)].filter(Boolean) : null,
      target: [range, rpeTxt(it.target_rpe), it.pct_1rm != null ? `${it.pct_1rm}% 1RM` : null, it.tempo ? `nhịp ${it.tempo}` : null].filter(Boolean).join(', '),
      note: it.note || '', prefNote: curPref?.note || '', swapped: sw ? exName(origEx) : '',
      video: !vInfo.url ? '' : emb
        ? `<button type="button" data-ex-video="${esc(ex.id)}" data-vid-url="${esc(vInfo.url)}" data-vid-title="${esc(exName(ex))}">Xem clip</button>`
        : `<a data-ex-video="${esc(ex.id)}" href="${esc(vInfo.url)}" target="_blank" rel="noopener">Xem clip</a>`,
      suggest: prog?.kind === 'weight' && prog.suggestedKg != null && it.load_kg == null && Number(prog.suggestedKg) > Number(ls?.load_kg ?? 0) ? Number(prog.suggestedKg) : null,
      hist: hist.slice(0, 4).map((h) => { const x = best(h); return x ? { day: dm(h.scheduledOn), kg: x.load_kg, reps: x.reps, rpe: x.rpe } : null; }).filter(Boolean),
      cue: ex?.cues || '', word: ['circuit', 'hyrox'].includes(b.block_type) ? 'Vòng' : 'Hiệp', total: TOTAL_BLOCKS.has(b.block_type),
      group: ['superset', 'circuit', 'hyrox'].includes(b.block_type) && b.items.length > 1 ? b.id : null, step: eqStep,
    });
    return glassShell(it.id, `<table class="set-tbl" hidden><tbody>${rows.map((r) => rowHtml('reps', r, eqStep, null)).join('')}</tbody></table>`);
  }
  function rowHtml(kind, r, eqStep = 2.5, prevSessionSet = null) {
    const n = (k, w = 64, step = 'any', mode = 'numeric') => `<td><input class="input num" data-k="${k}" type="number" inputmode="${mode}" step="${step}" min="0" value="${r[k] ?? ''}" style="width:100%;max-width:${w}px;padding:6px;text-align:center;font-size:20px"></td>`;
    if (kind === 'run' || kind === 'timed') {
      const cells = kind === 'run'
        ? `${n('distance_m', 80, 1, 'numeric')}<td><input class="input num" data-k="duration" inputmode="numeric" value="${toClock(r.duration_sec)}" placeholder="mm:ss" style="width:100%;max-width:80px;padding:6px;text-align:center;font-size:20px"></td>${n('avg_hr', 60, 1, 'numeric')}<td class="small" data-pace>${pace(r.distance_m, r.duration_sec) || ''}</td>`
        : n('duration_sec', 80, 1, 'numeric');
      return `<tr data-set="${r.set_no}" class="${r.done ? 'row-done' : ''}"><td class="small">${r.set_no}</td>${cells}
        <td><button type="button" class="btn small ${r.done ? 'btn--primary' : ''}" data-done aria-label="Xong hiệp ${r.set_no}" style="min-width:40px;min-height:40px;display:inline-flex;align-items:center;justify-content:center">${icon('check', 14)}</button></td></tr>`;
    }
    const rpeSel = `<select data-k="rpe" data-tour="log-set-rpe" class="num set-rpe" aria-label="RPE hiệp ${r.set_no}">${RPES.map((v) => `<option value="${v}"${r.rpe != null && Number(v) === Number(r.rpe) && v ? ' selected' : ''}>${v || '–'}</option>`).join('')}</select>`;
    const copyPrevBtn = r.set_no > 1
      ? `<button type="button" class="set-copy-btn" data-copy-prev data-tour="log-copy-prev" aria-label="Chép từ hiệp trước">= hiệp trước</button>`
      : '';
    const lastHint = prevSessionSet
      ? (prevSessionSet.load_kg != null ? `${fmtKgVi(prevSessionSet.load_kg)}×${prevSessionSet.reps ?? '–'}` : `${prevSessionSet.reps} rep`)
      : '';
    const copyLastBtn = prevSessionSet
      ? `<button type="button" class="set-copy-btn set-copy-btn--last" data-copy-last data-last-kg="${prevSessionSet.load_kg ?? ''}" data-last-reps="${prevSessionSet.reps ?? ''}" aria-label="Chép tạ và rep buổi trước hiệp ${r.set_no}">= lần trước (${esc(lastHint)})</button>`
      : '';
    const subRow = (copyPrevBtn || copyLastBtn)
      ? `<div class="set-tr__sub">${copyPrevBtn}${copyLastBtn}</div>`
      : '';
    return `<tr data-set="${r.set_no}" class="set-tr ${r.done ? 'row-done' : ''}"><td colspan="100%" class="set-tr__td">
      <div class="set-tr__main">
        <span class="small set-tr__no">${r.set_no}</span>
        <input class="input num set-in-reps" data-k="reps" type="number" inputmode="numeric" step="1" min="0" value="${r.reps ?? ''}" aria-label="Rep hiệp ${r.set_no}">
        <div class="kg-stepper" data-tour="log-kg-step">
          <button type="button" class="kg-step-btn" data-step-kg="-${eqStep}" aria-label="Giảm ${fmtKgVi(eqStep)} kg">-</button>
          <input class="input num kg-step-in" data-k="load_kg" type="number" inputmode="decimal" step="any" min="0" value="${r.load_kg ?? ''}" aria-label="Kg hiệp ${r.set_no}">
          <button type="button" class="kg-step-btn" data-step-kg="${eqStep}" aria-label="Tăng ${fmtKgVi(eqStep)} kg">+</button>
        </div>
        ${rpeSel}
        <button type="button" class="btn small set-done-btn ${r.done ? 'btn--primary' : ''}" data-done data-tour="log-set-done" aria-label="Xong hiệp ${r.set_no}">${icon('check', 14)}</button>
      </div>
      ${subRow}
    </td></tr>`;
  }

  // ---------- Ghi hiệp ----------
  let isDirty = !!draft;

  function saveDraft() {
    if (fb?.completed) return;
    const inputs = {};
    document.querySelectorAll('#log [data-item]').forEach((itemEl) => {
      const itemId = itemEl.dataset.item;
      inputs[itemId] = {};
      itemEl.querySelectorAll('tr[data-set]').forEach((tr) => {
        const setNo = Number(tr.dataset.set);
        const done = tr.querySelector('[data-done]')?.classList.contains('btn--primary') || false;
        const v = (k) => { const el = tr.querySelector(`[data-k="${k}"]`); return el && el.value !== '' ? Number(el.value) : null; };
        const durEl = tr.querySelector('[data-k="duration"]');
        const durSec = durEl ? fromClock(durEl.value) : v('duration_sec');
        inputs[itemId][setNo] = {
          reps: v('reps'),
          load_kg: v('load_kg'),
          rpe: v('rpe'),
          distance_m: v('distance_m'),
          duration_sec: durSec,
          avg_hr: v('avg_hr'),
          done,
        };
      });
    });

    const finEl = $('#fin');
    const fin = finEl ? {
      rpe: finEl.rpe?.value || '',
      note: finEl.note?.value || '',
      pain: [...document.querySelectorAll('[data-pain]:checked')].map((c) => ({
        area: c.dataset.pain,
        level: Number(document.querySelector(`[data-lvl="${CSS.escape(c.dataset.pain)}"]`)?.value || 1),
      })),
    } : null;

    const draftData = {
      sessionId: s.id,
      savedAt: Date.now(),
      swaps,
      inputs,
      fin,
    };
    isDirty = true;
    try { localStorage.setItem(draftKey, JSON.stringify(draftData)); } catch { /* */ }
    persistActiveSession();
  }

  let activeFocusLoad = null;
  function getActiveWorkoutMeta(targetEl = null) {
    const itemEl = targetEl?.closest?.('[data-item]')
      || [...document.querySelectorAll('#log [data-item]')].find((el) => el.querySelector('tr[data-set]:not(.row-done)'))
      || document.querySelector('#log [data-item]');
    const trEl = targetEl?.closest?.('tr[data-set]')
      || itemEl?.querySelector('tr[data-set]:not(.row-done)')
      || itemEl?.querySelector('tr[data-set]');
    const rows = itemEl ? [...itemEl.querySelectorAll('tr[data-set]')] : [];
    const exTitle = itemEl?.querySelector('.item-title span')?.textContent?.trim() || 'Buổi tập';
    const doneCount = rows.filter((r) => r.querySelector('[data-done]')?.classList.contains('btn--primary')).length;
    const setNo = trEl ? Number(trEl.dataset.set) : (rows.length ? Math.min(rows.length, doneCount + 1) : 1);
    const directLoadEl = trEl?.querySelector('[data-k="load_kg"]');
    const directLoad = directLoadEl && Number(directLoadEl.value) > 0 ? Number(directLoadEl.value) : null;
    const savedLastLoad = loadActiveSession()?.lastLoad || null;
    const loadInput = directLoadEl
      || [...document.querySelectorAll('#log [data-k="load_kg"]')].reverse().find((i) => Number(i.value) > 0);
    const loadVal = directLoad ?? activeFocusLoad ?? savedLastLoad ?? (loadInput && Number(loadInput.value) > 0 ? Number(loadInput.value) : null);
    return {
      exName: exTitle,
      setNo,
      setTotal: rows.length || null,
      lastLoad: loadVal || null,
    };
  }

  function persistActiveSession(extra = {}, targetEl = null) {
    if (fb?.completed || coachPT) return;
    const prev = loadActiveSession();
    const same = prev && prev.sessionId === s.id ? prev : null;
    const meta = getActiveWorkoutMeta(targetEl);
    if (targetEl && meta.lastLoad && meta.lastLoad > 0) activeFocusLoad = meta.lastLoad;
    saveActiveSession({
      sessionId: s.id,
      route: `#/client/session/${s.id}`,
      exName: extra.exName ?? meta.exName ?? same?.exName ?? 'Buổi tập',
      setNo: extra.setNo ?? meta.setNo ?? same?.setNo ?? 1,
      setTotal: extra.setTotal ?? meta.setTotal ?? same?.setTotal ?? null,
      lastLoad: extra.lastLoad !== undefined ? extra.lastLoad : (meta.lastLoad ?? same?.lastLoad ?? null),
      restEndsAt: extra.restEndsAt !== undefined ? extra.restEndsAt : (same?.restEndsAt ?? null),
      updatedAt: Date.now(),
    });
    try { sessionStorage.removeItem(MINIBAR_HIDDEN_KEY); } catch { /* */ }
    syncMiniBar();
  }

  function openToolsSheet() {
    try {
      closeToolsSheet();
      const meta = getActiveWorkoutMeta();
      const defaultLoad = (meta.lastLoad && meta.lastLoad > 0) ? meta.lastLoad : (loadActiveSession()?.lastLoad || null);
      const sheet = document.createElement('div');
      sheet.id = 'toolsSheet';
      sheet.className = 'tools-overlay';
      sheet.setAttribute('role', 'dialog');
      sheet.setAttribute('aria-modal', 'true');
      sheet.setAttribute('aria-labelledby', 'toolsSheetTitle');
      sheet.setAttribute('open', '');
      sheet.innerHTML = `
        <div class="tools-overlay__panel" id="toolsSheetPanel">
          <div class="tools-sheet__head" id="toolsSheetDrag">
            <div class="sheet-handle"></div>
            <div class="row row--between" style="align-items:center;margin-bottom:10px">
              <strong id="toolsSheetTitle" style="font-size:17px">Công cụ trong buổi</strong>
              <button type="button" class="btn btn--ghost small" id="toolsSheetClose" aria-label="Đóng" style="display:inline-flex;align-items:center;gap:4px">${icon('close', 16)} Đóng</button>
            </div>
          </div>
          <div id="toolsSheetBody" class="tools-sheet__body"></div>
        </div>`;

      savedBodyOverflow = document.body.style.overflow || '';
      document.body.style.overflow = 'hidden';
      document.body.appendChild(sheet);

      mountTools($('#toolsSheetBody', sheet), { inSession: true, defaultLoad });

      $('#toolsSheetClose', sheet).onclick = closeToolsSheet;
      sheet.onclick = (e) => { if (e.target === sheet) closeToolsSheet(); };
      toolsEscHandler = (e) => { if (e.key === 'Escape') closeToolsSheet(); };
      document.addEventListener('keydown', toolsEscHandler);

      // Vuốt xuống để đóng
      const panel = $('#toolsSheetPanel', sheet);
      const drag = $('#toolsSheetDrag', sheet);
      let startY = 0;
      let deltaY = 0;
      drag.ontouchstart = (e) => { startY = e.touches[0].clientY; deltaY = 0; };
      drag.ontouchmove = (e) => {
        deltaY = Math.max(0, e.touches[0].clientY - startY);
        if (deltaY > 6) panel.style.transform = `translateY(${deltaY}px)`;
      };
      drag.ontouchend = () => {
        panel.style.transform = '';
        if (deltaY > 60) closeToolsSheet();
      };
    } catch (err) {
      closeToolsSheet();
      console.error('[toolsSheet]', err);
      toast('Không mở được Công cụ, thử lại', 'error');
    }
  }

  bindToolsDelegation();
  toolsOpenHandler = openToolsSheet;
  $('#log').addEventListener('focusin', (e) => {
    const loadEl = e.target.closest('tr[data-set]')?.querySelector('[data-k="load_kg"]');
    if (loadEl && Number(loadEl.value) > 0) activeFocusLoad = Number(loadEl.value);
    if (e.target.matches('input[data-k]')) {
      try { e.target.select(); } catch { /* */ }
    }
  });
  // Vuốt phải >= 60px trên dòng hiệp để đánh dấu xong nhanh (bỏ qua vùng mép trái < 28px dành cho vuốt quay lại)
  let swipeRow = null;
  let swipeX0 = 0;
  let swipeY0 = 0;
  let swipeDx = 0;
  $('#log').addEventListener('touchstart', (e) => {
    const tr = e.target.closest('tr[data-set]');
    const x0 = e.touches[0].clientX;
    if (!tr || x0 < 28 || e.target.closest('input, select, button, a')) { swipeRow = null; return; }
    swipeRow = tr;
    swipeX0 = x0;
    swipeY0 = e.touches[0].clientY;
    swipeDx = 0;
  }, { passive: true });
  $('#log').addEventListener('touchmove', (e) => {
    if (!swipeRow) return;
    const dx = e.touches[0].clientX - swipeX0;
    const dy = e.touches[0].clientY - swipeY0;
    if (Math.abs(dy) > 28 && Math.abs(dx) < Math.abs(dy) * 1.4) {
      swipeRow.style.transform = '';
      swipeRow = null;
      return;
    }
    if (dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      swipeDx = dx;
      swipeRow.style.transform = `translateX(${Math.min(dx, 76)}px)`;
      e.stopPropagation();
    }
  }, { passive: true });
  $('#log').addEventListener('touchend', (e) => {
    if (!swipeRow) return;
    const tr = swipeRow;
    const dx = swipeDx;
    swipeRow = null;
    swipeDx = 0;
    tr.style.transform = '';
    if (dx >= 60) {
      e.stopPropagation();
      tr.querySelector('[data-done]')?.click();
    }
  });
  $('#log').addEventListener('touchcancel', () => {
    if (swipeRow) swipeRow.style.transform = '';
    swipeRow = null;
    swipeDx = 0;
  });
  $('#log').addEventListener('input', (e) => {
    const tr = e.target.closest('tr[data-set]');
    if (!tr) return;
    const loadEl = tr.querySelector('[data-k="load_kg"]');
    if (loadEl && Number(loadEl.value) > 0) activeFocusLoad = Number(loadEl.value);
    persistActiveSession({}, tr);
  });

  if (isChrome()) {
    bindGlassLog($('#log'), {
      meta: (id) => glassMeta.get(String(id)),
      readonly: Boolean(fb?.completed),
      onDraft: (tr) => {
        const kg = Number(tr?.querySelector('[data-k="load_kg"]')?.value);
        if (kg > 0) activeFocusLoad = kg;
        saveDraft(); persistActiveSession({}, tr);
      },
      onAllDone: () => document.getElementById('fin')?.previousElementSibling?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
      onEdited: async (trs) => {
        for (const tr of trs) {
          const itemId = tr.closest('[data-item]').dataset.item, it = items.find((x) => x.id === itemId), sw = swaps[itemId];
          const v = (k) => { const el = tr.querySelector(`[data-k=${k}]`); return el && el.value !== '' ? Number(el.value) : null; };
          try {
            await saveLog({ client_id: s.client_id, block_item_id: itemId, set_no: +tr.dataset.set, done: true, reps: v('reps'), load_kg: v('load_kg'), rpe: v('rpe'), distance_m: null, avg_hr: null, duration_sec: null,
              exercise_id: sw ? sw.exercise_id : (it.exercise_id || null), swapped_from: sw ? sw.swapped_from : null, swap_reason: sw ? sw.swap_reason : null });
          } catch (err) { toast(viError(err), 'error'); }
        }
        sync();
      },
    });
  }
  if (!fb?.completed && !coachPT) {
    const savedActive = loadActiveSession();
    const hasDoneInit = document.querySelectorAll('#log [data-done].btn--primary').length > 0;
    if (savedActive?.sessionId === s.id) {
      if (savedActive.restEndsAt && savedActive.restEndsAt > Date.now()) {
        const left = Math.ceil((savedActive.restEndsAt - Date.now()) / 1000);
        startRest(left, 'Nghỉ', savedActive.restEndsAt, isChrome());
      }
    } else if (draft || hasDoneInit) {
      persistActiveSession();
    }
  }

  setLeaveGuard(() => {
    if (fb?.completed) return null;
    const hasDone = document.querySelectorAll('[data-done].btn--primary').length > 0;
    const hasDraft = !!localStorage.getItem(draftKey);
    if (hasDone || isDirty || hasDraft) {
      return {
        title: 'Buổi tập chưa hoàn thành',
        body: 'Bạn có chắc muốn rời đi? Dữ liệu đã nhập vẫn được giữ nháp.',
        confirmText: 'Thoát',
        cancelText: 'Ở lại',
      };
    }
    return null;
  });

  /** Đổi bài cho buổi này (dùng chung cho cả hai giao diện). */
  async function applySwap(it, origEx, newExId, reason) {
    const newEx = exById.get(newExId);
    if (!newEx) return;
    // Bài mới, mức tạ khác: hiệp chưa làm bỏ số tạ của bài cũ để điền lại theo lịch sử bài mới
    if (isChrome()) {
      document.querySelectorAll(`[data-item="${it.id}"] tr[data-set]`).forEach((tr) => {
        const r = rowsOf[it.id].find((x) => String(x.set_no) === tr.dataset.set);
        if (!r) return;
        r.done = tr.classList.contains('row-done');
        const num = (k) => { const v = tr.querySelector(`[data-k="${k}"]`)?.value; return v === '' || v == null ? null : Number(v); };
        r.reps = num('reps'); r.rpe = num('rpe'); r.load_kg = r.done ? num('load_kg') : null;
      });
    }
    playSfx('whoosh', { volume: 0.6 });
    swaps[it.id] = {
      exercise_id: newEx.id,
      swapped_from: origEx.id,
      swap_reason: reason,
    };

    // Chrome: hiệp đã tập trước khi đổi vẫn thuộc bài cũ, không ghi đè tên bài
    const existingLogs = isChrome() ? [] : (logs[it.id] || []);
    for (const l of existingLogs) {
      l.exercise_id = newEx.id;
      l.swapped_from = origEx.id;
      l.swap_reason = reason;
      if (l.done) saveLog(l).catch(() => {});
    }

    if (!historyByEx.has(newEx.id)) {
      try {
        const extra = await loadExerciseHistory(s.client_id, s.id, [newEx.id]);
        for (const [k, v] of extra.entries()) historyByEx.set(k, v);
      } catch { /* */ }
    }
    const blk = s.blocks.find((b) => b.items.some((x) => x.id === it.id));
    const itemContainer = document.querySelector(`[data-item="${it.id}"]`);
    if (itemContainer && blk) {
      const temp = document.createElement('div');
      temp.innerHTML = itemHtml(blk, it);
      itemContainer.replaceWith(temp.firstElementChild);
      if (isChrome()) glassRefresh(String(it.id));
    }

    saveDraft();
    toast(`Đã đổi sang ${exName(newEx)}`);
  }

  function openSwapSheet(itemId) {
    const it = items.find((x) => x.id === itemId);
    if (!it) return;
    const origEx = exById.get(it.exercise_id);
    const sw = swaps[it.id];
    const currentEx = sw ? (exById.get(sw.exercise_id) || origEx) : origEx;

    if (isChrome()) {
      const kgCache = async (ids) => {
        const m = await loadExerciseHistory(s.client_id, s.id, ids);
        return new Map(ids.map((id) => [id, lastSessionSet(m.get(id) || [], 1)?.load_kg ?? null]));
      };
      openChromeSwap({
        name: exName(currentEx) || 'bài tập',
        list: sortWithFavorites(suggestExerciseSwaps(origEx, exList), prefs).filter((x) => x.id !== currentEx.id && !items.some((o) => (swaps[o.id]?.exercise_id || o.exercise_id) === x.id)),
        search: (q) => sortWithFavorites(filterExercises(exList, { q }), prefs),
        rowText: (x) => ({ art: artOf(x), name: exName(x), sub: (x.primary_muscles || []).map((mu) => MUSCLE_VI[mu] || mu).join(', ') }),
        lastKg: kgCache,
        onPick: (id) => applySwap(it, origEx, id, 'other'),
      });
      return;
    }

    let dlg = document.getElementById('swapSheet');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'swapSheet';
      dlg.className = 'sheet';
      document.body.appendChild(dlg);
    }

    let selectedReason = sw?.swap_reason || 'busy';
    if (selectedReason === 'Kẹt máy') selectedReason = 'busy';
    else if (selectedReason === 'Không có dụng cụ') selectedReason = 'equipment';
    else if (selectedReason === 'Đau/khó chịu') selectedReason = 'pain';
    else if (selectedReason === 'Khác') selectedReason = 'other';

    let searchQuery = '';
    const suggestions = sortWithFavorites(suggestExerciseSwaps(origEx, exList), prefs);

    function renderList() {
      const q = searchQuery.trim();
      const list = q ? sortWithFavorites(filterExercises(exList, { q }), prefs).slice(0, 25) : suggestions.slice(0, 10);
      const listEl = dlg.querySelector('#swapExList');
      if (!listEl) return;
      if (!list.length) {
        listEl.innerHTML = '<div class="muted small" style="text-align:center;padding:16px">Không tìm thấy bài phù hợp.</div>';
        return;
      }
      listEl.innerHTML = list.map((e) => {
        const isCurrent = e.id === currentEx.id;
        const isFav = Boolean(prefs.get(e.id)?.favorite);
        const muscles = (e.primary_muscles || []).map((m) => MUSCLE_VI[m] || m).join(', ');
        const equip = (e.equipment || []).map((eq) => EQUIP_VI[eq] || eq).join(', ');
        return `
          <div class="card" style="padding:10px;margin-bottom:8px;cursor:pointer;border:${isCurrent ? '1.5px solid var(--tint)' : '1px solid var(--line)'}" data-pick-ex="${e.id}">
            <div class="row row--between" style="align-items:center">
              <div style="min-width:0;display:flex;align-items:center;gap:6px">
                ${isFav ? `<span style="color:var(--tint);display:inline-flex;flex:none">${icon('starFill', 12)}</span>` : ''}
                <div style="min-width:0">
                  ${exerciseNameHtml(e, esc)}
                  <div class="small muted" style="margin-top:2px">${esc(muscles)}${equip ? ' · ' + esc(equip) : ''}</div>
                </div>
              </div>
              <button type="button" class="btn small ${isCurrent ? 'btn--primary' : 'btn--ghost'}" style="pointer-events:none">
                ${isCurrent ? 'Đang chọn' : 'Chọn'}
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

    dlg.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="row row--between" style="align-items:center;margin-bottom:12px">
        <h3 style="margin:0;font-size:17px">Đổi bài: ${esc(exName(origEx) || 'Bài tập')}</h3>
        <button type="button" class="btn btn--ghost small" id="closeSwapSheet" aria-label="Đóng" style="display:inline-flex;align-items:center;justify-content:center">${icon('close', 14)}</button>
      </div>

      <div class="small muted" style="margin-bottom:6px">Lý do đổi bài:</div>
      <div class="chips" style="margin-bottom:14px" id="swapReasonChips">
        ${SWAP_REASONS.map((r) => `
          <button type="button" class="chip" data-reason="${r.code}" aria-pressed="${r.code === selectedReason ? 'true' : 'false'}">
            ${esc(r.label)}
          </button>
        `).join('')}
      </div>

      <div class="field" style="margin-bottom:12px">
        <input class="input" id="swapSearchInput" placeholder="Tìm bài khác trong thư viện (không cần dấu)…" autocomplete="off">
      </div>

      <div class="small muted" style="margin-bottom:6px" id="swapListTitle">${searchQuery ? 'Kết quả tìm kiếm' : 'Gợi ý tương đương (cùng nhóm cơ & chuyển động)'}:</div>
      <div id="swapExList" style="max-height:45vh;overflow-y:auto;padding-right:2px"></div>
    `;

    renderList();

    dlg.querySelectorAll('#swapReasonChips [data-reason]').forEach((btn) => {
      btn.onclick = () => {
        selectedReason = btn.dataset.reason;
        dlg.querySelectorAll('#swapReasonChips [data-reason]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.reason === selectedReason ? 'true' : 'false'));
      };
    });

    const searchInp = dlg.querySelector('#swapSearchInput');
    searchInp.oninput = (e) => {
      searchQuery = e.target.value;
      const titleEl = dlg.querySelector('#swapListTitle');
      if (titleEl) titleEl.textContent = searchQuery.trim() ? 'Kết quả tìm kiếm' : 'Gợi ý tương đương (cùng nhóm cơ & chuyển động):';
      renderList();
    };

    dlg.querySelector('#swapExList').onclick = async (e) => {
      const card = e.target.closest('[data-pick-ex]');
      if (!card) return;
      const newExId = card.dataset.pickEx;
      if (!exById.get(newExId)) return;
      dlg.close();
      await applySwap(it, origEx, newExId, selectedReason);
    };

    dlg.querySelector('#closeSwapSheet').onclick = () => dlg.close();
    dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
    dlg.showModal();
  }

  const sync = () => { const n = pendingCount(), el = $('#sync'); if (!el) return; el.style.display = n ? '' : 'none'; el.textContent = `Chưa đồng bộ ${n} hiệp`; };
  sync();
  flushP.then(() => sync());
  if (!fb?.completed) keepAwake(); // DINO-048: giữ màn hình sáng trong lúc ghi buổi
  const onOnline = async () => {
    await flushPending();
    sync();
    // Đồng bộ readiness offline nếu có
    try {
      const off = localStorage.getItem(offKey);
      if (off) { await saveFeedback(JSON.parse(off)); localStorage.removeItem(offKey); }
    } catch { /* */ }
    if (!pendingCount()) toast('Đã đồng bộ dữ liệu lúc mất mạng.');
  };
  addEventListener('online', onOnline);
  addEventListener('hashchange', () => removeEventListener('online', onOnline), { once: true });

  // ---------- Readiness & Warmup interactions ----------
  const rdScores = { sleep: 3, soreness: 3, stress: 3, energy: 3 };
  function updateRdBox() {
    const box = $('#rdBox');
    if (!box) return;
    box.innerHTML = renderReadinessBox();
    wireReadiness();
  }
  function wireReadiness() {
    const box = $('#rdBox');
    if (!box) return;

    box.querySelectorAll('[data-score-row]').forEach((row) => {
      const key = row.dataset.scoreRow;
      row.querySelectorAll('[data-val]').forEach((btn) => {
        btn.onclick = () => {
          rdScores[key] = Number(btn.dataset.val);
          row.querySelectorAll('[data-val]').forEach((b) => b.classList.replace('btn--primary', 'btn--ghost'));
          btn.classList.replace('btn--ghost', 'btn--primary');
          const vl = document.getElementById('v_' + key);
          if (vl) vl.textContent = rdScores[key];
        };
      });
    });

    const skipBtn = $('#rdSkip', box);
    if (skipBtn) {
      skipBtn.onclick = () => {
        sessionStorage.setItem('dcoach_skip_rd_' + s.id, '1');
        skipped = true;
        updateRdBox();
      };
    }

    const qBox = $('#rdQuestions', box), quick = $('#rdQuick', box);
    const moreBtn = $('#rdMore', box);
    if (moreBtn && qBox) moreBtn.onclick = () => { qBox.style.display = ''; if (quick) quick.style.display = 'none'; };
    const okBtn = $('#rdOk', box);
    if (okBtn) {
      okBtn.onclick = () => {
        Object.assign(rdScores, { sleep: 4, soreness: 2, stress: 2, energy: 4 }); // "Ổn" = ngủ tốt, ít mỏi, ít stress, đủ năng lượng (mức Xanh)
        box.querySelectorAll('[data-rd-pain]:checked').forEach((c) => { c.checked = false; });
        haptic('light');
        $('#rdDone', box)?.click();
        if (isChrome()) setTimeout(glassToStage, 350);
      };
    }
    const doneBtn = $('#rdDone', box);
    if (doneBtn) {
      doneBtn.onclick = async () => {
        const pain = [...box.querySelectorAll('[data-rd-pain]:checked')].map((c) => c.dataset.rdPain);
        const score = readinessScore(rdScores);
        const level = readinessLevel(score, pain);
        const rdObj = {
          sleep: rdScores.sleep,
          soreness: rdScores.soreness,
          stress: rdScores.stress,
          energy: rdScores.energy,
          pain,
          score,
          level,
          warmup_done: false,
          at: new Date().toISOString(),
        };
        await busy(doneBtn, async () => {
          readiness = rdObj;
          const row = {
            client_id: s.client_id,
            session_id: s.id,
            readiness: rdObj,
            completed: fb?.completed || false,
            coach_reviewed: fb?.coach_reviewed ?? isCoach,
          };
          try {
            await saveFeedback(row);
            localStorage.removeItem(offKey);
            toast('Đã lưu đánh giá sẵn sàng.');
          } catch {
            localStorage.setItem(offKey, JSON.stringify(row));
            toast('Mất mạng — đã lưu tạm trên máy.');
          }
          updateRdBox();
        });
      };
    }

    const wmChk = $('#warmupDone', box);
    if (wmChk) {
      wmChk.onchange = async () => {
        if (!readiness) return;
        readiness.warmup_done = wmChk.checked;
        const txt = $('#warmupDoneTxt', box);
        if (txt) txt.textContent = readiness.warmup_done ? 'Đã khởi động xong' : 'Đã khởi động xong';
        const row = {
          client_id: s.client_id,
          session_id: s.id,
          readiness,
          completed: fb?.completed || false,
          coach_reviewed: fb?.coach_reviewed ?? isCoach,
        };
        try {
          await saveFeedback(row);
          localStorage.removeItem(offKey);
          toast(readiness.warmup_done ? 'Đã ghi nhận khởi động' : 'Đã bỏ ghi nhận khởi động.');
        } catch {
          localStorage.setItem(offKey, JSON.stringify(row));
        }
      };
    }

    box.querySelectorAll('[data-wtimer]').forEach((tb) => {
      tb.onclick = () => {
        const idx = Number(tb.dataset.wtimer);
        const st = curPlan[idx];
        if (st) startRest(st.sec, st.label.split('(')[0].trim());
      };
    });
  }
  wireReadiness();

  $('#log').addEventListener('input', (e) => {
    const tr = e.target.closest('tr[data-set]'); if (!tr) return;
    const pc = tr.querySelector('[data-pace]');
    if (pc) pc.textContent = pace(Number(tr.querySelector('[data-k=distance_m]').value), fromClock(tr.querySelector('[data-k=duration]').value)) || '';
    saveDraft();
  });
  $('#fin').addEventListener('click', (e) => {
    const b = e.target.closest('[data-fin-rpe]'); if (!b) return;
    const f = $('#fin'); f.rpe.value = b.dataset.finRpe;
    f.querySelectorAll('[data-fin-rpe]').forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', String(on)); });
    haptic('light'); saveDraft();
  });
  $('#fin').addEventListener('input', () => saveDraft());
  $('#fin').addEventListener('change', () => saveDraft());

  $('#log').addEventListener('click', async (e) => {
    const noteBtn = e.target.closest('[data-pref-note]');
    if (noteBtn) {
      const open = noteBtn.classList.toggle('is-open');
      noteBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      return;
    }
    const vidBtn = e.target.closest('button[data-ex-video]');
    if (vidBtn) {
      const emb = videoEmbedUrl(vidBtn.dataset.vidUrl);
      if (emb) {
        document.getElementById('exVideoOverlay')?.remove();
        const ov = document.createElement('div');
        ov.id = 'exVideoOverlay';
        ov.className = 'tools-overlay share-sheet-overlay';
        ov.setAttribute('role', 'dialog');
        ov.setAttribute('aria-modal', 'true');
        ov.innerHTML = `
          <div class="tools-overlay__panel">
            <div class="sheet-handle"></div>
            <div class="row row--between" style="flex:none;margin-bottom:8px">
              <strong style="font-size:15px">${esc(vidBtn.dataset.vidTitle || 'Video hướng dẫn')}</strong>
              <button type="button" class="btn btn--ghost small" id="btnExVidClose" aria-label="Đóng">${icon('close', 18)}</button>
            </div>
            <div style="position:relative;padding-top:56.25%;border-radius:12px;overflow:hidden;background:#000">
              <iframe src="${esc(emb)}" style="position:absolute;inset:0;width:100%;height:100%;border:0" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
            </div>
          </div>`;
        document.body.appendChild(ov);
        const closeV = () => ov.remove();
        ov.querySelector('#btnExVidClose').onclick = closeV;
        ov.onclick = (ev) => { if (ev.target === ov) closeV(); };
      }
      return;
    }
    const swapBtn = e.target.closest('[data-swap]');
    if (swapBtn) {
      openSwapSheet(swapBtn.dataset.swap);
      return;
    }
    const sugInfo = e.target.closest('[data-sug-info]');
    if (sugInfo) {
      const box = document.querySelector(`[data-sug-reason="${sugInfo.dataset.sugInfo}"]`);
      if (box) {
        box.hidden = !box.hidden;
        sugInfo.setAttribute('aria-expanded', box.hidden ? 'false' : 'true');
      }
      return;
    }
    const applySug = e.target.closest('[data-apply-sug]');
    if (applySug) {
      const itemEl = document.querySelector(`[data-item="${applySug.dataset.applySug}"]`);
      const kg = applySug.dataset.sugKg;
      const rp = applySug.dataset.sugReps;
      let filled = 0;
      itemEl?.querySelectorAll('tr[data-set]').forEach((tr) => {
        if (tr.classList.contains('row-done')) return;
        const loadEl = tr.querySelector('[data-k="load_kg"]');
        const repsEl = tr.querySelector('[data-k="reps"]');
        if (kg && loadEl && loadEl.value.trim() === '') { loadEl.value = kg; filled++; }
        if (rp && repsEl && repsEl.value.trim() === '') { repsEl.value = rp; filled++; }
      });
      saveDraft();
      persistActiveSession({}, itemEl?.querySelector('tr[data-set]:not(.row-done)'));
      toast(filled ? 'Đã điền gợi ý vào các hiệp trống' : 'Các hiệp chưa xong đều đã có số');
      return;
    }
    const stepBtn = e.target.closest('[data-step-kg]');
    if (stepBtn) {
      const tr = stepBtn.closest('tr[data-set]');
      const input = tr?.querySelector('[data-k="load_kg"]');
      if (!input) return;
      const delta = Number(stepBtn.dataset.stepKg) || 0;
      const cur = Number(input.value) || 0;
      const next = Math.max(0, Math.round((cur + delta) * 100) / 100);
      input.value = String(next);
      activeFocusLoad = next > 0 ? next : activeFocusLoad;
      saveDraft();
      persistActiveSession({}, tr);
      return;
    }
    const copyLast = e.target.closest('[data-copy-last]');
    if (copyLast) {
      const tr = copyLast.closest('tr[data-set]');
      if (!tr) return;
      const kg = copyLast.dataset.lastKg;
      const rp = copyLast.dataset.lastReps;
      const loadEl = tr.querySelector('[data-k="load_kg"]');
      const repsEl = tr.querySelector('[data-k="reps"]');
      if (loadEl && kg !== '') loadEl.value = kg;
      if (repsEl && rp !== '') repsEl.value = rp;
      if (loadEl && Number(loadEl.value) > 0) activeFocusLoad = Number(loadEl.value);
      haptic('light');
      saveDraft();
      persistActiveSession({}, tr);
      return;
    }
    const copyPrev = e.target.closest('[data-copy-prev]');
    if (copyPrev) {
      const tr = copyPrev.closest('tr[data-set]');
      const prev = tr?.previousElementSibling;
      if (!tr || !prev) return;
      for (const k of ['reps', 'load_kg', 'rpe']) {
        const src = prev.querySelector(`[data-k="${k}"]`);
        const dst = tr.querySelector(`[data-k="${k}"]`);
        if (src && dst) dst.value = src.value;
      }
      const nextLoad = tr.querySelector('[data-k="load_kg"]');
      if (nextLoad && Number(nextLoad.value) > 0) activeFocusLoad = Number(nextLoad.value);
      saveDraft();
      persistActiveSession({}, tr);
      return;
    }
    const btn = e.target.closest('[data-done]');
    if (btn) {
      const tr = btn.closest('tr'), itemId = btn.closest('[data-item]').dataset.item, it = items.find((x) => x.id === itemId);
      const done = !btn.classList.contains('btn--primary');
      const v = (k) => { const el = tr.querySelector(`[data-k=${k}]`); return el && el.value !== '' ? Number(el.value) : null; };
      const sw = swaps[itemId];
      const row = { client_id: s.client_id, block_item_id: itemId, set_no: +tr.dataset.set, done,
        reps: v('reps'), load_kg: v('load_kg'), rpe: v('rpe'), distance_m: v('distance_m'), avg_hr: v('avg_hr'),
        duration_sec: tr.querySelector('[data-k=duration]') ? fromClock(tr.querySelector('[data-k=duration]').value) : v('duration_sec'),
        exercise_id: sw ? sw.exercise_id : (it.exercise_id || null),
        swapped_from: sw ? sw.swapped_from : null,
        swap_reason: sw ? sw.swap_reason : null };
      btn.classList.toggle('btn--primary', done); tr.classList.toggle('row-done', done);
      if (done) pulseOk(btn); // DINO-043: phản hồi ngay (Doherty < 400ms), lưu chạy ngầm
      if (done) haptic('light');
      saveDraft();
      persistActiveSession({}, tr);
      if (done) {
        const itemBox = btn.closest('[data-item]');
        const allDoneBtns = itemBox ? [...itemBox.querySelectorAll('[data-done]')] : [];
        const exDone = allDoneBtns.length > 0 && allDoneBtns.every((b) => b.classList.contains('btn--primary'));
        let sfxName = exDone ? 'ui-ex-done' : 'ui-set-done';
        if (row.load_kg && row.reps) {
          const prevHist = historyByEx?.get(row.exercise_id) || [];
          const nowSets = [...(itemBox?.querySelectorAll('tr.row-done') || [])].filter((x) => x !== tr).map((x) => ({ load_kg: Number(x.querySelector('[data-k="load_kg"]')?.value), reps: Number(x.querySelector('[data-k="reps"]')?.value) }));
          const histMax = prevHist.flatMap((h) => h.sets || [h]).reduce((mx, h) => Math.max(mx, e1rm(h.load_kg, h.reps) || 0), 0); // DINO-079: lịch sử gom theo buổi, trước đây đọc nhầm nên không bao giờ báo kỷ lục
          const prevMax = histMax > 0 ? nowSets.reduce((mx, h) => Math.max(mx, e1rm(h.load_kg, h.reps) || 0), histMax) : 0;
          if (isPR(e1rm(row.load_kg, row.reps) || 0, prevMax)) {
            sfxName = 'ui-pr';
            haptic('success');
            if (!(isChrome() && it.rest_sec && glassPr(`${fmtKgVi(row.load_kg)} kg, ${row.reps} lần. Mạnh nhất từ trước tới nay.`))) showPrBite({ title: 'KỶ LỤC MỚI', detail: `${exName(exById.get(row.exercise_id)) || 'Bài tập'} · ${fmtKgVi(row.load_kg)} kg x ${row.reps}` });
          }
        }
        if (isChrome() && sfxName === 'ui-set-done') clink(); else playSfx(sfxName, { volume: 0.75 });
        // DINO-048: tự cuộn tới hiệp kế tiếp chưa xong (giữ trong tầm ngón cái)
        const nextOpen = [...document.querySelectorAll('#log tr[data-set]')].find((x) => x !== tr && !x.querySelector('[data-done]')?.classList.contains('btn--primary') && (tr.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING));
        if (nextOpen && !(isChrome() && tr.closest('.gx-item'))) {
          const r = nextOpen.getBoundingClientRect(), vh = window.innerHeight || 800;
          if (r.top > vh * 0.62 || r.top < 80) {
            const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            try { window.scrollBy({ top: r.top - vh * 0.42, behavior: reduce ? 'auto' : 'smooth' }); } catch { /* */ }
          }
        }
        const nextTr = tr.nextElementSibling;
        const nextLoad = nextTr?.querySelector('[data-k="load_kg"]');
        if (nextLoad && nextLoad.value.trim() === '') {
          try { nextLoad.focus({ preventScroll: true }); } catch { nextLoad.focus(); }
        }
        if (it.rest_sec && !TOTAL_BLOCKS.has(s.blocks.find((b) => b.items.includes(it)).block_type)) startRest(it.rest_sec, 'Nghỉ', null, Boolean(tr.closest('.gx-item')));
      }
      try { const online = await saveLog(row); sync(); if (!online) toast('Mất mạng — hiệp đã lưu tạm trên máy, sẽ tự gửi khi có mạng.'); }
      catch (err) { toast(viError(err), 'error'); btn.classList.toggle('btn--primary', !done); tr.classList.remove('row-done'); saveDraft(); if (isChrome()) glassRefresh(itemId); }
      return;
    }
    const fsBtn = e.target.closest('[data-fs-timer]');
    if (fsBtn) {
      unlockFsAudio({ includeMusic: true });
      openFsTimer(+fsBtn.dataset.fsTimer);
      return;
    }
    const timedBtn = e.target.closest('[data-timed-go]');
    if (timedBtn) {
      const it = items.find((x) => x.id === timedBtn.dataset.timedGo);
      const ex = it ? exById.get((swaps[it.id]?.exercise_id) || it.exercise_id) : null;
      const trDur = timedBtn.closest('[data-item]')?.querySelector('tr[data-set] [data-k="duration_sec"]')?.value;
      const sec = Number(trDur || it?.duration_sec || 0);
      if (sec > 0) startRest(sec, exName(ex) || 'Thực hiện');
      return;
    }
    const tb = e.target.closest('[data-timer]');
    if (tb) { const p = document.querySelector(`[data-tpanel="${tb.dataset.timer}"]`); p.hidden = !p.hidden; return; }
    const go = e.target.closest('[data-tgo]'), rs = e.target.closest('[data-treset]');
    if (go || rs) {
      if (go) unlockFsAudio({ includeMusic: true });
      blockTimer(+e.target.closest('[data-blk]').dataset.blk, go ? 'toggle' : 'reset');
    }
  });

  // ---------- Đồng hồ nghỉ ----------
  function startRest(sec, title = 'Nghỉ', fixedEndAt = null, owned = false) {
    hideRestBar();
    let endAt = fixedEndAt || (Date.now() + sec * 1000);
    const leftInit = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    persistActiveSession({ restEndsAt: endAt });
    if (isChrome()) {
      const t = document.createElement('template');
      t.innerHTML = restMarkup(leftInit, title, soundOn());
      const bar = t.content.firstElementChild;
      document.body.append(bar);
      glassMountRest(bar, owned);
    } else document.body.insertAdjacentHTML('beforeend', `<div id="restbar" class="restbar">
      <svg class="restbar__ring" viewBox="0 0 44 44" width="44" height="44" aria-hidden="true"><circle cx="22" cy="22" r="19" class="restbar__ring-bg"/><circle cx="22" cy="22" r="19" class="restbar__ring-fg" id="rring" pathLength="100" stroke-dasharray="100" stroke-dashoffset="0"/></svg>
      <span class="restbar__t">${esc(title)}</span><strong id="rleft" class="restbar__clock num">${toClock(leftInit)}</strong><span style="flex:1"></span>
      <button class="btn small" id="rsound" title="Bật/tắt âm thanh" aria-label="Bật/tắt âm thanh" style="display:inline-flex;align-items:center;justify-content:center">${soundOn() ? icon('bell', 16) : icon('bellOff', 16)}</button>
      <button class="btn small" id="rplus">+15s</button><button class="btn small" id="rskip">Bỏ qua</button></div>`);
    $('#rsound').onclick = () => { setSound(!soundOn()); $('#rsound').innerHTML = soundOn() ? icon('bell', 16) : icon('bellOff', 16); };
    let totalMs = Math.max(1000, endAt - Date.now());
    $('#rplus').onclick = () => { endAt += 15000; totalMs += 15000; persistActiveSession({ restEndsAt: endAt }); paint(); };
    $('#rskip').onclick = () => stopRest(false);
    const paint = () => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      const el = document.getElementById('rleft'), ring = document.getElementById('rring');
      if (isChrome()) {
        if (el && el.dataset.s !== String(left)) { el.dataset.s = String(left); el.innerHTML = glassClock(left); }
        ring?.style.setProperty('--p', `${Math.min(100, Math.max(0, ((endAt - Date.now()) / totalMs) * 100))}%`);
      } else if (el) el.textContent = toClock(left);
      if (ring && !isChrome()) ring.setAttribute('stroke-dashoffset', String(Math.min(100, Math.max(0, 100 - ((endAt - Date.now()) / totalMs) * 100))));
      if (left <= 0) { beep(); stopRest(false); }
    };
    if (isChrome()) paint();
    restTick = setInterval(paint, 250);
  }

  // ---------- Đồng hồ khối (circuit / EMOM / AMRAP / for time / HYROX / timed run) ----------
  const tstate = {};
  let activeBlockBi = null;
  function getTimerState(bi) {
    return (tstate[bi] ||= { ...createTimerState(), lastCueSec: -1, preRoll: null });
  }
  function cancelPreRoll(bi, st = getTimerState(bi)) {
    if (!st.preRoll) return false;
    st.preRoll = null;
    cancelPendingCues();
    if (activeBlockBi === bi) { clearInterval(blockTick); blockTick = null; }
    return true;
  }
  function drawBlock(bi, now = Date.now()) {
    const b = s.blocks[bi];
    if (!b) return;
    const plan = timerPlan(b);
    const st = getTimerState(bi);
    const stations = timerStations(b, exById);
    const hasStations = stations.length > 1;
    const fsOpen = Boolean(document.getElementById('fsTimerOverlay'));

    if (st.preRoll) {
      const pr = st.preRoll;
      const elapsedPr = Math.max(0, (now - pr.startedAt) / 1000);
      const rollCues = cuesAt({ preRoll: pr.mode }, pr.lastSec, elapsedPr);
      pr.lastSec = elapsedPr;
      if (rollCues.length) playFsCues(rollCues);
      if (elapsedPr >= 3) {
        const mode = pr.mode;
        st.preRoll = null;
        if (timerSnapshot(plan, st, now).finished) {
          Object.assign(st, createTimerState(), { lastCueSec: -1, stationIdx: st.stationIdx || 0, preRoll: null });
        }
        st.lastCueSec = mode === 'start' && st.elapsedMs === 0 ? 0 : elapsedSecAt(st, now);
        Object.assign(st, resumeTimerState(st, now));
        syncFsMusic({ running: fsOpen, visible: document.visibilityState !== 'hidden' });
      }
    }

    let snap = timerSnapshot(plan, st, now);
    if (!st.preRoll && st.running) {
      const totalSec = plan.countUp
        ? (plan.cap || null)
        : plan.segments.reduce((acc, g) => acc + g.sec, 0);
      const curSec = snap.finished && totalSec ? totalSec : elapsedSecAt(st, now);
      const cues = cuesAt(plan, st.lastCueSec ?? -1, curSec, { hasStations });
      st.lastCueSec = curSec;
      st.lastSeg = snap.segIdx;
      if (cues.length) playFsCues(cues);

      if (snap.finished) {
        Object.assign(st, pauseTimerState(st, now));
        if (totalSec) st.elapsedMs = totalSec * 1000;
        if (activeBlockBi === bi) { clearInterval(blockTick); blockTick = null; }
        stopFsMusic();
        snap = timerSnapshot(plan, st, now);
      }
    }

    const totalRounds = b.block_type === 'emom' ? plan.segments.length : (b.rounds || 1);
    const clock = toClock(snap.clockSec);
    const prActive = Boolean(st.preRoll);
    const prNum = prActive ? Math.max(1, 3 - Math.floor(Math.max(0, (now - st.preRoll.startedAt) / 1000))) : 0;
    const label = prActive
      ? (st.preRoll.mode === 'resume' ? 'Chuẩn bị tiếp tục...' : 'Chuẩn bị bắt đầu...')
      : (snap.finished
        ? 'XONG'
        : (plan.countUp ? snap.label : `${snap.label} · ${b.block_type === 'emom' ? 'phút' : 'vòng'} ${snap.round}/${totalRounds}`));
    const btnIdleLabel = st.elapsedMs > 0 && !snap.finished ? 'Tiếp tục' : 'Bắt đầu';

    const panel = document.querySelector(`[data-tpanel="${bi}"]`);
    if (panel) {
      panel.querySelector('[data-tclock]').textContent = clock;
      panel.querySelector('[data-tlabel]').textContent = label;
      panel.querySelector('[data-tgo]').textContent = (st.running || prActive) ? 'Tạm dừng' : btnIdleLabel;
    }

    const fs = document.getElementById('fsTimerOverlay');
    if (fs && Number(fs.dataset.fsBi) === bi) {
      const curIdx = stations.length ? (st.stationIdx || 0) % stations.length : 0;
      const curSt = stations[curIdx];
      const nextSt = stations.length > 1 ? stations[(curIdx + 1) % stations.length] : null;
      fs.classList.toggle('fs-timer--preroll', prActive);
      const prEl = fs.querySelector('[data-fs-preroll]');
      if (prEl) {
        prEl.hidden = !prActive;
        if (prActive) prEl.textContent = String(prNum);
      }
      fs.querySelector('[data-fs-clock]').textContent = clock;
      fs.querySelector('[data-fs-label]').textContent = label;
      const roundEl = fs.querySelector('[data-fs-round]');
      if (roundEl) roundEl.textContent = plan.countUp ? blockSummary(b) : `${b.block_type === 'emom' ? 'Phút' : 'Vòng'} ${snap.round}/${totalRounds}`;
      const curEl = fs.querySelector('[data-fs-cur-station]');
      if (curEl) curEl.textContent = curSt ? curSt.nameEn : 'Hoàn thành theo nhịp';
      const nxtEl = fs.querySelector('[data-fs-next-station]');
      if (nxtEl) nxtEl.textContent = nextSt ? nextSt.nameEn : (snap.finished ? 'Đã xong' : 'Hết khối');
      const goBtn = fs.querySelector('[data-fs-go]');
      if (goBtn) goBtn.textContent = (st.running || prActive) ? 'Tạm dừng' : btnIdleLabel;
      const urgent = !prActive && !plan.countUp && st.running && !snap.finished && snap.remainingSegSec <= 3 && snap.remainingSegSec > 0;
      fs.classList.toggle('fs-timer--urgent', urgent);
    }
  }

  function blockTimer(bi, cmd, { preRoll = false } = {}) {
    const b = s.blocks[bi];
    if (!b) return;
    const plan = timerPlan(b);
    const st = getTimerState(bi);
    const now = Date.now();
    const fsOpen = Boolean(document.getElementById('fsTimerOverlay'));
    if (cmd === 'reset') {
      cancelPreRoll(bi, st);
      if (activeBlockBi === bi) { clearInterval(blockTick); blockTick = null; }
      Object.assign(st, createTimerState(), { lastCueSec: -1, preRoll: null });
      syncFsMusic({ running: false });
      drawBlock(bi, now);
      return;
    }
    if (cmd === 'finish') {
      cancelPreRoll(bi, st);
      Object.assign(st, pauseTimerState(st, now));
      if (activeBlockBi === bi) { clearInterval(blockTick); blockTick = null; }
      stopFsMusic();
      playFsCues([{ type: 'beep0', sound: 'timer-beep-hi', sec: 0 }, { type: 'voice', voice: 'hoan-thanh', sec: 0 }]);
      drawBlock(bi, now);
      return;
    }
    if (cmd === 'next') {
      const stations = timerStations(b, exById);
      if (stations.length > 1) {
        st.stationIdx = ((st.stationIdx || 0) + 1) % stations.length;
        if (stations[st.stationIdx]) speak('doi-tram');
      } else if (!plan.countUp && plan.segments.length > 1) {
        const snap = timerSnapshot(plan, st, now);
        const ends = [];
        plan.segments.reduce((acc, g) => { ends.push(acc + g.sec); return acc + g.sec; }, 0);
        if (snap.segIdx + 1 < plan.segments.length) {
          st.elapsedMs = ends[snap.segIdx] * 1000;
          st.lastCueSec = ends[snap.segIdx];
          if (st.running) st.startedAt = now;
          st.lastSeg = snap.segIdx + 1;
          const nextSg = plan.segments[snap.segIdx + 1];
          speak(nextSg.label === 'NGHỈ' ? 'nghi' : `vong-${Math.min(20, Math.max(1, nextSg.round))}`);
        }
      }
      drawBlock(bi, now);
      return;
    }
    if (st.preRoll) {
      cancelPreRoll(bi, st);
      drawBlock(bi, now);
      return;
    }
    if (st.running) {
      cancelPendingCues();
      Object.assign(st, pauseTimerState(st, now));
      if (activeBlockBi === bi) { clearInterval(blockTick); blockTick = null; }
      syncFsMusic({ running: false });
      drawBlock(bi, now);
      return;
    }
    stopRest();
    const isFinished = timerSnapshot(plan, st, now).finished;
    if (isFinished) {
      Object.assign(st, createTimerState(), { lastCueSec: -1, stationIdx: st.stationIdx || 0, preRoll: null });
    }
    if (preRoll && fsOpen) {
      const mode = st.elapsedMs > 0 ? 'resume' : 'start';
      st.preRoll = { mode, startedAt: now, lastSec: -1 };
      activeBlockBi = bi;
      clearInterval(blockTick);
      blockTick = setInterval(() => drawBlock(bi), 100);
      drawBlock(bi, now);
      return;
    }
    if (st.elapsedMs === 0) st.lastCueSec = -1;
    Object.assign(st, resumeTimerState(st, now));
    activeBlockBi = bi;
    clearInterval(blockTick);
    blockTick = setInterval(() => drawBlock(bi), 200);
    drawBlock(bi, now);
    syncFsMusic({ running: fsOpen, visible: document.visibilityState !== 'hidden' });
  }

  function openFsTimer(bi) {
    const b = s.blocks[bi];
    if (!b) return;
    fsTimerCleanup?.(false);
    const stCur = getTimerState(bi);
    if (!stCur.running && !stCur.preRoll && stCur.elapsedMs === 0) selectNextMusicTrack();
    const plan = timerPlan(b);
    const stations = timerStations(b, exById);
    const showNext = stations.length > 1 || (!plan.countUp && plan.segments.length > 1);
    const savedOv = document.body.style.overflow || '';
    document.body.style.overflow = 'hidden';

    const el = document.createElement('div');
    el.id = 'fsTimerOverlay';
    el.className = 'fs-timer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.dataset.fsBi = String(bi);
    el.innerHTML = `
      <div class="fs-timer__top">
        <strong class="fs-timer__title">${esc(b.label ? b.label + '. ' : '')}${esc(blockSummary(b))}</strong>
        <div class="fs-timer__toggles">
          <button type="button" class="btn btn--ghost small fs-toggle" data-fs-count aria-pressed="${fsCountOn() ? 'true' : 'false'}">${icon('timer', 15)} <span>Đếm ngược</span></button>
          <button type="button" class="btn btn--ghost small fs-toggle" data-fs-music aria-pressed="${fsMusicOn() ? 'true' : 'false'}">${icon('music', 15)} <span>Nhạc</span></button>
          <button type="button" class="btn btn--ghost small fs-toggle" data-fs-voice aria-pressed="${voiceOn() ? 'true' : 'false'}">${icon('volume', 15)} <span>Giọng</span></button>
          <button type="button" class="btn btn--ghost small" data-fs-close aria-label="Đóng đồng hồ">${icon('close', 16)} Đóng</button>
        </div>
      </div>
      <div class="fs-timer__center">
        <div class="fs-timer__round muted" data-fs-round></div>
        <div class="fs-timer__preroll num" data-fs-preroll hidden></div>
        <div class="fs-timer__clock num" data-fs-clock>0:00</div>
        <div class="fs-timer__label" data-fs-label></div>
        ${stations.length ? `<div class="fs-timer__stations card">
          <div class="small muted">Trạm hiện tại</div>
          <div class="fs-timer__st-cur" data-fs-cur-station></div>
          <div class="small muted" style="margin-top:8px">Kế tiếp: <strong data-fs-next-station></strong></div>
        </div>` : ''}
      </div>
      <div class="fs-timer__actions">
        <button type="button" class="btn btn--primary fs-timer__btn" data-fs-go>Bắt đầu</button>
        ${showNext ? `<button type="button" class="btn fs-timer__btn" data-fs-next>Trạm tiếp</button>` : ''}
        <button type="button" class="btn fs-timer__btn" data-fs-finish>Xong khối</button>
        <button type="button" class="btn btn--ghost fs-timer__btn" data-fs-reset>Đặt lại</button>
      </div>`;
    document.body.appendChild(el);

    let wakeLock = null;
    const reqWake = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible' && !wakeLock) {
          wakeLock = await navigator.wakeLock.request('screen');
          wakeLock.addEventListener?.('release', () => { wakeLock = null; });
        }
      } catch { /* bỏ qua trên thiết bị không hỗ trợ */ }
    };
    reqWake();
    const onVis = () => {
      const vis = document.visibilityState === 'visible';
      if (vis) reqWake();
      syncFsMusic({ running: Boolean(getTimerState(bi).running && document.getElementById('fsTimerOverlay')), visible: vis });
    };
    const onKey = (ev) => { if (ev.key === 'Escape') cleanup(false); };
    document.addEventListener('visibilitychange', onVis);
    document.addEventListener('keydown', onKey);

    function cleanup(stopClock = false) {
      cancelPreRoll(bi);
      el.remove();
      document.body.style.overflow = savedOv;
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('keydown', onKey);
      try { wakeLock?.release?.().catch(() => {}); } catch { /* */ }
      wakeLock = null;
      syncFsMusic({ running: false });
      if (stopClock) { clearInterval(blockTick); blockTick = null; }
      if (fsTimerCleanup === cleanup) fsTimerCleanup = null;
    }
    fsTimerCleanup = cleanup;

    el.querySelector('[data-fs-close]').onclick = () => cleanup(false);
    el.querySelector('[data-fs-count]').onclick = (ev) => {
      const next = !fsCountOn();
      setFsCount(next);
      ev.currentTarget.setAttribute('aria-pressed', next ? 'true' : 'false');
    };
    el.querySelector('[data-fs-music]').onclick = (ev) => {
      const next = !fsMusicOn();
      setFsMusic(next);
      ev.currentTarget.setAttribute('aria-pressed', next ? 'true' : 'false');
      if (next && getTimerState(bi).running) unlockFsAudio({ includeMusic: true });
      syncFsMusic({ running: Boolean(getTimerState(bi).running), visible: document.visibilityState !== 'hidden' });
    };
    el.querySelector('[data-fs-voice]').onclick = (ev) => {
      const next = !voiceOn();
      setVoice(next);
      ev.currentTarget.setAttribute('aria-pressed', next ? 'true' : 'false');
    };
    el.querySelector('[data-fs-go]').onclick = () => { unlockFsAudio({ includeMusic: true }); blockTimer(bi, 'toggle', { preRoll: true }); };
    el.querySelector('[data-fs-reset]').onclick = () => blockTimer(bi, 'reset');
    const nxt = el.querySelector('[data-fs-next]');
    if (nxt) nxt.onclick = () => { unlockFsAudio({ includeMusic: true }); blockTimer(bi, 'next'); };
    el.querySelector('[data-fs-finish]').onclick = () => {
      unlockFsAudio({ includeMusic: true });
      blockTimer(bi, 'finish');
      cleanup(false);
      toast('Đã xong khối!');
    };

    if (stCur.running) syncFsMusic({ running: true, visible: document.visibilityState !== 'hidden' });
    drawBlock(bi);
  }

  // ---------- Hoàn thành buổi ----------
  document.querySelectorAll('[data-pain]').forEach((c) => (c.onchange = () => { document.querySelector(`[data-lvl="${CSS.escape(c.dataset.pain)}"]`).hidden = !c.checked; }));
  $('#fin').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const pain = [...document.querySelectorAll('[data-pain]:checked')].map((c) => ({ area: c.dataset.pain, level: +document.querySelector(`[data-lvl="${CSS.escape(c.dataset.pain)}"]`).value }));
    const doneSets = document.querySelectorAll('[data-done].btn--primary').length;
    if (!fb?.completed && !doneSets && !confirmNoSets()) return;
    await busy(e.submitter, async () => {
      try {
        const left = await flushPending(); sync();
        if (left) return toast(`Còn ${left} hiệp chưa đồng bộ — có mạng rồi bấm lại nhé.`, 'error');
        const savedFb = await saveFeedback({ client_id: s.client_id, session_id: s.id, completed: true, session_rpe: f.rpe.value ? Number(f.rpe.value) : null, pain: pain.length ? pain : null, note: f.note.value.trim() || null, coach_reviewed: isCoach, readiness: readiness || fb?.readiness || null });
        if (!coachPT && !isCoach) notifyEvent('session_done', savedFb?.id || s.id);
        localStorage.removeItem(draftKey);
        clearActiveSession();
        syncMiniBar();
        setLeaveGuard(null);
        releaseAwake();
        haptic('success');
        if (!fb?.completed) playSfx('ui-session-done', { volume: 0.9 });
        stopRest(false); stopFsMusic(); fsTimerCleanup?.(true); clearInterval(blockTick); blockTick = null; // DINO-022d / DINO-026: xong buổi → tắt mọi đồng hồ
        if (coachPT) {
          const msg = await deductForSession(s);
          toast(msg); setTimeout(() => (location.hash = `#/coach/review/${s.id}`), 1200); return;
        }
        const curSt = sessionStats(s, rowsOf, exById);
        const curEq = tonnageEquivalent(curSt.volume);
        const successMsg = curSt.volume > 0
          ? `Tuyệt vời! Hôm nay bạn đã nâng ${curSt.volume.toLocaleString('vi-VN')} kg — ${curEq.sentence}!`
          : 'Tuyệt vời! Đã hoàn thành buổi tập.';
        toast(pain.length && !own ? 'Đã lưu. Coach sẽ xem phần đau và liên hệ bạn.' : successMsg);
        // DINO-022c: ở lại trang để xem màn chúc mừng (hình quy đổi + tiếng) thay vì quay về Lịch tập
        if (!fb?.completed) { try { sessionStorage.setItem('dcoach_celebrate', s.id); } catch { /* */ } }
        setTimeout(() => rerender(), 300);
      } catch (err) { toast(viError(err), 'error'); }
    });
  });
  function confirmNoSets() {
    const b = $('#fin button.btn--primary');
    if (b.dataset.sure) return true;
    b.dataset.sure = '1'; b.textContent = 'Chưa ghi hiệp nào — bấm lần nữa để vẫn hoàn thành';
    return false;
  }

  await renderChat($('#chat'), { clientId: s.client_id, sessionId: s.id, me: profile.id, names: coachPT ? { [profile.id]: 'Bạn', [s.client_id]: clientName } : { [profile.id]: 'Bạn', [profile.coach_id]: coachName } });
}
