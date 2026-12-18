// DINO-027 — Tổng kết tuần "Wrapped" (hàm thuần tính từ dữ liệu hiện có, giờ VN UTC+7)
import { addDays, mondayOf } from './plan.js';
import { e1rm } from './formulas.js';
import { tonnageEquivalent, distanceEquivalent } from './equivalents.js';
import { BADGES, GROUPS, badgeImage } from './achievements.js';
import { countSetsByMuscle } from './muscles.js';

export const WRAPPED_SEEN_PREFIX = 'dcoach_wrapped_seen_';
const VN_OFFSET_MS = 7 * 3600 * 1000;

/** Chuyển Date/ISO timestamp sang ngày YYYY-MM-DD theo giờ Việt Nam (UTC+7). */
export function vnDateISO(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** Thành phần thời gian hiện tại theo giờ Việt Nam (weekday: 1=T2 .. 7=CN). */
export function vnNowParts(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  const shifted = new Date(d.getTime() + VN_OFFSET_MS);
  const iso = shifted.toISOString().slice(0, 10);
  const wd0 = shifted.getUTCDay();
  return {
    iso,
    weekday: wd0 === 0 ? 7 : wd0,
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

/** Thẻ Tổng kết tuần chỉ tự nổi từ Chủ nhật 18:00 đến hết Thứ Tư giờ VN. */
export function isWrappedCardWindow(now = new Date()) {
  const { weekday, hour } = vnNowParts(now);
  if (weekday === 7) return hour >= 18;
  return weekday >= 1 && weekday <= 3;
}

/** Thứ Hai của tuần cần tổng kết cho thời điểm hiện tại (CN >= 18h: tuần vừa kết thúc; T2-T4: tuần trước). */
export function targetWrappedWeek(now = new Date()) {
  const { iso, weekday } = vnNowParts(now);
  const thisMon = mondayOf(iso);
  return weekday === 7 ? thisMon : addDays(thisMon, -7);
}

const fmtDm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');

export function weekRangeLabel(weekStart) {
  return `${fmtDm(weekStart)}–${fmtDm(addDays(weekStart, 6))}`;
}

export function recentWeeks(now = new Date(), count = 8) {
  const { iso } = vnNowParts(now);
  const curMon = mondayOf(iso);
  return Array.from({ length: count }, (_, i) => {
    const ws = addDays(curMon, -7 * i);
    return { weekStart: ws, weekEnd: addDays(ws, 6), label: weekRangeLabel(ws) };
  });
}

export function isWrappedSeen(weekStart, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { return store?.getItem(WRAPPED_SEEN_PREFIX + weekStart) === '1'; } catch { return false; }
}

export function markWrappedSeen(weekStart, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { store?.setItem(WRAPPED_SEEN_PREFIX + weekStart, '1'); } catch { /* */ }
}

/** Tính chuỗi ngày tập liên tiếp kết thúc tại ngày tập gần nhất <= weekEnd. */
export function computeWorkoutStreak(workoutDaysSet, upToIso) {
  const days = [...workoutDaysSet].filter((d) => d && d <= upToIso).sort();
  if (!days.length) return 0;
  let cur = days[days.length - 1];
  let streak = 1;
  while (workoutDaysSet.has(addDays(cur, -1))) {
    streak += 1;
    cur = addDays(cur, -1);
  }
  return streak;
}

const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Tính toàn bộ chỉ số Tổng kết 1 tuần (weekStart..weekStart+6) từ dữ liệu sẵn có.
 */
export function computeWeeklySummary({
  weekStart,
  sessions = [],
  doneIds = null,
  feedback = [],
  items = [],
  logs = [],
  exercises = [],
  exById: exByIdArg = null,
  tracked = null,
  trackedIds = null,
  checks = [],
  slotsCount = 0,
  target = null,
  targets = [],
  achievements = [],
  dailySteps = [],
} = {}) {
  const weekEnd = addDays(weekStart, 6);
  const inWeek = (iso) => Boolean(iso && iso >= weekStart && iso <= weekEnd);
  const exById = exByIdArg instanceof Map
    ? exByIdArg
    : (exercises instanceof Map ? exercises : new Map((exercises || []).map((e) => [e.id, e])));
  const itemMap = new Map((items || []).map((i) => [i.id, i]));
  const resolvedDone = doneIds != null
    ? doneIds
    : (feedback || []).filter((f) => f.completed).map((f) => f.session_id);
  const doneSet = resolvedDone instanceof Set ? resolvedDone : new Set(resolvedDone || []);
  const badgeMap = new Map(BADGES.map((b) => [b.code, b]));
  const effTarget = target || (targets || []).find((t) => {
    const vf = t.valid_from || t.effective_from;
    return !vf || vf <= weekEnd;
  }) || targets?.[0] || null;
  const effTracked = tracked ?? trackedIds ?? [];

  const weekSessions = (sessions || []).filter((s) => !s.adhoc && inWeek(s.scheduled_on));
  const doneScheduled = weekSessions.filter((s) => doneSet.has(s.id)).length;
  const doneAdhoc = (sessions || []).filter((s) => s.adhoc && doneSet.has(s.id) && inWeek(s.scheduled_on)).length;
  const completedCount = doneScheduled + doneAdhoc;
  const plannedCount = weekSessions.length;

  const doneLogs = (logs || []).filter((l) => l.done !== false && (l.day || l.logged_at));
  const allWorkoutDays = new Set();
  for (const s of (sessions || [])) {
    if (doneSet.has(s.id) && s.scheduled_on) allWorkoutDays.add(s.scheduled_on);
  }
  for (const l of doneLogs) {
    const day = l.day || vnDateISO(l.logged_at);
    if (day) allWorkoutDays.add(day);
  }

  const weekLogs = doneLogs.map((l) => ({
    ...l,
    _day: l.day || vnDateISO(l.logged_at),
    _exId: l.exercise_id || itemMap.get(l.block_item_id)?.exercise_id || null,
  })).filter((l) => inWeek(l._day));

  let totalVolumeKg = 0;
  let totalDistM = 0;
  for (const l of weekLogs) {
    const kg = Number(l.load_kg) || 0;
    const reps = Number(l.reps) || 0;
    if (kg > 0 && reps > 0) totalVolumeKg += kg * reps;
    const dm = Number(l.distance_m) || 0;
    if (dm > 0) totalDistM += dm;
  }
  totalVolumeKg = Math.round(totalVolumeKg);
  const totalKm = round2(totalDistM / 1000);

  // PR mới trong tuần: e1RM tốt nhất trong tuần vượt e1RM tốt nhất mọi tuần trước (pre-week)
  const preBest = new Map();
  const weekBest = new Map();
  for (const l of doneLogs) {
    const day = l.day || vnDateISO(l.logged_at);
    const exId = l.exercise_id || itemMap.get(l.block_item_id)?.exercise_id;
    const kg = Number(l.load_kg) || 0;
    const reps = Number(l.reps) || 0;
    if (!exId || kg <= 0 || reps <= 0) continue;
    const val = round1(e1rm(kg, reps));
    if (day < weekStart) {
      const prev = preBest.get(exId) || 0;
      if (val > prev) preBest.set(exId, val);
    } else if (inWeek(day)) {
      const cur = weekBest.get(exId);
      if (!cur || val > cur.e1rm) weekBest.set(exId, { e1rm: val, loadKg: kg, reps, day });
    }
  }

  const trackedSet = new Set(effTracked);
  const rawPrs = [];
  for (const [exId, cur] of weekBest.entries()) {
    const prev = preBest.get(exId) || 0;
    if (prev > 0 && cur.e1rm > prev) {
      const ex = exById.get(exId);
      rawPrs.push({
        exerciseId: exId,
        name: ex?.name_en || ex?.name_vi || 'Bài tập',
        e1rm: cur.e1rm,
        prevBest: prev,
        delta: round1(cur.e1rm - prev),
        loadKg: cur.loadKg,
        reps: cur.reps,
        isTracked: trackedSet.has(exId),
      });
    }
  }
  rawPrs.sort((a, b) => (b.isTracked ? 1 : 0) - (a.isTracked ? 1 : 0) || b.delta - a.delta);
  const newPrs = rawPrs.slice(0, 3);

  // Huy hiệu đạt trong tuần (bỏ qua các mã bước chân cũ đã gỡ)
  const badgesEarned = (achievements || [])
    .filter((a) => a.earned_at && inWeek(vnDateISO(a.earned_at)) && !/^steps_/.test(String(a.code || '')))
    .map((a) => {
      const b = badgeMap.get(a.code);
      return {
        code: a.code,
        group: b?.group || a.code,
        name: b?.name || a.code,
        desc: b?.desc || '',
        image: b ? badgeImage(b) : null,
        earnedAt: a.earned_at,
      };
    });

  // Nhóm cơ tập nhiều nhất
  const muscleStats = countSetsByMuscle({
    logs: weekLogs.map((l) => ({ ...l, day: l._day })),
    items,
    exById,
    from: weekStart,
    to: weekEnd,
  });

  // Số ngày đủ mục tiêu ăn/protein trong tuần (nếu có target & meal_slots)
  let proteinGoalDays = null;
  if (effTarget?.protein_g && slotsCount > 0) {
    const onByDay = new Map();
    for (const c of (checks || [])) {
      if (inWeek(c.check_date) && c.level === 'on') {
        onByDay.set(c.check_date, (onByDay.get(c.check_date) || 0) + 1);
      }
    }
    proteinGoalDays = [...onByDay.values()].filter((cnt) => cnt >= slotsCount).length;
  }

  const avgSteps = null;

  const hasActivity = plannedCount > 0 || completedCount > 0 || weekLogs.length > 0;
  const streak = hasActivity ? computeWorkoutStreak(allWorkoutDays, weekEnd) : 0;

  return {
    weekStart,
    weekEnd,
    weekLabel: weekRangeLabel(weekStart),
    hasActivity,
    plannedCount,
    completedCount,
    streak,
    totalVolumeKg,
    volumeEq: tonnageEquivalent(totalVolumeKg),
    totalKm,
    distEq: distanceEquivalent(totalKm),
    newPrs,
    badgesEarned,
    topMuscle: muscleStats.topMuscle,
    muscleStats,
    proteinGoalDays,
    avgSteps,
  };
}

/**
 * DINO-065 — 3 vòng tuần hiện tại: Tập (buổi xong / buổi kế hoạch), Ăn (ngày đủ bữa hoặc kcal ±10% / 7), Check-in (0/1 hoặc % chỉ số hằng ngày).
 */
export function weekRings({
  weekStart = null,
  now = new Date(),
  sessions = [],
  feedback = [],
  doneIds = null,
  checks = [],
  slotsCount = 0,
  kcalLogs = [],
  checkins = [],
  dailyMetrics = [],
} = {}) {
  const ws = weekStart || mondayOf(vnDateISO(now));
  const we = addDays(ws, 6);
  const prevMon = addDays(ws, -7);
  const inWeek = (iso) => Boolean(iso && iso >= ws && iso <= we);

  const resolvedDone = doneIds != null
    ? doneIds
    : (feedback || []).filter((f) => f && f.completed).map((f) => f.session_id);
  const doneSet = resolvedDone instanceof Set ? resolvedDone : new Set(resolvedDone || []);

  // 1. Vòng Tập
  const planned = (sessions || []).filter((s) => s && !s.adhoc && inWeek(s.scheduled_on));
  const donePlanned = planned.filter((s) => doneSet.has(s.id)).length;
  const doneAdhoc = (sessions || []).filter((s) => s && s.adhoc && doneSet.has(s.id) && inWeek(s.scheduled_on)).length;
  const trainDone = donePlanned + doneAdhoc;
  const trainTarget = planned.length;
  const trainPct = trainTarget > 0 ? Math.min(1, trainDone / trainTarget) : (trainDone > 0 ? 1 : 0);
  const trainText = trainTarget > 0 ? `${trainDone}/${trainTarget} buổi` : `${trainDone} buổi`;

  // 2. Vòng Ăn
  const eatDays = new Set();
  if (slotsCount > 0) {
    const byDay = new Map();
    for (const c of (checks || [])) {
      if (c && inWeek(c.check_date) && c.level === 'on') {
        byDay.set(c.check_date, (byDay.get(c.check_date) || 0) + 1);
      }
    }
    for (const [d, cnt] of byDay.entries()) {
      if (cnt >= slotsCount) eatDays.add(d);
    }
  }
  for (const k of (kcalLogs || [])) {
    if (!k || !inWeek(k.day)) continue;
    const target = Number(k.targetKcal) || 0;
    const val = Number(k.kcal) || 0;
    if (target > 0 && Math.abs(val - target) <= target * 0.1) eatDays.add(k.day);
  }
  const eatDone = Math.min(7, eatDays.size);
  const eatPct = Math.min(1, eatDone / 7);
  const eatText = `${eatDone}/7 ngày ăn`;

  // 3. Vòng Check-in (tuần này đã gửi hoặc % chỉ số hằng ngày nếu có)
  let ciDone = 0;
  let ciTarget = 1;
  let ciPct = 0;
  let ciText = 'Chưa check-in';
  const validDaily = (dailyMetrics || []).filter((m) => m && inWeek(m.day || m.date));
  if (validDaily.length > 0) {
    const uniq = new Set(validDaily.map((m) => m.day || m.date)).size;
    ciDone = Math.min(7, uniq);
    ciTarget = 7;
    ciPct = Math.min(1, ciDone / 7);
    ciText = `Chỉ số ${Math.round(ciPct * 100)}%`;
  } else {
    const submitted = (checkins || []).some((ci) => {
      if (!ci) return false;
      if (ci.week_start === ws) return true;
      const createdDay = ci.created_at ? vnDateISO(ci.created_at) : '';
      return (createdDay && inWeek(createdDay)) || (ci.week_start === prevMon && createdDay && createdDay >= ws);
    });
    ciDone = submitted ? 1 : 0;
    ciTarget = 1;
    ciPct = submitted ? 1 : 0;
    ciText = submitted ? 'Check-in xong' : 'Chưa check-in';
  }

  const rings = [
    { key: 'train', label: 'Tập', done: trainDone, target: trainTarget, pct: trainPct, text: trainText },
    { key: 'eat', label: 'Ăn', done: eatDone, target: 7, pct: eatPct, text: eatText },
    { key: 'checkin', label: 'Check-in', done: ciDone, target: ciTarget, pct: ciPct, text: ciText },
  ];
  return {
    weekStart: ws,
    weekEnd: we,
    rings,
    summaryText: rings.map((r) => r.text).join(' · '),
  };
}

export function formatWeekRingsText(ringsOrData) {
  const list = Array.isArray(ringsOrData) ? ringsOrData : (ringsOrData?.rings || []);
  return list.map((r) => r.text).filter(Boolean).join(' · ');
}

/** DINO-065 — Phân mức ô lịch nhiệt 12 tuần: 0 nghỉ, 1 nhẹ, 2 vừa, 3 nặng. */
export function heatmapCellLevel({ sets = 0, volumeKg = 0, km = 0, maxRpe = 0, hasCompletedSession = false } = {}) {
  const s = Number(sets) || 0;
  const vol = Number(volumeKg) || 0;
  const dKm = Number(km) || 0;
  const rpe = Number(maxRpe) || 0;
  if (s <= 0 && vol <= 0 && dKm <= 0 && !hasCompletedSession) return 0;
  if (s >= 16 || vol >= 6000 || dKm >= 12 || rpe >= 8.5) return 3;
  if (s >= 8 || vol >= 2000 || dKm >= 5 || rpe >= 7.5) return 2;
  return 1;
}

/**
 * DINO-065 — Dựng lưới 12 tuần (12 cột × 7 hàng T2→CN) kết thúc ở tuần hiện tại.
 */
export function buildHeatmap12Weeks({
  sessions = [],
  feedback = [],
  doneIds = null,
  logs = [],
  items = [],
  now = new Date(),
} = {}) {
  const today = vnDateISO(now);
  const curMon = mondayOf(today);
  const startDate = addDays(curMon, -11 * 7);
  const endDate = addDays(curMon, 6);

  const resolvedDone = doneIds != null
    ? doneIds
    : (feedback || []).filter((f) => f && f.completed).map((f) => f.session_id);
  const doneSet = resolvedDone instanceof Set ? resolvedDone : new Set(resolvedDone || []);
  const fbBySess = new Map((feedback || []).map((f) => [f.session_id, f]));
  const itemById = new Map((items || []).map((i) => [i.id, i]));

  const dayMap = new Map();
  const ensure = (d) => {
    if (!dayMap.has(d)) dayMap.set(d, { sets: 0, volumeKg: 0, distM: 0, maxRpe: 0, titles: [], hasCompletedSession: false });
    return dayMap.get(d);
  };

  for (const s of (sessions || [])) {
    if (!s?.scheduled_on || s.scheduled_on < startDate || s.scheduled_on > endDate) continue;
    if (!doneSet.has(s.id)) continue;
    const rec = ensure(s.scheduled_on);
    rec.hasCompletedSession = true;
    if (s.title) rec.titles.push(s.title);
    const fb = fbBySess.get(s.id);
    const rpe = Number(fb?.session_rpe) || 0;
    if (rpe > rec.maxRpe) rec.maxRpe = rpe;
  }

  for (const l of (logs || [])) {
    if (!l || l.done === false) continue;
    const d = l.day || (l.logged_at ? vnDateISO(l.logged_at) : '');
    if (!d || d < startDate || d > endDate) continue;
    const rec = ensure(d);
    const kg = Number(l.load_kg) || 0;
    const reps = Number(l.reps) || 0;
    const dm = Number(l.distance_m) || 0;
    const rpe = Number(l.rpe) || 0;
    if (dm > 0) rec.distM += dm;
    else if (reps > 0 || kg > 0 || itemById.has(l.block_item_id)) {
      rec.sets += 1;
      if (kg > 0 && reps > 0) rec.volumeKg += kg * reps;
    }
    if (rpe > rec.maxRpe) rec.maxRpe = rpe;
  }

  const cells = [];
  for (let w = 0; w < 12; w++) {
    for (let dIdx = 0; dIdx < 7; dIdx++) {
      const date = addDays(startDate, w * 7 + dIdx);
      const rec = dayMap.get(date);
      const km = rec ? Math.round((rec.distM / 1000) * 10) / 10 : 0;
      const volumeKg = rec ? Math.round(rec.volumeKg) : 0;
      const level = rec ? heatmapCellLevel({
        sets: rec.sets,
        volumeKg,
        km,
        maxRpe: rec.maxRpe,
        hasCompletedSession: rec.hasCompletedSession,
      }) : 0;
      cells.push({
        date,
        weekIdx: w,
        dayIdx: dIdx,
        level,
        sets: rec?.sets || 0,
        volumeKg,
        km,
        maxRpe: rec?.maxRpe || 0,
        titles: rec?.titles || [],
        isToday: date === today,
        isFuture: date > today,
      });
    }
  }
  return { startDate, endDate, today, weeks: 12, cells };
}

/**
 * DINO-065 — e1RM bài chính gần nhất và mũi tên so với 2 tuần trước.
 */
export function computeMainLiftTrend({
  logs = [],
  items = [],
  exById = new Map(),
  today = vnDateISO(new Date()),
  getName = (ex) => ex?.name_en || ex?.name_vi || 'Bài chính',
} = {}) {
  const from28 = addDays(today, -27);
  const recentCut = addDays(today, -13);
  const itemById = new Map((items || []).map((i) => [i.id, i]));
  const mainExIds = new Set(
    (items || [])
      .filter((i) => i?.progression_rule?.main === true && i.exercise_id)
      .map((i) => i.exercise_id),
  );

  const byEx = new Map();
  for (const l of (logs || [])) {
    if (!l || l.done === false) continue;
    const d = l.day || (l.logged_at ? vnDateISO(l.logged_at) : '');
    if (!d || d < from28 || d > today) continue;
    const kg = Number(l.load_kg) || 0;
    const reps = Number(l.reps) || 0;
    if (kg <= 0 || reps <= 0) continue;
    const exId = l.exercise_id || itemById.get(l.block_item_id)?.exercise_id;
    if (!exId) continue;
    const val = round1(e1rm(kg, reps));
    if (!byEx.has(exId)) byEx.set(exId, { count: 0, recent: 0, prev: 0, latestDay: '' });
    const st = byEx.get(exId);
    st.count += 1;
    if (d >= recentCut) {
      if (val > st.recent) st.recent = val;
    } else if (val > st.prev) {
      st.prev = val;
    }
    if (d > st.latestDay) st.latestDay = d;
  }

  let pickedId = null;
  for (const id of mainExIds) {
    const st = byEx.get(id);
    if (st && (st.recent > 0 || st.prev > 0)) { pickedId = id; break; }
  }
  if (!pickedId) {
    let bestCount = 0;
    for (const [id, st] of byEx.entries()) {
      if (st.count > bestCount && st.recent > 0) { bestCount = st.count; pickedId = id; }
    }
  }
  if (!pickedId) return null;
  const st = byEx.get(pickedId);
  const latestE1rm = st.recent || st.prev;
  const prevE1rm = st.prev || null;
  let arrow = '—';
  let delta = null;
  if (st.recent > 0 && st.prev > 0) {
    delta = round1(st.recent - st.prev);
    arrow = delta > 0.5 ? '↑' : (delta < -0.5 ? '↓' : '—');
  }
  return {
    exerciseId: pickedId,
    name: getName(exById.get(pickedId)),
    latestE1rm,
    prevE1rm,
    delta,
    arrow,
  };
}
