// DINO-032 — Module thuần phân tích ý định, chọn ứng viên món/bài từ DB và xác thực <actions> (Node & Deno)

export interface MealRecipeRow {
  id: string;
  name_vi: string;
  category: string;
  is_veg?: boolean | null;
  kcal: number | string;
  protein_g?: number | string | null;
  carb_g?: number | string | null;
  fat_g?: number | string | null;
  published?: boolean | null;
}

export interface RemainingMacros {
  kcal?: number | null;
  protein_g?: number | null;
  carb_g?: number | null;
  fat_g?: number | null;
}

export interface MealCandidate {
  id: string;
  name: string;
  category: string;
  is_veg: boolean;
  qty: number;
  kcal: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
  per_kcal: number;
  per_protein_g: number;
  per_carb_g: number;
  per_fat_g: number;
  score: number;
}

export interface ExerciseCandidateRow {
  id: string;
  name_en?: string | null;
  name_vi?: string | null;
  category?: string | null;
  primary_muscles?: string[] | null;
  equipment?: string[] | null;
  featured?: boolean | null;
}

export interface SafetyIntake {
  parq_flag?: boolean | null;
  return_cleared?: boolean | null;
  injuries?: string | null;
}

export type AiIntentKind = 'meal' | 'workout' | 'chat';

export interface IntentResult {
  intent: AiIntentKind;
  mealFilter: { category: string | null; veg: boolean };
  tired: boolean;
  safetyReport: boolean;
}

export interface ValidatedMealAction {
  t: 'meal';
  recipe_id: string;
  name: string;
  category: string;
  qty: number;
  kcal: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
  per_kcal: number;
  per_protein_g: number;
  per_carb_g: number;
  per_fat_g: number;
}

export interface ValidatedSessionItem {
  exercise_id: string;
  name: string;
  sets: number;
  reps: string;
  reps_min: number | null;
  reps_max: number | null;
  duration_sec: number | null;
}

export interface ValidatedSessionAction {
  t: 'session';
  title: string;
  session_type: string;
  items: ValidatedSessionItem[];
}

export type ValidatedAction = ValidatedMealAction | ValidatedSessionAction;

const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;

export function normVi(s: unknown): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

export function hasSafetySymptom(message: string): boolean {
  const n = normVi(message);
  if (!n) return false;
  if (
    /\b(chan\s*thuong|chong\s*mat|hoa\s*mat|choang\s*vang|buon\s*non|tuc\s*nguc|kho\s*tho|bong\s*gan|trat\s*khop|te\s*bi|chuot\s*rut|ngat\s*xiu|bi\s*thuong|dau\s*nhuc|e\s*am)\b/.test(n)
  ) {
    return true;
  }
  const cleanCulinary = n.replace(/\bdau\s+(?:hu|nanh|phong|do|xanh|den|trang|dua|bep|tien|tuan|thang|ngay)\b/g, ' ').replace(/\bbat\s+dau\b/g, ' ');
  return (
    /\bdau\s+(?:co|lung|goi|vai|khop|tay|chan|bung|nguc|dau|mat\s*ca|hang|mong|bap|khuyu|got|that\s*lung|cot\s*song|qua|lam|roi|nhoi|khi|luc)\b/.test(cleanCulinary)
    || /\b(?:bi|hoi|rat|qua)\s+dau\b/.test(cleanCulinary)
    || /\bnhuc\s+(?:moi|khop|lung|goi|vai|co|tay|chan)\b/.test(cleanCulinary)
  );
}

export function isWorkoutSafetyBlocked(opts: {
  intake?: SafetyIntake | null;
  userMessage?: string;
}): { blocked: boolean; reason: 'parq_flag' | 'return_cleared' | 'user_symptom' | null } {
  if (opts.intake?.parq_flag === true) {
    return { blocked: true, reason: 'parq_flag' };
  }
  if (opts.intake?.return_cleared === false) {
    return { blocked: true, reason: 'return_cleared' };
  }
  if (opts.userMessage && hasSafetySymptom(opts.userMessage)) {
    return { blocked: true, reason: 'user_symptom' };
  }
  return { blocked: false, reason: null };
}

export function detectIntent(message: string): IntentResult {
  const n = normVi(message);
  const safetyReport = hasSafetySymptom(n);
  const tired = /\b(met|met\s*qua|met\s*moi|u\s*e|kiet\s*suc|thieu\s*ngu|dau\s*nhuc|nhe\s*nhang|phuc\s*hoi)\b/.test(n);

  const hasMealSignal = /\b(an\s+gi|an\s+them|mon|macro|con\s+thieu|con\s+bao\s+nhieu|du\s+dam|thieu\s+dam|protein|kcal|calo|tinh\s+bot|chat\s+beo|bua\s*(?:sang|trua|toi|phu|an)|thuc\s*don|cong\s+thuc|nau\s+gi|chay|thuan\s+chay)\b/.test(n)
    || /\b(uc\s*ga|thit\s*bo|thit\s*ga|thit\s*heo|hai\s*san|banh\s*mi|nui|pho|bun|hu\s*tieu)\b/.test(n);

  const hasWorkoutSignal = /\b(tap\s+gi|buoi\s*tap|bai\s*tap|hom\s+nay\s+tap|ngay\s+mai\s+tap|mai\s+tap|tap\s+them|tap\s+nhe|tap\s+luyen|mobility|corrective|gian\s+co|phuc\s+hoi)\b/.test(n)
    || (/\bmet\b/.test(n) && /\btap\b/.test(n))
    || (safetyReport && /\btap\b/.test(n));

  let category: string | null = null;
  const veg = /\b(chay|thuan\s*chay|vegan|vegetarian)\b/.test(n);

  if (/\bnui\b/.test(n)) category = 'nui';
  else if (/\bbanh\s*mi\b/.test(n)) category = 'banhmi';
  else if (/\b(pho|bun|hu\s*tieu|mien)\b|\bmi\s+(?:xao|tron|y|goi|quang|nuoc)|\bmon\s+mi\b/.test(n)) category = 'mi_bun_pho';
  else if (/\b(hai\s*san|tom|muc|ngheu|cua)\b|\bca\s+(?:hoi|ngu|thu|loc|basa|chep|ro|moi)|\b(?:mon|an)\s+ca\b/.test(n)) category = 'ca_haisan';
  else if (/\b(trung|op\s*la)\b/.test(n)) category = 'trung';
  else if (/\b(uc\s*ga|thit\s*ga|dui\s*ga|canh\s*ga|mon\s+ga|an\s+ga)\b/.test(n) || (hasMealSignal && /\bga\b/.test(n))) category = 'ga';
  else if (
    /\b(thit\s*bo|mon\s+bo|an\s+bo|bo\s+(?:xao|ap\s*chao|ham|luc\s*lac|nuong|luoc|bam|vien))\b/.test(n)
    || (hasMealSignal && /\bbo\b/.test(n) && !/\b(?:chay|di|toan|tien|dong)\s+bo\b|\bbo\s+qua\b/.test(n))
  ) {
    category = 'bo';
  } else if (/\b(thit\s*heo|suon|ba\s*roi|nac\s*dam|than\s*heo|mon\s+heo|an\s+heo)\b/.test(n) || (hasMealSignal && /\bheo\b/.test(n))) {
    category = 'heo';
  } else if (/\b(com\s+(?:tam|ga|bo|chay|gao|tron|chien)|mon\s+com|an\s+com)\b/.test(n) || (hasMealSignal && /\bcom\b/.test(n))) {
    category = 'com';
  }

  let intent: AiIntentKind = 'chat';
  if (hasMealSignal && !hasWorkoutSignal) {
    intent = 'meal';
  } else if (hasWorkoutSignal && !hasMealSignal) {
    intent = 'workout';
  } else if (hasMealSignal && hasWorkoutSignal) {
    // Ưu tiên workout nếu khách vừa báo đau/mệt hỏi tập gì, ngược lại ưu tiên meal khi hỏi ăn/macro
    intent = safetyReport ? 'workout' : 'meal';
  }

  return {
    intent,
    mealFilter: { category, veg },
    tired,
    safetyReport,
  };
}

const CANDIDATE_QTYS = [0.5, 1, 1.5, 2] as const;

export function pickMealCandidates(
  remaining: RemainingMacros | null | undefined,
  recipes: MealRecipeRow[],
  opts: { category?: string | null; veg?: boolean; limit?: number } = {},
): MealCandidate[] {
  if (!remaining || remaining.kcal == null || !Number.isFinite(Number(remaining.kcal))) {
    return [];
  }
  const remKcal = Number(remaining.kcal);
  if (remKcal <= 0) return [];

  const maxKcal = remKcal * 1.1;
  const remP = Math.max(0, Number(remaining.protein_g ?? 0));
  const remC = Math.max(0, Number(remaining.carb_g ?? 0));
  const remF = Math.max(0, Number(remaining.fat_g ?? 0));
  const pTarget = remP > 0 ? remP : (remKcal * 0.25) / 4;
  const limit = opts.limit ?? 8;

  const picked: MealCandidate[] = [];

  for (const r of recipes || []) {
    if (r.published === false) continue;
    const perKcal = Number(r.kcal || 0);
    if (!Number.isFinite(perKcal) || perKcal <= 0) continue;

    if (opts.veg === true && !r.is_veg && r.category !== 'chay') continue;
    if (opts.category) {
      if (opts.category === 'chay') {
        if (!r.is_veg && r.category !== 'chay') continue;
      } else if (r.category !== opts.category) {
        continue;
      }
    }

    const perP = Number(r.protein_g || 0);
    const perC = Number(r.carb_g || 0);
    const perF = Number(r.fat_g || 0);

    let bestForRecipe: MealCandidate | null = null;
    for (const qty of CANDIDATE_QTYS) {
      const kcal = Math.round(perKcal * qty);
      if (kcal <= 0 || kcal > maxKcal) continue;

      const protein_g = r1(perP * qty);
      const carb_g = r1(perC * qty);
      const fat_g = r1(perF * qty);

      const pCoverage = pTarget > 0 ? Math.min(protein_g, pTarget) / pTarget : 0;
      const pOver = pTarget > 0 ? Math.max(0, protein_g - pTarget * 1.25) / Math.max(pTarget, 20) : 0;
      const pDensity = (protein_g * 4) / Math.max(kcal, 1);
      const kcalFit = 1 - Math.min(1.5, Math.abs(kcal - remKcal) / Math.max(remKcal, 150));
      const cPenalty = remC > 0 && carb_g > remC * 1.25 ? 1.5 : 0;
      const fPenalty = remF > 0 && fat_g > remF * 1.25 ? 1.5 : 0;

      const score = r2(pCoverage * 55 + pDensity * 28 + kcalFit * 22 - pOver * 15 - cPenalty - fPenalty);
      if (!bestForRecipe || score > bestForRecipe.score) {
        bestForRecipe = {
          id: r.id,
          name: r.name_vi,
          category: r.category,
          is_veg: Boolean(r.is_veg),
          qty,
          kcal,
          protein_g,
          carb_g,
          fat_g,
          per_kcal: perKcal,
          per_protein_g: perP,
          per_carb_g: perC,
          per_fat_g: perF,
          score,
        };
      }
    }

    if (bestForRecipe) picked.push(bestForRecipe);
  }

  picked.sort((a, b) => (b.score - a.score) || (b.protein_g - a.protein_g) || a.name.localeCompare(b.name, 'vi'));
  return picked.slice(0, limit);
}

export function pickExerciseCandidates(
  exercises: ExerciseCandidateRow[],
  opts: {
    safetyBlocked?: boolean;
    tired?: boolean;
    readinessScore?: number | null;
    readinessLevel?: string | null;
    recentMuscles?: string[];
    limit?: number;
  } = {},
): ExerciseCandidateRow[] {
  if (opts.safetyBlocked) return [];

  const lowReadiness = Boolean(
    opts.tired
    || opts.readinessLevel === 'red'
    || (opts.readinessLevel === 'yellow' && opts.tired)
    || (opts.readinessScore != null && Number(opts.readinessScore) < 60),
  );
  const moderateReadiness = !lowReadiness && opts.readinessLevel === 'yellow';
  const recentSet = new Set((opts.recentMuscles || []).map((m) => String(m).toLowerCase()));
  const limit = opts.limit ?? 40;

  const scored = (exercises || []).map((ex) => {
    const cat = String(ex.category || '').toLowerCase();
    let score = 0;

    if (lowReadiness) {
      if (cat === 'mobility' || cat === 'corrective') score += 60;
      else if (cat === 'core' || cat === 'conditioning') score += 30;
      else if (cat === 'run') score += 10;
      else score -= 25;
    } else if (moderateReadiness) {
      if (cat === 'mobility' || cat === 'corrective' || cat === 'core') score += 30;
      else if (cat === 'conditioning' || cat === 'strength') score += 20;
      else score += 5;
    } else {
      if (cat === 'strength' || cat === 'hyrox' || cat === 'conditioning' || cat === 'core') score += 25;
      else if (cat === 'mobility' || cat === 'corrective') score += 10;
      else score += 5;
    }

    const prim = (ex.primary_muscles || []).map((m) => String(m).toLowerCase());
    if (prim.length) {
      if (prim.every((m) => !recentSet.has(m))) score += 28;
      else if (prim.some((m) => !recentSet.has(m))) score += 12;
      else score -= 12;
    }

    if (ex.featured) score += 8;
    if (ex.name_en) score += 4;

    return { ex, score };
  });

  scored.sort(
    (a, b) =>
      (b.score - a.score)
      || String(a.ex.name_en || a.ex.name_vi || '').localeCompare(String(b.ex.name_en || b.ex.name_vi || ''), 'en'),
  );
  return scored.slice(0, limit).map((x) => x.ex);
}

export function formatCandidatesContext(opts: {
  intent: AiIntentKind;
  remaining?: RemainingMacros | null;
  hasApprovedTarget?: boolean;
  mealCandidates?: MealCandidate[];
  mealsByRef?: Record<string, MealCandidate>;
  todayCoachSession?: { title?: string | null; items?: Array<{ name: string }> } | null;
  readiness?: { score?: number | null; level?: string | null } | null;
  recentMuscles?: string[];
  exercisesByRef?: Record<string, ExerciseCandidateRow>;
  injuries?: string | null;
  safetyBlocked?: { blocked: boolean; reason: string | null };
}): string {
  const lines: string[] = [];

  if (opts.intent === 'meal') {
    if (!opts.hasApprovedTarget || !opts.remaining || opts.remaining.kcal == null) {
      lines.push('[Trạng thái dinh dưỡng]: Khách CHƯA có mục tiêu dinh dưỡng được duyệt. Không gợi ý số phần hay khối <actions>, hãy khuyên khách hỏi Coach Dino chốt mục tiêu.');
    } else {
      const rem = opts.remaining;
      lines.push(
        `[Macro còn lại hôm nay]: ${Math.round(Number(rem.kcal))} kcal | P ${r1(Number(rem.protein_g || 0))}g | C ${r1(Number(rem.carb_g || 0))}g | F ${r1(Number(rem.fat_g || 0))}g`,
      );
      const entries = Object.entries(opts.mealsByRef || {});
      if (entries.length) {
        lines.push('[Ứng viên món ăn từ kho recipes (CHỈ chọn ref M1..M8)]');
        for (const [ref, c] of entries) {
          lines.push(`- ${ref}: ${c.name} (${c.qty} phần -> ${c.kcal} kcal, P ${c.protein_g}g, C ${c.carb_g}g, F ${c.fat_g}g${c.is_veg ? ', chay' : ''})`);
        }
      } else {
        lines.push('[Ứng viên món ăn]: Không có món phù hợp trong ngưỡng kcal còn lại (> +10% mục tiêu còn lại). Không in khối <actions>.');
      }
    }
  }

  if (opts.intent === 'workout') {
    if (opts.safetyBlocked?.blocked) {
      lines.push(
        `[CẢNH BÁO AN TOÀN (${opts.safetyBlocked.reason})]: KHÔNG gợi ý bài tập hay tạo buổi tập, KHÔNG in khối <actions>. Khuyên khách dừng tập và liên hệ Coach Dino ngay.`,
      );
    }
    if (opts.injuries) {
      const cleanInj = String(opts.injuries).trim().slice(0, 150);
      if (cleanInj) lines.push(`[Tiền sử chấn thương]: ${cleanInj}`);
    }
    if (opts.readiness?.level || opts.readiness?.score != null) {
      lines.push(
        `[Readiness gần nhất]: ${opts.readiness.score != null ? `${opts.readiness.score}/100 ` : ''}(mức ${opts.readiness.level || '?'})`,
      );
    }
    if (opts.recentMuscles?.length) {
      lines.push(`[Nhóm cơ đã tập 7 ngày gần đây]: ${opts.recentMuscles.slice(0, 10).join(', ')}`);
    }
    if (opts.todayCoachSession) {
      const itemNames = (opts.todayCoachSession.items || []).map((i) => i.name).slice(0, 6).join(', ');
      lines.push(
        `[Buổi Coach xếp hôm nay]: "${opts.todayCoachSession.title || 'Buổi tập'}"${itemNames ? ` (${itemNames})` : ''}. Ưu tiên khuyên khách tập đúng hoặc giảm nhẹ theo buổi này, KHÔNG tạo buổi mới và KHÔNG in khối <actions>.`,
      );
    } else if (!opts.safetyBlocked?.blocked) {
      const exEntries = Object.entries(opts.exercisesByRef || {});
      if (exEntries.length) {
        lines.push('[Ứng viên bài tập từ kho exercises (CHỈ chọn ref E1..E40, tối đa 1 buổi <= 8 bài)]');
        for (const [ref, ex] of exEntries) {
          const name = ex.name_en || ex.name_vi || 'Exercise';
          const cat = ex.category || 'general';
          const mus = (ex.primary_muscles || []).slice(0, 2).join('/');
          lines.push(`- ${ref}: ${name} [${cat}${mus ? `, ${mus}` : ''}]`);
        }
      }
    }
  }

  return lines.join('\n');
}

export function parseActions(rawReply: string): { text: string; rawActions: unknown[] } {
  const input = String(rawReply || '');
  const fullMatch = /<actions>([\s\S]*?)<\/actions>/i.exec(input);
  let rawActions: unknown[] = [];

  if (fullMatch) {
    const inside = fullMatch[1].trim();
    try {
      const parsed = JSON.parse(inside);
      if (Array.isArray(parsed)) rawActions = parsed;
    } catch {
      rawActions = [];
    }
  }

  const text = input
    .replace(/<actions>[\s\S]*?<\/actions>/gi, '')
    .replace(/<actions>[\s\S]*$/gi, '')
    .replace(/<\/actions>/gi, '')
    .trim();

  return { text, rawActions };
}

const VALID_QTYS = new Set([0.5, 1, 1.5, 2, 2.5, 3]);
const VALID_SESSION_TYPES = new Set(['strength', 'run', 'hyrox', 'circuit', 'corrective', 'mixed']);

export function parseRepsSpec(raw: unknown): {
  reps: string;
  reps_min: number | null;
  reps_max: number | null;
  duration_sec: number | null;
} | null {
  if (raw == null || typeof raw === 'boolean') return null;
  const s = String(raw).trim();
  if (!s) return null;

  const single = /^(\d+)$/.exec(s);
  if (single) {
    const n = Number(single[1]);
    if (n >= 1 && n <= 30) return { reps: String(n), reps_min: n, reps_max: n, duration_sec: null };
    return null;
  }

  const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(s);
  if (range) {
    const a = Number(range[1]);
    const b = Number(range[2]);
    if (a >= 1 && b >= a && b <= 30) return { reps: `${a}-${b}`, reps_min: a, reps_max: b, duration_sec: null };
    return null;
  }

  const secMatch = /^(\d+)\s*s$/i.exec(s);
  if (secMatch) {
    const sec = Number(secMatch[1]);
    if (sec >= 30 && sec <= 120) return { reps: `${sec}s`, reps_min: null, reps_max: null, duration_sec: sec };
    return null;
  }

  return null;
}

function getFromMap<T>(map: Map<string, T> | Record<string, T> | undefined, key: string): T | undefined {
  if (!map || !key) return undefined;
  return map instanceof Map ? map.get(key) : map[key];
}

export function validateActions(
  rawActions: unknown[],
  opts: {
    mealsByRef?: Map<string, MealCandidate> | Record<string, MealCandidate>;
    exercisesByRef?: Map<string, ExerciseCandidateRow> | Record<string, ExerciseCandidateRow>;
    allowMeal?: boolean;
    allowSession?: boolean;
  } = {},
): ValidatedAction[] {
  if (!Array.isArray(rawActions) || !rawActions.length) return [];

  const allowMeal = opts.allowMeal !== false;
  const allowSession = opts.allowSession !== false;
  const mealOut: ValidatedMealAction[] = [];
  const seenRecipeIds = new Set<string>();
  let sessionOut: ValidatedSessionAction | null = null;

  for (const item of rawActions) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;

    if (rec.t === 'meal' && allowMeal) {
      if (mealOut.length >= 3) continue;
      const ref = typeof rec.ref === 'string' ? rec.ref.trim() : '';
      const cand = getFromMap(opts.mealsByRef, ref);
      if (!cand) continue;

      if (rec.qty == null || typeof rec.qty === 'boolean' || rec.qty === '') continue;
      const qty = Number(rec.qty);
      if (!VALID_QTYS.has(qty)) continue;
      if (seenRecipeIds.has(cand.id)) continue;

      const perKcal = Number(cand.per_kcal || 0);
      const perP = Number(cand.per_protein_g || 0);
      const perC = Number(cand.per_carb_g || 0);
      const perF = Number(cand.per_fat_g || 0);
      if (!Number.isFinite(perKcal) || perKcal <= 0) continue;

      seenRecipeIds.add(cand.id);
      mealOut.push({
        t: 'meal',
        recipe_id: cand.id,
        name: cand.name,
        category: cand.category,
        qty,
        kcal: Math.round(perKcal * qty),
        protein_g: r1(perP * qty),
        carb_g: r1(perC * qty),
        fat_g: r1(perF * qty),
        per_kcal: perKcal,
        per_protein_g: perP,
        per_carb_g: perC,
        per_fat_g: perF,
      });
    } else if (rec.t === 'session' && allowSession) {
      if (sessionOut) continue;
      const rawItems = Array.isArray(rec.items) ? rec.items : [];
      const validItems: ValidatedSessionItem[] = [];
      const seenExIds = new Set<string>();
      const catCounts: Record<string, number> = {};

      for (const rawIt of rawItems) {
        if (validItems.length >= 8) break;
        if (!rawIt || typeof rawIt !== 'object') continue;
        const ri = rawIt as Record<string, unknown>;
        const ref = typeof ri.ref === 'string' ? ri.ref.trim() : '';
        const ex = getFromMap(opts.exercisesByRef, ref);
        if (!ex) continue;

        if (ri.sets == null || typeof ri.sets === 'boolean' || ri.sets === '') continue;
        const sets = Number(ri.sets);
        if (!Number.isInteger(sets) || sets < 1 || sets > 6) continue;

        const repsParsed = parseRepsSpec(ri.reps);
        if (!repsParsed) continue;
        if (seenExIds.has(ex.id)) continue;

        seenExIds.add(ex.id);
        const cat = String(ex.category || 'strength').toLowerCase();
        catCounts[cat] = (catCounts[cat] || 0) + 1;

        validItems.push({
          exercise_id: ex.id,
          name: String(ex.name_en || ex.name_vi || 'Exercise'),
          sets,
          reps: repsParsed.reps,
          reps_min: repsParsed.reps_min,
          reps_max: repsParsed.reps_max,
          duration_sec: repsParsed.duration_sec,
        });
      }

      if (!validItems.length) continue;

      const rawType = typeof rec.session_type === 'string' ? rec.session_type.trim() : '';
      let sessionType = VALID_SESSION_TYPES.has(rawType) ? rawType : 'strength';
      if (!rawType) {
        const recov = (catCounts.mobility || 0) + (catCounts.corrective || 0);
        if (recov === validItems.length) sessionType = 'corrective';
        else if ((catCounts.conditioning || 0) >= Math.ceil(validItems.length / 2)) sessionType = 'circuit';
      }

      const title = String(rec.title || 'Buổi tập gợi ý').trim().slice(0, 80) || 'Buổi tập gợi ý';
      sessionOut = {
        t: 'session',
        title,
        session_type: sessionType,
        items: validItems,
      };
    }
  }

  return sessionOut ? [...mealOut, sessionOut] : mealOut;
}
