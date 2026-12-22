// DINO-007 + DINO-028 — Trang khách của Coach (Header cố định + Chip trạng thái + 6 Tab lazy + AI Tóm tắt tuần + Cần chú ý)
import { render, $, esc, toast, busy, fmtDate, icon, skeleton, getInitials } from '../../ui.js';
import { sb, viError } from '../../supabaseClient.js';
import { coachTabs, openResendInviteModal } from './home.js';
import { renderPackages } from './packages.js';
import { renderBody } from '../shared/body.js';
import { renderPhotos } from '../shared/photos.js';
import { openChatSheet } from '../shared/chat.js';
import { openWrappedStory } from '../shared/wrapped.js';
import { STEPS, getVal, deriveFlag, coachHints, suggestActivityFactor } from '../../lib/intake.js';
import { ageFromDob } from '../../lib/formulas.js';
import { addDays, mondayOf, todayISO, DAY_VI, SESSION_TYPE_VI } from '../../lib/plan.js';
import { adherenceRange } from '../../lib/nutrition.js';
import { currentPackage, pkgStatus, lockState, setSelfMode } from '../../lib/packages.js';
import { getAiSettings, setAiSettings, listMessages, listActionLogs } from '../../lib/aiCoach.js';
import { renderAiActions } from '../shared/aiActions.js';
import { listRecipes } from '../../lib/recipeStore.js';
import { loadExercises, exName } from '../../lib/exercises.js';
import { loadPlan, loadAdhocSessions } from '../../lib/planStore.js';
import { loadWeeklyBundle } from '../../lib/dashboardStore.js';
import { vnDateISO, weekRangeLabel, computeWeeklySummary, targetWrappedWeek, weekRings, buildHeatmap12Weeks } from '../../lib/weekly.js';
import { ringsSummaryCardHtml, heatmap12Html, bindHeatmap12 } from '../../lib/rings.js';
import { personalRecords, logRows } from '../../lib/dashboard.js';
import { computeAttentionItems, groupAttentionByClient, snoozeAttention } from '../../lib/attention.js';
import { getWeeklySummaryRecord, generateWeeklySummary } from '../../lib/summary.js';

export const OHSA = [
  ['feet_turn_out', 'Bàn chân xoay ngoài', 'Soleus, bụng ngoài bắp chân, đầu ngắn nhị đầu đùi', 'Bụng trong bắp chân, hamstring trong, gracilis, sartorius'],
  ['knees_in', 'Gối đổ vào trong', 'Nhóm khép, TFL, vastus lateralis', 'Mông nhỡ, mông lớn, VMO'],
  ['forward_lean', 'Đổ người trước quá mức', 'Soleus, bắp chân, gập hông, cơ bụng', 'Chày trước, mông lớn, dựng sống'],
  ['low_back_arch', 'Võng lưng dưới', 'Gập hông, dựng sống, xô', 'Mông lớn, hamstring, core sâu'],
  ['arms_forward', 'Tay đổ về trước', 'Xô, tròn lớn, ngực lớn/nhỏ', 'Thang giữa/dưới, trám, chóp xoay'],
];
const STEP_ORDER = ['inhibit', 'lengthen', 'activate', 'integrate'];
const STEP_VI = { inhibit: '1. Ức chế (lăn foam)', lengthen: '2. Kéo giãn', activate: '3. Kích hoạt', integrate: '4. Tích hợp' };
const GOAL_VI = { fat_loss: 'Giảm mỡ', recomp: 'Recomp / sức khỏe', muscle_gain: 'Tăng cơ', performance: 'Thành tích' };

const CLIENT_TABS = [
  ['overview', 'Tổng quan'],
  ['training', 'Tập luyện'],
  ['nutrition', 'Dinh dưỡng'],
  ['checkin', 'Check-in'],
  ['progress', 'Tiến độ'],
  ['assessment', 'Đánh giá'],
  ['profile', 'Hồ sơ'],
];
const VALID_TABS = new Set(CLIENT_TABS.map(([k]) => k));
const TAB_KEY = (id) => `dcoach_client_tab_${id}`;
const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—');
const must = ({ data, error }) => { if (error) throw error; return data; };

/** Bài corrective mặc định cho các bù trừ đã chọn (dùng tên tiếng Anh exName) */
export async function correctiveFor(codes) {
  if (!codes.length) return {};
  const { data, error } = await (await sb()).from('exercises').select('id, name_en, name_vi, corrective_step, tags')
    .overlaps('tags', codes.map((c) => 'ohsa:' + c));
  if (error) throw error;
  const byStep = {};
  for (const e of (data || [])) (byStep[e.corrective_step] ||= []).push(e);
  return byStep;
}

/** Render an toàn văn bản AI tóm tắt bằng DOM (textContent + nhãn in đậm, không innerHTML). */
export function renderSummaryTextNodes(container, text) {
  container.innerHTML = '';
  const labels = ['Tập luyện:', 'Dinh dưỡng:', 'Hồi phục:', 'Gợi ý cho coach:'];
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const p = document.createElement('p');
    p.className = 'ai-sum-line';
    const hit = labels.find((lb) => line.startsWith(lb));
    if (hit) {
      const strong = document.createElement('strong');
      strong.textContent = hit + ' ';
      p.appendChild(strong);
      p.appendChild(document.createTextNode(line.slice(hit.length).trim()));
    } else {
      p.textContent = line;
    }
    container.appendChild(p);
  }
}

export async function coachClientView({ params, profile }) {
  coachTabs();
  render(skeleton('cards'));

  const db = await sb();
  const id = params.id;
  const isSelfProfile = id === profile.id;
  const now = new Date();
  const today = vnDateISO(now) || todayISO();
  const thisMon = mondayOf(today);
  const lastMon = addDays(thisMon, -7);
  const from7 = addDays(today, -6);
  const checksFrom = from7 < thisMon ? from7 : thisMon;

  const [
    clientRes, intakeRes, assessRes, aiCfg, noteRes,
    pkgRes, pkgUseRes, alertsRes, sessRes, fbRes,
    checksRes, slotsRes, checkinsRes, msgsRes, measRes, logsRes,
  ] = await Promise.all([
    db.from('profiles').select('*').eq('id', id).single(),
    db.from('health_intakes').select('*').eq('client_id', id).maybeSingle(),
    db.from('assessments').select('*').eq('client_id', id).order('assessed_on', { ascending: false }).limit(1).maybeSingle(),
    isSelfProfile ? Promise.resolve({ enabled: false, daily_limit: 20 }) : getAiSettings(id).catch(() => ({ enabled: false, daily_limit: 20 })),
    isSelfProfile ? Promise.resolve({ data: null }) : db.from('coach_notes').select('notes').eq('client_id', id).maybeSingle(),
    isSelfProfile ? Promise.resolve([]) : db.from('packages').select('*').eq('client_id', id).then(must).catch(() => []),
    isSelfProfile ? Promise.resolve([]) : db.from('package_uses').select('*').eq('client_id', id).then(must).catch(() => []),
    isSelfProfile ? Promise.resolve([]) : db.from('alerts').select('*').eq('client_id', id).is('resolved_at', null).then(must).catch(() => []),
    db.from('sessions').select('id, phase_id, title, scheduled_on, week_no, day_no, session_type, adhoc, mode').eq('client_id', id).then(must).catch(() => []),
    db.from('session_feedback').select('session_id, client_id, completed, session_rpe, pain, readiness, created_at').eq('client_id', id).then(must).catch(() => []),
    db.from('meal_checks').select('check_date, level').eq('client_id', id).gte('check_date', checksFrom).lte('check_date', today).then(must).catch(() => []),
    db.from('meal_slots').select('id').eq('client_id', id).then(must).catch(() => []),
    db.from('weekly_checkins').select('*').eq('client_id', id).order('week_start', { ascending: false }).then(must).catch(() => []),
    isSelfProfile ? Promise.resolve([]) : db.from('messages').select('id, client_id, author_id, context_type, context_id, body, created_at').eq('client_id', id).order('created_at', { ascending: false }).limit(20).then(must).catch(() => []),
    db.from('measurements').select('measured_on, weight_kg').eq('client_id', id).gte('measured_on', addDays(today, -20)).then(must).catch(() => []),
    db.from('set_logs').select('block_item_id, exercise_id, reps, load_kg, distance_m, done, logged_at').eq('client_id', id).then(must).catch(() => []),
  ]);

  if (clientRes.error) throw clientRes.error;
  const c = clientRes.data;
  const h = intakeRes.data;
  const a = assessRes.data;
  const note = noteRes.data;

  // Avatar & package chips
  let avatarUrl = c.avatar_url || null;
  if (!avatarUrl && c.avatar_path) {
    try {
      const { getAvatarUrl } = await import('../../lib/avatar.js');
      avatarUrl = await getAvatarUrl(c.avatar_path);
    } catch { /* */ }
  }

  const usedById = {};
  for (const u of (pkgUseRes || [])) usedById[u.package_id] = (usedById[u.package_id] || 0) + 1;
  const curPkg = currentPackage(pkgRes, usedById, today);
  const pkgSt = curPkg ? pkgStatus(curPkg, usedById[curPkg.id] || 0, today) : null;
  const lk = lockState(pkgRes, today);

  let pkgChipText = 'Chưa có gói';
  let pkgChipLow = false;
  if (curPkg && pkgSt && !pkgSt.ended) {
    if (pkgSt.expired || lk.locked) {
      pkgChipText = 'Gói hết hạn';
      pkgChipLow = true;
    } else if (pkgSt.left != null) {
      pkgChipText = `Gói còn ${pkgSt.left} buổi`;
      pkgChipLow = pkgSt.left <= 2 || (pkgSt.daysLeft != null && pkgSt.daysLeft <= 7);
    } else if (pkgSt.daysLeft != null) {
      pkgChipText = `Gói còn ${pkgSt.daysLeft} ngày`;
      pkgChipLow = pkgSt.daysLeft <= 7;
    } else {
      pkgChipText = 'Gói đang mở';
    }
  } else if (lk.locked || lk.graceLeft != null) {
    pkgChipText = 'Gói hết hạn';
    pkgChipLow = true;
  }

  const doneSet = new Set((fbRes || []).filter((f) => f.completed).map((f) => f.session_id));
  const sess7 = (sessRes || []).filter((s) => !s.adhoc && s.scheduled_on >= from7 && s.scheduled_on <= today);
  const trainPct = sess7.length ? Math.round((sess7.filter((s) => doneSet.has(s.id)).length / sess7.length) * 100) : null;
  const eatPct = adherenceRange(checksRes || [], (slotsRes || []).length, 7);
  const ciThisWeek = (checkinsRes || []).some((ci) => ci.week_start === thisMon || ci.week_start === lastMon && ci.created_at && vnDateISO(ci.created_at) >= thisMon);

  const computeClientAttention = () => isSelfProfile ? [] : computeAttentionItems({
    clients: [c],
    alerts: alertsRes,
    sessions: sessRes,
    feedback: fbRes,
    logs: logsRes,
    checks: checksRes,
    slotsByClient: { [id]: (slotsRes || []).length },
    measurements: measRes,
    checkins: checkinsRes,
    messages: msgsRes,
    packages: pkgRes,
    pkgUsesById: usedById,
    now,
  });

  let attnList = computeClientAttention();

  // Xác định tab đang mở (?tab= -> sessionStorage -> overview)
  const qs = new URLSearchParams((location.hash.split('?')[1] || ''));
  const qsTab = qs.get('tab');
  let savedTab = null;
  try { savedTab = sessionStorage.getItem(TAB_KEY(id)); } catch { /* */ }
  let activeTab = VALID_TABS.has(qsTab) ? qsTab : (VALID_TABS.has(savedTab) ? savedTab : 'overview');

  const isActivated = Boolean(c.activated_at || h?.updated_at);
  const shortGoal = h?.goal ? (GOAL_VI[h.goal] || h.goal) : 'Chưa chốt mục tiêu';
  const conlaiText = curPkg && pkgSt?.left != null ? `${pkgSt.left} buổi` : (pkgSt?.daysLeft != null ? `${pkgSt.daysLeft} ngày` : '');
  const chatVars = {
    ten: String(c.full_name || '').trim().split(/\s+/).filter(Boolean).pop() || '',
    conlai: conlaiText,
  };

  render(`
    <div class="row row--between" style="margin-bottom:6px;gap:8px"><a class="btn btn--ghost small" href="#/coach" id="btnBackClients">← Danh sách khách</a>${!isSelfProfile ? `<a class="btn btn--ghost small" href="#/coach/client/${esc(id)}/report" id="btnMonthlyReport">Báo cáo tháng</a>` : ''}</div>
    <div class="client-hero" id="clientHubHead">
      <div class="row" style="gap:12px;align-items:center">
        <div class="avatar-btn" style="width:48px;height:48px;flex:none;font-size:16px;padding:0;overflow:hidden;view-transition-name:client-avatar">
          ${avatarUrl ? `<img src="${esc(avatarUrl)}" alt="${esc(c.full_name || '')}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : esc(getInitials(c.full_name || 'KH'))}
        </div>
        <div style="flex:1;min-width:0">
          <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
            <h1 style="margin:0;font-size:20px;view-transition-name:client-name">${isSelfProfile ? 'Dino Training' : esc(c.full_name || '(chưa có tên)')}</h1>
            ${isSelfProfile
              ? '<span class="badge badge--ok">Bạn</span>'
              : `<span class="badge ${isActivated ? 'badge--ok' : 'badge--warn'}" id="clientActivationBadge">${isActivated ? 'Đã kích hoạt' : 'Đã mời · chưa đăng nhập'}</span>`}
          </div>
          <div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${isSelfProfile ? esc(c.full_name || 'Lịch tập cá nhân') : `${esc(shortGoal)}${c.phone ? ` · ${esc(c.phone)}` : ''}`}</div>
        </div>
        ${isSelfProfile ? '<button type="button" class="btn btn--primary small" id="btnEnterSelfMode" style="flex:none">Vào Dino Training</button>' : ''}
      </div>
      ${!isSelfProfile && !isActivated ? `<div style="margin-top:8px"><button type="button" class="btn btn--ghost small" id="btnClientResendInvite">Gửi lại lời mời</button></div>` : ''}
      <div class="hscroll-wrap" id="clientChipsWrap">
        <div class="chips client-status-chips" id="clientStatusChips">
          ${!isSelfProfile ? `<span class="chip ${pkgChipLow ? 'chip--danger' : ''}" data-status-chip="pkg">${esc(pkgChipText)}</span>` : ''}
          <span class="chip" data-status-chip="train">Tuân thủ 7 ngày ${trainPct != null ? `${trainPct}%` : '—'}</span>
          <span class="chip" data-status-chip="eat">Ăn đúng 7 ngày ${eatPct != null ? `${eatPct}%` : '—'}</span>
          ${!isSelfProfile ? (alertsRes?.length ? `<a class="chip ${attnList.length ? 'chip--danger' : ''}" data-status-chip="attn" id="chipAttnCount" href="#/coach/alert/${esc(alertsRes[0].id)}" style="text-decoration:none">${attnList.length} cảnh báo</a>` : `<span class="chip ${attnList.length ? 'chip--danger' : ''}" data-status-chip="attn" id="chipAttnCount">${attnList.length} cảnh báo</span>`) : ''}
          <span class="chip" data-status-chip="checkin">Check-in: ${ciThisWeek ? 'đã gửi' : 'chưa gửi tuần này'}</span>
        </div>
      </div>
    </div>
    <div class="client-tabs-sticky" id="clientTabsBar" data-tour="coach-client-tabs">
      <div class="client-sticky-name" id="clientStickyName">${isSelfProfile ? 'Dino Training' : esc(c.full_name || '(chưa có tên)')}</div>
      <div class="hscroll-wrap" id="clientTabsWrap">
        <nav class="seg client-tabs" role="tablist" aria-label="Mục quản lý khách" data-noswipe>
          ${CLIENT_TABS.map(([k, label]) => `<button type="button" class="seg-btn${activeTab === k ? ' active' : ''}" role="tab" data-client-tab="${k}" aria-selected="${activeTab === k}">${label}</button>`).join('')}
        </nav>
      </div>
    </div>
    <div id="clientTabPanel" style="margin-top:12px"></div>
  `);

  const syncScrollFades = (scrollEl, wrapEl) => {
    if (!scrollEl || !wrapEl) return;
    const max = scrollEl.scrollWidth - scrollEl.clientWidth;
    wrapEl.classList.toggle('has-left', scrollEl.scrollLeft > 4);
    wrapEl.classList.toggle('has-right', max > 4 && scrollEl.scrollLeft < max - 4);
  };
  const chipsEl = $('#clientStatusChips'), chipsWrap = $('#clientChipsWrap');
  const tabsEl = document.querySelector('#clientTabsWrap .client-tabs'), tabsWrap = $('#clientTabsWrap');
  const syncAllFades = () => { syncScrollFades(chipsEl, chipsWrap); syncScrollFades(tabsEl, tabsWrap); };
  chipsEl?.addEventListener('scroll', () => syncScrollFades(chipsEl, chipsWrap), { passive: true });
  tabsEl?.addEventListener('scroll', () => syncScrollFades(tabsEl, tabsWrap), { passive: true });
  window.addEventListener('resize', syncAllFades, { passive: true });
  requestAnimationFrame(syncAllFades);

  const heroEl = $('#clientHubHead');
  const tabsBar = $('#clientTabsBar');
  const syncStickyHead = () => {
    if (!heroEl || !tabsBar) return;
    const stuck = heroEl.getBoundingClientRect().bottom <= 60;
    tabsBar.classList.toggle('is-stuck', stuck);
  };
  let heroObs = null;
  if (typeof IntersectionObserver !== 'undefined' && heroEl && tabsBar) {
    heroObs = new IntersectionObserver((entries) => {
      const e = entries[0];
      if (!e) return;
      tabsBar.classList.toggle('is-stuck', !e.isIntersecting && e.boundingClientRect.bottom <= 60);
    }, { threshold: 0, rootMargin: '-60px 0px 0px 0px' });
    heroObs.observe(heroEl);
  }
  window.addEventListener('scroll', syncStickyHead, { passive: true });
  document.addEventListener('scroll', syncStickyHead, { passive: true });
  syncStickyHead();
  window.addEventListener('dino:route-leave', () => {
    window.removeEventListener('scroll', syncStickyHead);
    window.removeEventListener('resize', syncAllFades);
    document.removeEventListener('scroll', syncStickyHead);
    heroObs?.disconnect();
  }, { once: true });

  const enterSelfWorkout = () => { setSelfMode(true); location.hash = '#/client'; };
  $('#btnEnterSelfMode')?.addEventListener('click', enterSelfWorkout);

  const panel = $('#clientTabPanel');
  const setTabState = (tabKey) => {
    activeTab = VALID_TABS.has(tabKey) ? tabKey : 'overview';
    try { sessionStorage.setItem(TAB_KEY(id), activeTab); } catch { /* */ }
    const newHash = `#/coach/client/${id}?tab=${activeTab}`;
    if (location.hash !== newHash && typeof history !== 'undefined' && history.replaceState) {
      try { history.replaceState(null, '', newHash); } catch { /* */ }
    }
    let activeBtn = null;
    document.querySelectorAll('[data-client-tab]').forEach((b) => {
      const on = b.dataset.clientTab === activeTab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
      if (on) activeBtn = b;
    });
    activeBtn?.scrollIntoView?.({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    setTimeout(syncAllFades, 160);
  };

  let sumWeekStart = lastMon;

  async function renderOverviewTab() {
    const upcoming = (sessRes || [])
      .filter((s) => s.scheduled_on && s.scheduled_on >= today && !doneSet.has(s.id))
      .sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on))
      .slice(0, 2);

    panel.innerHTML = `
      ${!isSelfProfile ? `<div class="card attn-panel" id="attnClientBox">
        <div class="row row--between" style="margin-bottom:8px">
          <strong style="font-size:15px" id="attnClientTitle">Cần chú ý (${attnList.length})</strong>
        </div>
        <div id="attnClientList"></div>
      </div>` : ''}

      <div class="card" id="clientUpcomingCard" style="${isSelfProfile ? '' : 'margin-top:12px'}">
        <div class="row row--between" style="margin-bottom:6px">
          <strong style="font-size:15px">Buổi hôm nay / sắp tới</strong>
          <a class="small" href="#/coach/client/${id}/plan">Mở giáo án →</a>
        </div>
        ${upcoming.length ? `<ul class="list">${upcoming.map((s) => `
          <li>
            <a href="#/coach/${doneSet.has(s.id) ? 'review' : 'session'}/${s.id}" style="flex:1;color:var(--text);text-decoration:none">
              <strong>${esc(s.title || 'Buổi tập')}</strong>
              <div class="small muted">${DAY_VI[(s.day_no || 1) - 1] || ''} ${dm(s.scheduled_on)}${SESSION_TYPE_VI[s.session_type] ? ` · ${esc(SESSION_TYPE_VI[s.session_type])}` : ''}${s.adhoc ? ' · Ngoài lịch' : ''}</div>
            </a>
            <span class="muted">→</span>
          </li>`).join('')}</ul>`
          : '<p class="small muted" style="margin:4px 0 0">Chưa có buổi tập sắp tới trong lịch.</p>'}
      </div>

      <div class="quick-grid-2x2" style="margin-top:12px" id="quickActionsGrid">
        ${isSelfProfile
          ? `<button type="button" class="btn btn--primary quick-btn" id="btnSelfStartWorkout">Vào tập</button>
             <a class="btn quick-btn" href="#/client/adhoc/new?client=${id}&mode=self">Thêm buổi ngoài lịch</a>
             <a class="btn quick-btn" href="#/coach/client/${id}/plan">Sửa giáo án</a>
             <button type="button" class="btn quick-btn" id="btnCoachWrapped">Tổng kết tuần</button>`
          : `<button type="button" class="btn quick-btn" id="btnQuickChat" data-tour="coach-quick-chat">Nhắn tin</button>
             <a class="btn quick-btn" href="#/client/adhoc/new?client=${id}&mode=pt">Thêm buổi ngoài lịch</a>
             <a class="btn quick-btn btn--primary" href="#/coach/client/${id}/plan">Sửa giáo án</a>
             <button type="button" class="btn quick-btn" id="btnCoachWrapped">Tổng kết tuần</button>`}
      </div>
      <div id="clientOvRingsHost" class="stack" style="gap:12px;margin-top:12px"></div>
      ${!isSelfProfile ? `<div class="card" id="aiSummaryCard" data-tour="coach-ai-summary" style="margin-top:12px">
        <div class="row row--between" style="gap:8px;flex-wrap:wrap;margin-bottom:8px">
          <strong style="font-size:15px">AI tóm tắt tuần</strong>
          <select class="input small" id="aiSumWeek" aria-label="Chọn tuần tóm tắt" style="width:auto;padding:4px 8px;min-height:34px">
            <option value="${lastMon}"${sumWeekStart === lastMon ? ' selected' : ''}>Tuần vừa xong (${weekRangeLabel(lastMon)})</option>
            <option value="${thisMon}"${sumWeekStart === thisMon ? ' selected' : ''}>Tuần này đến hôm nay (${weekRangeLabel(thisMon)})</option>
          </select>
        </div>
        <div id="aiSummaryBody"><div class="skel skel--chart skel--sm"></div></div>
        <div class="row row--between" style="gap:8px;margin-top:10px;flex-wrap:wrap">
          <span class="small muted">AI có thể sai — đối chiếu số liệu bên\u00A0dưới</span>
          <div class="row" style="gap:6px" id="aiSummaryActions"></div>
        </div>
      </div>` : ''}
    `;
    const ovRingsData = weekRings({
      weekStart: thisMon,
      now,
      sessions: sessRes || [],
      feedback: fbRes || [],
      doneIds: doneSet,
      checks: checksRes || [],
      slotsCount: (slotsRes || []).length,
      checkins: checkinsRes || [],
    });
    const ovHm = buildHeatmap12Weeks({
      sessions: sessRes || [],
      feedback: fbRes || [],
      doneIds: doneSet,
      logs: logsRes || [],
      now,
    });
    const ovHost = $('#clientOvRingsHost');
    if (ovHost) {
      ovHost.innerHTML = ringsSummaryCardHtml({ ringsData: ovRingsData, size: 96 }) + heatmap12Html({ grid: ovHm });
      bindHeatmap12(ovHost, ovHm);
    }

    const renderClientAction = (act, isPrimary) => {
      if (!act) return '';
      const cls = `btn attn-btn ${isPrimary ? 'btn--primary' : 'btn--ghost'}`;
      if (act.kind === 'alert' && act.alertId) return `<a class="${cls}" href="#/coach/alert/${esc(act.alertId)}">${esc(act.label)}</a>`;
      if (act.kind === 'chat') return `<button type="button" class="${cls}" data-attn-act="chat" data-tpl="${esc(act.templateKey || '')}">${esc(act.label)}</button>`;
      if (act.kind === 'review' && act.sessionId) return `<a class="${cls}" href="#/coach/review/${esc(act.sessionId)}">${esc(act.label)}</a>`;
      if (act.kind === 'package') return `<button type="button" class="${cls}" data-attn-act="pkg">${esc(act.label)}</button>`;
      if (act.kind === 'checkin') return `<button type="button" class="${cls}" data-attn-act="checkin">${esc(act.label)}</button>`;
      if (act.kind === 'progress') return `<button type="button" class="${cls}" data-attn-act="prog">${esc(act.label)}</button>`;
      return '';
    };

    const drawAttn = () => {
      attnList = computeClientAttention();
      const titleEl = $('#attnClientTitle');
      if (titleEl) titleEl.textContent = `Cần chú ý (${attnList.length})`;
      const chip = $('#chipAttnCount');
      if (chip) {
        chip.textContent = `${attnList.length} cảnh báo`;
        chip.classList.toggle('chip--danger', attnList.length > 0);
      }
      const box = $('#attnClientList');
      if (!box) return;
      const g = groupAttentionByClient(attnList)[0];
      if (!g) {
        box.innerHTML = '<p class="small muted" style="margin:4px 0 0">Không có cảnh báo đang mở cho khách này.</p>';
        return;
      }
      box.innerHTML = `
        <ul class="attn-reasons">
          ${g.reasons.map((it) => `
            <li class="attn-reason" data-attn-rule="${esc(it.rule)}">
              <span class="attn-dot attn-dot--${esc(it.level)}" aria-hidden="true"></span>
              ${it.alertId ? `<a class="attn-reason__txt" href="#/coach/alert/${esc(it.alertId)}" style="color:inherit;text-decoration:underline;text-underline-offset:2px">${esc(it.reason)}</a>` : `<span class="attn-reason__txt">${esc(it.reason)}</span>`}
            </li>
          `).join('')}
        </ul>
        <div class="attn-actions">
          ${renderClientAction(g.primary, true)}
          ${renderClientAction(g.secondary, false)}
          <button type="button" class="btn btn--ghost attn-more-btn" id="btnClientAttnMenu" aria-expanded="false" aria-label="Ẩn 7 ngày">…</button>
        </div>
        <div class="attn-snooze-menu" id="attnClientSnoozeMenu" hidden>
          ${g.reasons.map((it) => `
            <button type="button" class="btn btn--ghost attn-snooze-opt" data-snooze="${esc(it.rule)}">
              <span>Ẩn 7 ngày: ${esc(it.label)}</span>
            </button>
          `).join('')}
        </div>
      `;

      box.querySelectorAll('[data-attn-act]').forEach((b) => {
        b.onclick = () => {
          const act = b.dataset.attnAct;
          if (act === 'chat') openChatSheet({ clientId: id, clientName: c.full_name || 'Khách', me: profile.id, prefillTemplateKey: b.dataset.tpl || '', templateVars: chatVars });
          else if (act === 'pkg') openTab('profile');
          else if (act === 'checkin') openTab('checkin');
          else if (act === 'prog') openTab('progress');
        };
      });
      box.querySelector('#btnClientAttnMenu')?.addEventListener('click', (e) => {
        const menu = $('#attnClientSnoozeMenu');
        if (!menu) return;
        menu.hidden = !menu.hidden;
        e.currentTarget.setAttribute('aria-expanded', String(!menu.hidden));
      });
      box.querySelectorAll('[data-snooze]').forEach((b) => {
        b.onclick = () => {
          snoozeAttention(id, b.dataset.snooze);
          toast('Đã ẩn mục này 7 ngày.');
          drawAttn();
        };
      });
    };
    $('#btnSelfStartWorkout')?.addEventListener('click', enterSelfWorkout);
    if (!isSelfProfile) drawAttn();

    const loadAiSummary = async () => {
      if (isSelfProfile) return;
      const sumBody = $('#aiSummaryBody');
      const sumActs = $('#aiSummaryActions');
      if (!sumBody || !sumActs) return;
      sumBody.innerHTML = '<div class="skel skel--line"></div><div class="skel skel--line"></div><div class="skel skel--line skel--short"></div>';
      const rec = await getWeeklySummaryRecord(id, sumWeekStart);
      if (activeTab !== 'overview') return;
      if (rec?.content) {
        renderSummaryTextNodes(sumBody, rec.content);
        const dtNote = document.createElement('div');
        dtNote.className = 'small muted';
        dtNote.style.marginTop = '6px';
        dtNote.textContent = `Tạo lúc: ${fmtDate(rec.created_at) || sumWeekStart}`;
        sumBody.appendChild(dtNote);
        sumActs.innerHTML = '<button type="button" class="btn btn--ghost small" id="btnAiSummaryForce">Làm mới</button>';
      } else {
        sumBody.innerHTML = '<p class="small muted" style="margin:0">Chưa có bản tóm tắt AI cho tuần này.</p>';
        sumActs.innerHTML = '<button type="button" class="btn btn--primary small" id="btnAiSummaryGen">Tạo tóm tắt</button>';
      }
      const triggerGen = async (force, btn) => {
        await busy(btn, async () => {
          try {
            const res = await generateWeeklySummary({ clientId: id, weekStart: sumWeekStart, force });
            if (res?.content && activeTab === 'overview') {
              renderSummaryTextNodes(sumBody, res.content);
              sumActs.innerHTML = '<button type="button" class="btn btn--ghost small" id="btnAiSummaryForce">Làm mới</button>';
              $('#btnAiSummaryForce')?.addEventListener('click', (e) => triggerGen(true, e.currentTarget));
              toast('Đã tạo tóm tắt tuần.');
            }
          } catch (err) {
            toast(err?.status === 429 || err?.code === 'quota_exceeded' ? 'Đã hết 30 lượt tóm tắt AI hôm nay.' : viError(err), 'error');
          }
        });
      };
      $('#btnAiSummaryGen')?.addEventListener('click', (e) => triggerGen(false, e.currentTarget));
      $('#btnAiSummaryForce')?.addEventListener('click', (e) => triggerGen(true, e.currentTarget));
    };
    if (!isSelfProfile) loadAiSummary();

    $('#aiSumWeek')?.addEventListener('change', (e) => { sumWeekStart = e.target.value; loadAiSummary(); });
    $('#btnQuickChat')?.addEventListener('click', () => openChatSheet({ clientId: id, clientName: c.full_name || 'Khách', me: profile.id, templateVars: chatVars }));
    $('#btnCoachWrapped')?.addEventListener('click', async (e) => {
      await busy(e.currentTarget, async () => {
        try {
          const [bundle, exList] = await Promise.all([loadWeeklyBundle(id), loadExercises()]);
          const summary = computeWeeklySummary({
            weekStart: targetWrappedWeek(now) || lastMon,
            ...bundle,
            exById: new Map(exList.map((ex) => [ex.id, ex])),
          });
          openWrappedStory({ summary, fullName: c.full_name, canShare: false, now });
        } catch (err) { toast(viError(err), 'error'); }
      });
    });
  }

  async function renderTrainingTab() {
    panel.innerHTML = skeleton('cards');
    const [programs, adhocAll, exList, itemsRes] = await Promise.all([
      loadPlan(id).catch(() => []),
      loadAdhocSessions(id).catch(() => []),
      loadExercises().catch(() => []),
      db.from('block_items').select('id, exercise_id, hr_zone').eq('client_id', id).then(must).catch(() => []),
    ]);
    if (activeTab !== 'training') return;

    const exById = new Map(exList.map((e) => [e.id, e]));
    const rows = logRows(logsRes || [], itemsRes || []);
    const prs = personalRecords(rows, exById, today).slice(0, 5);
    const curProg = programs[programs.length - 1] || null;
    const recentSessions = [...(sessRes || [])]
      .sort((a, b) => String(b.scheduled_on || '').localeCompare(String(a.scheduled_on || '')))
      .slice(0, 8);
    const fbMap = new Map((fbRes || []).map((f) => [f.session_id, f]));

    panel.innerHTML = `
      <div class="card" data-tour="coach-checkin-box">
        <div class="row row--between" style="gap:8px;flex-wrap:wrap">
          <div>
            <strong>${esc(curProg?.name || 'Giáo án tập luyện')}</strong>
            <div class="small muted">${curProg ? `${curProg.phases?.length || 0} giai đoạn` : 'Chưa có giáo án'} · ${adhocAll.length} buổi ngoài lịch</div>
          </div>
          <div class="row" data-tour="coach-training-actions" style="gap:6px;flex-wrap:wrap">
            <a class="btn btn--primary small" href="#/coach/client/${id}/plan">Giáo án tập luyện →</a>
            <a class="btn small" href="#/client/adhoc/new?client=${id}&mode=${isSelfProfile ? 'self' : 'pt'}">+ Buổi ngoài lịch</a>
            ${isSelfProfile ? '<button type="button" class="btn small" id="btnSelfTabWorkout">Vào Dino Training</button>' : ''}
          </div>
        </div>
      </div>

      <div class="card" style="margin-top:12px">
        <div class="row row--between" style="margin-bottom:6px">
          <strong>Lịch sử buổi gần đây</strong>
          <a class="small" href="#/coach/client/${id}/achievements" style="display:inline-flex;align-items:center;gap:4px">${icon('trophy', 14)} Thành tựu</a>
        </div>
        ${recentSessions.length ? `<ul class="list">${recentSessions.map((s) => {
          const fb = fbMap.get(s.id);
          return `<li>
            <a href="#/coach/${fb ? 'review' : 'session'}/${s.id}" style="flex:1;color:var(--text);text-decoration:none">
              <strong>${esc(s.title || 'Buổi tập')}</strong> ${s.adhoc ? '<span class="badge">Ngoài lịch</span>' : ''}
              <div class="small muted">${dm(s.scheduled_on)} · ${fb?.completed ? `Hoàn thành${fb.session_rpe ? ` · RPE ${fb.session_rpe}` : ''}` : 'Chưa hoàn thành'}</div>
            </a>
            <span class="muted">→</span>
          </li>`;
        }).join('')}</ul>` : '<p class="small muted">Chưa có buổi tập nào.</p>'}
      </div>

      <div class="card" style="margin-top:12px">
        <strong style="display:block;margin-bottom:6px">Kỷ lục cá nhân (PR)</strong>
        ${prs.length ? `<ul class="list small">${prs.map((p) => `
          <li>
            <span><strong>${esc(p.name_en || p.name_vi)}</strong> <span class="muted">· ${esc(p.label)}</span></span>
            <strong style="color:var(--tint)">${p.value} ${esc(p.unit)}</strong>
          </li>`).join('')}</ul>` : '<p class="small muted">Chưa có PR.</p>'}
      </div>
    `;
    $('#btnSelfTabWorkout')?.addEventListener('click', enterSelfWorkout);
  }

  async function renderNutritionTab() {
    panel.innerHTML = skeleton('cards');
    const { renderNutritionPanel } = await import('./nutrition.js');
    if (activeTab !== 'nutrition') return;
    await renderNutritionPanel(panel, { clientId: id, profile, embedded: true });
  }

  async function renderCheckinTab() {
    panel.innerHTML = skeleton('list');
    const phRes = await db.from('phases').select('id, name, start_date, end_date, status').eq('client_id', id).neq('status', 'draft').then(must).catch(() => []);
    if (activeTab !== 'checkin') return;
    const cis = checkinsRes || [];

    panel.innerHTML = `
      <div class="card" data-tour="coach-checkin-box">
        <div class="row row--between" style="margin-bottom:8px">
          <strong>Check-in tuần (${cis.length})</strong>
          <a class="btn btn--ghost small" href="#/coach/client/${id}/checkins">Mở trang đầy đủ →</a>
        </div>
        ${cis.length ? `<ul class="list">${cis.map((ci) => `
          <li>
            <a href="#/coach/checkin/${ci.id}" style="flex:1;color:var(--text);text-decoration:none">
              <strong>Tuần ${dm(ci.week_start)}</strong>
              <span class="badge ${ci.coach_reply ? 'badge--ok' : 'badge--warn'}">${ci.coach_reply ? 'Đã trả lời' : 'Chờ trả lời'}</span>
              <div class="small muted">${ci.avg_weight_kg != null ? `${String(ci.avg_weight_kg).replace('.', ',')} kg · ` : ''}tập ${ci.sessions_pct ?? '—'}% · ăn ${ci.eat_pct ?? '—'}%</div>
            </a>
            <span class="muted">→</span>
          </li>`).join('')}</ul>` : '<p class="small muted">Khách chưa gửi check-in nào.</p>'}
      </div>
      ${phRes.length ? `<div class="card" style="margin-top:12px">
        <strong style="display:block;margin-bottom:6px">Báo cáo giai đoạn</strong>
        <ul class="list">${phRes.map((p) => `<li><a href="#/phase/${p.id}" style="flex:1;color:var(--text);text-decoration:none"><strong>${esc(p.name)}</strong> <span class="small muted">(${dm(p.start_date)} → ${dm(p.end_date)})</span></a><span>→</span></li>`).join('')}</ul>
      </div>` : ''}
    `;
  }

  async function renderProgressTab() {
    panel.innerHTML = skeleton('chart');
    const { renderProgressPanel } = await import('../shared/dashboard.js');
    if (activeTab !== 'progress') return;
    await renderProgressPanel(panel, { params: { id }, profile, embedded: true });
  }

  async function renderAssessmentTab() {
    panel.innerHTML = skeleton('cards');
    const { renderCoachAssessmentTab } = await import('./assessment.js');
    if (activeTab !== 'assessment') return;
    await renderCoachAssessmentTab({
      panel,
      client: c,
      profile,
      latestAssessment: a,
      sessions: sessRes || [],
      ohsaMeta: OHSA,
      onConfirmed: () => coachClientView({ params: { id }, profile }),
    });
  }

  async function renderProfileTab() {
    panel.innerHTML = skeleton('cards');
    const flags = h ? deriveFlag(h) : [];
    const hints = h ? coachHints(h) : [];
    const summary = h ? [
      ['Tuổi', h.dob ? ageFromDob(h.dob) : '—'], ['Giới tính', h.sex === 'male' ? 'Nam' : h.sex === 'female' ? 'Nữ' : '—'],
      ['Chiều cao', h.height_cm ? h.height_cm + ' cm' : '—'], ['Mục tiêu', GOAL_VI[h.goal] || 'Chưa chốt — chọn bên dưới'],
      ['Hệ số vận động gợi ý', h.activity_factor ?? suggestActivityFactor(h)], ['Liên hệ khẩn cấp', h.emergency_contact || '—'],
      ['Chấn thương', h.injuries || '—'], ['Bệnh lý / thuốc', [h.medical, h.medications].filter(Boolean).join(' · ') || '—'],
    ] : [];
    const sel = new Set(Object.entries(a?.ohsa || {}).filter(([, v]) => v).map(([k]) => k));

    panel.innerHTML = `
      ${!isSelfProfile ? '<h2>Gói tập &amp; hình thức</h2><div id="pkg" data-tour="coach-pkg-box"></div>' : ''}
      ${flags.length ? `<div class="card card--flag"><strong style="color:var(--danger)">Cờ đỏ — liên hệ khách trước khi giao bài</strong><ul class="small">${flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>` : ''}
      ${!isSelfProfile ? (!h ? '<div class="card"><p class="muted">Khách chưa điền hồ sơ.</p></div>' : !h.updated_at ? '<div class="card"><p class="muted">Khách đang điền hồ sơ dở.</p></div>' : '') : ''}

      ${h ? `<h2>Tóm tắt</h2><div class="card"><ul class="list">${summary.map(([k, v]) => `<li><span class="muted small">${esc(k)}</span><span style="text-align:right">${esc(v)}</span></li>`).join('')}</ul>
        <details style="margin-top:8px"><summary class="small">Xem toàn bộ hồ sơ</summary>${STEPS.map((s) => `<h2 class="small">${esc(s.title)}</h2><ul class="list small">${s.fields.filter((f) => f.key && !f.key.startsWith('profile.') && !f.key.startsWith('measure.')).map((f) => {
          let v = getVal(h, f.key); if (v == null || v === '') return ''; if (f.options) v = (f.options.find(([k]) => k === String(v)) || [, v])[1];
          return `<li style="display:block"><div class="muted">${esc(f.label)}</div><div>${esc(v)}</div></li>`; }).join('')}</ul>`).join('')}
          <p class="no-print"><button class="btn small" onclick="print()">In phiếu</button></p></details></div>` : ''}

      ${h ? `<h2>Mục tiêu (Coach chốt)</h2><form id="gf" class="card">
        <p class="small muted">Khách tự chấm (0–10): ${['fat_loss','muscle_gain','performance','health'].map((k) => `${esc({fat_loss:'Giảm cân',muscle_gain:'Tăng cơ',performance:'Thành tích',health:'Sức khỏe'}[k])} ${esc(h.goal_ratings?.[k] ?? '–')}`).join(' · ')}</p>
        <div class="row"><select name="goal" style="flex:1"><option value="">— Chọn mục tiêu —</option>${Object.entries(GOAL_VI).map(([k, l]) => `<option value="${k}"${h.goal === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <button class="btn btn--primary">Lưu</button></div></form>` : ''}
      ${hints.length ? `<h2>Gợi ý từ hồ sơ</h2><div class="card"><ul class="small">${hints.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}

      ${!isSelfProfile ? `<h2>Ghi chú nội bộ <span class="badge">Khách không thấy</span></h2>
      <form id="nf" class="card"><textarea name="n" rows="3">${esc(note?.notes || '')}</textarea>
        <button class="btn small" style="margin-top:8px">Lưu ghi chú</button></form>

      <h2>AI Coach</h2>
      <form id="aiCfgForm" data-tour="coach-ai-settings" class="card stack" style="gap:10px">
        <div class="row row--between" style="align-items:center;gap:10px">
          <label class="row" style="min-height:40px;cursor:pointer;font-weight:600">
            <input type="checkbox" id="aiEnabled" name="enabled"${aiCfg?.enabled ? ' checked' : ''}> Bật AI Coach
          </label>
          <label class="row" style="gap:8px;align-items:center">
            <span class="small muted">Giới hạn/ngày</span>
            <input class="input num" type="number" id="aiLimit" name="daily_limit" min="1" max="50" value="${Number(aiCfg?.daily_limit) || 20}" style="width:72px;padding:6px;text-align:center;font-size:18px">
          </label>
        </div>
        <div class="stack" style="gap:4px">
          <label class="row small" style="min-height:36px;cursor:pointer;gap:8px">
            <input type="checkbox" id="aiAllowMeal" name="allow_meal_actions"${aiCfg?.allow_meal_actions !== false ? ' checked' : ''}> AI được gợi ý thêm bữa ăn
          </label>
          <label class="row small" style="min-height:36px;cursor:pointer;gap:8px">
            <input type="checkbox" id="aiAllowSession" name="allow_session_actions"${aiCfg?.allow_session_actions !== false ? ' checked' : ''}> AI được gợi ý thêm buổi tập
          </label>
        </div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button type="submit" class="btn btn--primary small" id="aiSave">Lưu cài đặt AI</button>
          <button type="button" class="btn small" id="aiViewLogs">Xem hội thoại AI</button>
          <span class="badge badge--hot" id="aiSafetyFlagBadge" hidden style="display:inline-flex;align-items:center;gap:4px"></span>
        </div>
      </form>
      <dialog id="aiLogDlg">
        <div class="row row--between" style="align-items:center;margin-bottom:8px">
          <h2 style="margin:0">Hội thoại AI (50 tin gần nhất)</h2>
          <button type="button" class="btn btn--ghost small" id="aiLogClose">Đóng</button>
        </div>
        <div id="aiLogList" class="ai-msgs" style="max-height:60vh;overflow-y:auto"></div>
      </dialog>` : ''}

      <h2>Đánh giá OHSA ${a ? `<span class="muted small">(gần nhất ${fmtDate(a.assessed_on)})</span>` : ''}</h2>
      <form id="of" class="card">
        ${OHSA.map(([k, l]) => `<label class="row" style="min-height:44px"><input type="checkbox" name="${k}"${sel.has(k) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}
        <label class="field"><span>Ghi chú</span><input class="input" name="note" value="${esc(a?.note || '')}"></label>
        <button class="btn btn--primary">Lưu đánh giá mới</button>
      </form>
      <div id="corr"></div>
      <div id="body"></div>
      <div id="photos"></div>
    `;

    $('#gf')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const goal = e.target.goal.value || null;
      if (!goal) return toast('Chọn một mục tiêu.', 'error');
      await busy(e.submitter, async () => {
        const { error: err } = await db.from('health_intakes').update({ goal }).eq('client_id', id);
        if (err) return toast(viError(err), 'error');
        toast('Đã chốt mục tiêu.'); coachClientView({ params, profile });
      });
    });

    $('#nf')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await busy(e.submitter, async () => {
        const { error: err } = await db.from('coach_notes').upsert({ client_id: id, notes: e.target.n.value, updated_at: new Date().toISOString() }, { onConflict: 'client_id' });
        toast(err ? viError(err) : 'Đã lưu ghi chú.', err ? 'error' : 'info');
      });
    });

    $('#aiCfgForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await busy(e.submitter, async () => {
        try {
          const saved = await setAiSettings(id, {
            enabled: $('#aiEnabled').checked,
            daily_limit: $('#aiLimit').value,
            allow_meal_actions: $('#aiAllowMeal').checked,
            allow_session_actions: $('#aiAllowSession').checked,
          });
          $('#aiLimit').value = saved.daily_limit;
          toast('Đã lưu cài đặt AI Coach.');
        } catch (err) { toast(viError(err), 'error'); }
      });
    });

    if (!isSelfProfile) {
      listMessages(id, 30).then((msgs) => {
        const flagged = (msgs || []).filter((m) => m.flag);
        const b = $('#aiSafetyFlagBadge');
        if (b && flagged.length) {
          b.hidden = false;
          b.innerHTML = `${icon('alert', 12)} <span>${flagged.length} cảnh báo AI</span>`;
        }
      }).catch(() => {});
    }

    if ($('#aiLogClose')) $('#aiLogClose').onclick = () => $('#aiLogDlg').close();
    if ($('#aiViewLogs')) $('#aiViewLogs').onclick = async () => {
      const dlg = $('#aiLogDlg');
      const listEl = $('#aiLogList');
      listEl.innerHTML = skeleton('list');
      dlg.showModal();
      try {
        const [msgs, actionLogs] = await Promise.all([
          listMessages(id, 50),
          listActionLogs(id, 100).catch(() => []),
        ]);
        if (!msgs.length) { listEl.innerHTML = '<p class="small muted">Khách chưa có tin nhắn AI nào.</p>'; return; }
        const allActs = msgs.flatMap((m) => (Array.isArray(m.actions) ? m.actions : []));
        const [recipesList, exList] = await Promise.all([
          allActs.some((a) => a?.t === 'meal') ? listRecipes().catch(() => []) : [],
          allActs.some((a) => a?.t === 'session') ? loadExercises().catch(() => []) : [],
        ]);
        const recipesMap = new Map(recipesList.map((r) => [r.id, r]));
        const exercisesMap = new Map(exList.map((ex) => [ex.id, ex]));
        listEl.innerHTML = '';
        for (const m of msgs) {
          const wrap = document.createElement('div');
          wrap.className = `ai-msg ${m.role === 'user' ? 'ai-msg--user' : 'ai-msg--bot'}`;
          if (m.flag) {
            wrap.style.borderColor = 'var(--danger)';
            wrap.dataset.aiFlag = String(m.flag);
          }
          const meta = document.createElement('div');
          meta.className = 'ai-msg__role small muted';
          meta.textContent = `${m.role === 'user' ? 'Khách' : 'AI Coach'} · ${fmtDate(m.created_at)}`;
          if (m.flag) {
            const flagSpan = document.createElement('span');
            flagSpan.className = 'badge badge--hot';
            flagSpan.style.marginLeft = '6px';
            flagSpan.textContent = m.flag === 'jailbreak' ? 'Cảnh báo: Thử bẻ khóa' : 'Cảnh báo: An toàn';
            meta.appendChild(flagSpan);
          }
          const bodyEl = document.createElement('div');
          bodyEl.className = 'ai-msg__text';
          bodyEl.textContent = String(m.content || '');
          wrap.appendChild(meta);
          wrap.appendChild(bodyEl);
          listEl.appendChild(wrap);
          if (m.role === 'assistant' && Array.isArray(m.actions) && m.actions.length) {
            renderAiActions(listEl, {
              msg: m,
              actions: m.actions,
              clientId: id,
              today,
              recipesMap,
              exercisesMap,
              logs: actionLogs,
              readOnly: true,
            });
          }
        }
      } catch (err) { listEl.innerHTML = `<p class="small err">${esc(viError(err))}</p>`; }
    };

    const drawCorr = async (codes) => {
      const box = $('#corr');
      if (!codes.length) { box.innerHTML = ''; return; }
      const by = await correctiveFor(codes);
      box.innerHTML = `<div class="card"><strong>Gợi ý corrective</strong>
        ${OHSA.filter(([k]) => codes.includes(k)).map(([, l, over, under]) => `<p class="small" style="margin-top:8px"><strong>${esc(l)}</strong><br>
          <span class="muted">Hoạt động quá mức:</span> ${esc(over)}<br><span class="muted">Kém hoạt động:</span> ${esc(under)}</p>`).join('')}
        ${STEP_ORDER.map((s) => by[s]?.length ? `<p class="small" style="margin:8px 0 2px"><strong>${STEP_VI[s]}</strong></p><p class="small">${by[s].map((e) => esc(exName(e))).join(' · ')}</p>` : '').join('')}
        ${Object.keys(by).length ? '' : '<p class="muted small">Chưa có bài corrective trong thư viện (chạy migration 0002).</p>'}
        <p class="muted small">Đưa khối này vào buổi khởi động ở DINO-009 (“Lấy từ OHSA”).</p></div>`;
    };
    drawCorr([...sel]);

    $('#of').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target, ohsa = Object.fromEntries(OHSA.map(([k]) => [k, f[k].checked]));
      await busy(e.submitter, async () => {
        const { error: err } = await db.from('assessments').insert({ client_id: id, ohsa, note: f.note.value || null });
        if (err) return toast(viError(err), 'error');
        toast('Đã lưu đánh giá.'); drawCorr(OHSA.map(([k]) => k).filter((k) => ohsa[k]));
      });
    });

    if (!isSelfProfile && $('#pkg')) {
      await renderPackages($('#pkg'), c).catch((e) => { $('#pkg').innerHTML = `<p class="small muted">Chưa tải được gói tập (${esc(e.message || e)}).</p>`; });
    }
    await renderBody($('#body'), id, profile.id);
    await renderPhotos($('#photos'), id, profile.id, { isCoach: true, clientName: c.full_name || 'khach' });
  }

  async function openTab(tabKey) {
    setTabState(tabKey);
    if (activeTab === 'overview') return renderOverviewTab();
    if (activeTab === 'training') return renderTrainingTab();
    if (activeTab === 'nutrition') return renderNutritionTab();
    if (activeTab === 'checkin') return renderCheckinTab();
    if (activeTab === 'progress') return renderProgressTab();
    if (activeTab === 'assessment') return renderAssessmentTab();
    return renderProfileTab();
  }

  document.querySelectorAll('[data-client-tab]').forEach((b) => {
    b.onclick = () => openTab(b.dataset.clientTab);
  });
  $('#btnClientResendInvite')?.addEventListener('click', () => openResendInviteModal(c, db));
  await openTab(activeTab);
}
