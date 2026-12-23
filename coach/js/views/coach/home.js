import { glassNum } from '../../lib/glass.js';
import { render, $, esc, toast, busy, tabbar, fmtDate, icon, getInitials, skeleton } from '../../ui.js';
import { sb, viError } from '../../supabaseClient.js';
import { handleLogoutClick, resendInviteEmail } from '../../auth.js';
import { PROD_APP_URL } from '../../config.js';
import { go } from '../../router.js';
import { groupData } from '../../lib/dashboardStore.js';
import { groupRow, sortByAttention } from '../../lib/dashboard.js';
import { addDays, mondayOf, todayISO, DAY_VI } from '../../lib/plan.js';
import { fmtNum } from '../../lib/charts.js';
import { computeAlerts } from './inbox.js';
import { loadPackages } from '../../lib/packageStore.js';
import { pkgReasons, MODE_VI, setSelfMode } from '../../lib/packages.js';
import { computeAttentionItems, groupAttentionByClient, snoozeAttention } from '../../lib/attention.js';
import { generateWeeklySummary } from '../../lib/summary.js';
import { vnDateISO, weekRings, computeMainLiftTrend } from '../../lib/weekly.js';
import { ringsSvg } from '../../lib/rings.js';
import { loadExercises, exName } from '../../lib/exercises.js';
import { openChatSheet } from '../shared/chat.js';
import { isDesktop } from '../../lib/desktop.js';
import { deskHomeHtml, bindDeskHome, weekDots } from './deskHome.js';
import { isNormalSession } from '../../lib/inboxModel.js';
import { updateAppBadge } from '../../lib/appBadge.js';
import { buildPeekData, openClientPeek } from './peek.js';
import { isChrome } from '../../lib/skin.js';
import { buildMorningBrief, morningBriefHtml, bindMorningBrief, isBriefHidden } from '../../lib/brief.js';

const STATUS = { active: ['Đang tập', 'badge--ok'], paused: ['Tạm dừng', 'badge--warn'], ended: ['Kết thúc', ''] };

let cachedCoachBadge = 0;
export const coachTabs = (badgeCount) => {
  if (badgeCount !== undefined) {
    cachedCoachBadge = Math.max(0, Number(badgeCount) || 0);
    updateAppBadge(cachedCoachBadge);
  }
  return tabbar([
    { href: '#/coach', label: 'Khách', icon: 'users', also: ['#/dash', '#/client/session'], tour: 'coach-tab-clients' },
    { href: '#/coach/library', label: 'Thư viện', icon: 'book', also: ['#/coach/foods', '#/exercise', '#/tools'], tour: 'coach-tab-lib' },
    { href: '#/coach/inbox', label: 'Hộp việc', icon: 'inbox', badge: cachedCoachBadge > 0 ? cachedCoachBadge : null, dot: cachedCoachBadge > 0, tour: 'coach-tab-inbox' },
  ]);
};

/** DINO-077: đầu trang coach kiểu Chrome — một con số: bao nhiêu việc đang chờ. */
export function chromeCoachHero({ n, brief }) {
  const extra = (brief?.lines || []).filter((l) => /buổi theo lịch|buổi tập/i.test(l.text)).slice(0, 1);
  return `<section class="cx-chero">
    <img class="cx-hero__img" src="/coach/img/glass/kettlebell.webp" width="640" height="640" alt="" fetchpriority="high">
    <div class="cx-chero__n">${n ? glassNum(n) : 'Ổn'}</div>
    <div class="cx-chero__t">${n ? 'việc cần<br>bạn hôm nay' : 'khách đang<br>đúng nhịp'}</div>
    ${extra.map((l) => `<p class="cx-chero__s">${esc(l.text)}</p>`).join('')}
  </section>`;
}

export function openResendInviteModal(cl, db = null) {
  document.getElementById('resendInviteOverlay')?.remove();
  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  const ov = document.createElement('div');
  ov.id = 'resendInviteOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:16px">Gửi lại lời mời cho ${esc(cl?.full_name || 'khách')}</strong>
        <button type="button" class="btn btn--ghost small" id="btnResendInvClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <form id="resendInviteForm" class="tools-sheet__body stack" style="gap:10px" novalidate>
        <p class="small muted" style="margin:0">Hệ thống gửi link kích hoạt / tạo mật khẩu mới trỏ về DINOMET (hết hạn sau 24 giờ).</p>
        <label class="field" style="margin:0">
          <span>Email khách hàng</span>
          <input type="email" class="input" id="inpResendInvEmail" value="${esc(cl?.email || '')}" placeholder="khach@email.com" required>
        </label>
        <div id="resendInvMsg" class="small" hidden></div>
        <button type="submit" class="btn btn--primary btn--block" id="btnResendInvSend">Gửi lại link kích hoạt</button>
      </form>
    </div>`;
  document.body.appendChild(ov);
  const closeOv = () => { ov.remove(); document.body.style.overflow = prevOv; };
  ov.querySelector('#btnResendInvClose').onclick = closeOv;
  ov.onclick = (ev) => { if (ev.target === ov) closeOv(); };
  ov.querySelector('#resendInviteForm').onsubmit = async (ev) => {
    ev.preventDefault();
    const email = String(ov.querySelector('#inpResendInvEmail').value || '').trim();
    const msgEl = ov.querySelector('#resendInvMsg');
    if (!email || !email.includes('@')) {
      msgEl.hidden = false; msgEl.className = 'small text-alert';
      msgEl.textContent = 'Nhập địa chỉ email hợp lệ của khách.';
      return;
    }
    await busy(ev.submitter, async () => {
      try {
        await resendInviteEmail(email);
        if (db && cl?.id && !cl.email) {
          db.from('profiles').update({ email }).eq('id', cl.id).then(() => {}, () => {});
        }
        toast(`Đã gửi lại link kích hoạt tới ${email}.`);
        closeOv();
      } catch (err) {
        msgEl.hidden = false; msgEl.className = 'small text-alert';
        msgEl.textContent = viError(err);
      }
    });
  };
}

export async function coachHomeView({ profile }) {
  coachTabs(0);
  render(skeleton('list'));
  const db = await sb();
  let clRes = await db.from('profiles')
    .select('id, full_name, phone, status, created_at, coach_mode, avatar_path, activated_at, consent_at, email')
    .eq('role', 'client').eq('coach_id', profile.id).order('status').order('full_name');
  if (clRes.error && (String(clRes.error.code || '') === '42703' || /column|schema cache/i.test(clRes.error.message || ''))) {
    clRes = await db.from('profiles')
      .select('id, full_name, phone, status, created_at, coach_mode, avatar_path')
      .eq('role', 'client').eq('coach_id', profile.id).order('status').order('full_name');
  }
  if (clRes.error) throw clRes.error;
  const clients = (clRes.data || []).filter((c) => c.id !== profile.id);
  const clientIds = clients.map((c) => c.id);
  const [intakeDoneRows, selfPhases] = await Promise.all([
    clientIds.length ? db.from('health_intakes').select('client_id, updated_at').in('client_id', clientIds).then((r) => r.data || []).catch(() => []) : [],
    db.from('phases').select('name, weeks, status').eq('client_id', profile.id).order('created_at', { ascending: false }).limit(1).then((r) => r.data || []).catch(() => []),
  ]);
  const activatedIds = new Set(
    clients.filter((c) => Boolean(c.activated_at)).map((c) => c.id)
      .concat(intakeDoneRows.filter((h) => h.updated_at).map((h) => h.client_id)),
  );

  // Bảng tổng nhóm: tính cảnh báo bỏ buổi / km tăng trước (giống Hộp việc), rồi sắp theo "cần chú ý"
  const today = todayISO();
  await computeAlerts(clients.filter((c) => c.status === 'active')).catch((e) => console.warn('computeAlerts', e));
  const G = await groupData(clients.map((c) => c.id), today).catch((e) => { console.warn('groupData', e); return {}; });
  const PK = await loadPackages(clients.map((c) => c.id)).catch(() => ({ packages: [], usedById: {} }));
  const rows = sortByAttention(clients.map((c) => groupRow({ client: c, ...(G[c.id] || {}), pkg: c.status === 'active' ? pkgReasons(PK.packages.filter((p) => p.client_id === c.id), PK.usedById, today) : [], today })));

  const { resolveAvatarUrls } = await import('../../lib/avatar.js');
  const avatarMap = await resolveAvatarUrls([...clients.map((c) => c.avatar_path), profile.avatar_path].filter(Boolean)).catch(() => ({}));
  for (const r of rows) {
    if (r.avatar_path && avatarMap[r.avatar_path]) {
      r.avatar_url = avatarMap[r.avatar_path];
    }
  }
  const selfProfile = {
    id: profile.id,
    name: profile.full_name || 'Bạn',
    avatar_url: profile.avatar_url || (profile.avatar_path && avatarMap[profile.avatar_path]) || null,
    phaseName: selfPhases[0]?.name || null,
    weeks: selfPhases[0]?.weeks || null,
    status: selfPhases[0]?.status || null,
  };
  const active = clients.filter((c) => c.status === 'active').length;
  const needAttention = rows.filter((r) => r.alerts || (r.reasons && r.reasons.length)).length;
  const totalAlerts = rows.reduce((n, r) => n + (r.alerts || 0), 0);

  const now = new Date();
  const vnToday = vnDateISO(now) || today;
  const thisMon = mondayOf(vnToday);
  const lastMon = addDays(thisMon, -7);
  const from21 = addDays(vnToday, -20);
  const from28 = addDays(vnToday, -27);
  const checksFrom = addDays(vnToday, -6) < thisMon ? addDays(vnToday, -6) : thisMon;
  const mustArr = (r) => (r.error ? [] : (r.data || []));
  const [attnAlerts, attnSess, attnFb, attnLogs, attnChecks, attnSlots, attnMeas, attnCi, attnMsgs, attnItems, exList] = clientIds.length
    ? await Promise.all([
        db.from('alerts').select('*').in('client_id', clientIds).is('resolved_at', null).then(mustArr).catch(() => []),
        db.from('sessions').select('id, client_id, phase_id, scheduled_on, adhoc, title').in('client_id', clientIds).gte('scheduled_on', from28).then(mustArr).catch(() => []),
        db.from('session_feedback').select('session_id, client_id, completed, session_rpe, pain, readiness, note, coach_reviewed, created_at').in('client_id', clientIds).then(mustArr).catch(() => []),
        db.from('set_logs').select('client_id, block_item_id, exercise_id, reps, load_kg, done, logged_at').in('client_id', clientIds).gte('logged_at', from28).then(mustArr).catch(() => []),
        db.from('meal_checks').select('client_id, check_date, level').in('client_id', clientIds).gte('check_date', checksFrom).then(mustArr).catch(() => []),
        db.from('meal_slots').select('id, client_id').in('client_id', clientIds).then(mustArr).catch(() => []),
        db.from('measurements').select('client_id, measured_on, weight_kg').in('client_id', clientIds).gte('measured_on', from21).then(mustArr).catch(() => []),
        db.from('weekly_checkins').select('client_id, week_start, coach_reply, created_at').in('client_id', clientIds).gte('week_start', addDays(lastMon, -7)).then(mustArr).catch(() => []),
        db.from('messages').select('client_id, author_id, context_type, context_id, read_at, created_at').in('client_id', clientIds).order('created_at', { ascending: false }).limit(60).then(mustArr).catch(() => []),
        db.from('block_items').select('id, client_id, exercise_id, progression_rule').in('client_id', clientIds).then(mustArr).catch(() => []),
        loadExercises().catch(() => []),
      ])
    : [[], [], [], [], [], [], [], [], [], [], []];
  const exById = new Map((exList || []).map((e) => [e.id, e]));
  const abnormalUnrev = attnFb.filter((f) => f.coach_reviewed === false && (f.completed || f.readiness?.level === 'red') && !isNormalSession(f)).length;
  const unreadClientMsgs = new Set(attnMsgs.filter((m) => m.author_id !== profile.id && !m.read_at).map((m) => m.context_id)).size;
  const unrepliedCiCount = attnCi.filter((c) => !c.coach_reply).length;
  coachTabs(totalAlerts + abnormalUnrev + unreadClientMsgs + unrepliedCiCount);
  const firstAlertByClient = new Map();
  for (const al of attnAlerts) if (al?.client_id && !firstAlertByClient.has(al.client_id)) firstAlertByClient.set(al.client_id, al.id);

  const slotsByClient = {};
  for (const sl of attnSlots) slotsByClient[sl.client_id] = (slotsByClient[sl.client_id] || 0) + 1;

  const ringsByClient = {};
  const dotsByClient = {};
  const liftByClient = {};
  for (const cid of clientIds) {
    const cSess = attnSess.filter((s) => s.client_id === cid);
    const cFb = attnFb.filter((f) => f.client_id === cid);
    const cChecks = attnChecks.filter((c) => c.client_id === cid);
    const cCi = attnCi.filter((c) => c.client_id === cid);
    const cLogs = attnLogs.filter((l) => l.client_id === cid);
    const cItems = attnItems.filter((i) => i.client_id === cid);
    ringsByClient[cid] = weekRings({
      weekStart: thisMon,
      now,
      sessions: cSess,
      feedback: cFb,
      checks: cChecks,
      slotsCount: slotsByClient[cid] || 0,
      checkins: cCi,
    });
    dotsByClient[cid] = weekDots({ clientId: cid, sess: attnSess, fb: attnFb, logs: attnLogs, today: vnToday });
    liftByClient[cid] = computeMainLiftTrend({
      logs: cLogs,
      items: cItems,
      exById,
      today: vnToday,
      getName: (ex) => exName(ex),
    });
  }

  const getAttn = () => computeAttentionItems({
    clients,
    alerts: attnAlerts,
    sessions: attnSess,
    feedback: attnFb,
    logs: attnLogs,
    checks: attnChecks,
    slotsByClient,
    measurements: attnMeas,
    checkins: attnCi,
    messages: attnMsgs,
    packages: PK.packages,
    pkgUsesById: PK.usedById,
    now,
  });

  const pct = (v) => (v == null ? '—' : `${v}%`);
  const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : 'chưa');

  const dialogsHtml = `

    <dialog id="dlgInvite"><form method="dialog">
      <h2>Mời khách mới</h2>
      <ol class="small muted" style="padding-left:18px;line-height:1.7;margin:12px 0 16px">
        <li>Mở Supabase Dashboard → <strong>Authentication</strong> → <strong>Users</strong> → <em>Invite user</em>.</li>
        <li>Nhập email của khách → <em>Send invitation</em> (link trong email trỏ về <code>${esc(PROD_APP_URL)}</code>).</li>
        <li>Khách bấm link trong email → tạo mật khẩu → đồng ý chính sách &amp; điền hồ sơ → vào app.</li>
        <li>Nếu khách chưa kịp mở link, bấm <strong>Gửi lại lời mời</strong> ngay trên thẻ khách.</li>
      </ol>
      <button class="btn btn--primary btn--block">Đã hiểu</button>
    </form></dialog>

    <dialog id="dlg"><form id="f" method="dialog">
      <h2>Thông tin khách</h2>
      <label class="field"><span>Họ tên</span><input class="input" name="full_name" required></label>
      <label class="field"><span>Số điện thoại</span><input class="input" name="phone" type="tel" inputmode="tel"></label>
      <label class="field"><span>Trạng thái</span><select name="status">
        <option value="active">Đang tập</option><option value="paused">Tạm dừng</option><option value="ended">Kết thúc</option></select></label>
      <div class="row"><button type="button" id="cancel" class="btn btn--ghost">Hủy</button>
        <button class="btn btn--primary" style="flex:1">Lưu</button></div>
    </form></dialog>`;
  // DINO-073: Bản tin hôm nay (tóm tắt + nút hành động)
  const desk = isDesktop(); // DINO-055 / DINO-056: máy tính → bàn làm việc dạng bảng
  const brief = buildMorningBrief({
    attentionBelow: !desk, // DINO-075: điện thoại có thẻ Cần chú ý ngay dưới
    now, coachName: profile.full_name, groups: groupAttentionByClient(getAttn()), sessions: attnSess, feedback: attnFb, clients,
    unreadMsgs: unreadClientMsgs, unrepliedCheckins: unrepliedCiCount, abnormalSessions: abnormalUnrev, liftByClient,
  });
  const briefHtml = clientIds.length ? morningBriefHtml(brief, { collapsed: isBriefHidden(brief.today) }) : '';
  render(desk ? deskHomeHtml({ rows, clients, activatedIds, active, needAttention, groups: groupAttentionByClient(getAttn()), sess: attnSess, fb: attnFb, logs: attnLogs, checks: attnChecks, slotsByClient, alerts: attnAlerts, checkins: attnCi, ringsByClient, avatarMap, today: vnToday, selfProfile, briefHtml }) + dialogsHtml : `
    ${isChrome() ? chromeCoachHero({ n: groupAttentionByClient(getAttn()).length + unreadClientMsgs + unrepliedCiCount + abnormalUnrev, brief }) : ''}
    <div class="row row--between ${isChrome() ? 'cx-chead' : ''}" style="margin-bottom:8px;gap:8px;align-items:flex-start">
      <div style="min-width:0;flex:1">
        <h1 style="margin:0">Khách của bạn</h1>
        <p class="muted small" style="margin:2px 0 0">${active} đang tập${needAttention ? ` · <span style="color:var(--warn)">${needAttention} cần chú ý</span>` : ''}</p>
      </div>
      <button class="btn btn-icon" id="btnInvite" aria-label="Mời khách mới" title="Mời khách mới" style="flex:none">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 5v14M5 12h14"/></svg>
      </button>
      <div style="display:none"><button id="out">Đăng xuất</button></div>
    </div>
    ${isChrome() ? '' : briefHtml}
    <div id="coachAttentionCard" data-tour="coach-attention" style="margin-bottom:14px"></div>

    <div class="card coach-self-pinned" id="selfPinnedCard" style="padding:10px 12px;margin-bottom:10px">
      <div class="row" style="gap:10px;align-items:center">
        <a href="#/coach/client/${esc(selfProfile.id)}" style="flex:1;min-width:0;display:flex;align-items:center;gap:12px;text-decoration:none;color:var(--text)">
          <div class="avatar-btn" style="width:40px;height:40px;flex:none;font-size:14px;padding:0;overflow:hidden">
            ${selfProfile.avatar_url ? `<img src="${esc(selfProfile.avatar_url)}" alt="${esc(selfProfile.name)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : esc(getInitials(selfProfile.name))}
          </div>
          <div style="flex:1;min-width:0">
            <div class="row" style="gap:6px;align-items:center">
              <strong style="font-size:15px">Dino Training</strong>
              <span class="badge">Bạn</span>
            </div>
            <div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${selfProfile.phaseName ? `${esc(selfProfile.phaseName)} · ${selfProfile.weeks} tuần` : 'Soạn giáo án & lịch tập cá nhân'}</div>
          </div>
        </a>
        <button type="button" class="btn btn--primary small" id="self" data-tour="coach-self-btn">Vào Dino Training</button>
      </div>
    </div>

    <div class="row coach-tools" style="gap:8px;margin-bottom:10px">
      ${active ? '<button type="button" class="btn btn--ghost small" id="btnBatchAiSummary" data-tour="coach-batch-ai" aria-label="Tóm tắt tất cả khách tuần này">Tóm tắt tuần</button>' : ''}
      <button type="button" class="btn btn--ghost small" id="btnCoachBroadcast" aria-label="Gửi thông báo cho khách">${icon('bell', 15)} Gửi thông báo</button>
    </div>
    <p class="small muted" id="batchSummaryStatus" hidden style="margin:-4px 0 10px"></p>

    <div class="card" data-tour="coach-client-list" style="padding:4px 12px">${rows.length ? `
      <ul class="list" id="group">${rows.map((r) => {
        const cleanReasons = (r.reasons || []).filter((rs) => !rs.includes('%'));
        const cRings = ringsByClient[r.id];
        const cDots = dotsByClient[r.id] || [];
        const cLift = liftByClient[r.id];
        const dotTitle = { ok: 'Đã tập', miss: 'Bỏ buổi', today: 'Hôm nay', extra: 'Ngoài lịch', rest: 'Nghỉ' };
        return `
        <li class="client-card" data-client="${r.id}" style="align-items:flex-start;cursor:pointer;position:relative" onclick="if(!event.target.closest('button,a'))location.hash='#/coach/client/${r.id}'">
          <div class="row" style="gap:12px;align-items:flex-start;width:100%">
            <button type="button" class="avatar-btn peek-trigger" data-peek="${r.id}" aria-label="Xem nhanh ${esc(r.name)}" title="Xem nhanh" style="width:40px;height:40px;flex:none;font-size:14px;padding:0;overflow:hidden;${r.alerts ? 'border-color:var(--danger);box-shadow:0 0 10px var(--danger)' : ''}">
              ${r.avatar_url ? `<img src="${esc(r.avatar_url)}" alt="${esc(r.name)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : esc(getInitials(r.name))}
            </button>
            <div style="flex:1;min-width:0">
              <div class="row row--between" style="flex-wrap:nowrap;gap:8px;align-items:flex-start">
                <div style="min-width:0;flex:1">
                  <div class="row" style="gap:6px;flex-wrap:wrap">
                    <a href="#/coach/client/${r.id}" class="client-card__name" style="color:var(--text);text-decoration:none"><strong>${esc(r.name)}</strong></a>
                    ${r.alerts ? (firstAlertByClient.get(r.id) ? `<a href="#/coach/alert/${esc(firstAlertByClient.get(r.id))}" class="badge badge--hot" style="display:inline-flex;align-items:center;gap:3px;text-decoration:none">${icon('alert', 12)} ${r.alerts}</a>` : `<span class="badge badge--hot" style="display:inline-flex;align-items:center;gap:3px">${icon('alert', 12)} ${r.alerts}</span>`) : ''}
                  </div>
                  <div class="row" style="gap:4px;margin-top:3px;flex-wrap:wrap">
                    <span class="badge">${MODE_VI[r.mode] || 'Online'}</span>
                    ${!activatedIds.has(r.id) ? '<span class="badge badge--warn" data-invite-state="pending">Đã mời · chưa đăng nhập</span>' : ''}
                    ${r.status !== 'active' ? `<span class="badge ${STATUS[r.status]?.[1] || ''}">${STATUS[r.status]?.[0] || esc(r.status)}</span>` : ''}
                  </div>
                </div>
                ${cRings ? `<div class="client-card__rings" title="${esc(cRings.summaryText)}">${ringsSvg(cRings.rings, 42)}</div>` : ''}
              </div>

              <div class="small muted" style="margin:4px 0 5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                ${r.phaseName ? `${esc(r.phaseName)} · tuần ${r.week}/${r.weeks}` : 'Chưa có giai đoạn'} · check-in ${dm(r.lastCheckin)}
              </div>

              <div class="gstats small" style="margin-bottom:5px">
                <span>Tập <b class="num">${pct(r.trainPct)}</b></span>
                <span>Ăn <b class="num">${pct(r.eatPct)}</b></span>
                <span>Cân <b>${r.trend.arrow ? `${r.trend.arrow}${r.trend.diff ? ' ' + fmtNum(Math.abs(r.trend.diff)) : ''}` : '—'}</b></span>
              </div>

              <div class="client-card__meta">
                ${cDots.length ? `<span class="dk-dots client-card__dots" aria-label="7 ngày tuần">${cDots.map((x) => `<i class="dk-dot dk-dot--${x.st}" title="${esc(DAY_VI[(new Date(x.date + 'T00:00:00Z').getUTCDay() + 6) % 7])} ${dm(x.date)}: ${dotTitle[x.st]}"></i>`).join('')}</span>` : ''}
                ${cLift ? `<span class="client-card__e1rm small num">e1RM ${esc(cLift.name)}: <b>${fmtNum(cLift.latestE1rm)} kg</b> <span class="e1rm-arrow e1rm-arrow--${cLift.arrow === '↑' ? 'up' : cLift.arrow === '↓' ? 'down' : 'flat'}">${cLift.arrow}</span></span>` : ''}
              </div>

              ${r.status === 'active' && cleanReasons.length ? `<div class="small" style="color:var(--warn);margin-top:4px">${esc(cleanReasons.join(' · '))}</div>` : ''}

              ${!activatedIds.has(r.id) ? `<div style="margin-top:8px"><button type="button" class="btn btn--ghost small" data-resend-invite="${esc(r.id)}" style="font-size:12px">Gửi lại lời mời</button></div>` : ''}
              ${!r.phaseName ? `<div style="margin-top:8px"><a class="btn btn--ghost small" style="border-style:dashed;width:100%;font-size:12px" href="#/coach/client/${r.id}/plan">Soạn giáo án đầu tiên →</a></div>` : ''}
            </div>
          </div>
          <a href="#/dash/${r.id}" class="card-dash-link" style="opacity:0.01;pointer-events:auto;position:absolute;right:0;bottom:0;width:40px;height:20px;overflow:hidden;font-size:10px" tabindex="-1">Tiến độ</a>
          <button class="btn btn--ghost small" data-edit="${r.id}" style="opacity:0.01;pointer-events:auto;position:absolute;right:40px;bottom:0;width:30px;height:20px;overflow:hidden;font-size:10px" tabindex="-1">Sửa</button>
        </li>`;
      }).join('')}</ul>`
      : '<p class="muted" style="padding:16px 0;text-align:center">Chưa có khách. Bấm nút + ở góc trên để xem hướng dẫn mời khách.</p>'}</div>` + dialogsHtml);

  const renderHomeAction = (act, cid, isPrimary) => {
    if (!act) return '';
    const cls = `btn attn-btn ${isPrimary ? 'btn--primary' : 'btn--ghost'}`;
    if (act.kind === 'alert' && act.alertId) return `<a class="${cls}" href="#/coach/alert/${esc(act.alertId)}">${esc(act.label)}</a>`;
    if (act.kind === 'chat') return `<button type="button" class="${cls}" data-attn-msg="${esc(cid)}" data-tpl="${esc(act.templateKey || '')}">${esc(act.label)}</button>`;
    if (act.kind === 'review' && act.sessionId) return `<a class="${cls}" href="#/coach/review/${esc(act.sessionId)}">${esc(act.label)}</a>`;
    if (act.kind === 'package') return `<a class="${cls}" href="#/coach/client/${esc(cid)}?tab=profile">${esc(act.label)}</a>`;
    if (act.kind === 'checkin') return `<a class="${cls}" href="#/coach/client/${esc(cid)}?tab=checkin">${esc(act.label)}</a>`;
    if (act.kind === 'progress') return `<a class="${cls}" href="#/coach/client/${esc(cid)}?tab=progress">${esc(act.label)}</a>`;
    return '';
  };

  const drawAttentionHome = () => {
    const host = $('#coachAttentionCard');
    if (!host) return;
    const groups = groupAttentionByClient(getAttn());
    if (!groups.length) { host.innerHTML = ''; return; }
    host.innerHTML = `
      <div class="card card--flag attn-panel" style="padding:14px">
        <div class="row row--between" style="margin-bottom:10px">
          <strong style="font-size:15px">Cần chú ý (${groups.length})</strong>
          <span class="small muted">Ưu tiên cao → thấp</span>
        </div>
        <div class="attn-list" id="attnHomeList">
          ${groups.map((g) => {
            const av = g.avatarPath && avatarMap[g.avatarPath] ? avatarMap[g.avatarPath] : null;
            const badgeCls = g.level === 'high' ? 'badge--hot' : g.level === 'medium' ? 'badge--warn' : '';
            return `
              <div class="attn-card" data-attn-client="${esc(g.clientId)}" data-attn-rule="${esc(g.topItem.rule)}">
                <div class="attn-card__top">
                  <div class="avatar-btn attn-card__avatar">
                    ${av ? `<img src="${esc(av)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : esc(getInitials(g.clientName))}
                  </div>
                  <div class="attn-card__body">
                    <div class="attn-card__title">
                      <a href="#/coach/client/${esc(g.clientId)}" class="attn-card__name"><strong>${esc(g.clientName)}</strong></a>
                      <span class="badge ${badgeCls}">${esc(g.topItem.label)}</span>
                    </div>
                  </div>
                </div>
                <ul class="attn-reasons">
                  ${g.reasons.map((r) => `
                    <li class="attn-reason" data-attn-rule="${esc(r.rule)}">
                      <span class="attn-dot attn-dot--${esc(r.level)}" aria-hidden="true"></span>
                      ${r.alertId ? `<a class="attn-reason__txt" href="#/coach/alert/${esc(r.alertId)}" style="color:inherit;text-decoration:underline;text-underline-offset:2px">${esc(r.reason)}</a>` : `<span class="attn-reason__txt">${esc(r.reason)}</span>`}
                    </li>
                  `).join('')}
                </ul>
                <div class="attn-actions">
                  ${renderHomeAction(g.primary, g.clientId, true)}
                  ${renderHomeAction(g.secondary, g.clientId, false)}
                  <button type="button" class="btn btn--ghost attn-more-btn" data-attn-menu="${esc(g.clientId)}" aria-expanded="false" aria-label="Ẩn 7 ngày">…</button>
                </div>
                <div class="attn-snooze-menu" id="attnSnooze_${esc(g.clientId)}" hidden>
                  ${g.reasons.map((r) => `
                    <button type="button" class="btn btn--ghost attn-snooze-opt" data-home-snooze="${esc(g.clientId)}:${esc(r.rule)}">
                      <span>Ẩn 7 ngày: ${esc(r.label)}</span>
                    </button>
                  `).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
    host.querySelectorAll('[data-attn-msg]').forEach((b) => {
      b.onclick = () => {
        const cl = clients.find((x) => x.id === b.dataset.attnMsg);
        openChatSheet({
          clientId: b.dataset.attnMsg,
          clientName: cl?.full_name || 'Khách',
          me: profile.id,
          prefillTemplateKey: b.dataset.tpl || '',
        });
      };
    });
    host.querySelectorAll('[data-attn-menu]').forEach((b) => {
      b.onclick = () => {
        const menu = document.getElementById(`attnSnooze_${b.dataset.attnMenu}`);
        if (!menu) return;
        const willOpen = menu.hidden;
        host.querySelectorAll('.attn-snooze-menu').forEach((m) => { m.hidden = true; });
        host.querySelectorAll('[data-attn-menu]').forEach((x) => x.setAttribute('aria-expanded', 'false'));
        menu.hidden = !willOpen;
        b.setAttribute('aria-expanded', String(willOpen));
      };
    });
    host.querySelectorAll('[data-home-snooze]').forEach((b) => {
      b.onclick = () => {
        const [cid, rule] = b.dataset.homeSnooze.split(':');
        snoozeAttention(cid, rule);
        toast('Đã ẩn mục này 7 ngày.');
        drawAttentionHome();
      };
    });
  };
  drawAttentionHome();
  bindMorningBrief(document, brief.today);
  // DINO-073: Xem nhanh khách (chạm ảnh đại diện trên thẻ khách — điện thoại)
  document.querySelectorAll('[data-peek]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      const row = rows.find((x) => x.id === b.dataset.peek);
      if (!row) return;
      openClientPeek({
        row,
        rings: ringsByClient[row.id],
        lift: liftByClient[row.id],
        avatarUrl: row.avatar_url || null,
        data: buildPeekData({ clientId: row.id, today: vnToday, sessions: attnSess, feedback: attnFb, measurements: attnMeas }),
        onChat: () => openChatSheet({ clientId: row.id, clientName: row.name || 'Khách', me: profile.id }),
      });
    });
  });
  if (desk) bindDeskHome({ profile, clients, rows, getGroups: () => groupAttentionByClient(getAttn()), renderAction: renderHomeAction, avatarMap, sess: attnSess, fb: attnFb, logs: attnLogs, checks: attnChecks, slotsByClient, alerts: attnAlerts, checkins: attnCi, ringsByClient, activatedIds, today: vnToday });

  $('#btnBatchAiSummary')?.addEventListener('click', async (e) => {
    const activeClients = clients.filter((c) => c.status === 'active');
    if (!activeClients.length) return toast('Chưa có khách đang tập.');
    const btn = e.currentTarget;
    const stEl = $('#batchSummaryStatus');
    btn.disabled = true;
    stEl.hidden = false;
    let done = 0;
    try {
      for (let i = 0; i < activeClients.length; i++) {
        const cl = activeClients[i];
        stEl.textContent = `Đang tóm tắt ${i + 1}/${activeClients.length}: ${cl.full_name || 'Khách'}…`;
        try {
          await generateWeeklySummary({ clientId: cl.id, weekStart: lastMon, force: false });
          done += 1;
        } catch (err) {
          if (err?.status === 429 || err?.code === 'quota_exceeded') {
            stEl.textContent = `Đã dừng ở ${done}/${activeClients.length} khách (hết quota AI tóm tắt hôm nay).`;
            toast('Đã hết quota AI tóm tắt hôm nay — đã dừng hàng loạt.', 'error');
            return;
          }
        }
      }
      stEl.textContent = `Đã hoàn tất tóm tắt ${done}/${activeClients.length} khách cho tuần ${lastMon.slice(8, 10)}/${lastMon.slice(5, 7)}.`;
      toast(`Đã tóm tắt xong ${done}/${activeClients.length} khách.`);
    } finally {
      btn.disabled = false;
    }
  });

  $('#btnCoachBroadcast')?.addEventListener('click', async () => {
    const { openCoachBroadcastSheet } = await import('./broadcast.js');
    openCoachBroadcastSheet(profile);
  });

  $('#btnInvite').onclick = () => $('#dlgInvite').showModal();
  document.querySelectorAll('#group li.client-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('button') || (e.target.closest('a') && !e.target.closest('.client-card__name'))) return;
      document.querySelectorAll('#group .avatar-btn, #group .client-card__name').forEach((el) => { el.style.viewTransitionName = ''; });
      const av = card.querySelector('.avatar-btn');
      const nm = card.querySelector('.client-card__name');
      if (av) av.style.viewTransitionName = 'client-avatar';
      if (nm) nm.style.viewTransitionName = 'client-name';
    });
  });
  document.querySelectorAll('[data-resend-invite]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const cl = clients.find((x) => x.id === btn.dataset.resendInvite);
      openResendInviteModal(cl, db);
    };
  });
  $('#out').onclick = () => handleLogoutClick($('#out'));
  $('#self').onclick = () => { setSelfMode(true); go('#/client'); };

  const dlg = $('#dlg'), f = $('#f');
  let editing = null;
  document.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => {
    editing = clients.find((c) => c.id === b.dataset.edit);
    f.full_name.value = editing.full_name || ''; f.phone.value = editing.phone || ''; f.status.value = editing.status;
    dlg.showModal();
  }));
  $('#cancel').onclick = () => dlg.close();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    await busy(e.submitter, async () => {
      const patch = { full_name: f.full_name.value.trim(), phone: f.phone.value.trim() || null, status: f.status.value };
      const { error: err } = await db.from('profiles').update(patch).eq('id', editing.id);
      if (err) return toast(viError(err), 'error');
      dlg.close(); toast('Đã lưu.'); coachHomeView({ profile });
    });
  });
}
