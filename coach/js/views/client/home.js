import { render, $, esc, tabbar, icon, ringSvg, shortName, skeleton } from '../../ui.js';
import { sb } from '../../supabaseClient.js';
import { handleLogoutClick } from '../../auth.js';
import { go } from '../../router.js';
import { loadIntake } from './intake.js';
import { publishedSessions, loadSession, loadAdhocSessions } from '../../lib/planStore.js';
import { todayISO, addDays, mondayOf, pickNext, SESSION_TYPE_VI, DAY_VI, sessionTypeArt } from '../../lib/plan.js';
import { weeklyAvg } from '../../lib/formulas.js';
import { adherenceRange } from '../../lib/nutrition.js';
import { unreadBySession } from '../../lib/logStore.js';
import { checkinWeekFor, reportOpen } from '../../lib/checkin.js';
import { listCheckins, getReview } from '../../lib/checkinStore.js';
import { loadPackages } from '../../lib/packageStore.js';
import { currentPackage, pkgStatus, pkgLine, autoName, lockState, selfMode, setSelfMode } from '../../lib/packages.js';
import { getAiSettings } from '../../lib/aiCoach.js';
import { artSrc, currentTheme } from '../../lib/art.js';
import { isChrome } from '../../lib/skin.js';
import { chromeHeroHtml } from './homeChrome.js';
import { bodyFigureHtml, paintBodyFigures, sessionMuscleLevels } from '../../lib/bodyFigure.js';
import { loadExercises } from '../../lib/exercises.js';
import { loadWeeklyBundle } from '../../lib/dashboardStore.js';
import { isWrappedCardWindow, targetWrappedWeek, isWrappedSeen, computeWeeklySummary } from '../../lib/weekly.js';
import { openWrappedStory } from '../shared/wrapped.js';
import {
  collectTodayDone, pickHomeHero, collectTodo,
  isStandaloneDisplay, isInstallTipDismissed, dismissInstallTip, shouldShowInstallTip,
} from '../../lib/homeLayout.js';
import { computeBadgeCount, updateAppBadge } from '../../lib/appBadge.js';

import {
  shouldShowLegacyBanner, dismissLegacyBanner, startTour,
} from '../../lib/tour.js';
import '../../lib/tourSteps.js';

export const clientTabs = () => tabbar([
  { href: '#/client', label: 'Hôm nay', icon: 'home', also: ['#/client/ai'], tour: 'tab-home' },
  { href: '#/client/plan', label: 'Lịch tập', icon: 'plan', also: ['#/client/session'], tour: 'tab-plan' },
  { href: '#/client/eat', label: 'Ăn', icon: 'eat', tour: 'tab-eat' },
  { href: isChrome() ? '#/client/dash' : '#/client/body', label: 'Tiến độ', icon: 'body', also: ['#/client/dash', '#/client/body', '#/client/achievements'], tour: 'tab-body' },
  // DINO-077: Chrome để Hồ sơ trong ảnh đại diện góc trên, thanh dưới còn 4 mục
  ...(isChrome() ? [] : [{ href: '#/client/profile', label: 'Hồ sơ', icon: 'user', also: ['#/tools'], tour: 'tab-profile' }]),
]);

/** DINO-029d: mở app → kiểm tra huy hiệu mới (VD buổi chạy vừa đồng bộ từ đồng hồ). Tối đa 1 lần / 10 phút,
 *  chờ intro / hướng dẫn lần đầu đóng xong mới hiện chúc mừng. */
function scheduleAchievementCheck(clientId) {
  const homeHash = location.hash;
  let tries = 0;
  const busyUi = () => document.getElementById('introSplash') || document.querySelector('#tourOverlay, #onboardingOverlay, #wrappedOverlay, dialog[open]');
  // Chỉ chúc mừng khi người dùng vẫn đang ở Trang chủ và không mở cửa sổ nào khác
  const canShow = () => location.hash === homeHash && !busyUi();
  const run = () => {
    if (location.hash !== homeHash) return;
    if (busyUi()) { if (tries++ < 10) setTimeout(run, 2000); return; }
    import('../../lib/achievements.js').then((m) => m.refreshAchievements(clientId, { minGapMs: 10 * 60 * 1000, canShow })).catch(() => {});
  };
  setTimeout(run, 2500);
}

export async function clientHomeView({ profile }) {
  const intake = await loadIntake(profile.id);
  if (!intake?.updated_at && profile.role !== 'coach') return go('#/client/intake'); // chưa hoàn thành hồ sơ → vào wizard (coach "Tập của tôi" không bắt buộc)
  clientTabs();
  render(skeleton('cards'));
  if (profile.role !== 'coach') scheduleAchievementCheck(profile.id);
  const db = await sb(), me = profile.id, today = todayISO(), from7 = addDays(today, -6);
  const now = new Date();
  const showWrapped = isWrappedCardWindow(now);
  const must = (r) => { if (r.error) throw r.error; return r.data; };
  const [coach, sessions, unread, meas, slots, checks, target, adhocToday, aiCfg, postureSubs, sentReports] = await Promise.all([
    profile.coach_id ? db.from('profiles').select('full_name, avatar_path').eq('id', profile.coach_id).maybeSingle().then(async (r) => {
      const c = r.data;
      if (c?.avatar_path) {
        try {
          const { getAvatarUrl } = await import('../../lib/avatar.js');
          c.avatar_url = await getAvatarUrl(c.avatar_path);
        } catch {}
      }
      return c;
    }) : null,
    publishedSessions(me, addDays(mondayOf(today), -7), addDays(today, 21)).catch(() => []),
    unreadBySession(me).catch(() => ({})),
    db.from('measurements').select('measured_on, weight_kg').eq('client_id', me).gte('measured_on', addDays(today, -13)).then(must).catch(() => []),
    db.from('meal_slots').select('id').eq('client_id', me).then(must).catch(() => []),
    db.from('meal_checks').select('level, check_date').eq('client_id', me).gte('check_date', from7).lte('check_date', today).then(must).catch(() => []),
    db.from('nutrition_targets').select('kcal').eq('client_id', me).eq('status', 'approved').order('valid_from', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle().then((r) => r.data).catch(() => null),
    loadAdhocSessions(me, today, today).catch(() => []),
    getAiSettings(me).catch(() => ({ enabled: false, daily_limit: 10 })),
    db.from('posture_submissions').select('id, status, coach_confirmed, confirmed_at').eq('client_id', me).order('created_at', { ascending: false }).limit(2).then((r) => (r.error ? [] : (r.data || []))).catch(() => []),
    db.from('monthly_reports').select('id, month_key, sent_at').eq('client_id', me).eq('status', 'sent').order('month_key', { ascending: false }).limit(1).then((r) => (r.error ? [] : (r.data || []))).catch(() => []),
  ]);
  const pk = await loadPackages(me).catch(() => ({ packages: [], usedById: {} }));
  const curPkg = currentPackage(pk.packages, pk.usedById, today), pkgSt = curPkg ? pkgStatus(curPkg, pk.usedById[curPkg.id] || 0, today) : null;
  const lk = lockState(pk.packages, today);
  const self = profile.role === 'coach' && selfMode();
  const [cis, phs] = await Promise.all([listCheckins(me).catch(() => []), db.from('phases').select('id, name, start_date, end_date, status').eq('client_id', me).neq('status', 'draft').then(must).catch(() => [])]);
  const ciWeek = checkinWeekFor(today, new Set(cis.map((c) => c.week_start)));
  const lastReply = cis.find((c) => c.coach_reply && c.replied_at && c.replied_at.slice(0, 10) >= addDays(today, -3));
  const curPhase = phs.filter((p) => p.start_date && p.start_date <= today && addDays(p.end_date, 14) >= today).sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
  const review = curPhase ? await getReview(curPhase.id).catch(() => null) : null;
  const showReport = curPhase && review?.status !== 'agreed' && reportOpen(curPhase, today, !!review);
  const allIds = [...new Set([...sessions.map((s) => s.id), ...adhocToday.map((s) => s.id)])];
  const fbs = allIds.length ? must(await db.from('session_feedback').select('session_id, completed').in('session_id', allIds)) : [];
  const done = new Set(fbs.filter((f) => f.completed).map((f) => f.session_id));
  const nx = pickNext(sessions, done, today);
  const todayDone = collectTodayDone({ sessions, adhocToday, doneIds: done, feedback: fbs, today });
  const hero = pickHomeHero({ sessions, adhocToday, doneIds: done, today, next: nx });
  const detail = hero.session && !hero.isAdhoc ? await loadSession(hero.session.id).catch(() => null) : null;
  const items = hero.isAdhoc
    ? (hero.session?.blocks || []).flatMap((b) => b.items || [])
    : (detail ? detail.session.blocks.flatMap((b) => b.items || []) : []);
  const exNames = items.length ? (await db.from('exercises').select('id, name_vi, name_en, category, tags, primary_muscles').in('id', [...new Set(items.map((i) => i.exercise_id))]).then(must).catch(() => [])) : [];
  const exName = (id) => { const e = exNames.find((x) => x.id === id); return e?.name_en || e?.name_vi || ''; };
  const heroFig = sessionMuscleLevels(items, new Map(exNames.map((e) => [e.id, e])), intake?.sex);
  const sets = items.reduce((n, i) => n + (i.sets || 1), 0);

  // 3 ô số liệu
  const last7 = sessions.filter((s) => s.scheduled_on >= from7 && s.scheduled_on <= today);
  const trainPct = last7.length ? Math.round((last7.filter((s) => done.has(s.id)).length / last7.length) * 100) : null;
  const eatPct = adherenceRange(checks, slots.length, 7);
  const w = meas.filter((m) => m.weight_kg != null).map((m) => ({ date: m.measured_on, weightKg: Number(m.weight_kg) }));
  const wNow = weeklyAvg(w, today), wPrev = weeklyAvg(w, addDays(today, -7));
  const delta = wNow != null && wPrev != null ? Math.round((wNow - wPrev) * 10) / 10 : null;
  const num = (x) => String(x).replace('.', ',');

  const eatenToday = checks.filter((c) => c.check_date === today).length;
  const msgs = Object.values(unread).flat().sort((a, b) => b.created_at.localeCompare(a.created_at));
  const hasTodayUnfinishedSession = Boolean(hero?.session && (hero.kind === 'today' || hero.kind === 'adhoc'));
  updateAppBadge(computeBadgeCount({ role: 'client', hasTodayUnfinishedSession, hasUnreadMessages: msgs.length > 0 }));
  const todos = collectTodo({ ciWeek, lastReply, msgs, showReport, curPhase, review, pkgSt, lockState: lk, curPkg });
  const latestPosture = (postureSubs || [])[0];
  if (latestPosture?.status === 'requested') {
    todos.unshift({
      id: 'posture_req',
      icon: 'camera',
      title: 'Kiểm tra tư thế',
      sub: 'Coach yêu cầu quay/chụp 4 bước (~2 phút)',
      href: '#/client/assessment',
      urgent: true,
      badge: 'Mới',
    });
  } else if (latestPosture?.coach_confirmed && (!latestPosture.confirmed_at || latestPosture.confirmed_at.slice(0, 10) >= addDays(today, -7))) {
    todos.push({
      id: 'posture_confirmed',
      icon: 'check',
      title: 'Kết quả đánh giá của coach',
      sub: 'Xem kết luận & bài sửa tư thế gợi ý',
      href: '#/client/assessment',
    });
  }
  const latestMonthly = (sentReports || [])[0];
  if (latestMonthly?.sent_at && latestMonthly.sent_at.slice(0, 10) >= addDays(today, -7)) {
    todos.push({
      id: 'monthly_report_new',
      icon: 'calendar',
      title: `Báo cáo tháng ${latestMonthly.month_key}`,
      sub: 'Coach vừa gửi tổng kết tháng · chạm để xem & lưu PDF',
      href: '#/client/reports',
      badge: 'Mới',
    });
  }
  const hour = new Date().getHours();
  const hi = hour < 11 ? 'Chào buổi sáng,' : hour < 18 ? 'Chào buổi chiều,' : 'Chào buổi tối,';
  const dm = (iso) => `${DAY_VI[(new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const dateStr = `${DAY_VI[(new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7]} ${today.slice(8, 10)}/${today.slice(5, 7)}`;
  const LABEL = { today: 'Buổi hôm nay', makeup: 'Tập bù', adhoc: 'Buổi tự do hôm nay', upcoming: 'Buổi kế tiếp' };
  const when = !hero.session ? ''
    : hero.kind === 'today' ? 'hôm nay'
    : hero.kind === 'adhoc' ? 'hôm nay'
    : hero.kind === 'makeup' ? `lỡ ${dm(hero.session.scheduled_on)}`
    : dm(hero.session.scheduled_on);

  let wrappedSummary = null;
  if (showWrapped) {
    try {
      const [bundle, exList] = await Promise.all([loadWeeklyBundle(me), loadExercises()]);
      const wStart = targetWrappedWeek(now);
      const sum = computeWeeklySummary({
        weekStart: wStart,
        ...bundle,
        exById: new Map(exList.map((e) => [e.id, e])),
      });
      if (sum?.hasActivity) wrappedSummary = sum;
    } catch (e) { console.warn('wrapped home summary', e); }
  }
  const wrappedSeen = wrappedSummary ? isWrappedSeen(wrappedSummary.weekStart) : false;
  const showWrappedBanner = Boolean(wrappedSummary && !wrappedSeen);
  const showLegacyHelp = shouldShowLegacyBanner({ role: profile.role });
  const showInstallTip = shouldShowInstallTip({ standalone: isStandaloneDisplay(), dismissed: isInstallTipDismissed() });

  const renderHero = () => {
    if (hero.kind === 'empty') {
      const artFile = hero.doneToday ? 'ngay-nghi.webp' : 'chua-co-lich.webp';
      const titleTxt = hero.doneToday
        ? 'Hôm nay đã tập xong'
        : hero.hasAnySessions
          ? 'Chưa có buổi tập hôm nay'
          : 'Coach đang soạn giáo án cho bạn';
      const subTxt = hero.doneToday
        ? 'Nghỉ ngơi tốt nhé hoặc bấm + Buổi tự do nếu muốn tập thêm.'
        : 'Xem cả tuần ở tab <a href="#/client/plan">Lịch tập</a> hoặc bấm + Buổi tự do.';
      return `<div class="card center hero-empty-compact" id="heroCard" data-tour="home-session-empty" data-tour-empty="1">
        <div class="art-frame center" style="margin:0 auto 8px;width:48px;height:48px">
          <img src="/coach/img/art/state/${artFile}" width="48" height="48" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
        </div>
        <p style="margin:0 0 4px"><strong>${titleTxt}</strong></p>
        <p class="muted small" style="margin:0">${subTxt}</p>
      </div>`;
    }

    const s = hero.session;
    const isAdhoc = hero.kind === 'adhoc';
    const isMakeup = hero.kind === 'makeup';
    const isUpcoming = hero.kind === 'upcoming';
    const art = sessionTypeArt(s.session_type, isAdhoc, isMakeup);
    const metaLeft = isAdhoc
      ? (s.mode === 'pt' ? 'Tập với Coach' : 'Ngoài lịch')
      : `Tuần ${s.week_no} · ${when}`;
    const remAdhoc = hero.pendingAdhoc.length
      ? `<p class="small muted" style="text-align:center;margin:8px 0 0"><a href="#/client/session/${hero.pendingAdhoc[0].id}">Còn ${hero.pendingAdhoc.length} buổi tự do chưa tập →</a></p>`
      : '';
    const remMissed = hero.kind === 'today' && hero.otherMissed.length
      ? `<p class="small muted" style="text-align:center;margin:8px 0 0">Lỡ buổi ${dm(hero.otherMissed[0].scheduled_on)}? <a href="#/client/session/${hero.otherMissed[0].id}">Tập bù "${esc(hero.otherMissed[0].title || 'buổi đó')}"</a></p>`
      : '';
    const makeupHint = isMakeup && !hero.hasTodaysScheduled && hero.doneToday
      ? '<p class="small muted" style="text-align:center;margin:8px 0 0">Buổi hôm nay đã xong — đây là buổi lỡ trong tuần.</p>'
      : '';

    const stats = sets > 0 ? `
          <div style="display:flex;flex-direction:column;gap:2px"><span class="num" style="font-size:24px;color:var(--text)">~${Math.round(sets * 2.5 + items.length * 2)}</span><span class="small muted">phút</span></div>
          <div style="display:flex;flex-direction:column;gap:2px"><span class="num" style="font-size:24px;color:var(--text)">${items.length}</span><span class="small muted">bài</span></div>
          <div style="display:flex;flex-direction:column;gap:2px"><span class="num" style="font-size:24px;color:var(--text)">${sets}</span><span class="small muted">hiệp</span></div>
        ` : `<div class="small muted">${items.length ? `${items.length} bài tập` : 'Sẵn sàng ghi buổi tập'}</div>`;
    const head = heroFig ? `<div class="hero-body">
        <div class="hero-body__fig">${bodyFigureHtml({ side: heroFig.side, sex: intake?.sex, levels: heroFig.levels, label: 'Nhóm cơ của buổi tập, càng sáng là càng nhiều hiệp' })}</div>
        <div class="hero-body__txt">
          <div style="font-size:13px;font-weight:600;color:var(--tint)">${LABEL[hero.kind]}</div>
          <div class="hero-body__title">${esc(s.title || (isAdhoc ? 'Buổi tự do' : 'Buổi tập'))}</div>
          <div class="small muted">${esc(isUpcoming || isMakeup || isAdhoc ? metaLeft : `Tuần ${s.week_no}`)}</div>
          ${s.mode === 'pt' ? '<span class="badge badge--ok" style="align-self:flex-start;margin-top:8px">Tập với Coach</span>' : ''}
          <div class="row hero-body__stats">${stats}</div>
        </div>
      </div>` : `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
        <div style="flex:1;min-width:0">
          <div class="row row--between" style="gap:8px">
            <span style="font-size:13px;font-weight:600;color:var(--tint)">${LABEL[hero.kind]}</span>
            <span class="small muted">${esc(metaLeft)}</span>
          </div>
          <div style="font-size:21px;font-weight:700;letter-spacing:-.01em;margin:6px 0 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.title || (isAdhoc ? 'Buổi tự do' : 'Buổi tập'))}</div>
          ${items.length ? `<div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:8px">${esc(items.slice(0, 3).map((i) => exName(i.exercise_id)).filter(Boolean).join(' · '))}${items.length > 3 ? ` · +${items.length - 3} bài` : ''}</div>` : ''}
        </div>
        <div class="art-frame" style="width:52px;height:52px;flex-shrink:0">
          <img src="${art}" width="52" height="52" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
        </div>
      </div>
      <div class="row" style="gap:18px;margin:10px 0 14px">
        ${stats}
        <div style="margin-left:auto;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <span class="badge">${esc(SESSION_TYPE_VI[s.session_type] || '')}</span>
          ${s.mode === 'pt' ? '<span class="badge badge--ok">Tập với Coach</span>' : ''}
        </div>
      </div>`;

    return `<div class="card card--hi" id="heroCard" data-tour="home-session" style="margin-top:12px;padding:18px">
      ${head}
      ${isAdhoc ? `
        <div class="row" style="gap:8px">
          <a class="btn btn--primary px-start-btn" href="#/client/session/${s.id}" style="flex:1;min-height:46px;font-size:15px"><span class="btn-main">${hero.ctaLabel} →</span></a>
          <a class="btn btn--ghost" href="#/client/adhoc/${s.id}/edit" style="min-height:46px">Sửa</a>
        </div>
      ` : `
        <a class="btn btn--primary btn--block px-start-btn" href="#/client/session/${s.id}" style="min-height:48px;font-size:15px"><span class="btn-main">${hero.ctaLabel} →</span></a>
      `}
      ${remAdhoc}${remMissed}${makeupHint}
    </div>`;
  };

  const chrome = isChrome();
  const weekSess = sessions.filter((x) => mondayOf(x.scheduled_on) === mondayOf(today));
  const backBtn = self ? '<button id="back" class="btn btn--ghost small" style="position:absolute;right:0;top:64px;z-index:2">Về Coach</button>' : '';
  const topHtml = chrome ? chromeHeroHtml({
    hero, back: backBtn, dm, dateLabel: dateStr, itemsCount: items.length,
    whenLabel: hero.kind === 'today' || hero.kind === 'adhoc' ? 'Hôm nay' : hero.kind === 'makeup' ? `Tập bù ${dm(hero.session.scheduled_on)}` : hero.session ? dm(hero.session.scheduled_on) : '',
    eaten: eatenToday, slotsCount: slots.length, weightNow: wNow, weekDone: weekSess.filter((x) => done.has(x.id)).length, weekTotal: weekSess.length,
  }) : `
    <div class="row row--between" style="margin-top:2px;margin-bottom:12px;align-items:flex-start">
      <div>
        <div class="small muted" style="font-weight:600">${dateStr}</div>
        <h1 style="margin:2px 0 0">${hi} ${esc(shortName(profile.full_name))}</h1>
        <div class="small muted">Coach: ${esc(coach?.full_name || 'Dino')}</div>
      </div>
      ${self ? '<button id="back" class="btn btn--ghost small">← Về Coach</button>' : ''}
    </div>
`;

  render(`
    ${topHtml}
    ${showLegacyHelp ? `<div class="card tour-legacy-card no-print" id="tourLegacyCard">
      <div class="tour-hint-card__row">
        <div class="tour-hint-card__copy"><strong>Có hướng dẫn sử dụng mới</strong> <span class="small muted">Xem nhanh cách dùng app</span></div>
        <div class="tour-hint-card__btns">
          <button type="button" class="btn btn--ghost small" id="btnLegacyTourLater">Để sau</button>
          <button type="button" class="btn btn--primary small" id="btnLegacyTourNow">Xem ngay</button>
        </div>
      </div>
    </div>` : ''}
    ${chrome ? '' : renderHero()}

    ${showWrappedBanner ? `<div class="card wrapped-card" id="wrappedCard" data-tour="home-wrapped" style="margin-top:12px">
      <div class="row row--between" style="gap:12px;align-items:center">
        <div class="art-frame" style="width:44px;height:44px;flex:none">
          <img src="/coach/img/art/eq/huy-chuong.webp" width="44" height="44" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
        </div>
        <div style="flex:1;min-width:0">
          <div class="row" style="gap:6px;align-items:center">
            <span style="font-size:12px;font-weight:700;color:var(--tint);text-transform:uppercase;letter-spacing:.04em">Tổng kết tuần ${esc(wrappedSummary.weekLabel)}</span>
            <span class="badge badge--hot" style="font-size:10px;padding:1px 6px">Mới</span>
          </div>
          <div style="font-weight:700;font-size:14.5px;margin-top:2px">${wrappedSummary.completedCount}${wrappedSummary.plannedCount ? `/${wrappedSummary.plannedCount}` : ''} buổi${wrappedSummary.totalVolumeKg > 0 ? ` · ${Math.round(wrappedSummary.totalVolumeKg).toLocaleString('vi-VN')} kg` : ''}${wrappedSummary.totalKm > 0 ? ` · ${(Math.round(wrappedSummary.totalKm * 100) / 100).toFixed(2).replace('.', ',')} km` : ''}</div>
        </div>
        <button type="button" class="btn btn--primary small" id="btnOpenWrapped">Mở story</button>
      </div>
    </div>` : ''}

    ${todayDone.count ? `<div class="card today-strip" id="todayDoneStrip" data-tour="home-today">
      <button type="button" class="today-strip__btn" id="todayDoneToggle" aria-expanded="false" aria-controls="todayDoneList">
        <span class="today-strip__ico">${icon('check', 14)}</span>
        <span class="today-strip__txt">Hôm nay: đã xong ${todayDone.count} buổi</span>
        <span class="today-strip__chev" aria-hidden="true">${icon('chevronDown', 16)}</span>
      </button>
      <div class="today-strip__list" id="todayDoneList" hidden>
        ${todayDone.items.map((it) => `
          <div class="today-strip__item">
            <div style="flex:1;min-width:0">
              <div class="today-strip__title">${esc(it.title)}</div>
              <div class="small muted">${esc(SESSION_TYPE_VI[it.session_type] || 'Buổi tập')}${it.adhoc ? ' · Tự do' : ''}${it.durationMin ? ` · ${it.durationMin} phút` : ''}</div>
            </div>
            <a class="today-strip__link" href="#/client/session/${it.id}">Xem lại phiếu tập</a>
          </div>
        `).join('')}
      </div>
    </div>` : ''}

    ${chrome ? '' : `<div data-tour="home-kpis"${trainPct == null && eatPct == null && wNow == null ? ' data-tour-empty="1"' : ''} style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:12px 0">
      <div class="card" style="margin:0;padding:12px;display:flex;flex-direction:column;align-items:center;text-align:center">
        <div class="small muted" style="margin-bottom:6px">Tập 7 ngày</div>
        ${ringSvg(trainPct)}
      </div>
      <div class="card" style="margin:0;padding:12px;display:flex;flex-direction:column;align-items:center;text-align:center">
        <div class="small muted" style="margin-bottom:6px">Ăn 7 ngày</div>
        ${ringSvg(eatPct)}
      </div>
      <div class="card" style="margin:0;padding:12px;display:flex;flex-direction:column;align-items:center;text-align:center;justify-content:center">
        <div class="small muted" style="margin-bottom:4px">Cân TB tuần</div>
        <div class="num" style="font-size:24px;color:var(--text);margin:2px 0">${wNow != null ? num(wNow.toFixed(1)) : '—'} <span style="font-size:12px;font-family:var(--font);font-weight:400;color:var(--muted)">kg</span></div>
        <div style="font-size:12px;font-weight:600;margin-top:2px;color:var(--tint);white-space:nowrap">${delta == null ? '<span class="muted">cân để theo\u00A0dõi</span>' : delta === 0 ? '— giữ nguyên' : `${delta < 0 ? '↓' : '↑'} ${num(Math.abs(delta))} kg`}</div>
      </div>
    </div>

    ${slots.length ? (() => {
      const eatRatio = Math.min(100, Math.round((eatenToday / slots.length) * 100));
      const progLvl = eatRatio >= 80 ? 'high' : eatRatio >= 34 ? 'mid' : 'low';
      return `<a class="card" id="eatTodayCard" href="#/client/eat" data-tour="home-eat" style="display:block">
      <div class="row row--between"><span style="font-size:13px;font-weight:600;color:var(--tint)">Ăn hôm nay</span>
        <span class="small muted">${target ? `Mục tiêu <strong style="color:var(--text)">${target.kcal}\u00A0kcal</strong>` : ''}</span></div>
      <div class="px-seg-bar" style="height:8px;border-radius:4px;margin-top:10px;background:linear-gradient(90deg,var(--a1),var(--a2) ${eatRatio}%,var(--surface-2) ${eatRatio}%)"></div>
      <div class="small muted" style="margin-top:8px">Đã check <strong>${eatenToday}/${slots.length}\u00A0bữa</strong> · ${eatenToday >= slots.length ? 'đủ bữa hôm nay' : 'chạm để check bữa tiếp\u00A0theo'}</div></a>`;
    })() : `<a class="card" id="eatTodayCard" href="#/client/eat" data-tour="home-eat-empty" data-tour-empty="1" style="display:block">
      <div class="row row--between"><span style="font-size:13px;font-weight:600;color:var(--tint)">Ăn hôm nay</span><span class="badge">Chờ thực đơn</span></div>
      <div class="small muted" style="margin-top:6px">Chưa có bữa ăn — Coach sẽ giao thực đơn. Chạm để xem công thức hoặc ghi món ngoài bữa.</div></a>`}`}

    ${todos.length ? `<div class="card menu-card todo-card" id="todoCard" data-tour="home-todo">
      <div class="todo-card__head">Việc cần bạn</div>
      ${todos.map((t) => `
        <a class="menu-row todo-row${t.urgent ? ' todo-row--urgent' : ''}" href="${esc(t.href)}" data-todo-id="${esc(t.id)}">
          <span class="menu-row__ico">${icon(t.icon, 17)}</span>
          <span class="menu-row__main" style="min-width:0">
            <span class="menu-row__title">${esc(t.title)}</span>
            ${t.sub ? `<span class="menu-row__sub">${esc(t.sub)}</span>` : ''}
          </span>
          ${t.badge ? `<span class="badge badge--hot">${esc(t.badge)}</span>` : (t.isNew ? '<span class="dot-new" aria-label="Mới"></span>' : '')}
          <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
        </a>
      `).join('')}
    </div>` : ''}

    <div class="home-quick-grid" id="homeQuickRow">
      ${(aiCfg?.enabled || self) ? `<a class="card home-quick-tile" id="aiCoachCard" data-tour="home-ai" href="#/client/ai">
        <div class="home-quick-tile__top">
          <span class="art-frame home-quick-tile__art">
            <img src="${artSrc('/coach/img/art/state/ai-coach.webp', currentTheme())}" width="32" height="32" alt="AI Coach" loading="lazy" style="width:100%;height:100%;object-fit:contain" onerror="this.onerror=null;this.src='/coach/icons/logo-mark.png'">
          </span>
          <strong class="home-quick-tile__title">AI Coach</strong>
        </div>
        <div class="small muted home-quick-tile__sub">Hỏi giáo án, ăn uống</div>
      </a>` : `<div class="card home-quick-tile is-muted" id="aiCoachEmpty" data-tour="home-ai-empty" data-tour-empty="1">
        <div class="home-quick-tile__top">
          <span class="art-frame home-quick-tile__art">
            <img src="${artSrc('/coach/img/art/state/ai-coach.webp', currentTheme())}" width="32" height="32" alt="AI Coach" loading="lazy" style="width:100%;height:100%;object-fit:contain;opacity:.65" onerror="this.onerror=null;this.src='/coach/icons/logo-mark.png'">
          </span>
          <strong class="home-quick-tile__title">AI Coach</strong>
        </div>
        <div class="small muted home-quick-tile__sub">Chưa kích hoạt</div>
      </div>`}
      <a class="card home-quick-tile" id="toolsHomeCard" data-tour="home-tools" href="#/tools">
        <div class="home-quick-tile__top">
          <span class="art-frame home-quick-tile__art">
            <img src="/coach/img/art/tool/tinh-ta.webp" width="32" height="32" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
          </span>
          <strong class="home-quick-tile__title">Công cụ</strong>
        </div>
        <div class="small muted home-quick-tile__sub">Pace, 1RM, tạ, WOD</div>
      </a>
    </div>

    ${showInstallTip ? `<div class="card row row--between install-tip-bar" id="installTipCard">
      <span class="small muted install-tip-bar__txt">Cài app lên màn hình chính</span>
      <div class="row" style="gap:4px;flex:none">
        <button type="button" class="btn btn--ghost small" id="btnHomeInstallGuide" style="min-height:32px;padding:0 8px">Cách cài</button>
        <button type="button" class="btn btn--ghost small install-tip__close" id="btnDismissInstallTip" aria-label="Đóng mẹo cài app">${icon('close', 15)}</button>
      </div>
    </div>` : ''}

    <div class="fab-space" aria-hidden="true"></div>
    <a class="fab" href="#/client/adhoc/new" id="btnNewAdhoc" data-tour="home-fab" aria-label="Buổi tự do">+ Buổi tự do</a>
  `);
  paintBodyFigures($('#heroCard') || document);
  $('#todayDoneToggle')?.addEventListener('click', () => {
    const strip = $('#todayDoneStrip');
    const list = $('#todayDoneList');
    const btn = $('#todayDoneToggle');
    if (!strip || !list || !btn) return;
    const open = list.hidden;
    list.hidden = !open;
    strip.classList.toggle('is-open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  if (showLegacyHelp) {
    $('#btnLegacyTourLater')?.addEventListener('click', () => {
      dismissLegacyBanner();
      $('#tourLegacyCard')?.remove();
    });
    $('#btnLegacyTourNow')?.addEventListener('click', () => {
      dismissLegacyBanner();
      $('#tourLegacyCard')?.remove();
      startTour('client_app_tour');
    });
  }
  if (showWrappedBanner) {
    $('#btnOpenWrapped')?.addEventListener('click', () => {
      openWrappedStory({ summary: wrappedSummary, fullName: profile.full_name, canShare: true, now });
    });
  }
  $('#btnHomeInstallGuide')?.addEventListener('click', async () => {
    dismissInstallTip();
    $('#installTipCard')?.remove();
    const { openInstallGuideSheet } = await import('../../lib/installGuide.js');
    openInstallGuideSheet({ auto: false });
  });
  $('#btnDismissInstallTip')?.addEventListener('click', () => {
    dismissInstallTip();
    $('#installTipCard')?.remove();
  });
  import('../../lib/privacy.js').then(({ needsLegacyConsent, openLegacyConsentOverlay }) => {
    if (needsLegacyConsent({ profile, intake })) {
      openLegacyConsentOverlay({ profile });
    }
  }).catch(() => {});
  if (self) {
    const btn = $('#back');
    if (btn) btn.onclick = () => { setSelfMode(false); go('#/coach'); };
  } else {
    const btn = $('#out');
    if (btn) btn.onclick = () => handleLogoutClick(btn);
  }
}
