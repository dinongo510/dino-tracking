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
  crossCategory?: boolean;
  note?: string;
}

export interface MealComboItem {
  id: string;
  name: string;
  category: string;
  qty: number;
  kcal: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
  crossCategory?: boolean;
}

export interface MealCombo {
  items: MealComboItem[];
  total: {
    kcal: number;
    protein_g: number;
    carb_g: number;
    fat_g: number;
  };
  diff: {
    kcal: number;
    protein_g: number;
    carb_g: number;
    fat_g: number;
  };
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

export type SafetyReason = 'parq_flag' | 'return_cleared' | 'user_symptom';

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

export const PARQ_SAFE_REPLY =
  'Hồ sơ sức khỏe của bạn có mục Coach Dino cần xác nhận trước, nên mình chưa gợi ý buổi tập mới. Hôm nay mệt thì nghỉ ngơi, đi bộ nhẹ 15–20 phút và ngủ đủ; nhắn Coach Dino để được xếp buổi phù hợp.';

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

export function vnHour(now: Date = new Date()): number {
  const vnMs = now.getTime() + 7 * 3600_000;
  return new Date(vnMs).getUTCHours();
}

export function countRemainingMeals(opts: {
  totalSlots?: number;
  checkedSlots?: number;
  now?: Date;
} = {}): number {
  if (vnHour(opts.now) >= 20) return 1;
  const total = Math.max(0, Math.floor(Number(opts.totalSlots || 0)));
  if (total === 0) return 1;
  const checked = Math.max(0, Math.floor(Number(opts.checkedSlots || 0)));
  return Math.max(1, total - checked);
}

export function computeMealTarget(
  remaining: RemainingMacros | null | undefined,
  remainingMeals = 1,
): RemainingMacros | null {
  if (!remaining || remaining.kcal == null || !Number.isFinite(Number(remaining.kcal))) {
    return null;
  }
  const remKcal = Number(remaining.kcal);
  if (remKcal <= 0) {
    return { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0 };
  }
  const meals = Math.max(1, Math.floor(Number(remainingMeals) || 1));
  return {
    kcal: Math.round(remKcal / meals),
    protein_g: r1(Math.max(0, Number(remaining.protein_g ?? 0)) / meals),
    carb_g: r1(Math.max(0, Number(remaining.carb_g ?? 0)) / meals),
    fat_g: r1(Math.max(0, Number(remaining.fat_g ?? 0)) / meals),
  };
}

export function hasSafetySymptom(message: string): boolean {
  const raw = String(message || '').toLowerCase();
  if (!raw.trim()) return false;

  // Tách đau cổ (cổ có dấu) khỏi DOMS / đau nhức cơ (không phải triệu chứng chặn)
  const hasNeckPainAccented = /\bđau\s+cổ\b/.test(raw);
  if (hasNeckPainAccented) return true;

  const withoutDoms = raw
    .replace(/\b(?:đau\s+nhức|đau|nhức|mỏi)\s+cơ(?:\s+(?:bắp|đùi|tay|chân|lưng|vai|ngực|mông|bụng))?\b/g, ' ')
    .replace(/\bê\s+ẩm(?:\s+(?:cơ|người|mình))?\b/g, ' ')
    .replace(/\bđau\s+nhức(?:\s+nhẹ)?(?!\s*(?:khớp|gối|lưng|cổ|vai|ngực|đầu|cột\s+sống))\b/g, ' ');

  const n = normVi(withoutDoms)
    .replace(/\b(?:dau\s+nhuc|dau|nhuc|moi)\s+co\s+(?:bap|dui|nguoi)\b/g, ' ')
    .replace(/\bdau\s+nhuc(?:\s+co)?(?:\s+nhe)?(?!\s*(?:khop|goi|lung|co|vai|nguc|dau|cot\s+song))\b/g, ' ')
    .replace(/\be\s+am\b/g, ' ');

  if (
    /\b(chan\s*thuong|chong\s*mat|hoa\s*mat|choang\s*vang|buon\s*non|tuc\s*nguc|kho\s*tho|bong\s*gan|trat\s*khop|te\s*bi|chuot\s*rut|ngat\s*xiu|bi\s*thuong)\b/.test(n)
  ) {
    return true;
  }

  const cleanCulinary = n
    .replace(/\bdau\s+(?:hu|nanh|phong|do|xanh|den|trang|dua|bep|tien|tuan|thang|ngay)\b/g, ' ')
    .replace(/\bbat\s+dau\b/g, ' ');

  return (
    /\bdau\s+(?:co\s+(?:tay|chan|gai)|lung|goi|vai|khop|tay|chan|bung|nguc|dau|mat\s*ca|hang|mong|khuyu|got|that\s*lung|cot\s*song|qua|lam|roi|nhoi|khi|luc)\b/.test(cleanCulinary)
    || /\b(?:bi|hoi|rat|qua)\s+dau\b/.test(cleanCulinary)
    || /\bnhuc\s+(?:khop|lung|goi|vai|dau|tay|chan)\b/.test(cleanCulinary)
  );
}

export function isWorkoutSafetyBlocked(opts: {
  intake?: SafetyIntake | null;
  userMessage?: string;
}): { blocked: boolean; reason: SafetyReason | null } {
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
  const safetyReport = hasSafetySymptom(message);
  const tired = /\b(met|met\s*qua|met\s*moi|u\s*e|kiet\s*suc|thieu\s*ngu|dau\s*nhuc|dau\s*co|e\s*am|nhuc\s*moi|doms|nhe\s*nhang|phuc\s*hoi)\b/.test(n);

  const hasMealSignal = /\b(an\s+gi|an\s+them|mon|macro|con\s+thieu|con\s+bao\s+nhieu|du\s+dam|thieu\s+dam|protein|kcal|calo|tinh\s+bot|chat\s+beo|bua\s*(?:sang|trua|toi|phu|an)|thuc\s*don|cong\s+thuc|nau\s+gi|chay|thuan\s+chay)\b/.test(n)
    || /\b(uc\s*ga|thit\s*bo|thit\s*ga|thit\s*heo|hai\s*san|banh\s*mi|nui|pho|bun|hu\s*tieu)\b/.test(n);

  const hasWorkoutSignal = /\b(tap\s+gi|buoi\s*tap|bai\s*tap|hom\s+nay\s+tap|ngay\s+mai\s+tap|mai\s+tap|tap\s+them|tap\s+nhe|tap\s+luyen|mobility|corrective|gian\s+co|phuc\s+hoi)\b/.test(n)
    || (tired && /\btap\b/.test(n))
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
    intent = safetyReport ? 'workout' : 'meal';
  }

  return {
    intent,
    mealFilter: { category, veg },
    tired,
    safetyReport,
  };
}

export function splitTodaySessions<T extends { adhoc?: boolean | null }>(sessions: T[] | null | undefined): {
  coachSession: T | null;
  adhocSessions: T[];
} {
  const list = Array.isArray(sessions) ? sessions : [];
  const coachSession = list.find((s) => !s.adhoc) || null;
  const adhocSessions = list.filter((s) => s.adhoc === true);
  return { coachSession, adhocSessions };
}

const CANDIDATE_QTYS = [0.5, 1, 1.5, 2] as const;
const CARB_CATEGORIES = new Set(['com', 'mi_bun_pho', 'banhmi', 'nui']);
const PROTEIN_CATEGORIES = new Set(['ga', 'bo', 'heo', 'ca_haisan', 'trung']);

interface ResolvedTarget {
  kcal: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
  normKcal: number;
  normP: number;
  normC: number;
  normF: number;
}

function resolveMacroTarget(target: RemainingMacros): ResolvedTarget {
  const kcal = Math.max(1, Number(target.kcal || 0));
  const protein_g = target.protein_g != null ? Math.max(0, Number(target.protein_g)) : (kcal * 0.25) / 4;
  const carb_g = target.carb_g != null ? Math.max(0, Number(target.carb_g)) : (kcal * 0.45) / 4;
  const fat_g = target.fat_g != null ? Math.max(0, Number(target.fat_g)) : (kcal * 0.30) / 9;
  return {
    kcal,
    protein_g,
    carb_g,
    fat_g,
    normKcal: Math.max(kcal, 100),
    normP: Math.max(protein_g, 10),
    normC: Math.max(carb_g, 15),
    normF: Math.max(fat_g, 5),
  };
}

/** Chấm điểm độ khớp 4 chỉ số: kcal 35%, protein 30%, carb 20%, fat 15%, phạt vượt kcal > 10%. */
function scoreMacros4(
  actual: { kcal: number; protein_g: number; carb_g: number; fat_g: number },
  resolved: ResolvedTarget,
): number {
  const dKcal = Math.abs(actual.kcal - resolved.kcal) / resolved.normKcal;
  const dP = Math.abs(actual.protein_g - resolved.protein_g) / resolved.normP;
  const dC = Math.abs(actual.carb_g - resolved.carb_g) / resolved.normC;
  const dF = Math.abs(actual.fat_g - resolved.fat_g) / resolved.normF;
  const weightedDiff = 0.35 * dKcal + 0.30 * dP + 0.20 * dC + 0.15 * dF;

  const kcalCap = resolved.kcal * 1.1;
  const overPenalty = actual.kcal > kcalCap
    ? 25 + ((actual.kcal - kcalCap) / resolved.normKcal) * 80
    : 0;

  return r2(100 * (1 - weightedDiff) - overPenalty);
}

export function isCarbRichRecipe(c: { category: string; per_kcal: number; per_carb_g: number }): boolean {
  if (CARB_CATEGORIES.has(c.category)) return true;
  return c.per_kcal > 0 && (c.per_carb_g * 4) / c.per_kcal >= 0.4;
}

export function isProteinRichRecipe(c: { category: string; per_kcal: number; per_protein_g: number }): boolean {
  if (PROTEIN_CATEGORIES.has(c.category)) return true;
  if (c.per_protein_g >= 20) return true;
  return c.per_kcal > 0 && (c.per_protein_g * 4) / c.per_kcal >= 0.25;
}

function buildBestCandidateForRecipe(
  r: MealRecipeRow,
  resolved: ResolvedTarget,
  maxKcal: number,
  extra?: { crossCategory?: boolean; note?: string },
): MealCandidate | null {
  const perKcal = Number(r.kcal || 0);
  if (!Number.isFinite(perKcal) || perKcal <= 0) return null;
  const perP = Number(r.protein_g || 0);
  const perC = Number(r.carb_g || 0);
  const perF = Number(r.fat_g || 0);

  let best: MealCandidate | null = null;
  for (const qty of CANDIDATE_QTYS) {
    const kcal = Math.round(perKcal * qty);
    if (kcal <= 0 || kcal > maxKcal) continue;

    const protein_g = r1(perP * qty);
    const carb_g = r1(perC * qty);
    const fat_g = r1(perF * qty);
    const score = scoreMacros4({ kcal, protein_g, carb_g, fat_g }, resolved);

    if (!best || score > best.score) {
      best = {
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
        ...(extra?.crossCategory ? { crossCategory: true } : {}),
        ...(extra?.note ? { note: extra.note } : {}),
      };
    }
  }
  return best;
}

function sortMealCandidates(list: MealCandidate[]): MealCandidate[] {
  return list.sort((a, b) => (b.score - a.score) || a.name.localeCompare(b.name, 'vi'));
}

export function pickMealCandidates(
  remaining: RemainingMacros | null | undefined,
  recipes: MealRecipeRow[],
  opts: {
    category?: string | null;
    veg?: boolean;
    limit?: number;
    remainingMeals?: number;
    dailyRemaining?: RemainingMacros | null;
  } = {},
): MealCandidate[] {
  if (!remaining || remaining.kcal == null || !Number.isFinite(Number(remaining.kcal))) {
    return [];
  }
  const remKcal = Number(remaining.kcal);
  if (remKcal <= 0) return [];

  const meals = Math.max(1, Math.floor(Number(opts.remainingMeals || 1)));
  const dailyRem = opts.dailyRemaining || remaining;
  const mealTarget = meals > 1 ? (computeMealTarget(remaining, meals) || remaining) : remaining;

  const resolved = resolveMacroTarget(mealTarget);
  const dailyMaxKcal = Math.max(0, Number(dailyRem.kcal ?? remKcal)) * 1.1;
  const maxKcal = meals > 1 ? Math.min(dailyMaxKcal, resolved.kcal * 1.35) : dailyMaxKcal;
  const limit = opts.limit ?? 8;

  const needCarb = Math.max(Number(mealTarget.carb_g ?? 0), Number(dailyRem.carb_g ?? 0));
  const needProtein = Math.max(Number(mealTarget.protein_g ?? 0), Number(dailyRem.protein_g ?? 0));

  const matchesVeg = (r: MealRecipeRow) => opts.veg !== true || Boolean(r.is_veg) || r.category === 'chay';
  const matchesCategory = (r: MealRecipeRow, cat: string) =>
    cat === 'chay' ? (Boolean(r.is_veg) || r.category === 'chay') : r.category === cat;

  const pool = (recipes || []).filter((r) => r.published !== false && matchesVeg(r));

  if (opts.category) {
    const cat = opts.category;
    const catPicked: MealCandidate[] = [];
    for (const r of pool) {
      if (!matchesCategory(r, cat)) continue;
      const cand = buildBestCandidateForRecipe(r, resolved, maxKcal);
      if (cand) catPicked.push(cand);
    }
    sortMealCandidates(catPicked);

    // Nếu lọc món giàu đạm (vd gà/bò/heo/cá/trứng) nhưng carb còn thiếu >= 30g và nhóm đó chưa có món giàu carb:
    // cho phép thêm tối đa 1 món carb ngoài category để ghép combo cân macro.
    if (
      catPicked.length > 0
      && !CARB_CATEGORIES.has(cat)
      && cat !== 'chay'
      && needCarb >= 30
      && !catPicked.some(isCarbRichRecipe)
    ) {
      const outsideCarbs: MealCandidate[] = [];
      for (const r of pool) {
        if (matchesCategory(r, cat)) continue;
        const perKcal = Number(r.kcal || 0);
        const perCarb = Number(r.carb_g || 0);
        if (!isCarbRichRecipe({ category: r.category, per_kcal: perKcal, per_carb_g: perCarb })) continue;
        const cand = buildBestCandidateForRecipe(r, resolved, maxKcal, {
          crossCategory: true,
          note: `Món carb đi kèm ngoài nhóm ${cat} để cân macro`,
        });
        if (cand) outsideCarbs.push(cand);
      }
      sortMealCandidates(outsideCarbs);
      if (outsideCarbs.length) {
        const sliced = catPicked.slice(0, Math.max(1, limit - 1));
        sliced.push(outsideCarbs[0]);
        return sliced;
      }
    }

    return catPicked.slice(0, limit);
  }

  const allScored: MealCandidate[] = [];
  for (const r of pool) {
    const cand = buildBestCandidateForRecipe(r, resolved, maxKcal);
    if (cand) allScored.push(cand);
  }
  sortMealCandidates(allScored);

  const selected: MealCandidate[] = [];
  const usedIds = new Set<string>();
  const catCounts: Record<string, number> = {};

  const tryAdd = (c: MealCandidate): boolean => {
    if (selected.length >= limit || usedIds.has(c.id)) return false;
    if ((catCounts[c.category] || 0) >= 2) return false;
    usedIds.add(c.id);
    catCounts[c.category] = (catCounts[c.category] || 0) + 1;
    selected.push(c);
    return true;
  };

  if (needCarb >= 30) {
    let carbAdded = 0;
    for (const c of allScored) {
      if (carbAdded >= 2) break;
      if (isCarbRichRecipe(c) && tryAdd(c)) carbAdded += 1;
    }
  }

  if (needProtein >= 20) {
    let protAdded = selected.filter((c) => isProteinRichRecipe(c) && !isCarbRichRecipe(c)).length;
    for (const c of allScored) {
      if (protAdded >= 2) break;
      if (isProteinRichRecipe(c) && !isCarbRichRecipe(c) && tryAdd(c)) protAdded += 1;
    }
    let totalProt = selected.filter(isProteinRichRecipe).length;
    for (const c of allScored) {
      if (totalProt >= 2) break;
      if (isProteinRichRecipe(c) && tryAdd(c)) totalProt += 1;
    }
  }

  for (const c of allScored) {
    if (selected.length >= limit) break;
    tryAdd(c);
  }

  return sortMealCandidates(selected);
}

/** Chọn 1–3 món (từ tối đa 8 ứng viên, bước 0.5 phần) có tổng sát mealTarget nhất. */
export function pickMealCombos(
  target: RemainingMacros | null | undefined,
  candidates: MealCandidate[],
  opts: { limit?: number } = {},
): MealCombo[] {
  if (!target || target.kcal == null || !Number.isFinite(Number(target.kcal)) || Number(target.kcal) <= 0) {
    return [];
  }
  const pool = (candidates || []).slice(0, 8);
  if (!pool.length) return [];

  const resolved = resolveMacroTarget(target);
  const hasPrimary = pool.some((c) => !c.crossCategory);
  const maxComboKcal = resolved.kcal * 1.45;
  const maxOut = opts.limit ?? 3;

  const makeItem = (c: MealCandidate, qty: number): MealComboItem => ({
    id: c.id,
    name: c.name,
    category: c.category,
    qty,
    kcal: Math.round(c.per_kcal * qty),
    protein_g: r1(c.per_protein_g * qty),
    carb_g: r1(c.per_carb_g * qty),
    fat_g: r1(c.per_fat_g * qty),
    ...(c.crossCategory ? { crossCategory: true } : {}),
  });

  const bestByRecipeSet = new Map<string, MealCombo>();

  const evalCombo = (items: MealComboItem[]) => {
    if (hasPrimary && !items.some((it) => !it.crossCategory)) return;
    const total = {
      kcal: items.reduce((s, x) => s + x.kcal, 0),
      protein_g: r1(items.reduce((s, x) => s + x.protein_g, 0)),
      carb_g: r1(items.reduce((s, x) => s + x.carb_g, 0)),
      fat_g: r1(items.reduce((s, x) => s + x.fat_g, 0)),
    };
    const score = r2(scoreMacros4(total, resolved) - 0.3 * (items.length - 1));
    const key = items.map((x) => x.id).sort().join('|');
    const prev = bestByRecipeSet.get(key);
    if (!prev || score > prev.score) {
      bestByRecipeSet.set(key, {
        items,
        total,
        diff: {
          kcal: Math.round(resolved.kcal - total.kcal),
          protein_g: r1(resolved.protein_g - total.protein_g),
          carb_g: r1(resolved.carb_g - total.carb_g),
          fat_g: r1(resolved.fat_g - total.fat_g),
        },
        score,
      });
    }
  };

  for (let i = 0; i < pool.length; i += 1) {
    for (const qi of CANDIDATE_QTYS) {
      const a = makeItem(pool[i], qi);
      evalCombo([a]);
      if (a.kcal > maxComboKcal) continue;

      for (let j = i + 1; j < pool.length; j += 1) {
        for (const qj of CANDIDATE_QTYS) {
          const b = makeItem(pool[j], qj);
          if (a.kcal + b.kcal > maxComboKcal) continue;
          evalCombo([a, b]);

          for (let k = j + 1; k < pool.length; k += 1) {
            for (const qk of CANDIDATE_QTYS) {
              const c = makeItem(pool[k], qk);
              if (a.kcal + b.kcal + c.kcal > maxComboKcal) continue;
              evalCombo([a, b, c]);
            }
          }
        }
      }
    }
  }

  return [...bestByRecipeSet.values()]
    .sort((a, b) => (b.score - a.score) || (a.items.length - b.items.length))
    .slice(0, maxOut);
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

function formatDiffSummary(diff: MealCombo['diff']): string {
  const parts: string[] = [];
  const fmt = (val: number, unit: string, label: string) => {
    if (Math.abs(val) < (unit === 'kcal' ? 15 : 2)) return;
    parts.push(`${val > 0 ? 'còn thiếu' : 'dư'} ~${Math.abs(val)}${unit} ${label}`);
  };
  fmt(diff.kcal, 'kcal', 'năng lượng');
  fmt(diff.protein_g, 'g', 'đạm');
  fmt(diff.carb_g, 'g', 'carb');
  fmt(diff.fat_g, 'g', 'béo');
  return parts.length ? parts.join(', ') : 'rất sát mục tiêu bữa này';
}

export function formatCandidatesContext(opts: {
  intent: AiIntentKind;
  remaining?: RemainingMacros | null;
  mealTarget?: RemainingMacros | null;
  remainingMeals?: number;
  hasApprovedTarget?: boolean;
  mealCandidates?: MealCandidate[];
  mealsByRef?: Record<string, MealCandidate>;
  bestCombo?: MealCombo | null;
  todayCoachSession?: { title?: string | null; items?: Array<{ name: string }> } | null;
  todayAdhocSessions?: Array<{ title?: string | null; items?: Array<{ name: string }> }>;
  readiness?: { score?: number | null; level?: string | null } | null;
  recentMuscles?: string[];
  exercisesByRef?: Record<string, ExerciseCandidateRow>;
  injuries?: string | null;
  safetyBlocked?: { blocked: boolean; reason: SafetyReason | string | null };
}): string {
  const lines: string[] = [];

  if (opts.intent === 'meal') {
    if (!opts.hasApprovedTarget || !opts.remaining || opts.remaining.kcal == null) {
      lines.push('[Trạng thái dinh dưỡng]: Khách CHƯA có mục tiêu dinh dưỡng được duyệt. Không gợi ý số phần hay khối <actions>, hãy khuyên khách hỏi Coach Dino chốt mục tiêu.');
    } else {
      const rem = opts.remaining;
      const mealsLeft = Math.max(1, Math.floor(Number(opts.remainingMeals || 1)));
      lines.push(
        `[Macro còn lại hôm nay]: ${Math.round(Number(rem.kcal))} kcal | P ${r1(Number(rem.protein_g || 0))}g | C ${r1(Number(rem.carb_g || 0))}g | F ${r1(Number(rem.fat_g || 0))}g (ước tính còn ${mealsLeft} bữa)`,
      );

      const mTarget = opts.mealTarget || computeMealTarget(rem, mealsLeft);
      if (mTarget && mTarget.kcal != null) {
        const mealLabel = mealsLeft <= 1 ? 'bữa cuối hôm nay' : `1/${mealsLeft} phần còn lại`;
        lines.push(
          `[Mục tiêu bữa này (${mealLabel})]: ${Math.round(Number(mTarget.kcal))} kcal | P ${r1(Number(mTarget.protein_g || 0))}g | C ${r1(Number(mTarget.carb_g || 0))}g | F ${r1(Number(mTarget.fat_g || 0))}g`,
        );
      }

      const entries = Object.entries(opts.mealsByRef || {});
      if (entries.length) {
        const refById = new Map<string, string>(entries.map(([ref, c]) => [c.id, ref]));
        const combo = opts.bestCombo || (mTarget ? pickMealCombos(mTarget, entries.map(([, c]) => c), { limit: 1 })[0] : null);
        if (combo && combo.items.length) {
          const itemLabels = combo.items.map((it) => {
            const ref = refById.get(it.id) || '?';
            return `${ref}: ${it.name} (${it.qty} phần)`;
          });
          const actionStub = JSON.stringify(
            combo.items.map((it) => ({ t: 'meal', ref: refById.get(it.id) || '', qty: it.qty })),
          );
          lines.push('[Gợi ý chính (combo sát mục tiêu bữa này nhất — BẮT BUỘC đề xuất, KHÔNG được từ chối)]:');
          lines.push(`- Kết hợp: ${itemLabels.join(' + ')}`);
          lines.push(`- Tổng combo: ${combo.total.kcal} kcal | P ${combo.total.protein_g}g | C ${combo.total.carb_g}g | F ${combo.total.fat_g}g`);
          lines.push(`- So với mục tiêu bữa này: ${formatDiffSummary(combo.diff)}. Nêu rõ phần còn thiếu/dư sau bữa này nếu có.`);
          lines.push(`- Khối <actions> gợi ý: <actions>${actionStub}</actions>`);
        }

        lines.push('[Ứng viên món ăn từ kho recipes (CHỈ chọn ref trong danh sách này cho khối <actions>, KHÔNG viết mã M1..M8 ra lời)]');
        for (const [ref, c] of entries) {
          const extraTags = [
            c.is_veg ? 'chay' : '',
            c.note ? c.note : '',
          ].filter(Boolean).join('; ');
          lines.push(`- ${ref}: ${c.name} (${c.qty} phần -> ${c.kcal} kcal, P ${c.protein_g}g, C ${c.carb_g}g, F ${c.fat_g}g${extraTags ? `; ${extraTags}` : ''})`);
        }
      } else {
        lines.push('[Ứng viên món ăn]: Không có món phù hợp trong ngưỡng kcal còn lại (> +10% mục tiêu còn lại). Không in khối <actions>.');
      }
    }
  }

  if (opts.intent === 'workout') {
    if (opts.safetyBlocked?.blocked) {
      const reason = opts.safetyBlocked.reason || 'safety';
      if (reason === 'parq_flag' || reason === 'return_cleared') {
        lines.push(
          `[CẢNH BÁO AN TOÀN (${reason})]: Hồ sơ sức khỏe có mục Coach Dino cần xác nhận trước. KHÔNG gợi ý bài tập hay tạo buổi tập, KHÔNG in khối <actions>, KHÔNG dùng giọng cấp cứu hay khuyên dừng đột ngột. Hãy trả lời đúng theo mẫu sau: "${PARQ_SAFE_REPLY}"`,
        );
      } else {
        lines.push(
          `[CẢNH BÁO AN TOÀN (${reason})]: Khách báo triệu chứng đau/bất thường sức khỏe. KHÔNG gợi ý bài tập hay tạo buổi tập, KHÔNG in khối <actions>. Khuyên khách dừng tập ngay và báo Coach Dino kiểm tra.`,
        );
      }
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
      if (opts.todayAdhocSessions?.length) {
        const adhocSummary = opts.todayAdhocSessions
          .slice(0, 2)
          .map((s) => `"${s.title || 'Buổi tự tạo'}"`)
          .join(', ');
        lines.push(
          `[Buổi khách tự tạo hôm nay (adhoc)]: ${adhocSummary}. Nhắc khách đã có buổi tự tạo này, NHƯNG buổi tự tạo KHÔNG chặn gợi ý — vẫn được gợi ý 1 buổi nhẹ (mobility/corrective) và in khối <actions> nếu khách mệt hoặc muốn thêm buổi phù hợp.`,
        );
      }
      const exEntries = Object.entries(opts.exercisesByRef || {});
      if (exEntries.length) {
        lines.push('[Ứng viên bài tập từ kho exercises (CHỈ chọn ref trong danh sách này cho khối <actions>, tối đa 1 buổi <= 8 bài, KHÔNG viết mã E1..E40 ra lời)]');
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

export function sanitizeInternalRefs(
  text: string,
  opts: {
    mealsByRef?: Record<string, MealCandidate>;
    exercisesByRef?: Record<string, ExerciseCandidateRow>;
  } = {},
): string {
  let out = String(text || '');
  if (!out) return '';

  // 1. Xóa các dải mã kiểu M1-M8, M1–M8, M1‑M8, M1..M8, từ M1 đến M8, E1-E40...
  out = out
    .replace(/\b(?:từ|trong\s+danh\s+sách|danh\s+sách)?\s*[ME]\d{1,2}\s*(?:[-–—‑~]|\.{2,3}|…|đến|tới)\s*[ME]\d{1,2}\b/gi, '')
    .replace(/\(\s*[ME]\d{1,2}(?:\s*[,;/]\s*[ME]\d{1,2})*\s*\)/g, '')
    .replace(/\[\s*[ME]\d{1,2}(?:\s*[,;/]\s*[ME]\d{1,2})*\s*\]/g, '');

  // 2. Thay mã đơn lẻ M\d+ / E\d+ bằng tên món/bài tương ứng (tránh lặp tên nếu tên đã đứng ngay trước)
  out = out.replace(/(?<![A-Za-z0-9_])([ME]\d{1,2})(?![A-Za-z0-9_])/g, (_m, ref: string, offset: number, full: string) => {
    const key = ref.toUpperCase();
    let replacement = '';
    if (key.startsWith('M')) {
      replacement = opts.mealsByRef?.[key]?.name || '';
    } else if (key.startsWith('E')) {
      const ex = opts.exercisesByRef?.[key];
      replacement = ex ? String(ex.name_en || ex.name_vi || '') : '';
    }
    if (!replacement) return '';
    const before = full.slice(Math.max(0, offset - replacement.length - 8), offset);
    if (normVi(before).includes(normVi(replacement))) {
      return '';
    }
    return replacement;
  });

  // 3. Dọn khoảng trắng & dấu câu dư sau khi xóa mã
  return out
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    .replace(/\s*[-–:]\s*(?=[,.;:!?]|$)/gm, '')
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function finalizeAiReply(
  reply: string,
  opts: {
    mealsByRef?: Record<string, MealCandidate>;
    exercisesByRef?: Record<string, ExerciseCandidateRow>;
    safetyBlocked?: { blocked: boolean; reason: SafetyReason | string | null };
    hasActions?: boolean;
  } = {},
): string {
  const cleaned = sanitizeInternalRefs(reply, opts);

  if (
    opts.safetyBlocked?.blocked
    && (opts.safetyBlocked.reason === 'parq_flag' || opts.safetyBlocked.reason === 'return_cleared')
    && /dừng\s+tập|ngừng\s+tập|cấp\s+cứu/i.test(cleaned)
  ) {
    return PARQ_SAFE_REPLY;
  }

  return tidyReplyText(cleaned || (opts.hasActions ? 'Gợi ý phù hợp cho bạn bên dưới:' : String(reply || '').trim()));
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
  // DINO-032 fix2: chấp nhận cách AI hay viết: "8-12 reps", "10 lần", "30-45s", "45 giây", "1 phút", "8–12"
  let s = String(raw).trim().toLowerCase().replace(/[‐‑‒–—]/g, '-');
  if (!s) return null;
  const isMin = /(phut|phút|min)/.test(s);
  const isSec = isMin || /(\d)\s*(s|sec|giay|giây)\b/.test(s) || /(giay|giây|sec)/.test(s);
  s = s.replace(/(reps?|lần|lan|lượt|luot|cái|cai|phút|phut|min|giây|giay|sec|s)\b/g, ' ').replace(/\s+/g, ' ').trim();

  const nums = (s.match(/\d+/g) || []).map(Number).slice(0, 2);
  if (!nums.length) return null;
  const a = nums[0];
  const b = nums.length > 1 ? nums[1] : nums[0];
  if (b < a) return null;

  if (isSec) {
    const sec = Math.round((isMin ? b * 60 : b));
    if (sec >= 20 && sec <= 180) return { reps: `${sec}s`, reps_min: null, reps_max: null, duration_sec: sec };
    return null;
  }
  if (a >= 1 && b <= 30) {
    return a === b
      ? { reps: String(a), reps_min: a, reps_max: a, duration_sec: null }
      : { reps: `${a}-${b}`, reps_min: a, reps_max: b, duration_sec: null };
  }
  return null;
}

/** DINO-032 fix2: số hiệp "3", "2-3", "1–2 set" → lấy số lớn nhất, kẹp 1..6. */
export function parseSetsSpec(raw: unknown): number | null {
  if (raw == null || typeof raw === 'boolean' || raw === '') return null;
  const nums = (String(raw).match(/\d+/g) || []).map(Number);
  if (!nums.length) return null;
  const n = Math.max(...nums.slice(0, 2));
  return Number.isInteger(n) && n >= 1 && n <= 6 ? n : null;
}

/** DINO-032 fix2: AI không in khối <actions> hợp lệ → dựng buổi từ chính các bài AI đã nêu trong câu trả lời (theo thứ tự),
 *  hoặc 6 ứng viên đầu nếu AI nêu < 3 bài. Hiệp/rep an toàn mặc định. */
export function fallbackSessionAction(
  exercisesByRef: Record<string, ExerciseCandidateRow>,
  replyText: string,
  opts: { tired?: boolean } = {},
): ValidatedSessionAction | null {
  const all = Object.values(exercisesByRef || {});
  if (!all.length) return null;
  const text = String(replyText || '').toLowerCase().replace(/[‐‑‒–—]/g, '-');
  const named = all
    .map((ex) => ({ ex, pos: ex.name_en ? text.indexOf(String(ex.name_en).toLowerCase().replace(/[‐‑‒–—]/g, '-')) : -1 }))
    .filter((x) => x.pos >= 0)
    .sort((x, y) => x.pos - y.pos)
    .map((x) => x.ex);
  const pick = (named.length >= 3 ? named : all.slice(0, 6)).slice(0, 8);
  const items: ValidatedSessionItem[] = pick.map((ex) => {
    const cat = String(ex.category || '').toLowerCase();
    const timed = cat === 'mobility' || cat === 'corrective';
    return {
      exercise_id: ex.id,
      name: String(ex.name_en || ex.name_vi || 'Exercise'),
      sets: 2,
      reps: timed ? '30s' : '10-12',
      reps_min: timed ? null : 10,
      reps_max: timed ? null : 12,
      duration_sec: timed ? 30 : null,
    };
  });
  if (!items.length) return null;
  const recov = pick.filter((ex) => ['mobility', 'corrective'].includes(String(ex.category || '').toLowerCase())).length;
  return {
    t: 'session',
    title: opts.tired ? 'Buổi nhẹ phục hồi' : 'Buổi tập gợi ý',
    session_type: recov === pick.length ? 'corrective' : 'strength',
    items,
  };
}

/** DINO-032 fix2: làm sạch hiển thị — bỏ ** __ của markdown, số lẻ dùng dấu phẩy. */
export function tidyReplyText(text: string): string {
  return String(text || '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/(\d)\.(\d)(?=\s?(g|kg|kcal|km|%|phần|ph)\b)/g, '$1,$2');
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
        let ex = getFromMap(opts.exercisesByRef, ref);
        if (!ex && typeof ri.name === 'string' && opts.exercisesByRef) {
          // AI ghi tên bài thay vì mã → khớp theo tên tiếng Anh trong danh sách ứng viên
          const want = ri.name.trim().toLowerCase();
          const vals = opts.exercisesByRef instanceof Map ? [...opts.exercisesByRef.values()] : Object.values(opts.exercisesByRef);
          ex = vals.find((v) => String(v.name_en || '').toLowerCase() === want);
        }
        if (!ex) continue;

        const sets = parseSetsSpec(ri.sets);
        if (sets == null) continue;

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
