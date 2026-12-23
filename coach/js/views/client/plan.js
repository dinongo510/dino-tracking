// DINO-009 / DINO-017 — Khách: lịch tập theo tuần (giai đoạn đã phát hành + buổi ngoài lịch)
import { render, $, esc, icon, skeleton } from '../../ui.js';
import { clientTabs } from './home.js';
import { DAY_VI, SESSION_TYPE_VI, addDays, todayISO, sessionTypeArt } from '../../lib/plan.js';
import { clientWeekFocusLine } from '../../lib/progMap.js';
import { reportOpen } from '../../lib/checkin.js';
import { loadPlan, loadAdhocSessions } from '../../lib/planStore.js';
import { feedbackFor, unreadBySession } from '../../lib/logStore.js';
import { openCalendarSheet } from './calendarSheet.js';
import { isChrome } from '../../lib/skin.js';

const dm = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');

/** Tuần đang diễn ra (hoặc gần nhất) trong các giai đoạn đã phát hành */
export function currentWeek(phases, today) {
  const ok = phases.filter((p) => p.start_date).sort((a, b) => a.start_date.localeCompare(b.start_date));
  if (!ok.length) return null;
  let ph = ok.find((p) => today >= p.start_date && today <= p.end_date)
    || ok.find((p) => p.start_date > today) || ok[ok.length - 1];
  const diff = Math.floor((Date.parse(today) - Date.parse(ph.start_date)) / 864e5);
  const week = Math.min(Math.max(Math.floor(diff / 7) + 1, 1), ph.weeks);
  return { phase: ph, week };
}

export async function clientPlanView({ profile }) {
  clientTabs();
  render(skeleton('cards'));
  const [programs, fbs, unread, adhocAll] = await Promise.all([
    loadPlan(profile.id, { publishedOnly: true }),
    feedbackFor(profile.id).catch(() => []),
    unreadBySession(profile.id).catch(() => ({})),
    loadAdhocSessions(profile.id).catch(() => []),
  ]);
  const done = new Set(fbs.filter((f) => f.completed).map((f) => f.session_id));
  const phases = programs.flatMap((p) => p.phases);
  const today = todayISO();
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const auto = currentWeek(phases, today);

  if (!auto) {
    render(`
      <div class="row row--between" style="margin-bottom:8px;gap:8px;flex-wrap:wrap">
        <h1 style="margin:0">Lịch tập</h1>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn--ghost small" id="btnOpenCalendar" data-tour="plan-calendar-btn">Thêm vào lịch ĐT</button>
          <a class="btn btn--primary small" href="#/client/adhoc/new" data-tour="plan-adhoc-btn">+ Buổi tự do</a>
        </div>
      </div>
      ${adhocAll.length ? `
        <h2 style="font-size:16px;margin:12px 0 6px">Buổi tự do (${adhocAll.length})</h2>
        <ul class="list">${adhocAll.map((s) => `
          <li${s.scheduled_on === today ? ' style="border-left:3px solid var(--a1);padding-left:10px"' : ''}>
            <a href="#/client/session/${s.id}" style="flex:1;display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--text);text-decoration:none">
              <div style="flex:1;min-width:0">
                <strong>${dm(s.scheduled_on)}${s.scheduled_on === today ? ' · Hôm nay' : ''}</strong>
                <span class="badge">Ngoài lịch</span>
                ${done.has(s.id) ? ` <span class="badge badge--ok" style="display:inline-flex;align-items:center;gap:3px">${icon('check', 12)} Đã tập</span>` : ''}
                <div>${esc(s.title || 'Buổi tự do')}</div>
                <div class="small muted">${s.mode === 'pt' ? '<b style="color:var(--tint)">Tập với Coach</b> · ' : ''}${SESSION_TYPE_VI[s.session_type] ? `${esc(SESSION_TYPE_VI[s.session_type])} · ` : ''}${(s.blocks || []).reduce((n, b) => n + (b.items?.length || 0), 0)} bài</div>
              </div>
              <div class="art-frame" style="width:40px;height:40px;flex-shrink:0">
                <img src="${sessionTypeArt(s.session_type, true, false)}" width="40" height="40" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
              </div>
            </a>
            ${!done.has(s.id) ? `<a class="btn btn--ghost small" href="#/client/adhoc/${s.id}/edit" style="align-self:center">Sửa</a>` : ''}
          </li>
        `).join('')}</ul>
      ` : ''}
      <div class="card center" data-tour="plan-sessions-empty" data-tour-empty="1" style="margin-top:14px;padding:24px 16px;text-align:center">
        <div class="art-frame center" style="margin:0 auto 10px;width:72px;height:72px">
          <img src="/coach/img/art/state/chua-co-lich.webp" width="72" height="72" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
        </div>
        <p style="margin:0 0 4px"><strong>Coach đang soạn giáo án cho bạn — sẽ hiện ở đây.</strong></p>
        <p class="muted small" style="margin:0">Khi được phát hành, lịch theo tuần sẽ hiện ở đây. Trong lúc chờ, bạn có thể tự tạo buổi tập ngoài lịch bằng nút "+ Buổi tự do".</p>
      </div>
    `);
    $('#btnOpenCalendar')?.addEventListener('click', () => openCalendarSheet({ clientId: profile.id, sessions: adhocAll }));
    import('../../lib/tour.js').then(async ({ maybeRenderScreenHint }) => {
      await import('../../lib/tourSteps.js');
      maybeRenderScreenHint(document.querySelector('main'), { screen: 'plan', tourId: 'client_plan', hasContent: false });
    }).catch(() => {});
    return;
  }

  const phase = phases.find((p) => p.id === qs.get('phase')) || auto.phase;
  const week = Math.min(Math.max(+(qs.get('w') || (phase.id === auto.phase.id ? auto.week : 1)), 1), phase.weeks);
  const idx = phases.indexOf(phase);
  const prevLink = week > 1 ? `?phase=${phase.id}&w=${week - 1}` : idx > 0 ? `?phase=${phases[idx - 1].id}&w=${phases[idx - 1].weeks}` : null;
  const nextLink = week < phase.weeks ? `?phase=${phase.id}&w=${week + 1}` : idx < phases.length - 1 ? `?phase=${phases[idx + 1].id}&w=1` : null;
  const ss = phase.sessions.filter((s) => s.week_no === week).sort((a, b) => a.day_no - b.day_no);
  const start = addDays(phase.start_date, (week - 1) * 7);
  const end = addDays(start, 6);
  const adhocThisWeek = adhocAll.filter((s) => s.scheduled_on >= start && s.scheduled_on <= end).sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on));
  // DINO-078: dải 7 ngày — nhìn một cái biết hôm nào tập, hôm nào xong
  const strip = !isChrome() ? '' : `<div class="cx-week">${DAY_VI.map((d, i) => {
    const iso = addDays(start, i); const list = [...ss, ...adhocThisWeek].filter((x) => x.scheduled_on === iso);
    const ok = list.length > 0 && list.every((x) => done.has(x.id)); const next = list.find((x) => !done.has(x.id)) || list[0];
    const say = `${d} ${dm(iso)}: ${ok ? 'đã tập' : list.length ? 'có buổi' : 'nghỉ'}`;
    const coin = `<span class="cx-day${ok ? ' is-done' : list.length ? ' has' : ''}">${ok ? icon('check', 18) : +iso.slice(8, 10)}</span>`;
    return next ? `<a href="#/client/session/${next.id}" aria-label="${say}"${iso === today ? ' data-today' : ''}><small>${d}</small>${coin}</a>` : `<div role="img" aria-label="${say}"${iso === today ? ' data-today' : ''}><small>${d}</small>${coin}</div>`;
  }).join('')}</div>`;
  const weekFocus = clientWeekFocusLine(phase, week, ss);

  render(`
    <div class="row row--between" style="margin-bottom:8px;gap:8px;flex-wrap:wrap">
      <h1 style="margin:0">Lịch tập</h1>
      <div class="row" style="gap:6px">
        <button type="button" class="btn btn--ghost small" id="btnOpenCalendar" data-tour="plan-calendar-btn">Thêm vào lịch ĐT</button>
        <a class="btn btn--primary small" href="#/client/adhoc/new" data-tour="plan-adhoc-btn">+ Buổi tự do</a>
      </div>
    </div>
    <div class="card" data-tour="plan-phase"><strong>${esc(phase.name)}</strong>
      <div class="small muted">Giai đoạn ${idx + 1}/${phases.length} · ${phase.weeks} tuần · ${dm(phase.start_date)} → ${dm(phase.end_date)}</div>
      ${weekFocus ? `<div class="small" id="clientWeekFocus" style="margin-top:6px;color:var(--tint)">${esc(weekFocus)}</div>` : ''}
      ${phase.handover_note ? `<p class="small" style="margin-top:8px">${esc(phase.handover_note).replace(/\n/g, '<br>')}</p>` : ''}
      ${reportOpen(phase, today, false) ? `<a class="btn btn--primary btn--block" href="#/phase/${phase.id}" style="margin-top:10px">Báo cáo giai đoạn →</a>` : ''}</div>
    <div class="row row--between" data-tour="plan-week-nav" style="margin:8px 0">
      ${prevLink ? `<a class="btn btn--ghost small" href="#/client/plan${prevLink}">← Tuần trước</a>` : '<span></span>'}
      <strong>Tuần ${week} · ${dm(start)}–${dm(end)}</strong>
      ${nextLink ? `<a class="btn btn--ghost small" href="#/client/plan${nextLink}">Tuần sau →</a>` : '<span></span>'}
    </div>
    ${strip}
    <ul class="list" data-tour="plan-sessions">${ss.map((s) => `<li${s.scheduled_on === today ? ' style="border-left:3px solid var(--a1);padding-left:10px"' : ''}>
      <a href="#/client/session/${s.id}" style="flex:1;display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--text);text-decoration:none">
        <div style="flex:1;min-width:0">
          <strong>${DAY_VI[s.day_no - 1]} ${dm(s.scheduled_on)}${s.scheduled_on === today ? ' · Hôm nay' : ''}</strong>${done.has(s.id) ? ` <span class="badge badge--ok" style="display:inline-flex;align-items:center;gap:3px">${icon('check', 12)} Đã tập</span>` : ''}${unread[s.id] ? ` <span class="badge badge--hot">${unread[s.id].length} tin mới</span>` : ''}
          <div>${esc(s.title || 'Buổi tập')}</div>
          <div class="small muted">${s.mode === 'pt' ? '<b style="color:var(--tint)">Tập với Coach</b> · ' : ''}${SESSION_TYPE_VI[s.session_type] ? `${esc(SESSION_TYPE_VI[s.session_type])} · ` : ''}${s.blocks.reduce((n, b) => n + b.items.length, 0)} bài</div>
        </div>
        <div class="art-frame" style="width:40px;height:40px;flex-shrink:0">
          <img src="${sessionTypeArt(s.session_type, false, false)}" width="40" height="40" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
        </div>
      </a></li>`).join('')
      || `<li class="small muted" style="display:flex;align-items:center;gap:10px;padding:12px 10px"><div class="art-frame" style="width:40px;height:40px;flex-shrink:0"><img src="/coach/img/art/state/ngay-nghi.webp" width="40" height="40" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain"></div><span>Tuần này không có buổi tập theo lịch — nghỉ ngơi hồi phục.</span></li>`}</ul>

    ${adhocThisWeek.length ? `
      <h2 style="font-size:16px;margin:16px 0 6px">Buổi tự do tuần này (${adhocThisWeek.length})</h2>
      <ul class="list">
        ${adhocThisWeek.map((s) => `
          <li${s.scheduled_on === today ? ' style="border-left:3px solid var(--a1);padding-left:10px"' : ''}>
            <a href="#/client/session/${s.id}" style="flex:1;display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--text);text-decoration:none">
              <div style="flex:1;min-width:0">
                <strong>${dm(s.scheduled_on)}${s.scheduled_on === today ? ' · Hôm nay' : ''}</strong>
                <span class="badge">Ngoài lịch</span>
                ${done.has(s.id) ? ` <span class="badge badge--ok" style="display:inline-flex;align-items:center;gap:3px">${icon('check', 12)} Đã tập</span>` : ''}
                <div>${esc(s.title || 'Buổi tự do')}</div>
                <div class="small muted">${s.mode === 'pt' ? '<b style="color:var(--tint)">Tập với Coach</b> · ' : ''}${SESSION_TYPE_VI[s.session_type] ? `${esc(SESSION_TYPE_VI[s.session_type])} · ` : ''}${(s.blocks || []).reduce((n, b) => n + (b.items?.length || 0), 0)} bài</div>
              </div>
              <div class="art-frame" style="width:40px;height:40px;flex-shrink:0">
                <img src="${sessionTypeArt(s.session_type, true, false)}" width="40" height="40" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain">
              </div>
            </a>
            ${!done.has(s.id) ? `<a class="btn btn--ghost small" href="#/client/adhoc/${s.id}/edit" style="align-self:center">Sửa</a>` : ''}
          </li>
        `).join('')}
      </ul>
    ` : ''}
  `);
  const allUpcoming = [...phases.flatMap((p) => p.sessions || []), ...adhocAll];
  $('#btnOpenCalendar')?.addEventListener('click', () => openCalendarSheet({ clientId: profile.id, sessions: allUpcoming }));
  import('../../lib/tour.js').then(async ({ maybeRenderScreenHint }) => {
    await import('../../lib/tourSteps.js');
    maybeRenderScreenHint(document.querySelector('main'), { screen: 'plan', tourId: 'client_plan', hasContent: true });
  }).catch(() => {});
}
