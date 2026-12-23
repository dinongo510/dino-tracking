// DINO-026 — Gợi ý tạ buổi tập (Double Progression thuần, test bằng Node)

export const fmtKgVi = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return '';
  return String(Math.round(Number(n) * 100) / 100).replace('.', ',');
};

/** Bước tăng/giảm tạ theo dụng cụ & mức tải hiện tại. */
export function stepForEquipment(equipment = [], currentLoad = null) {
  if (currentLoad != null && Number(currentLoad) > 0 && Number(currentLoad) < 10) return 1;
  const eq = (Array.isArray(equipment) ? equipment : [equipment]).map((x) => String(x || '').toLowerCase());
  if (eq.includes('dumbbell') || eq.includes('kettlebell')) return 2;
  if (eq.includes('machine')) return 5;
  return 2.5; // barbell hoặc chưa rõ dụng cụ
}

export function roundToStep(kg, step) {
  const s = step > 0 ? step : 2.5;
  return Math.max(s, Math.round((Number(kg) || 0) / s) * s);
}

/**
 * Định dạng dòng tóm tắt lần trước: "Lần trước: 60 × 8, 8, 8" hoặc "Lần trước: 10, 10, 9 rep".
 */
export function formatLastSession(sets = [], isBodyweight = false) {
  if (!sets.length) return '';
  if (isBodyweight) {
    return `Lần trước: ${sets.map((s) => s.reps ?? 0).join(', ')} rep`;
  }
  const loads = sets.map((s) => (s.load_kg != null ? Number(s.load_kg) : null));
  const firstKg = loads.find((k) => k != null);
  const sameKg = firstKg != null && loads.every((k) => k === firstKg);
  if (sameKg) {
    return `Lần trước: ${fmtKgVi(firstKg)} × ${sets.map((s) => s.reps ?? 0).join(', ')}`;
  }
  return `Lần trước: ${sets.map((s) => `${s.load_kg != null ? fmtKgVi(s.load_kg) : '—'}×${s.reps ?? 0}`).join(', ')}`;
}

/**
 * Tính gợi ý cho 1 block_item từ lịch sử các buổi trước (sắp xếp mới nhất → cũ hơn).
 * historySessions: [{ sessionId, scheduledOn, sets: [{ set_no, reps, load_kg, rpe, done }] }]
 */
export function computeProgression({ item, exercise, historySessions = [], kind = 'reps' }) {
  const step = stepForEquipment(exercise?.equipment, item?.load_kg ?? null);
  if (kind !== 'reps') return { kind: 'none', step };

  const validSessions = (historySessions || [])
    .map((h) => ({
      ...h,
      sets: (h.sets || []).filter((s) => s && s.done !== false && s.reps != null),
    }))
    .filter((h) => h.sets.length > 0);

  const latest = validSessions[0]?.sets || [];
  const prev = validSessions[1]?.sets || [];

  const isBwLatest = latest.length > 0 && latest.every((s) => s.load_kg == null || Number(s.load_kg) === 0);
  const isBwEx = (exercise?.equipment || []).includes('body only');
  const lastSummary = latest.length ? formatLastSession(latest, isBwLatest || (isBwEx && !latest.some((s) => Number(s.load_kg) > 0))) : '';

  // Coach đã kê load_kg → dùng mức của coach, KHÔNG gợi ý đè
  if (item?.load_kg != null && Number(item.load_kg) > 0) {
    return {
      kind: 'prescribed',
      prescribedKg: Number(item.load_kg),
      step: stepForEquipment(exercise?.equipment, Number(item.load_kg)),
      historySummary: lastSummary,
      chipText: `Coach kê: ${fmtKgVi(item.load_kg)} kg`,
    };
  }

  if (!latest.length) {
    return { kind: 'none', step };
  }

  const repsMin = item?.reps_min ?? item?.reps_max ?? null;
  const repsMax = item?.reps_max ?? item?.reps_min ?? null;

  // Bài bodyweight (không tạ)
  if (isBwLatest || (isBwEx && !latest.some((s) => Number(s.load_kg) > 0))) {
    const minReps = Math.min(...latest.map((s) => Number(s.reps) || 0));
    const suggestedReps = repsMax != null ? Math.min(Number(repsMax), minReps + 1) : minReps + 1;
    const clampedReps = Math.max(1, suggestedReps);
    const reason = repsMax != null && minReps >= repsMax
      ? `Lần trước bạn đã chạm trần ${repsMax} rep, tiếp tục giữ vững phong độ`
      : `Lần trước bạn đạt ${minReps} rep, hôm nay thử thêm 1 rep lên ${clampedReps} rep`;
    return {
      kind: 'bodyweight',
      suggestedReps: clampedReps,
      historySummary: lastSummary,
      chipText: `Gợi ý: ${clampedReps} rep`,
      reason,
      step: 1,
    };
  }

  const baseLoad = Number(latest.find((s) => s.load_kg != null && Number(s.load_kg) > 0)?.load_kg || 0);
  if (baseLoad <= 0) return { kind: 'none', step };

  const curStep = stepForEquipment(exercise?.equipment, baseLoad);
  const targetReps = repsMin ?? repsMax ?? Math.min(...latest.map((s) => Number(s.reps) || 1));

  const latestMissed = repsMin != null && latest.some((s) => Number(s.reps) < Number(repsMin));
  const prevMissed = repsMin != null && prev.length > 0 && prev.some((s) => Number(s.reps) < Number(repsMin));
  const allHitMax = repsMax != null ? latest.every((s) => Number(s.reps) >= Number(repsMax)) : true;
  const anyHighRpe = latest.some((s) => s.rpe != null && Number(s.rpe) >= 9.5);

  let suggestedKg = baseLoad;
  let action = 'hold';
  let reason = '';

  if (latestMissed && prevMissed) {
    suggestedKg = roundToStep(baseLoad * 0.95, curStep);
    action = 'deload';
    reason = `Hai lần gần nhất chưa đạt đủ ${repsMin} rep nên giảm ~5% xuống ${fmtKgVi(suggestedKg)} kg`;
  } else if (latestMissed) {
    suggestedKg = baseLoad;
    action = 'hold';
    reason = `Lần trước có hiệp chưa đạt ${repsMin} rep nên giữ mức ${fmtKgVi(baseLoad)} kg`;
  } else if (allHitMax && !anyHighRpe) {
    suggestedKg = Math.round((baseLoad + curStep) * 10) / 10;
    action = 'increase';
    const repLabel = repsMax ?? latest[0].reps;
    reason = `Lần trước bạn đạt đủ ${repLabel} rep cả ${latest.length} hiệp nên tăng ${fmtKgVi(curStep)} kg`;
  } else if (anyHighRpe) {
    suggestedKg = baseLoad;
    action = 'hold';
    reason = `Lần trước RPE ≥ 9,5 rất nặng nên giữ ${fmtKgVi(baseLoad)} kg để củng cố`;
  } else {
    suggestedKg = baseLoad;
    action = 'hold';
    reason = `Tiếp tục ${fmtKgVi(baseLoad)} kg để tích thêm rep tới mục tiêu ${repsMax} rep`;
  }

  return {
    kind: 'weight',
    action,
    suggestedKg,
    repsTarget: targetReps,
    step: curStep,
    historySummary: lastSummary,
    chipText: `Gợi ý: ${fmtKgVi(suggestedKg)} kg × ${targetReps}`,
    reason,
  };
}

/**
 * Lấy tạ + rep của hiệp tương ứng (cùng set_no) từ buổi tập gần nhất cùng bài (DINO-064).
 */
export function lastSessionSet(historySessions = [], setNo = 1) {
  const latest = (historySessions || []).find((h) => Array.isArray(h?.sets) && h.sets.some((s) => s && s.done !== false));
  if (!latest) return null;
  const target = Number(setNo);
  const match = latest.sets.find((s) => s && s.done !== false && Number(s.set_no) === target);
  if (!match) return null;
  const hasLoad = match.load_kg != null && match.load_kg !== '';
  const hasReps = match.reps != null && match.reps !== '';
  if (!hasLoad && !hasReps) return null;
  return {
    set_no: target,
    load_kg: hasLoad ? Number(match.load_kg) : null,
    reps: hasReps ? Number(match.reps) : null,
  };
}
