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
  const effTarget = target || (targets || []).find((t) => !t.effective_from || t.effective_from <= weekEnd) || targets?.[0] || null;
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

  // Huy hiệu đạt trong tuần
  const badgesEarned = (achievements || [])
    .filter((a) => a.earned_at && inWeek(vnDateISO(a.earned_at)))
    .map((a) => {
      const b = badgeMap.get(a.code);
      const grp = b ? GROUPS[b.group] : null;
      return {
        code: a.code,
        group: b?.group || '',
        name: b?.name || a.code,
        desc: b?.desc || '',
        image: b ? badgeImage(b) : (grp?.image || '/coach/img/art/eq/huy-chuong.webp'),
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

  // Bước chân trung bình/ngày trong tuần (nếu có dữ liệu)
  const stepRows = (dailySteps || []).filter((s) => inWeek(s.day) && Number(s.steps) > 0);
  const avgSteps = stepRows.length
    ? Math.round(stepRows.reduce((a, b) => a + Number(b.steps), 0) / stepRows.length)
    : null;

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
