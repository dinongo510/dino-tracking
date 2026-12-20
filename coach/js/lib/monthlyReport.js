// DINO-072 — Gom số liệu báo cáo tháng cho khách (hàm thuần, test được bằng Node)
import { e1rm } from './formulas.js';
import { exName } from './exercises.js';
import { vnDateISO, heatmapCellLevel } from './weekly.js';

export function monthDateRange(monthKey) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(monthKey || '').trim());
  const now = new Date();
  const y = m ? Number(m[1]) : now.getUTCFullYear();
  const mo = m ? Math.max(1, Math.min(12, Number(m[2]))) : (now.getUTCMonth() + 1);
  const key = `${y}-${String(mo).padStart(2, '0')}`;
  const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const monthStart = `${key}-01`;
  const monthEnd = `${key}-${String(lastDay).padStart(2, '0')}`;
  const prevDate = new Date(Date.UTC(y, mo - 2, 1));
  const prevMonthKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;
  return {
    monthKey: key,
    year: y,
    month: mo,
    daysInMonth: lastDay,
    monthStart,
    monthEnd,
    prevMonthKey,
    labelVi: `Tháng ${mo}/${y}`,
  };
}

export function previousMonthKeyFromNow(now = new Date()) {
  const vnToday = vnDateISO(now);
  const [y, m] = vnToday.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function isMonthlyReminderDay(now = new Date()) {
  const vnToday = vnDateISO(now);
  return vnToday.endsWith('-01');
}

export function computeMonthlyReminder({ now = new Date(), clients = [], sentReports = [] } = {}) {
  if (!isMonthlyReminderDay(now)) return null;
  const targetMonth = previousMonthKeyFromNow(now);
  const sentSet = new Set(
    (sentReports || [])
      .filter((r) => r?.status === 'sent' && r?.month_key === targetMonth)
      .map((r) => r.client_id),
  );
  const missingClients = (clients || []).filter((c) => c?.id && c.status !== 'paused' && c.status !== 'ended' && !sentSet.has(c.id));
  if (!missingClients.length) return null;
  const { labelVi } = monthDateRange(targetMonth);
  return {
    monthKey: targetMonth,
    labelVi,
    count: missingClients.length,
    missingClients,
    message: `Soạn báo cáo tháng cho ${missingClients.length} khách`,
  };
}

const round1 = (n) => Math.round(Number(n) * 10) / 10;

function pickClosestPhotosInMonth(photos = [], monthStart, monthEnd) {
  const inMonth = (photos || [])
    .filter((p) => p?.taken_on && p.taken_on >= monthStart && p.taken_on <= monthEnd)
    .sort((a, b) => a.taken_on.localeCompare(b.taken_on));
  if (inMonth.length < 2) {
    // Fallback: ảnh trước hoặc trong tháng sớm nhất vs ảnh cuối tháng nếu đủ >= 2 mốc cùng góc
    const upToEnd = (photos || [])
      .filter((p) => p?.taken_on && p.taken_on <= monthEnd)
      .sort((a, b) => a.taken_on.localeCompare(b.taken_on));
    return pairByAngle(upToEnd);
  }
  return pairByAngle(inMonth);
}

function pairByAngle(sortedPhotos) {
  const pairs = {};
  for (const ang of ['front', 'side', 'back']) {
    const list = sortedPhotos.filter((p) => p.angle === ang && p.storage_path);
    if (list.length >= 2 && list[0].taken_on !== list[list.length - 1].taken_on) {
      pairs[ang] = { a: list[0], b: list[list.length - 1] };
    }
  }
  return pairs;
}

/**
 * Tổng hợp đầy đủ số liệu báo cáo tháng cho 1 khách hàng.
 */
export function buildMonthlyReportSummary({
  monthKey,
  sessions = [],
  feedbacks = [],
  logs = [],
  blocks = [],
  items = [],
  exercises = [],
  measurements = [],
  scans = [],
  checkins = [],
  mealSlots = [],
  mealChecks = [],
  photos = [],
  trackedLifts = [],
} = {}) {
  const range = monthDateRange(monthKey);
  const { monthStart, monthEnd, daysInMonth } = range;

  const exMap = exercises instanceof Map ? exercises : new Map((exercises || []).map((e) => [e.id, e]));
  const sessInMonth = (sessions || []).filter((s) => s?.scheduled_on && s.scheduled_on >= monthStart && s.scheduled_on <= monthEnd);
  const planned = sessInMonth.filter((s) => !s.adhoc);
  const fbDoneSet = new Set((feedbacks || []).filter((f) => f?.completed).map((f) => f.session_id));

  const blkMap = new Map((blocks || []).map((b) => [b.id, b.session_id]));
  const itemMap = new Map((items || []).map((it) => [it.id, it]));

  let totalSets = 0;
  let totalTonnageKg = 0;
  let totalRunKm = 0;
  const setsByExCount = new Map();
  const dailyMap = new Map();
  const monthExBestE1rm = new Map(); // exId -> { best, first, last, firstDay, lastDay }
  const preMonthBestE1rm = new Map(); // exId -> best before monthStart

  for (const l of logs || []) {
    if (!l || l.done === false) continue;
    const it = itemMap.get(l.block_item_id);
    const sid = it ? blkMap.get(it.block_id) : null;
    const sObj = sid ? sessions.find((x) => x.id === sid) : null;
    const day = vnDateISO(l.logged_at) || sObj?.scheduled_on || '';
    if (!day) continue;

    const exId = l.exercise_id || it?.exercise_id || null;
    const kg = Number(l.load_kg) || 0;
    const reps = Number(l.reps) || 0;
    const est = (kg > 0 && reps > 0) ? e1rm(kg, reps) : 0;

    if (day < monthStart) {
      if (exId && est > (preMonthBestE1rm.get(exId) || 0)) preMonthBestE1rm.set(exId, est);
      continue;
    }
    if (day > monthEnd) continue;

    totalSets += 1;
    if (kg > 0 && reps > 0) totalTonnageKg += kg * reps;
    const km = (Number(l.distance_m) || 0) / 1000;
    if (km > 0) totalRunKm += km;

    const dEntry = dailyMap.get(day) || { sets: 0, km: 0, tonnage: 0 };
    dEntry.sets += 1;
    dEntry.km += km;
    if (kg > 0 && reps > 0) dEntry.tonnage += kg * reps;
    dailyMap.set(day, dEntry);

    if (exId && est > 0) {
      setsByExCount.set(exId, (setsByExCount.get(exId) || 0) + 1);
      const cur = monthExBestE1rm.get(exId) || { best: 0, first: est, last: est, firstDay: day, lastDay: day };
      if (day < cur.firstDay || (day === cur.firstDay && est > cur.first)) {
        cur.first = est;
        cur.firstDay = day;
      }
      if (day > cur.lastDay || (day === cur.lastDay && est >= cur.last)) {
        cur.last = est;
        cur.lastDay = day;
      }
      if (est > cur.best) cur.best = est;
      monthExBestE1rm.set(exId, cur);
    }
  }

  const completedPlanned = planned.filter((s) => fbDoneSet.has(s.id)).length;
  const completedAny = sessInMonth.filter((s) => fbDoneSet.has(s.id)).length || dailyMap.size;
  const adherencePct = planned.length ? Math.round((completedPlanned / planned.length) * 100) : null;

  // PR mới đạt trong tháng
  const prs = [];
  for (const [exId, stat] of monthExBestE1rm.entries()) {
    const prev = preMonthBestE1rm.get(exId) || 0;
    if (prev > 0 && stat.best > prev + 0.5) {
      prs.push({
        exercise_id: exId,
        name: exName(exMap.get(exId)) || 'Bài tập',
        prevKg: round1(prev),
        newKg: round1(stat.best),
        deltaKg: round1(stat.best - prev),
      });
    }
  }
  prs.sort((a, b) => b.deltaKg - a.deltaKg);

  // e1RM bài chính (ưu tiên bài coach chọn trong trackedLifts, fallback bài tập nhiều nhất)
  let mainLift = null;
  const trackedIds = (trackedLifts || []).map((t) => t.exercise_id).filter((id) => monthExBestE1rm.has(id));
  const pickedExId = trackedIds[0] || [...setsByExCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  if (pickedExId && monthExBestE1rm.has(pickedExId)) {
    const st = monthExBestE1rm.get(pickedExId);
    const startKg = round1(preMonthBestE1rm.get(pickedExId) || st.first);
    const endKg = round1(st.last);
    mainLift = {
      exercise_id: pickedExId,
      name: exName(exMap.get(pickedExId)) || 'Bài chính',
      startKg,
      endKg,
      deltaKg: round1(endKg - startKg),
    };
  }

  // Cân TB tuần đầu vs tuần cuối tháng
  const monthMeas = (measurements || [])
    .filter((m) => m?.measured_on && m.measured_on >= monthStart && m.measured_on <= monthEnd)
    .sort((a, b) => a.measured_on.localeCompare(b.measured_on));
  const wMeas = monthMeas.filter((m) => m.weight_kg != null);
  const week1End = `${range.monthKey}-07`;
  const lastWeekStart = `${range.monthKey}-${String(Math.max(1, daysInMonth - 6)).padStart(2, '0')}`;
  const wStartArr = wMeas.filter((m) => m.measured_on <= week1End);
  const wEndArr = wMeas.filter((m) => m.measured_on >= lastWeekStart);
  const avgOf = (arr, k) => (arr.length ? round1(arr.reduce((s, x) => s + Number(x[k] || 0), 0) / arr.length) : null);
  const weightStartKg = avgOf(wStartArr.length ? wStartArr : wMeas.slice(0, 1), 'weight_kg');
  const weightEndKg = avgOf(wEndArr.length ? wEndArr : wMeas.slice(-1), 'weight_kg');
  const weightDeltaKg = (weightStartKg != null && weightEndKg != null) ? round1(weightEndKg - weightStartKg) : null;

  // Số đo / InBody trong tháng
  const monthScans = (scans || [])
    .filter((s) => s?.scanned_on && s.scanned_on >= monthStart && s.scanned_on <= monthEnd)
    .sort((a, b) => a.scanned_on.localeCompare(b.scanned_on));
  const latestScan = monthScans[monthScans.length - 1] || null;
  const firstWaist = monthMeas.find((m) => m.waist_cm != null)?.waist_cm ?? null;
  const lastWaist = [...monthMeas].reverse().find((m) => m.waist_cm != null)?.waist_cm ?? null;

  // Check-in & 3 vòng tuần trung bình
  const monthCheckins = (checkins || [])
    .filter((c) => c?.week_start && c.week_start >= `${range.prevMonthKey}-20` && c.week_start <= monthEnd)
    .filter((c) => (c.created_at ? vnDateISO(c.created_at) : c.week_start).slice(0, 7) === range.monthKey || c.week_start.slice(0, 7) === range.monthKey)
    .sort((a, b) => String(a.week_start).localeCompare(String(b.week_start)));

  const eatMonthChecks = (mealChecks || []).filter((c) => c?.check_date && c.check_date >= monthStart && c.check_date <= monthEnd && (c.done !== false && c.level !== 'miss'));
  const eatTargetDays = mealSlots.length > 0 ? Math.min(daysInMonth, Math.round((eatMonthChecks.length / mealSlots.length) * 10) / 10) : 0;
  const avgEatPct = mealSlots.length > 0 ? Math.min(100, Math.round((eatMonthChecks.length / (mealSlots.length * daysInMonth)) * 100)) : 0;
  const expectedWeeks = Math.max(1, Math.round(daysInMonth / 7));
  const avgCiPct = Math.min(100, Math.round((monthCheckins.length / expectedWeeks) * 100));
  const avgTrainPct = adherencePct ?? (completedAny > 0 ? Math.min(100, Math.round((completedAny / (expectedWeeks * 3)) * 100)) : 0);

  const avgRings = [
    { key: 'train', label: 'Tập', pct: (avgTrainPct || 0) / 100, text: `${avgTrainPct || 0}%` },
    { key: 'eat', label: 'Ăn', pct: (avgEatPct || 0) / 100, text: mealSlots.length ? `${Math.round(eatTargetDays)}/${daysInMonth} ngày` : '—' },
    { key: 'checkin', label: 'Check-in', pct: (avgCiPct || 0) / 100, text: `${monthCheckins.length}/${expectedWeeks} tuần` },
  ];

  // Lịch nhiệt tháng (từng ngày 01..cuối tháng)
  const calendarDays = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${range.monthKey}-${String(d).padStart(2, '0')}`;
    const info = dailyMap.get(iso) || { sets: 0, km: 0, tonnage: 0 };
    calendarDays.push({
      date: iso,
      day: d,
      sets: info.sets,
      km: round1(info.km),
      level: heatmapCellLevel({ sets: info.sets, km: info.km, hasCompleted: info.sets > 0 }),
    });
  }

  const photoPairs = pickClosestPhotosInMonth(photos, monthStart, monthEnd);
  const checkinHighlights = monthCheckins.slice(-4).map((c) => ({
    week_start: c.week_start,
    avg_weight_kg: c.avg_weight_kg ?? null,
    energy: c.energy_score ?? c.energy ?? null,
    sleep_hours: c.sleep_hrs ?? c.sleep_hours ?? null,
    hardest: c.hardest || null,
    client_note: c.client_note || null,
  }));

  return {
    monthKey: range.monthKey,
    labelVi: range.labelVi,
    sessionsCompleted: completedAny,
    sessionsPlanned: planned.length,
    adherencePct,
    totalSets,
    totalTonnageKg: Math.round(totalTonnageKg),
    totalRunKm: round1(totalRunKm),
    prs: prs.slice(0, 5),
    mainLift,
    weightStartKg,
    weightEndKg,
    weightDeltaKg,
    waistStartCm: firstWaist != null ? round1(firstWaist) : null,
    waistEndCm: lastWaist != null ? round1(lastWaist) : null,
    inbody: latestScan ? {
      scanned_on: latestScan.scanned_on,
      weight_kg: latestScan.weight_kg ?? null,
      smm_kg: latestScan.smm_kg ?? null,
      pbf_pct: latestScan.pbf_pct ?? null,
    } : null,
    avgRings,
    calendarDays,
    photoPairs,
    checkinHighlights,
  };
}
