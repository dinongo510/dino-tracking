// DINO-055 / DINO-056 — Bàn làm việc của coach trên máy tính (≥ 1024px)
// Dải 4 số liệu Hôm nay, dải tuần (-2..+4 tuần) + lọc theo ngày, bảng khách + góc nhìn + khung Tổng quan hôm nay / hồ sơ nhanh.
// Chỉ được gọi khi isDesktop(); giao diện điện thoại không đi qua file này.
import { esc, getInitials, icon, toast } from '../../ui.js';
import { addDays, mondayOf, DAY_VI } from '../../lib/plan.js';
import { fmtNum } from '../../lib/charts.js';
import { vnDateISO, weekRings } from '../../lib/weekly.js';
import { ringsSvg } from '../../lib/rings.js';
import { isTypingTarget } from '../../lib/desktop.js';
import { openChatSheet } from '../shared/chat.js';
import { snoozeAttention } from '../../lib/attention.js';
import { MODE_VI } from '../../lib/packages.js';

const VIEW_KEY = 'dcoach_desk_view';
const SEEN_KEY = 'dcoach_desk_seen';
const SORT_KEY = 'dcoach_desk_sort';

export const WEEK_OFFSET_MIN = -2;
export const WEEK_OFFSET_MAX = 4;

export const DESK_VIEWS = [
  { id: 'attn', label: 'Cần xử lý' },
  { id: 'plan', label: 'Cần soạn giáo án' },
  { id: 'ok', label: 'Đang ổn' },
  { id: 'pkg', label: 'Sắp hết gói' },
  { id: 'ci', label: 'Chưa check-in' },
  { id: 'idle', label: 'Không hoạt động' },
  { id: 'invite', label: 'Chưa đăng nhập' },
  { id: 'all', label: 'Tất cả' },
];

const EMPTY_MSG = {
  attn: 'Không có khách nào cần xử lý. Tốt lắm.',
  plan: 'Mọi giáo án đã sẵn sàng.',
  ci: 'Khách đã gửi check-in đủ.',
  idle: 'Khách nào cũng đang hoạt động.',
};
export const emptyMessageForView = (view) => EMPTY_MSG[view] || 'Chưa có khách trong mục này.';

const ss = {
  get(k, d) { try { return sessionStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* */ } },
};

/** Tuần hiện tại (thứ Hai) theo giờ VN */
export const weekKey = (today) => mondayOf(today);

/** Đọc danh sách khách đã đánh dấu "đã xem" trong tuần (localStorage, chỉ giữ tuần hiện tại) */
export function readSeen(today, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try {
    const o = JSON.parse(store?.getItem(SEEN_KEY) || '{}');
    return new Set(Array.isArray(o[weekKey(today)]) ? o[weekKey(today)] : []);
  } catch { return new Set(); }
}
export function toggleSeen(today, id, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  const set = readSeen(today, store);
  if (set.has(id)) set.delete(id); else set.add(id);
  try { store?.setItem(SEEN_KEY, JSON.stringify({ [weekKey(today)]: [...set] })); } catch { /* */ }
  return set.has(id);
}

/**
 * Dải 7 ngày gần nhất (cũ → mới) cho 1 khách.
 * ok: buổi theo lịch đã xong · miss: buổi theo lịch đã qua mà chưa xong · today: buổi hôm nay chưa xong
 * extra: không có lịch nhưng có ghi tập · rest: không lịch, không tập
 */
export function weekDots({ clientId, sess = [], fb = [], logs = [], today }) {
  const done = new Set(fb.filter((f) => f.client_id === clientId && f.completed).map((f) => f.session_id));
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const planned = sess.filter((s) => s.client_id === clientId && !s.adhoc && s.scheduled_on === d);
    const logged = logs.some((l) => l.client_id === clientId && l.done !== false && l.logged_at && vnDateISO(l.logged_at) === d)
      || sess.some((s) => s.client_id === clientId && s.adhoc && s.scheduled_on === d && done.has(s.id));
    let st = 'rest';
    if (planned.length) {
      if (planned.some((s) => done.has(s.id))) st = 'ok';
      else st = d === today ? 'today' : 'miss';
    } else if (logged) st = 'extra';
    out.push({ date: d, st });
  }
  return out;
}

/** DINO-056: Khách đang tập đã đăng nhập nhưng chưa có buổi theo lịch trong 7 ngày tới hoặc đang ở tuần cuối giai đoạn */
export function clientsNeedPlan({ rows = [], activatedIds = new Set(), sess = [], today }) {
  const end7 = addDays(today, 7);
  const hasNext7 = new Set(
    sess.filter((s) => !s.adhoc && s.scheduled_on >= today && s.scheduled_on <= end7).map((s) => s.client_id),
  );
  const out = [];
  for (const r of rows) {
    if (r.status !== 'active' || !activatedIds.has(r.id)) continue;
    const noNext7 = !hasNext7.has(r.id);
    const lastWeek = Number(r.weeks) > 0 && Number(r.week) === Number(r.weeks);
    if (!noNext7 && !lastWeek) continue;
    out.push({
      clientId: r.id,
      name: r.name,
      reason: noNext7 ? 'Chưa có buổi 7 ngày tới' : 'Tuần cuối giai đoạn',
      noNext7,
      lastWeek,
    });
  }
  return out;
}

/** DINO-056: 4 ô số liệu "Hôm nay" ở đầu bàn làm việc */
export function computeDeskMetrics({ rows = [], activatedIds = new Set(), sess = [], fb = [], alerts = [], checkins = [], today }) {
  const doneSet = new Set(fb.filter((f) => f.completed).map((f) => f.session_id));
  const sessById = new Map(sess.map((s) => [s.id, s]));
  const activeLogged = rows.filter((r) => r.status === 'active' && activatedIds.has(r.id));
  const activeIds = new Set(activeLogged.map((r) => r.id));

  const plannedToday = sess.filter((s) => !s.adhoc && s.scheduled_on === today);
  const todayDone = plannedToday.filter((s) => doneSet.has(s.id)).length;
  const todayTotal = plannedToday.length;
  const todayTodo = todayTotal - todayDone;

  const from21 = addDays(today, -20);
  const openAlerts = alerts.filter((a) => !a.resolved_at);
  const unreviewedFb = fb.filter((f) => {
    if (!f.completed || f.coach_reviewed !== false) return false;
    const d = f.created_at ? (vnDateISO(f.created_at) || f.created_at.slice(0, 10)) : (sessById.get(f.session_id)?.scheduled_on || '');
    return !d || d >= from21;
  });
  const pendingTotal = openAlerts.length + unreviewedFb.length;

  const needPlanList = clientsNeedPlan({ rows, activatedIds, sess, today });
  const noNext7Count = needPlanList.filter((x) => x.noNext7).length;
  const lastWeekCount = needPlanList.filter((x) => !x.noNext7 && x.lastWeek).length;
  let needPlanSub = 'Giáo án đã sẵn sàng';
  if (needPlanList.length === 1) needPlanSub = needPlanList[0].reason;
  else if (needPlanList.length > 1) {
    needPlanSub = noNext7Count && lastWeekCount
      ? `${noNext7Count} hết lịch · ${lastWeekCount} tuần cuối`
      : needPlanList[0].reason;
  }

  const lastMon = addDays(mondayOf(today), -7);
  const ciSubmitted = new Set(checkins.filter((c) => c.week_start === lastMon && activeIds.has(c.client_id)).map((c) => c.client_id)).size;
  const ciTotal = activeLogged.length;
  const ciRemaining = Math.max(0, ciTotal - ciSubmitted);

  return {
    todaySessions: {
      total: todayTotal,
      done: todayDone,
      todo: todayTodo,
      sub: todayTotal === 0 ? 'Hôm nay khách nghỉ' : `${todayDone} đã tập · ${todayTodo} chưa`,
    },
    pendingWork: {
      total: pendingTotal,
      alerts: openAlerts.length,
      unreviewed: unreviewedFb.length,
      sub: pendingTotal === 0 ? 'Hộp việc trống' : `${openAlerts.length} cảnh báo · ${unreviewedFb.length} buổi chưa xem`,
    },
    needPlan: {
      total: needPlanList.length,
      list: needPlanList,
      sub: needPlanSub,
    },
    weeklyCheckin: {
      done: ciSubmitted,
      total: ciTotal,
      remaining: ciRemaining,
      sub: ciTotal === 0 || ciRemaining === 0 ? 'Đã gửi check-in đủ' : `còn ${ciRemaining} khách chưa gửi`,
    },
  };
}

/** DINO-056: Dải tuần thứ Hai → Chủ nhật, giới hạn -2..+4 tuần quanh tuần hiện tại */
export function buildWeekStrip({ sess = [], fb = [], today, weekOffset = 0 }) {
  const offset = Math.max(WEEK_OFFSET_MIN, Math.min(WEEK_OFFSET_MAX, Math.trunc(Number(weekOffset) || 0)));
  const mon = addDays(mondayOf(today), offset * 7);
  const doneSet = new Set(fb.filter((f) => f.completed).map((f) => f.session_id));
  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(mon, i);
    const planned = sess.filter((s) => !s.adhoc && s.scheduled_on === date);
    const doneCount = planned.filter((s) => doneSet.has(s.id)).length;
    const missCount = date < today ? planned.length - doneCount : 0;
    const pendingCount = date >= today ? planned.length - doneCount : 0;
    days.push({
      date,
      dayLabel: DAY_VI[i],
      total: planned.length,
      doneCount,
      missCount,
      pendingCount,
      isToday: date === today,
    });
  }
  return {
    weekOffset: offset,
    canPrev: offset > WEEK_OFFSET_MIN,
    canNext: offset < WEEK_OFFSET_MAX,
    mon,
    sun: addDays(mon, 6),
    days,
  };
}

/** DINO-056: Danh sách chuẩn bị ngày mai */
export function buildTomorrowPrep({ rows = [], sess = [], today }) {
  const tomorrow = addDays(today, 1);
  const nameById = new Map(rows.map((r) => [r.id, r.name]));
  return sess
    .filter((s) => !s.adhoc && s.scheduled_on === tomorrow)
    .map((s) => ({
      sessionId: s.id,
      clientId: s.client_id,
      clientName: nameById.get(s.client_id) || 'Khách',
      title: s.title || 'Buổi tập',
    }))
    .sort((a, b) => a.clientName.localeCompare(b.clientName, 'vi'));
}

/** DINO-056: Dữ liệu khung phải "Tổng quan hôm nay" */
export function buildOverviewData({ rows = [], activatedIds = new Set(), sess = [], fb = [], today }) {
  const doneSet = new Set(fb.filter((f) => f.completed).map((f) => f.session_id));
  const nameById = new Map(rows.map((r) => [r.id, r.name]));
  const todayList = sess
    .filter((s) => !s.adhoc && s.scheduled_on === today)
    .map((s) => ({
      sessionId: s.id,
      clientId: s.client_id,
      clientName: nameById.get(s.client_id) || 'Khách',
      title: s.title || 'Buổi tập',
      done: doneSet.has(s.id),
    }))
    .sort((a, b) => Number(a.done) - Number(b.done) || a.clientName.localeCompare(b.clientName, 'vi'));
  return {
    tomorrow: buildTomorrowPrep({ rows, sess, today }),
    needPlan: clientsNeedPlan({ rows, activatedIds, sess, today }),
    todayList,
  };
}

/** DINO-056: Buổi của 1 khách vào ngày đang lọc */
export function sessionsForClientOnDate({ clientId, date, sess = [], fb = [], today }) {
  const doneSet = new Set(fb.filter((f) => f.client_id === clientId && f.completed).map((f) => f.session_id));
  return sess
    .filter((s) => s.client_id === clientId && s.scheduled_on === date)
    .map((s) => {
      if (s.adhoc) return { id: s.id, title: s.title || 'Buổi tự do', status: 'Ngoài lịch', cls: 'dk-okay' };
      if (doneSet.has(s.id)) return { id: s.id, title: s.title || 'Buổi tập', status: 'Đã tập', cls: 'dk-good' };
      return date < today
        ? { id: s.id, title: s.title || 'Buổi tập', status: 'Bỏ', cls: 'dk-bad' }
        : { id: s.id, title: s.title || 'Buổi tập', status: 'Chưa tập', cls: 'dk-mid' };
    });
}

/** Ngày gần nhất có hoạt động (ghi tập) */
const lastActive = (clientId, logs) => logs.filter((l) => l.client_id === clientId && l.logged_at).map((l) => vnDateISO(l.logged_at)).sort().pop() || null;

/** Gán từng khách vào các góc nhìn */
export function classify({ row, group, activated, logs, today, needPlanSet = null }) {
  const active = row.status === 'active';
  const la = lastActive(row.id, logs);
  return {
    attn: active && !!group,
    plan: active && (needPlanSet ? needPlanSet.has(row.id) : false),
    ok: active && !group && activated,
    pkg: active && !!row.pkgWarn,
    ci: active && activated && (row.since == null || row.since > 8),
    idle: active && activated && (!la || la < addDays(today, -4)),
    invite: !activated,
    all: true,
  };
}

const LEVEL_W = { high: 3, medium: 2, low: 1 };
const SORTS = {
  attn: (a, b) => (b.score - a.score) || a.row.name.localeCompare(b.row.name, 'vi'),
  name: (a, b) => a.row.name.localeCompare(b.row.name, 'vi'),
  train: (a, b) => (a.row.trainPct ?? 999) - (b.row.trainPct ?? 999),
  eat: (a, b) => (a.row.eatPct ?? 999) - (b.row.eatPct ?? 999),
  ci: (a, b) => (b.row.since ?? 9999) - (a.row.since ?? 9999),
};

/** Dữ liệu bảng: mỗi dòng kèm nhóm cảnh báo, điểm ưu tiên, dải chấm, 3 vòng tuần, góc nhìn */
export function buildDeskRows({ rows, clients, activatedIds, groups, sess, fb, logs, checks = [], slotsByClient = {}, checkins = [], ringsByClient = null, today }) {
  const gBy = new Map(groups.map((g) => [g.clientId, g]));
  const needPlanSet = new Set(clientsNeedPlan({ rows, activatedIds, sess, today }).map((x) => x.clientId));
  const curMon = mondayOf(today);
  return rows.map((row) => {
    const group = gBy.get(row.id) || null;
    const activated = activatedIds.has(row.id);
    const cl = clients.find((c) => c.id === row.id) || {};
    const score = group ? (LEVEL_W[group.level] || 1) * 100 + (group.reasons?.length || 0) * 10 + (group.topItem?.score || 0) / 100 : 0;
    const ringsData = ringsByClient?.[row.id] || weekRings({
      weekStart: curMon,
      sessions: sess.filter((s) => s.client_id === row.id),
      feedback: fb.filter((f) => f.client_id === row.id),
      checks: checks.filter((c) => c.client_id === row.id),
      slotsCount: slotsByClient[row.id] || 0,
      checkins: checkins.filter((ci) => ci.client_id === row.id),
    });
    return {
      row,
      group,
      activated,
      email: cl.email || '',
      score,
      dots: weekDots({ clientId: row.id, sess, fb, logs, today }),
      ringsData,
      views: classify({ row, group, activated, logs, today, needPlanSet }),
    };
  });
}

const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const pct = (v) => (v == null ? '—' : `${v}%`);
const pctCls = (v) => (v == null ? '' : v >= 80 ? 'dk-good' : v >= 50 ? 'dk-mid' : 'dk-bad');
const DOT_VI = { ok: 'Đã tập', miss: 'Bỏ buổi', today: 'Hôm nay có buổi', extra: 'Tập ngoài lịch', rest: 'Nghỉ' };

function avatarHtml(row, avatarMap, size = 32) {
  const url = row.avatar_url || (row.avatar_path && avatarMap[row.avatar_path]) || '';
  return `<span class="dk-av" style="width:${size}px;height:${size}px">${url ? `<img src="${esc(url)}" alt="">` : esc(getInitials(row.name))}</span>`;
}

function metricsHtml(m) {
  return `<div class="dk-metrics" id="dkMetrics">
    <button type="button" class="dk-metric" data-dk-metric="today">
      <span class="dk-m-top">${icon('calendar', 14)}<span>Buổi hôm nay</span></span>
      <strong class="dk-m-val num">${m.todaySessions.total}</strong>
      <span class="dk-m-sub">${esc(m.todaySessions.sub)}</span>
    </button>
    <button type="button" class="dk-metric" data-dk-metric="pending">
      <span class="dk-m-top">${icon('inbox', 14)}<span>Việc chờ</span></span>
      <strong class="dk-m-val num">${m.pendingWork.total}</strong>
      <span class="dk-m-sub">${esc(m.pendingWork.sub)}</span>
    </button>
    <button type="button" class="dk-metric" data-dk-metric="plan">
      <span class="dk-m-top">${icon('plan', 14)}<span>Cần soạn giáo án</span></span>
      <strong class="dk-m-val num">${m.needPlan.total}</strong>
      <span class="dk-m-sub">${esc(m.needPlan.sub)}</span>
    </button>
    <button type="button" class="dk-metric" data-dk-metric="ci">
      <span class="dk-m-top">${icon('check', 14)}<span>Check-in tuần</span></span>
      <strong class="dk-m-val num">${m.weeklyCheckin.done}/${m.weeklyCheckin.total}</strong>
      <span class="dk-m-sub">${esc(m.weeklyCheckin.sub)}</span>
    </button>
  </div>`;
}

function weekStripHtml(strip, selectedDate) {
  const dotsFor = (d) => {
    const out = [];
    for (let i = 0; i < Math.min(d.doneCount, 8); i++) out.push('<i class="dk-dot dk-dot--ok"></i>');
    for (let i = 0; i < Math.min(d.missCount, 8); i++) out.push('<i class="dk-dot dk-dot--miss"></i>');
    for (let i = 0; i < Math.min(d.pendingCount, 8); i++) out.push('<i class="dk-dot dk-dot--today"></i>');
    const hidden = (d.doneCount + d.missCount + d.pendingCount) - out.length;
    if (hidden > 0) out.push(`<span class="dk-wd-more">+${hidden}</span>`);
    return out.join('');
  };
  return `<div class="dk-weekstrip" id="dkWeekStrip">
    <div class="dk-week-days" role="group" aria-label="Lịch theo ngày trong tuần">
      ${strip.days.map((d) => {
        const sel = selectedDate === d.date;
        return `<button type="button" class="dk-wday${d.isToday ? ' is-today' : ''}${sel ? ' is-on' : ''}" data-dk-day="${esc(d.date)}" aria-pressed="${sel}">
          <span class="dk-wd-top"><strong>${esc(d.dayLabel)}</strong><span>${dm(d.date)}</span></span>
          <span class="dk-wd-cnt">${d.total ? `${d.total} buổi` : 'Trống'}</span>
          <span class="dk-wd-dots" aria-hidden="true">${dotsFor(d)}</span>
        </button>`;
      }).join('')}
    </div>
    <div class="dk-week-nav">
      <button type="button" class="btn btn--ghost small" data-dk-wk="prev"${strip.canPrev ? '' : ' disabled'}>Trước</button>
      <button type="button" class="btn btn--ghost small" data-dk-wk="today">Hôm nay</button>
      <button type="button" class="btn btn--ghost small" data-dk-wk="next"${strip.canNext ? '' : ' disabled'}>Sau</button>
      ${selectedDate ? `<button type="button" class="btn btn--ghost small dk-clear-day" id="dkClearDay">Bỏ lọc ngày</button>` : ''}
    </div>
  </div>`;
}

function tableRowsHtml(list, seen, avatarMap, { view, selectedDate, sess, fb, today }) {
  const cols = selectedDate ? 9 : 8;
  if (!list.length) {
    const msg = selectedDate ? 'Không có buổi nào trong ngày này.' : emptyMessageForView(view);
    return `<tr class="dk-empty"><td colspan="${cols}">${esc(msg)}</td></tr>`;
  }
  const head = (txt) => `<tr class="dk-group"><td colspan="${cols}">${txt}</td></tr>`;
  const one = (d) => {
    const r = d.row;
    const badgeCore = d.group ? `<span class="badge ${d.group.level === 'high' ? 'badge--hot' : d.group.level === 'medium' ? 'badge--warn' : ''}">${esc(d.group.topItem.label)}</span>` : (d.activated ? '<span class="dk-okay">Ổn</span>' : '<span class="badge badge--warn">Chưa đăng nhập</span>');
    const badge = `${d.group?.topItem?.alertId ? `<a href="#/coach/alert/${esc(d.group.topItem.alertId)}" onclick="event.stopPropagation()" style="text-decoration:none">${badgeCore}</a>` : badgeCore}${d.group && d.group.reasons.length > 1 ? ` <span class="dk-more">+${d.group.reasons.length - 1}</span>` : ''}`;
    const dayCell = selectedDate ? `<td class="dk-c-sess">${sessionsForClientOnDate({ clientId: r.id, date: selectedDate, sess, fb, today }).map((s) => `<div class="dk-sess-item"><a href="#/coach/session/${esc(s.id)}">${esc(s.title)}</a> <span class="dk-sess-st ${s.cls}">${esc(s.status)}</span></div>`).join('')}</td>` : '';
    return `<tr class="dk-row${seen.has(r.id) ? ' is-seen' : ''}" data-dk-id="${esc(r.id)}" tabindex="-1">
      <td class="dk-c-name"><div class="dk-name">${avatarHtml(r, avatarMap)}<div><strong>${esc(r.name)}</strong><div class="dk-sub">${esc(MODE_VI[r.mode] || 'Online')}${r.status !== 'active' ? ' · ' + (r.status === 'paused' ? 'Tạm dừng' : 'Kết thúc') : ''}</div></div></div></td>
      ${dayCell}
      <td class="dk-c-phase">${r.phaseName ? `${esc(r.phaseName)}<div class="dk-sub">tuần ${r.week}/${r.weeks}</div>` : '<span class="dk-sub">Chưa có giai đoạn</span>'}</td>
      <td class="dk-c-rings" title="${esc(d.ringsData?.summaryText || '')}">${ringsSvg(d.ringsData?.rings || [], 34)}</td>
      <td class="dk-c-num ${pctCls(r.trainPct)}">${pct(r.trainPct)}</td>
      <td class="dk-c-num dk-c-eat ${pctCls(r.eatPct)}">${pct(r.eatPct)}</td>
      <td class="dk-c-num">${r.trend?.arrow ? `${r.trend.arrow}${r.trend.diff ? ' ' + fmtNum(Math.abs(r.trend.diff)) : ''}` : '—'}</td>
      <td class="dk-c-ci">${r.lastCheckin ? dm(r.lastCheckin) : '<span class="dk-bad">chưa</span>'}</td>
      <td class="dk-c-attn">${badge}</td>
    </tr>`;
  };
  const fresh = list.filter((d) => !seen.has(d.row.id));
  const done = list.filter((d) => seen.has(d.row.id));
  return fresh.map(one).join('') + (done.length ? head(`Đã xem tuần này (${done.length})`) + done.map(one).join('') : '');
}

function overviewPanelHtml(ov) {
  return `<div class="dk-ov">
    <div class="dk-ov-head"><strong>Tổng quan hôm nay</strong><span class="dk-sub">Bấm dòng để xem nhanh</span></div>
    <div class="dk-p-sec">
      <div class="dk-p-title dk-p-title--cnt"><span>Chuẩn bị ngày mai</span><span class="dk-ov-cnt">${ov.tomorrow.length}</span></div>
      ${ov.tomorrow.length
        ? `<ul class="dk-p-list">${ov.tomorrow.map((x) => `<li><span><strong>${esc(x.clientName)}</strong> · <span class="dk-sub">${esc(x.title)}</span></span><a href="#/coach/session/${esc(x.sessionId)}">Sửa buổi</a></li>`).join('')}</ul>`
        : '<div class="small muted">Ngày mai chưa có lịch nào.</div>'}
    </div>
    <div class="dk-p-sec">
      <div class="dk-p-title dk-p-title--cnt"><span>Cần soạn giáo án</span><span class="dk-ov-cnt">${ov.needPlan.length}</span></div>
      ${ov.needPlan.length
        ? `<ul class="dk-p-list">${ov.needPlan.map((x) => `<li><span><strong>${esc(x.name)}</strong> · <span class="dk-sub">${esc(x.reason)}</span></span><a href="#/coach/client/${esc(x.clientId)}/plan">Giáo án</a></li>`).join('')}</ul>`
        : '<div class="small muted">Mọi giáo án đã sẵn sàng.</div>'}
    </div>
    <div class="dk-p-sec">
      <div class="dk-p-title dk-p-title--cnt"><span>Hôm nay</span><span class="dk-ov-cnt">${ov.todayList.length}</span></div>
      ${ov.todayList.length
        ? `<ul class="dk-p-list">${ov.todayList.map((x) => `<li><button type="button" class="dk-ov-pick" data-dk-pick="${esc(x.clientId)}"><strong>${esc(x.clientName)}</strong> · <span class="dk-sub">${esc(x.title)}</span></button><span class="dk-sess-st ${x.done ? 'dk-good' : 'dk-mid'}">${x.done ? 'Đã tập' : 'Chưa tập'}</span></li>`).join('')}</ul>`
        : '<div class="small muted">Hôm nay khách nghỉ.</div>'}
    </div>
  </div>`;
}

function pinnedSelfRowHtml(selfProfile) {
  const sp = selfProfile || {};
  const av = sp.avatar_url
    ? `<img src="${esc(sp.avatar_url)}" alt="">`
    : esc(getInitials(sp.name || 'B'));
  const href = sp.id ? `#/coach/client/${esc(sp.id)}` : '#/coach';
  const phaseTxt = sp.phaseName ? `${esc(sp.phaseName)} · ${sp.weeks} tuần` : 'Soạn giáo án &amp; lịch tập cá nhân';
  return `<tr class="dk-self-row" id="selfPinnedRow">
    <td colspan="9">
      <div class="row row--between" style="gap:12px;flex-wrap:wrap;align-items:center">
        <a href="${href}" class="dk-name" style="color:var(--text);text-decoration:none;flex:1;min-width:200px">
          <span class="dk-av" style="width:32px;height:32px">${av}</span>
          <div>
            <div class="row" style="gap:6px;align-items:center">
              <strong>Dino Training</strong>
              <span class="badge">Bạn</span>
            </div>
            <div class="dk-sub">${phaseTxt}</div>
          </div>
        </a>
        <div class="row" style="gap:6px;flex:none">
          ${sp.id ? `<a class="btn btn--ghost small" href="#/coach/client/${esc(sp.id)}/plan">Giáo án</a>` : ''}
          ${sp.id ? `<a class="btn btn--ghost small" href="${href}">Hồ sơ của tôi</a>` : ''}
          <button type="button" class="btn btn--primary small" id="self" data-tour="coach-self-btn">Vào Dino Training</button>
        </div>
      </div>
    </td>
  </tr>`;
}

/** HTML khung bàn làm việc (bảng + khung bên phải trống, điền khi bind) */
export function deskHomeHtml({ rows, clients, activatedIds, active, needAttention, groups, sess, fb, logs, checks = [], slotsByClient = {}, alerts = [], checkins = [], ringsByClient = null, avatarMap, today, selfProfile = null, briefHtml = '' }) {
  const data = buildDeskRows({ rows, clients, activatedIds, groups, sess, fb, logs, checks, slotsByClient, checkins, ringsByClient, today });
  const counts = Object.fromEntries(DESK_VIEWS.map((v) => [v.id, data.filter((d) => d.views[v.id]).length]));
  const metrics = computeDeskMetrics({ rows, activatedIds, sess, fb, alerts, checkins, today });
  const strip = buildWeekStrip({ sess, fb, today, weekOffset: 0 });
  let view = ss.get(VIEW_KEY, '');
  if (!DESK_VIEWS.some((v) => v.id === view)) view = counts.attn ? 'attn' : 'all';
  return `
  <div id="deskHome" class="dk">
    <div class="dk-head">
      <div>
        <h1 style="margin:0">Khách của bạn</h1>
        <p class="muted small" style="margin:2px 0 0">${active} đang tập${needAttention ? ` · <span style="color:var(--warn)">${needAttention} cần chú ý</span>` : ''}</p>
      </div>
      <div class="dk-actions">
        ${active ? '<button type="button" class="btn btn--ghost small" id="btnBatchAiSummary" data-tour="coach-batch-ai">Tóm tắt AI cả tuần</button>' : ''}
        <button type="button" class="btn btn--ghost small" id="btnCoachBroadcast">${icon('bell', 15)} Gửi thông báo</button>
        <button class="btn btn--primary small" id="btnInvite">+ Mời khách</button>
        <div style="display:none"><button id="out">Đăng xuất</button></div>
      </div>
    </div>
    <p class="small muted" id="batchSummaryStatus" hidden style="margin:0 0 10px"></p>
    ${briefHtml}
    ${metricsHtml(metrics)}
    ${weekStripHtml(strip, '')}
    <div class="dk-toolbar">
      <div class="dk-views" role="tablist">${DESK_VIEWS.map((v) => `<button type="button" role="tab" class="dk-view${v.id === view ? ' is-on' : ''}" data-dk-view="${v.id}" aria-selected="${v.id === view}">${v.label}<span class="dk-count">${counts[v.id]}</span></button>`).join('')}</div>
      <input class="input dk-search" id="dkSearch" type="search" placeholder="Tìm khách  ( / )" autocomplete="off">
    </div>
    <div class="dk-split">
      <div class="dk-tablewrap">
        <table class="dk-table" data-tour="coach-client-list">
          <thead><tr id="dkHeadRow">
            <th data-dk-sort="name">Khách</th><th class="dk-c-sess" hidden>Buổi</th><th class="dk-c-phase">Giai đoạn</th><th title="3 vòng tuần: Tập · Ăn · Check-in">Tuần</th>
            <th data-dk-sort="train">Tập</th><th class="dk-c-eat" data-dk-sort="eat">Ăn</th><th>Cân</th><th data-dk-sort="ci">Check-in</th><th data-dk-sort="attn">Cần chú ý</th>
          </tr></thead>
          <tbody id="dkSelfBody">${pinnedSelfRowHtml(selfProfile)}</tbody>
          <tbody id="dkBody"></tbody>
        </table>
        <div class="dk-legend small muted">
          <span>3 vòng tuần: Tập · Ăn · Check-in</span>
          <span class="dk-keys">↑↓ chọn · Enter mở hồ sơ · Esc tổng quan · E đã xem · M nhắn tin</span>
        </div>
      </div>
      <aside class="dk-panel" id="dkPanel" aria-live="polite"></aside>
    </div>
  </div>
  <script type="application/json" id="dkData">${JSON.stringify({ view }).replace(/</g, '\\u003c')}</script>`;
}

/** Gắn sự kiện + vẽ bảng/khung phải. Dùng lại các nút có id giống trang điện thoại (home.js gắn sẵn). */
export function bindDeskHome({ profile, clients, rows, getGroups, renderAction, avatarMap, sess, today, fb = [], logs = [], checks = [], slotsByClient = {}, alerts = [], checkins = [], ringsByClient = null, activatedIds: actIds = null }) {
  const root = document.getElementById('deskHome');
  if (!root) return;
  const activatedIds = actIds || new Set(clients.filter((c) => c.activated_at).map((c) => c.id));
  const groupsNow = () => getGroups();
  let data = buildDeskRows({ rows, clients, activatedIds, groups: groupsNow(), sess, fb, logs, checks, slotsByClient, checkins, ringsByClient, today });
  let view = JSON.parse(document.getElementById('dkData')?.textContent || '{}').view || 'all';
  let sort = ss.get(SORT_KEY, 'attn');
  if (!SORTS[sort]) sort = 'attn';
  let q = '';
  let selId = ''; // DINO-056: mặc định chưa chọn khách → hiện Tổng quan hôm nay
  let weekOffset = 0;
  let selectedDate = '';

  const setView = (nextView) => {
    if (!DESK_VIEWS.some((v) => v.id === nextView)) return;
    view = nextView;
    ss.set(VIEW_KEY, view);
    root.querySelectorAll('[data-dk-view]').forEach((x) => {
      const on = x.dataset.dkView === view;
      x.classList.toggle('is-on', on);
      x.setAttribute('aria-selected', String(on));
    });
    drawTable();
  };

  const drawStrip = () => {
    const oldEl = document.getElementById('dkWeekStrip');
    if (!oldEl) return;
    const strip = buildWeekStrip({ sess, fb, today, weekOffset });
    weekOffset = strip.weekOffset;
    const tmp = document.createElement('div');
    tmp.innerHTML = weekStripHtml(strip, selectedDate);
    const nextEl = tmp.firstElementChild;
    oldEl.replaceWith(nextEl);
    nextEl.querySelectorAll('[data-dk-day]').forEach((b) => {
      b.onclick = () => {
        selectedDate = selectedDate === b.dataset.dkDay ? '' : b.dataset.dkDay;
        drawStrip();
        drawTable();
      };
    });
    nextEl.querySelector('[data-dk-wk="prev"]')?.addEventListener('click', () => { weekOffset = Math.max(WEEK_OFFSET_MIN, weekOffset - 1); drawStrip(); });
    nextEl.querySelector('[data-dk-wk="next"]')?.addEventListener('click', () => { weekOffset = Math.min(WEEK_OFFSET_MAX, weekOffset + 1); drawStrip(); });
    nextEl.querySelector('[data-dk-wk="today"]')?.addEventListener('click', () => { weekOffset = 0; drawStrip(); });
    nextEl.querySelector('#dkClearDay')?.addEventListener('click', () => { selectedDate = ''; drawStrip(); drawTable(); });
  };

  const list = () => {
    const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const nq = norm(q.trim());
    return data
      .filter((d) => d.views[view]
        && (!nq || norm(d.row.name).includes(nq) || norm(d.email).includes(nq))
        && (!selectedDate || sessionsForClientOnDate({ clientId: d.row.id, date: selectedDate, sess, fb, today }).length > 0))
      .sort(SORTS[sort]);
  };
  const ordered = () => { const seen = readSeen(today); const l = list(); return [...l.filter((d) => !seen.has(d.row.id)), ...l.filter((d) => seen.has(d.row.id))]; };

  const drawPanel = () => {
    const host = document.getElementById('dkPanel');
    if (!host) return;
    const d = selId ? data.find((x) => x.row.id === selId) : null;
    if (!d) {
      host.innerHTML = overviewPanelHtml(buildOverviewData({ rows, activatedIds, sess, fb, today }));
      host.querySelectorAll('[data-dk-pick]').forEach((b) => { b.onclick = () => select(b.dataset.dkPick); });
      return;
    }
    const r = d.row, g = d.group, seen = readSeen(today).has(r.id);
    const upcoming = sess.filter((s) => s.client_id === r.id && !s.adhoc && s.scheduled_on >= today).sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on)).slice(0, 3);
    host.innerHTML = `
      <div class="dk-p-head">${avatarHtml(r, avatarMap, 44)}<div style="min-width:0"><strong class="dk-p-name">${esc(r.name)}</strong>
        <div class="dk-sub">${r.phaseName ? `${esc(r.phaseName)} · tuần ${r.week}/${r.weeks}` : 'Chưa có giai đoạn'}</div></div></div>
      <div class="dk-p-stats"><div><span class="dk-sub">Tập 7 ngày</span><b class="num ${pctCls(r.trainPct)}">${pct(r.trainPct)}</b></div><div><span class="dk-sub">Ăn 7 ngày</span><b class="num ${pctCls(r.eatPct)}">${pct(r.eatPct)}</b></div><div><span class="dk-sub">Check-in</span><b class="num">${r.lastCheckin ? dm(r.lastCheckin) : '—'}</b></div></div>
      ${g ? `<div class="dk-p-sec"><div class="dk-p-title">Cần chú ý (${g.reasons.length})</div>
        <ul class="attn-reasons">${g.reasons.map((x) => `<li class="attn-reason"><span class="attn-dot attn-dot--${esc(x.level)}" aria-hidden="true"></span>${x.alertId ? `<a class="attn-reason__txt" href="#/coach/alert/${esc(x.alertId)}" style="color:inherit;text-decoration:underline;text-underline-offset:2px">${esc(x.reason)}</a>` : `<span class="attn-reason__txt">${esc(x.reason)}</span>`}<button type="button" class="dk-snooze" data-dk-snooze="${esc(r.id)}:${esc(x.rule)}" title="Ẩn 7 ngày">Ẩn 7 ngày</button></li>`).join('')}</ul>
        <div class="attn-actions">${renderAction(g.primary, r.id, true)}${renderAction(g.secondary, r.id, false)}</div></div>` : `<div class="dk-p-sec small muted">${d.activated ? 'Không có gì cần chú ý.' : 'Khách chưa đăng nhập lần nào.'}</div>`}
      ${!d.activated ? `<div class="dk-p-sec"><button type="button" class="btn btn--ghost small" data-resend-invite="${esc(r.id)}">Gửi lại lời mời</button></div>` : ''}
      <div class="dk-p-sec"><div class="dk-p-title">Buổi sắp tới</div>${upcoming.length ? `<ul class="dk-p-list">${upcoming.map((s) => `<li><a href="#/coach/session/${esc(s.id)}">${esc(s.title || 'Buổi tập')}</a><span class="dk-sub">${dm(s.scheduled_on)}</span></li>`).join('')}</ul>` : `<div class="small muted">Chưa có buổi nào sắp tới. <a href="#/coach/client/${esc(r.id)}/plan">Soạn giáo án</a></div>`}</div>
      <div class="dk-p-links">
        <a class="btn small btn--primary" href="#/coach/client/${esc(r.id)}">Mở hồ sơ</a>
        <button type="button" class="btn small" data-dk-chat="${esc(r.id)}">Nhắn tin</button>
        <a class="btn small" href="#/coach/client/${esc(r.id)}/plan">Giáo án</a>
        <a class="btn small" href="#/coach/client/${esc(r.id)}/nutrition">Dinh dưỡng</a>
        <a class="btn small" href="#/dash/${esc(r.id)}">Tiến độ</a>
        <button type="button" class="btn small btn--ghost" data-edit="${esc(r.id)}">Sửa thông tin</button>
      </div>
      <button type="button" class="btn btn--block dk-seen-btn${seen ? ' is-on' : ''}" id="dkSeenBtn">${seen ? 'Đã xem tuần này — bấm để bỏ' : 'Đánh dấu đã xem tuần này (E)'}</button>`;
    host.querySelectorAll('[data-attn-msg],[data-dk-chat]').forEach((b) => { b.onclick = () => chat(b.dataset.attnMsg || b.dataset.dkChat, b.dataset.tpl || ''); });
    host.querySelectorAll('[data-dk-snooze]').forEach((b) => { b.onclick = () => { const [cid, rule] = b.dataset.dkSnooze.split(':'); snoozeAttention(cid, rule); toast('Đã ẩn mục này 7 ngày.'); refreshData(); }; });
    host.querySelector('#dkSeenBtn').onclick = () => markSeen();
    host.querySelectorAll('[data-resend-invite]').forEach((b) => { b.onclick = () => import('./home.js').then(({ openResendInviteModal }) => openResendInviteModal(clients.find((c) => c.id === b.dataset.resendInvite))); });
    host.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => document.querySelector(`#deskHome [data-edit-proxy="${b.dataset.edit}"]`)?.click(); });
  };

  const chat = (cid, tpl) => {
    const cl = clients.find((x) => x.id === cid);
    openChatSheet({ clientId: cid, clientName: cl?.full_name || 'Khách', me: profile.id, prefillTemplateKey: tpl });
  };

  const drawTable = () => {
    const body = document.getElementById('dkBody');
    if (!body) return;
    const sessTh = document.querySelector('#dkHeadRow .dk-c-sess');
    if (sessTh) sessTh.hidden = !selectedDate;
    body.closest('table')?.classList.toggle('has-day', !!selectedDate);
    const l = ordered();
    if (selId && !l.some((d) => d.row.id === selId)) selId = '';
    body.innerHTML = tableRowsHtml(list(), readSeen(today), avatarMap, { view, selectedDate, sess, fb, today });
    body.querySelectorAll('[data-dk-id]').forEach((tr) => {
      tr.classList.toggle('is-sel', tr.dataset.dkId === selId);
      tr.onclick = (e) => {
        if (e.target.closest('a')) return;
        if (window.innerWidth < 1200) location.hash = `#/coach/client/${tr.dataset.dkId}`;
        else select(tr.dataset.dkId);
      };
      tr.ondblclick = () => { location.hash = `#/coach/client/${tr.dataset.dkId}`; };
    });
    root.querySelectorAll('[data-dk-sort]').forEach((th) => th.classList.toggle('is-sort', th.dataset.dkSort === sort));
    drawPanel();
  };

  const select = (id) => {
    selId = id || '';
    document.querySelectorAll('#dkBody [data-dk-id]').forEach((tr) => tr.classList.toggle('is-sel', tr.dataset.dkId === selId));
    if (selId) document.querySelector(`#dkBody [data-dk-id="${CSS.escape(selId)}"]`)?.scrollIntoView({ block: 'nearest' });
    drawPanel();
  };
  const step = (dir) => {
    const l = ordered();
    if (!l.length) return;
    const i = selId ? l.findIndex((d) => d.row.id === selId) : -1;
    const n = i < 0 ? l[0] : l[Math.max(0, Math.min(l.length - 1, i + dir))];
    if (n) select(n.row.id);
  };
  const markSeen = () => {
    if (!selId) return;
    const before = ordered();
    const idx = before.findIndex((d) => d.row.id === selId);
    const on = toggleSeen(today, selId);
    toast(on ? 'Đã đánh dấu xem tuần này.' : 'Đã bỏ đánh dấu.');
    if (on) {
      const nextFresh = before.slice(idx + 1).find((d) => !readSeen(today).has(d.row.id));
      if (nextFresh) selId = nextFresh.row.id;
    }
    drawTable();
  };
  const refreshData = () => {
    data = buildDeskRows({ rows, clients, activatedIds, groups: groupsNow(), sess, fb, logs, checks, slotsByClient, checkins, ringsByClient, today });
    const counts = Object.fromEntries(DESK_VIEWS.map((v) => [v.id, data.filter((d) => d.views[v.id]).length]));
    root.querySelectorAll('[data-dk-view]').forEach((b) => {
      const c = b.querySelector('.dk-count');
      if (c) c.textContent = String(counts[b.dataset.dkView] ?? 0);
    });
    drawTable();
  };

  root.querySelector('[data-dk-metric="today"]')?.addEventListener('click', () => {
    weekOffset = 0;
    selectedDate = today;
    drawStrip();
    drawTable();
  });
  root.querySelector('[data-dk-metric="pending"]')?.addEventListener('click', () => { location.hash = '#/coach/inbox'; });
  root.querySelector('[data-dk-metric="plan"]')?.addEventListener('click', () => setView('plan'));
  root.querySelector('[data-dk-metric="ci"]')?.addEventListener('click', () => setView('ci'));

  root.querySelectorAll('[data-dk-view]').forEach((b) => { b.onclick = () => setView(b.dataset.dkView); });
  root.querySelectorAll('[data-dk-sort]').forEach((th) => { th.onclick = () => { sort = th.dataset.dkSort; ss.set(SORT_KEY, sort); drawTable(); }; });
  const sEl = document.getElementById('dkSearch');
  if (sEl) {
    sEl.oninput = () => { q = sEl.value; drawTable(); };
    sEl.onkeydown = (e) => {
      if (e.key === 'Escape') { sEl.value = ''; q = ''; drawTable(); sEl.blur(); }
      if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); sEl.blur(); const f = ordered()[0]; if (f) select(f.row.id); }
    };
  }
  const proxies = document.createElement('div');
  proxies.hidden = true;
  proxies.innerHTML = rows.map((r) => `<button type="button" data-edit="${esc(r.id)}" data-edit-proxy="${esc(r.id)}"></button>`).join('');
  root.appendChild(proxies);

  const onKey = (e) => {
    if (!document.getElementById('deskHome')) { document.removeEventListener('keydown', onKey); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (isTypingTarget(document.activeElement) || document.querySelector('dialog[open], .tools-overlay, .sheet-overlay, [role="dialog"]:not([hidden])')) return;
    const k = e.key;
    if (k === 'ArrowDown' || k === 'j' || k === 'J') { e.preventDefault(); step(1); }
    else if (k === 'ArrowUp' || k === 'k' || k === 'K') { e.preventDefault(); step(-1); }
    else if (k === 'Escape' && selId) { e.preventDefault(); select(''); }
    else if (k === 'Enter' && selId) { e.preventDefault(); location.hash = `#/coach/client/${selId}`; }
    else if ((k === 'e' || k === 'E') && selId) { e.preventDefault(); markSeen(); }
    else if ((k === 'm' || k === 'M') && selId) { e.preventDefault(); chat(selId, ''); }
  };
  document.addEventListener('keydown', onKey);
  drawStrip();
  drawTable();
}
