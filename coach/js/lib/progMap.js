// DINO-060 — Bản đồ tăng tiến (thuần, test được bằng Node) + mẫu tăng tiến + dòng "Tuần này" phía khách
import { exName } from './exercises.js';

export const PROG_PRESET_KEY = 'dcoach_prog_presets';

export const PROG_PRESET_OPTIONS = [
  ['linear', 'Tuyến tính (3×12 → 4×10 → 4×8)'],
  ['wave', 'Sóng 3 tuần + giảm tải'],
  ['rpe_ramp', 'Giữ lần, tăng RPE (6,5 → 9)'],
  ['keep', 'Giữ nguyên'],
];

const LINEAR_BASE_6 = [
  [3, 12, 7],
  [3, 12, 7.5],
  [4, 10, 7.5],
  [4, 10, 8],
  [4, 8, 8.5],
  [4, 8, 8.5],
];

const roundHalf = (n) => Math.round(Number(n) * 2) / 2;

export function intensityTone(rpe) {
  if (rpe == null || rpe === '') return 'light';
  const v = Number(rpe);
  if (!Number.isFinite(v)) return 'light';
  if (v >= 8.5) return 'heavy';
  if (v >= 7.5) return 'med';
  return 'light';
}

/**
 * Sinh mảng [[sets, reps, rpe], ...] độ dài `weeks` cho từng mẫu tăng tiến.
 * Hỗ trợ co giãn mượt cho giai đoạn 4, 6, 8, 12... tuần.
 */
export function generatePresetScheme(presetKey, weeks, {
  baseSets = 3,
  baseReps = 10,
  baseRpe = 7.5,
  customWeeks = null,
} = {}) {
  const n = Math.max(1, Math.min(24, Number(weeks) || 4));
  const s0 = Math.max(1, Number(baseSets) || 3);
  const r0 = Math.max(1, Number(baseReps) || 10);
  const rpe0 = baseRpe != null && Number.isFinite(Number(baseRpe)) ? Number(baseRpe) : 7.5;

  if (presetKey === 'linear') {
    return Array.from({ length: n }, (_, i) => {
      const idx = n === 1 ? 0 : Math.min(5, Math.floor((i * 6) / n));
      return [...LINEAR_BASE_6[idx]];
    });
  }

  if (presetKey === 'wave') {
    const peakSets = s0 + 1;
    const deloadSets = Math.max(1, Math.round(peakSets * 0.6)); // giảm ~40% số hiệp
    const deloadRpe = Math.max(5, roundHalf(8.5 - 2)); // RPE - 2
    return Array.from({ length: n }, (_, i) => {
      const c = i % 4;
      if (c === 0) return [s0, r0, 7];
      if (c === 1) return [peakSets, r0, 7.5];
      if (c === 2) return [peakSets, r0, 8.5];
      return [deloadSets, r0, deloadRpe];
    });
  }

  if (presetKey === 'rpe_ramp') {
    const sets = Math.max(1, Number(baseSets) || 3);
    const reps = Math.max(1, Number(baseReps) || 10);
    return Array.from({ length: n }, (_, i) => {
      const ratio = n === 1 ? 0 : i / (n - 1);
      const rpe = roundHalf(6.5 + ratio * 2.5);
      return [sets, reps, rpe];
    });
  }

  if (String(presetKey || '').startsWith('custom:') && Array.isArray(customWeeks) && customWeeks.length) {
    return Array.from({ length: n }, (_, i) => {
      const idx = n === 1 ? 0 : Math.min(customWeeks.length - 1, Math.floor((i * customWeeks.length) / n));
      const row = customWeeks[idx] || [s0, r0, rpe0];
      return [Number(row[0]) || s0, Number(row[1]) || r0, row[2] != null ? Number(row[2]) : rpe0];
    });
  }

  return Array.from({ length: n }, () => [s0, r0, rpe0]);
}

export function presetIntentSuggestion(presetKey, weeks, customName = '') {
  const n = Math.max(1, Number(weeks) || 4);
  if (presetKey === 'linear') return `Tuyến tính ${n} tuần: 3×12 → 4×10 → 4×8, tăng dần cường độ.`;
  if (presetKey === 'wave') return `Sóng 3 tuần tăng tải + tuần giảm tải (-40% hiệp, RPE -2) trong ${n} tuần.`;
  if (presetKey === 'rpe_ramp') return `Giữ 3×10, tăng dần RPE từ 6,5 lên 9 trong ${n} tuần.`;
  if (String(presetKey || '').startsWith('custom:') && customName) return `Áp dụng mẫu "${customName}" (${n} tuần).`;
  return `Duy trì khối lượng ổn định trong ${n} tuần.`;
}

export function readCustomProgPresets(store = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const arr = JSON.parse(store?.getItem(PROG_PRESET_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter((x) => x && x.id && x.name && Array.isArray(x.weeks)) : [];
  } catch { return []; }
}

export function saveCustomProgPreset(name, weeks, store = typeof localStorage !== 'undefined' ? localStorage : null) {
  const cleanName = String(name || '').trim();
  if (!cleanName || !Array.isArray(weeks) || !weeks.length) return null;
  const list = readCustomProgPresets(store);
  const entry = { id: `custom_${Date.now()}`, name: cleanName, weeks };
  const next = [entry, ...list.filter((x) => x.name !== cleanName)].slice(0, 12);
  try { store?.setItem(PROG_PRESET_KEY, JSON.stringify(next)); } catch { /* */ }
  return entry;
}

/**
 * Xây dữ liệu bảng Bản đồ tăng tiến cho 1 phase:
 * Hàng = từng bài theo buổi (dựa trên tuần đầu tiên có dữ liệu của mỗi day_no), cột = tuần 1..weeks.
 */
export function buildProgressionRows(phase, exById = new Map()) {
  const totalWeeks = Math.max(1, Number(phase?.weeks) || 1);
  const sessions = [...(phase?.sessions || [])].filter((s) => !s.adhoc);
  const byDay = new Map();
  for (const s of sessions) {
    const d = Number(s.day_no) || 1;
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(s);
  }
  const dayKeys = [...byDay.keys()].sort((a, b) => a - b);
  const letterOf = (idx) => String.fromCharCode(65 + (idx % 26));

  const rows = [];
  const weeklySets = Array(totalWeeks).fill(0);

  dayKeys.forEach((dayNo, dayIdx) => {
    const daySessions = byDay.get(dayNo).sort((a, b) => (a.week_no || 1) - (b.week_no || 1));
    const sessByWeek = new Map();
    for (const s of daySessions) {
      if (!sessByWeek.has(s.week_no)) sessByWeek.set(s.week_no, s);
    }
    const anchorSess = sessByWeek.get(1) || daySessions[0];
    if (!anchorSess) return;
    const dayTag = `Buổi ${letterOf(dayIdx)} · ${anchorSess.title || `Ngày ${dayNo}`}`;

    // Liệt kê slot bài tập từ buổi neo + bổ sung bài nào mới xuất hiện ở tuần sau
    const flattenItems = (sess) => {
      const list = [];
      for (const b of sess?.blocks || []) {
        for (const it of b?.items || []) list.push({ block: b, item: it });
      }
      return list;
    };

    const anchorFlat = flattenItems(anchorSess);
    const seenOccByWeek = new Map();
    const weekSlotsByW = new Map();
    for (let w = 1; w <= totalWeeks; w += 1) {
      const ws = sessByWeek.get(w);
      if (!ws) continue;
      const flat = flattenItems(ws);
      const occ = new Map();
      const slotted = flat.map(({ block, item }) => {
        const k = item.exercise_id;
        const c = (occ.get(k) || 0) + 1;
        occ.set(k, c);
        return { slotKey: `${k}#${c}`, block, item, session: ws };
      });
      weekSlotsByW.set(w, new Map(slotted.map((x) => [x.slotKey, x])));
      seenOccByWeek.set(w, slotted);
    }

    const anchorOcc = new Map();
    const rowDefs = [];
    const knownSlots = new Set();
    for (const { block, item } of anchorFlat) {
      const k = item.exercise_id;
      const c = (anchorOcc.get(k) || 0) + 1;
      anchorOcc.set(k, c);
      const slotKey = `${k}#${c}`;
      knownSlots.add(slotKey);
      rowDefs.push({ slotKey, exerciseId: k, blockOrder: block.order_no, itemOrder: item.order_no, item });
    }
    for (let w = 1; w <= totalWeeks; w += 1) {
      for (const sl of seenOccByWeek.get(w) || []) {
        if (!knownSlots.has(sl.slotKey)) {
          knownSlots.add(sl.slotKey);
          rowDefs.push({ slotKey: sl.slotKey, exerciseId: sl.item.exercise_id, blockOrder: sl.block.order_no, itemOrder: sl.item.order_no, item: sl.item });
        }
      }
    }

    for (const def of rowDefs) {
      const ex = exById instanceof Map ? exById.get(def.exerciseId) : null;
      const name = ex ? exName(ex) : 'Bài tập';
      const cells = [];
      let isMain = false;
      for (let w = 1; w <= totalWeeks; w += 1) {
        const hit = weekSlotsByW.get(w)?.get(def.slotKey) || null;
        if (hit) {
          const it = hit.item;
          if (it.progression_rule?.main) isMain = true;
          const sets = it.sets != null ? Number(it.sets) : null;
          if (sets) weeklySets[w - 1] += sets;
          cells.push({
            week: w,
            exists: true,
            itemId: it.id,
            blockId: hit.block.id,
            sessionId: hit.session.id,
            sets,
            reps_min: it.reps_min != null ? Number(it.reps_min) : null,
            reps_max: it.reps_max != null ? Number(it.reps_max) : null,
            target_rpe: it.target_rpe != null ? Number(it.target_rpe) : null,
            load_kg: it.load_kg != null ? Number(it.load_kg) : null,
            progression_rule: it.progression_rule || { type: 'none' },
            tone: intensityTone(it.target_rpe),
          });
        } else {
          cells.push({ week: w, exists: false, tone: 'light' });
        }
      }
      rows.push({
        rowId: `${dayNo}:${def.slotKey}`,
        dayNo,
        dayIdx,
        dayTag,
        sessionTitle: anchorSess.title || `Ngày ${dayNo}`,
        exerciseId: def.exerciseId,
        exerciseName: name,
        isMain,
        anchorItem: def.item,
        cells,
      });
    }
  });

  return { rows, weeklySets, totalWeeks };
}

/**
 * Dòng tóm tắt 1 dòng phía khách: "Tuần này: 4×10 · tăng số hiệp".
 * Chỉ trả về chuỗi khi có progression_rule.type === 'scheme' ở tuần tương ứng.
 */
export function clientWeekFocusLine(phase, week, sessions = []) {
  const w = Math.max(1, Number(week) || 1);
  const allItems = [];
  for (const s of sessions || []) {
    if (s?.adhoc) continue;
    for (const b of s?.blocks || []) {
      for (const it of b?.items || []) allItems.push(it);
    }
  }
  const schemeItems = allItems.filter((it) => it?.progression_rule?.type === 'scheme' && Array.isArray(it.progression_rule.weeks) && it.progression_rule.weeks.length);
  if (!schemeItems.length) return '';
  const target = schemeItems.find((it) => it.progression_rule?.main) || schemeItems[0];
  const wks = target.progression_rule.weeks;
  const cur = wks[w - 1] || wks[wks.length - 1];
  if (!Array.isArray(cur)) return '';
  const [cs, cr, crpe] = [Number(cur[0]) || 0, Number(cur[1]) || 0, cur[2] != null ? Number(cur[2]) : null];
  if (!cs || !cr) return '';

  let trend = 'xây nền kỹ thuật';
  if (w > 1 && Array.isArray(wks[w - 2])) {
    const [ps, pr, prpe] = [Number(wks[w - 2][0]) || 0, Number(wks[w - 2][1]) || 0, wks[w - 2][2] != null ? Number(wks[w - 2][2]) : null];
    if (cs < ps && ps > 0) trend = 'giảm tải phục hồi';
    else if (cs > ps) trend = 'tăng số hiệp';
    else if (cr < pr) trend = 'tăng cường độ';
    else if (crpe != null && prpe != null && crpe > prpe) trend = 'tăng RPE';
    else trend = 'duy trì khối lượng';
  } else if (phase?.handover_note) {
    const firstPart = String(phase.handover_note).split(/[.;\n]/)[0].trim();
    if (firstPart && firstPart.length <= 34) trend = firstPart[0].toLowerCase() + firstPart.slice(1);
  }
  const rpeStr = crpe != null ? ` · RPE ${String(crpe).replace('.', ',')}` : '';
  return `Tuần này: ${cs}×${cr}${rpeStr} · ${trend}`;
}
