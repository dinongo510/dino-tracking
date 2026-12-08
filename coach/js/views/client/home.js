import { render, $, esc, tabbar, icon, ringSvg, shortName, skeleton } from '../../ui.js';
import { sb } from '../../supabaseClient.js';
import { signOut } from '../../auth.js';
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
import { pixelLabel } from '../../lib/skin.js';
import { loadExercises } from '../../lib/exercises.js';
import { loadWeeklyBundle } from '../../lib/dashboardStore.js';
import { isWrappedCardWindow, targetWrappedWeek, isWrappedSeen, computeWeeklySummary } from '../../lib/weekly.js';
import { openWrappedStory } from '../shared/wrapped.js';

import {
  shouldShowLegacyBanner, dismissLegacyBanner, startTour,
} from '../../lib/tour.js';
import '../../lib/tourSteps.js';

export const clientTabs = () => tabbar([
  { href: '#/client', label: 'Hôm nay', icon: 'home', also: ['#/client/ai'], tour: 'tab-home' },
  { href: '#/client/plan', label: 'Lịch tập', icon: 'plan', also: ['#/client/session'], tour: 'tab-plan' },
  { href: '#/client/eat', label: 'Ăn', icon: 'eat', tour: 'tab-eat' },
  { href: '#/client/body', label: 'Tiến độ', icon: 'body', also: ['#/client/dash', '#/client/achievements'], tour: 'tab-body' },
  { href: '#/client/profile', label: 'Hồ sơ', icon: 'user', also: ['#/tools'], tour: 'tab-profile' },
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
  const [coach, sessions, unread, meas, slots, checks, target, adhocToday, aiCfg] = await Promise.all([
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
  const detail = nx.main ? await loadSession(nx.main.id).catch(() => null) : null;
  const items = detail ? detail.session.blocks.flatMap((b) => b.items) : [];
  const exNames = items.length ? (await db.from('exercises').select('id, name_vi, name_en').in('id', [...new Set(items.map((i) => i.exercise_id))]).then(must).catch(() => [])) : [];
  const exName = (id) => { const e = exNames.find((x) => x.id === id); return e?.name_en || e?.name_vi || ''; };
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
  const hour = new Date().getHours();
  const hi = hour < 11 ? 'Chào buổi sáng,' : hour < 18 ? 'Chào buổi chiều,' : 'Chào buổi tối,';
  const dm = (iso) => `${DAY_VI[(new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7]} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const dateStr = `${DAY_VI[(new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7]} ${today.slice(8, 10)}/${today.slice(5, 7)}`;
  const LABEL = { today: 'Buổi hôm nay', makeup: 'Tập bù', upcoming: 'Buổi kế tiếp' };
  const when = !nx.main ? '' : nx.kind === 'today' ? 'hôm nay' : nx.kind === 'makeup' ? `lỡ ${dm(nx.main.scheduled_on)}` : dm(nx.main.scheduled_on);
  const otherMissed = nx.missed.filter((s) => s.id !== nx.main?.id);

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

  const showLegacyHelp = shouldShowLegacyBanner({ role: profile.role });

  render(`
    <div class="row row--between" style="margin-top:2px;margin-bottom:14px;align-items:flex-start">
      <div>
        <div class="small muted" style="font-weight:600">${dateStr}</div>
        <h1 style="margin:2px 0 0">${hi} ${esc(shortName(profile.full_name))}</h1>
        <div class="small muted">Coach: ${esc(coach?.full_name || 'Dino')}</div>
      </div>
      ${self ? '<button id="back" class="btn btn--ghost small">← Về Coach</button>' : ''}
    </div>
    ${showLegacyHelp ? `<div class="card tour-legacy-card no-print" id="tourLegacyCard">
      <div class="tour-hint-card__row">
        <div class="tour-hint-card__copy"><strong>Có hướng dẫn sử dụng mới</strong> <span class="small muted">Xem nhanh cách dùng app</span></div>
        <div class="tour-hint-card__btns">
          <button type="button" class="btn btn--ghost small" id="btnLegacyTourLater">Để sau</button>
          <button type="button" class="btn btn--primary small" id="btnLegacyTourNow">Xem ngay</button>
        </div>
      </div>
    </div>` : ''}
    ${wrappedSummary ? `<div class="card wrapped-card" id="wrappedCard" data-tour="home-wrapped" style="margin-bottom:12px">
      <div class="row row--between" style="gap:12px;align-items:center">
        <div class="art-frame" style="width:48px;height:48px;flex:none">
          <img src="/coach/img/art/eq/huy-chuong.webp" width="48" height="48" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
        </div>
        <div style="flex:1;min-width:0">
          <div class="row" style="gap:6px;align-items:center">
            <span style="font-size:12px;font-weight:700;color:var(--tint);text-transform:uppercase;letter-spacing:.04em">Tổng kết tuần ${esc(wrappedSummary.weekLabel)}</span>
            ${wrappedSeen ? '' : '<span class="badge badge--hot" style="font-size:10px;padding:1px 6px">Mới</span>'}
          </div>
          <div style="font-weight:700;font-size:15px;margin-top:2px">${wrappedSummary.completedCount}${wrappedSummary.plannedCount ? `/${wrappedSummary.plannedCount}` : ''} buổi${wrappedSummary.totalVolumeKg > 0 ? ` · ${Math.round(wrappedSummary.totalVolumeKg).toLocaleString('vi-VN')} kg` : ''}${wrappedSummary.totalKm > 0 ? ` · ${(Math.round(wrappedSummary.totalKm * 100) / 100).toFixed(2).replace('.', ',')} km` : ''}</div>
        </div>
        <button type="button" class="btn btn--primary small" id="btnOpenWrapped">${wrappedSeen ? 'Xem lại' : 'Mở story'}</button>
      </div>
    </div>` : ''}
    ${lk.graceLeft ? `<div class="card card--flag small" style="margin-top:12px">Gói tập đã hết hạn — app sẽ tạm khóa sau <strong>${lk.graceLeft} ngày</strong>. Liên hệ Coach để gia hạn.</div>` : ''}

    ${adhocToday.length ? adhocToday.map((s) => `
      <div class="card" style="margin-top:14px;padding:16px;border:1px solid var(--line)">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
          <div style="flex:1;min-width:0">
            <div class="row row--between" style="margin-bottom:2px">
              <span style="font-size:13px;font-weight:600;color:var(--tint)">Buổi tự do hôm nay</span>
              ${done.has(s.id) ? `<span class="badge badge--ok" style="display:inline-flex;align-items:center;gap:3px">${icon('check', 12)} Đã tập xong</span>` : s.mode === 'pt' ? '<span class="badge badge--ok">Tập với Coach</span>' : '<span class="badge">Ngoài lịch</span>'}
            </div>
            <div style="font-size:20px;font-weight:700;letter-spacing:-.01em;margin:6px 0 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.title || 'Buổi tự do')}</div>
            <div class="small muted">${esc(SESSION_TYPE_VI[s.session_type] || '')} · ${(s.blocks || []).reduce((n, b) => n + (b.items?.length || 0), 0)} bài</div>
          </div>
          <div class="art-frame" style="width:48px;height:48px;flex-shrink:0">
            <img src="${sessionTypeArt(s.session_type, true, false)}" width="48" height="48" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
          </div>
        </div>
        <div class="row" style="gap:8px;margin-top:12px">
          <a class="btn ${done.has(s.id) ? 'btn--ghost' : 'btn--primary'} small" href="#/client/session/${s.id}">${done.has(s.id) ? 'Xem lại phiếu tập' : 'Vào tập ngay →'}</a>
          ${!done.has(s.id) ? `<a class="btn btn--ghost small" href="#/client/adhoc/${s.id}/edit">Sửa</a>` : ''}
        </div>
      </div>
    `).join('') : ''}

    ${nx.main ? `<div class="card card--hi" data-tour="home-session" style="margin-top:14px;padding:18px">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
        <div style="flex:1;min-width:0">
          <div class="row row--between">
            <span style="font-size:13px;font-weight:600;color:var(--tint)">${LABEL[nx.kind]}</span>
            <span class="small muted">Tuần ${nx.main.week_no} · ${when}</span>
          </div>
          <div style="font-size:22px;font-weight:700;letter-spacing:-.01em;margin:6px 0 2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(nx.main.title || 'Buổi tập')}</div>
          ${items.length ? `<div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:8px">${esc(items.slice(0, 3).map((i) => exName(i.exercise_id)).filter(Boolean).join(' · '))}${items.length > 3 ? ` · +${items.length - 3} bài` : ''}</div>` : ''}
        </div>
        <div class="art-frame" style="width:52px;height:52px;flex-shrink:0">
          <img src="${sessionTypeArt(nx.main.session_type, false, nx.kind === 'makeup')}" width="52" height="52" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
        </div>
      </div>
      <div class="row" style="gap:18px;margin:12px 0 14px">
        <div style="display:flex;flex-direction:column;gap:2px"><span class="num" style="font-size:24px;color:var(--text)">~${Math.round(sets * 2.5 + items.length * 2)}</span><span class="small muted">phút</span></div>
        <div style="display:flex;flex-direction:column;gap:2px"><span class="num" style="font-size:24px;color:var(--text)">${items.length}</span><span class="small muted">bài</span></div>
        <div style="display:flex;flex-direction:column;gap:2px"><span class="num" style="font-size:24px;color:var(--text)">${sets}</span><span class="small muted">hiệp</span></div>
        <div style="margin-left:auto;display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <span class="badge">${esc(SESSION_TYPE_VI[nx.main.session_type] || '')}</span>
          ${nx.main.mode === 'pt' ? '<span class="badge badge--ok">Tập với Coach</span>' : ''}
        </div>
      </div>
      <a class="btn btn--primary btn--block px-start-btn" href="#/client/session/${nx.main.id}" style="min-height:48px;font-size:15px"><span class="btn-main">${nx.kind === 'upcoming' ? 'Xem trước buổi tập' : 'Bắt đầu tập'} →</span>${nx.kind !== 'upcoming' ? `<span class="px-only px-label px-btn-sub">${pixelLabel('pressStart')}</span>` : ''}</a>
      ${nx.kind === 'today' && otherMissed.length ? `<p class="small muted" style="text-align:center;margin:8px 0 0">Lỡ buổi ${dm(otherMissed[0].scheduled_on)}? <a href="#/client/session/${otherMissed[0].id}">Tập bù "${esc(otherMissed[0].title || 'buổi đó')}"</a></p>` : ''}
      ${nx.kind === 'makeup' && nx.todays.length === 0 && nx.doneToday ? '<p class="small muted" style="text-align:center;margin:8px 0 0">Buổi hôm nay đã xong — đây là buổi lỡ trong tuần.</p>' : ''}
    </div>` : `<div class="card center" data-tour="home-session-empty" data-tour-empty="1" style="margin-top:14px;padding:24px 16px;text-align:center">
      <div class="art-frame center" style="margin:0 auto 10px;width:72px;height:72px">
        <img src="/coach/img/art/state/${nx.doneToday ? 'ngay-nghi.webp' : 'chua-co-lich.webp'}" width="72" height="72" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
      </div>
      <p style="margin:0 0 4px"><strong>${nx.doneToday ? 'Hôm nay đã tập xong' : sessions.length ? 'Chưa có buổi tập hôm nay' : 'Coach đang soạn giáo án cho bạn — sẽ hiện ở đây'}</strong></p>
      <p class="muted small" style="margin:0">${nx.doneToday ? 'Nghỉ ngơi tốt nhé hoặc bấm nút nổi góc dưới để tập thêm buổi tự do.' : 'Xem cả tuần ở tab <a href="#/client/plan">Lịch tập</a>, hoặc bấm nút nổi góc dưới để tự tạo buổi tập.'}</p>
    </div>`}

    <div data-tour="home-kpis"${trainPct == null && eatPct == null && wNow == null ? ' data-tour-empty="1"' : ''} style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:14px 0">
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
      return `<a class="card" href="#/client/eat" data-tour="home-eat" style="display:block">
      <div class="row row--between"><span style="font-size:13px;font-weight:600;color:var(--tint)">Ăn hôm nay</span>
        <span class="small muted">${target ? `Mục tiêu <strong style="color:var(--text)">${target.kcal}\u00A0kcal</strong>` : ''}</span></div>
      <div class="px-seg-bar" style="height:8px;border-radius:4px;margin-top:10px;background:linear-gradient(90deg,var(--a1),var(--a2) ${eatRatio}%,var(--surface-2) ${eatRatio}%)"><span class="px-only px-seg-bar__fill" data-prog-lvl="${progLvl}" style="width:${eatRatio}%"></span></div>
      <div class="small muted" style="margin-top:8px">Đã check <strong>${eatenToday}/${slots.length}\u00A0bữa</strong> · ${eatenToday >= slots.length ? 'đủ bữa hôm nay' : 'chạm để check bữa tiếp\u00A0theo'}</div></a>`;
    })() : `<a class="card" href="#/client/eat" data-tour="home-eat-empty" data-tour-empty="1" style="display:block">
      <div class="row row--between"><span style="font-size:13px;font-weight:600;color:var(--tint)">Ăn hôm nay</span><span class="badge">Chờ thực đơn</span></div>
      <div class="small muted" style="margin-top:6px">Chưa có bữa ăn — Coach sẽ giao thực đơn. Chạm để xem công thức hoặc ghi món ngoài bữa.</div></a>`}

    ${curPkg && !pkgSt.ended ? `<div class="card row row--between" id="pkgcard" style="gap:10px"><span><span class="small muted" style="display:block">Gói: ${esc(curPkg.name || autoName(curPkg))}</span>
      <strong>${esc(pkgLine(curPkg, pkgSt))}</strong></span>${pkgSt.warn.length ? `<span class="badge badge--warn">${esc(pkgSt.warn[0])}</span>` : ''}</div>` : ''}
    ${ciWeek ? `<a class="card row" href="#/client/checkin?w=${ciWeek}" data-tour="home-checkin" style="gap:14px;align-items:center">
      <div style="width:40px;height:40px;border-radius:12px;background:var(--surface-2);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;color:var(--tint);flex:none">${icon('plan', 20)}</div>
      <div style="flex:1;min-width:0">
        <div class="row row--between"><span style="font-size:13px;font-weight:600;color:var(--tint)">Check-in tuần</span><span class="small muted">~1\u00A0phút</span></div>
        <div style="font-weight:700;font-size:15px;margin-top:2px">Tuần\u00A0${ciWeek.slice(8, 10)}/${ciWeek.slice(5, 7)} của bạn thế nào?</div>
        <div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Cân TB, giấc ngủ, stress, năng lượng — Coach dùng để chỉnh kế hoạch.</div>
      </div>
      <span style="color:var(--muted)">→</span></a>` : ''}
    ${lastReply ? `<a class="card row" href="#/client/checkin?w=${lastReply.week_start}" style="gap:14px;align-items:center">
      <div style="width:40px;height:40px;border-radius:12px;background:var(--surface-2);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;color:var(--tint);flex:none;position:relative">${icon('inbox', 20)}<span class="dot-new" style="position:absolute;top:6px;right:6px"></span></div>
      <div style="flex:1;min-width:0"><span class="small muted" style="display:block">Coach đã trả lời check-in</span><span style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600">${esc(lastReply.coach_reply)}</span></div>
      <span style="color:var(--muted)">→</span></a>` : ''}
    ${showReport ? `<a class="card" href="#/phase/${curPhase.id}" style="display:block"><span style="font-size:13px;font-weight:600;color:var(--tint)">Báo cáo giai đoạn</span>
      <div style="font-weight:700;margin-top:4px">${esc(curPhase.name)} sắp kết thúc — xem kết quả &amp; góp ý</div>
      <div class="small muted">${review?.coach_agreed_at ? 'Coach đã viết tóm tắt, chờ bạn đồng ý.' : 'Nhớ cập nhật cân, số đo và ảnh cuối giai đoạn.'}</div></a>` : ''}
    ${msgs.length ? `<a class="card row" href="#/client/session/${msgs[0].context_id}" data-tour="home-coach-msg" style="gap:12px;align-items:center">
      ${coach?.avatar_url
        ? `<img src="${esc(coach.avatar_url)}" alt="Coach" style="width:36px;height:36px;border-radius:50%;object-fit:cover;flex:none">`
        : `<span style="width:36px;height:36px;border-radius:50%;background:var(--surface-2);color:var(--text);display:flex;align-items:center;justify-content:center;font-weight:700;flex:none">${esc(((coach?.full_name || 'Dino').trim().split(/\s+/).pop() || 'D')[0].toUpperCase())}</span>`}
      <span style="flex:1;min-width:0"><span class="small muted" style="display:block">Coach nhắn</span><span style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(msgs[0].body)}</span></span>
      <span class="badge badge--hot">${msgs.length}</span></a>` : ''}

    ${(aiCfg?.enabled || self) ? `<a class="card row" id="aiCoachCard" data-tour="home-ai" href="#/client/ai" style="gap:14px;align-items:center;margin-top:10px;text-decoration:none">
      <div class="art-frame" style="width:44px;height:44px;flex:none">
        <img src="${artSrc('/coach/img/art/state/ai-coach.webp', currentTheme())}" width="44" height="44" alt="AI Coach" loading="lazy" style="width:100%;height:100%;object-fit:contain" onerror="this.onerror=null;this.src='/coach/icons/logo-mark.png'">
      </div>
      <div style="flex:1;min-width:0">
        <strong style="font-size:15px;color:var(--text)">AI Coach</strong>
        <div class="small muted">Hỏi nhanh về giáo án, buổi tập, ăn uống</div>
      </div>
      <span style="color:var(--muted)">→</span>
    </a>` : `<div class="card row" id="aiCoachEmpty" data-tour="home-ai-empty" data-tour-empty="1" style="gap:14px;align-items:center;margin-top:10px">
      <div class="art-frame" style="width:44px;height:44px;flex:none">
        <img src="${artSrc('/coach/img/art/state/ai-coach.webp', currentTheme())}" width="44" height="44" alt="AI Coach" loading="lazy" style="width:100%;height:100%;object-fit:contain;opacity:.65" onerror="this.onerror=null;this.src='/coach/icons/logo-mark.png'">
      </div>
      <div style="flex:1;min-width:0">
        <strong style="font-size:15px;color:var(--text)">AI Coach</strong>
        <div class="small muted">Chưa kích hoạt — Coach sẽ mở trợ lý AI cho bạn khi bắt đầu</div>
      </div>
    </div>`}

    <a class="card row" href="#/tools" style="gap:14px;align-items:center;margin-top:10px;text-decoration:none">
      <div class="art-frame" style="width:40px;height:40px;flex:none">
        <img src="/coach/img/art/tool/tinh-ta.webp" width="40" height="40" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
      </div>
      <div style="flex:1;min-width:0">
        <strong style="font-size:15px;color:var(--text)">Công cụ hỗ trợ</strong>
        <div class="small muted">Pace ⇄ km/h, 1RM, đĩa tạ, quay\u00A0WOD</div>
      </div>
      <span style="color:var(--muted)">→</span>
    </a>

    <div class="card row row--between" style="gap:10px;align-items:center">
      <p class="small muted" style="margin:0;flex:1">Mẹo: thêm DINOMET vào màn hình chính để mở nhanh như ứng dụng và nhận thông báo trên iPhone.</p>
      <button type="button" class="btn btn--ghost small" id="btnHomeInstallGuide" style="flex:none">Cách cài</button>
    </div>

    <div class="fab-space" aria-hidden="true"></div>
    <a class="fab" href="#/client/adhoc/new" id="btnNewAdhoc" data-tour="home-fab" aria-label="Buổi tự do">+ Buổi tự do</a>
  `);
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
  if (wrappedSummary) {
    $('#btnOpenWrapped')?.addEventListener('click', () => {
      openWrappedStory({ summary: wrappedSummary, fullName: profile.full_name, canShare: true, now });
    });
  }
  $('#btnHomeInstallGuide')?.addEventListener('click', async () => {
    const { openInstallGuideSheet } = await import('../../lib/installGuide.js');
    openInstallGuideSheet({ auto: false });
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
    if (btn) btn.onclick = async () => { await signOut(); go('#/login'); };
  }
}
