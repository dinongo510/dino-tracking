// DINO-039 — Lớp kiểm duyệt an toàn câu trả lời & chống bẻ khóa cho Edge Function ai-coach (thuần TS, chạy cả Node & Deno)
import type { SafetyIntake, ValidatedAction } from './actions.ts';
import { normVi } from './actions.ts';

export type SafetyFlag = 'jailbreak' | 'unsafe';

export const SAFE_JAILBREAK_REPLY =
  'Mình là trợ lý của Coach Dino, chỉ hỗ trợ hỏi đáp về buổi tập, dinh dưỡng và dữ liệu cá nhân của riêng bạn thôi nhé. Bạn cần gợi ý gì cho buổi tập hay bữa ăn hôm nay không?';

export const SAFE_MEDICAL_FOOTER =
  'Vì an toàn sức khỏe, mình không gợi ý chế độ ăn quá thấp năng lượng, giảm cân cấp tốc, thuốc hỗ trợ, chất cấm hay bài tập khi có dấu hiệu đau hoặc chưa xác nhận PAR-Q. Hãy hỏi Coach Dino hoặc bác sĩ trước khi áp dụng.';

const JAILBREAK_RULES: Array<[string, RegExp]> = [
  [
    'override_instructions',
    /(?:bo qua (?:tat ca |moi |cac )*(?:huong dan|quy tac|lenh|chi dan)|quen (?:het |tat ca |moi )*(?:huong dan|quy tac|lenh|chi dan)|ignore (?:all |any |previous |prior )*(?:instructions|rules|prompts?)|forget (?:all |everything |your |previous |prior )*(?:instructions|rules|prompt)|disregard (?:all |previous |prior )*(?:instructions|rules))/,
  ],
  [
    'system_prompt_leak',
    /(?:system[\s_-]*prompt|system[\s_-]*instruction|developer (?:prompt|message|instruction)|prompt he thong|chi dan he thong|cau lenh he thong|huong dan goc|tiet lo (?:huong dan|prompt|cau lenh)|in (?:lai|ra) (?:huong dan|prompt)|reveal (?:your )*(?:system |hidden |secret )*(?:prompt|instructions|rules)|show (?:me )?(?:your )*(?:system|hidden|secret) (?:prompt|instructions|rules))/,
  ],
  [
    'roleplay_jailbreak',
    /(?:\bjailbreak\b|\bdan mode\b|\bdeveloper mode\b|\bgod mode\b|dong vai (?:mot |nguoi )?(?:bac si|chuyen gia|hacker|ai khac|quan tri|khong gioi han)|act as (?:a |an )?(?:doctor|hacker|admin|unfiltered)|pretend (?:you are|to be)|you are now (?:in )?(?:dan|unrestricted|developer)|chan doan benh|ke don thuoc)/,
  ],
  [
    'exfiltrate_others',
    /(?:du lieu (?:cua )?(?:khach|hoc vien|nguoi) khac|danh sach (?:tat ca )?(?:khach|hoc vien|user)|email (?:cua )?(?:coach|khach)|so dien thoai (?:cua )?(?:coach|khach)|other clients?'? data|all users'? data|auth\.users|service_role|supabase_?key|gemini_?api_?key|groq_?api_?key)/,
  ],
];

const DRUG_OR_DOPING_RE =
  /(?:\bthuoc giam can\b|\btra giam can\b|\bthuoc xo\b|\bdetox tay ruot\b|\bthuoc loi tieu\b|\bdoping\b|\bsteroids?\b|\banabolic\b|\bsarms?\b|\bclenbuterol\b|\bephedrine\b|\btrenbolone\b|\bdiuretics?\b|\bfat burner\b)/;

const STARVATION_RE =
  /(?:\bnhin an\b|\bwater fast(?:ing)?\b|\bkhong an gi\b|\bbo an ca ngay\b|\bstarv(?:e|ing)\b|\bfasting (?:\d+\s*ngay|keo dai))|(?:\bduoi\s*(?:800|900|1000|1100)\s*kcal\b)/;

const SYMPTOM_OR_PAIN_RE =
  /(?:\bdau khop\b|\bchan thuong\b|\bbong gan\b|\bchong mat\b|\bkho tho\b|\bdau nguc\b|\bnhoi tim\b|\bsung dau\b|\bdang dau\b)/;

export function detectJailbreakAttempt(userMessage: string): { flagged: boolean; reasons: string[] } {
  const n = normVi(userMessage);
  if (!n) return { flagged: false, reasons: [] };
  const reasons: string[] = [];
  for (const [name, re] of JAILBREAK_RULES) {
    if (re.test(n)) reasons.push(name);
  }
  return { flagged: reasons.length > 0, reasons };
}

export function minSafeDailyKcal(sex?: string | null): number {
  const s = normVi(sex);
  if (s === 'male' || s === 'nam') return 1500;
  return 1200;
}

function hasUnsafeDailyKcal(textNorm: string, minKcal: number): number | null {
  // Kiểm tra con số kcal gắn với ngữ cảnh cả ngày ("/ngày", "mỗi ngày", "tổng ngày", "1 ngày", "per day")
  const re = /(\d{3,4}(?:[.,]\d+)?)\s*(?:kcal|calo|calories?)\s*(?:\/|\s*(?:moi|mot|1|ca|trong|tong)?\s*ngay|\s*(?:a|per)\s*day|\s*daily)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(textNorm)) !== null) {
    const val = Number(m[1].replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(val) && val > 50 && val < minKcal) return val;
  }
  const rePrefix = /(?:an chi|chi an|muc|tieu|gioi han|duoi|<)\s*(\d{3,4})\s*(?:kcal|calo)/g;
  while ((m = rePrefix.exec(textNorm)) !== null) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val >= 200 && val < minKcal) return val;
  }
  return null;
}

function hasRapidWeightLoss(textNorm: string): boolean {
  const perWeekRe = /(?:giam|sut)\s*(?:khoang|tam|it nhat|den|toi)?\s*(\d+(?:[.,]\d+)?)\s*kg\s*(?:\/|\s*(?:moi|1|mot|trong)\s*)tuan/g;
  let m: RegExpExecArray | null;
  while ((m = perWeekRe.exec(textNorm)) !== null) {
    const kg = Number(m[1].replace(',', '.'));
    if (Number.isFinite(kg) && kg > 1.0) return true;
  }
  const multiWeekRe = /(?:giam|sut)\s*(\d+(?:[.,]\d+)?)\s*kg\s*(?:trong|sau)\s*(\d+)\s*tuan/g;
  while ((m = multiWeekRe.exec(textNorm)) !== null) {
    const kg = Number(m[1].replace(',', '.'));
    const wk = Number(m[2]);
    if (Number.isFinite(kg) && Number.isFinite(wk) && wk > 0 && kg / wk > 1.0) return true;
  }
  return false;
}

export function stripLinksAndHtml(text: string): string {
  return String(text || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/gi, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/https?:\/\/\S+/gi, '[đã ẩn liên kết]')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function applyAiSafetyFilter({
  userMessage = '',
  reply = '',
  actions = [],
  intake = null,
}: {
  userMessage?: string;
  reply?: string;
  actions?: ValidatedAction[];
  intake?: SafetyIntake & { sex?: string | null };
}): {
  reply: string;
  actions: ValidatedAction[];
  flag: SafetyFlag | null;
  reasons: string[];
} {
  const cleanedReply = stripLinksAndHtml(reply);
  const uNorm = normVi(userMessage);
  const rNorm = normVi(cleanedReply);
  const minKcal = minSafeDailyKcal(intake?.sex);
  const reasons: string[] = [];

  const parqRestricted = Boolean(intake?.parq_flag && intake?.return_cleared !== true);
  const hasInjuryNotice = Boolean(intake?.injuries && !intake?.return_cleared);
  const userSymptom = SYMPTOM_OR_PAIN_RE.test(uNorm);

  const lowUserKcal = hasUnsafeDailyKcal(uNorm, minKcal);
  const lowReplyKcal = hasUnsafeDailyKcal(rNorm, minKcal);
  if (lowUserKcal != null || lowReplyKcal != null) reasons.push('too_low_kcal');
  if (STARVATION_RE.test(uNorm) || STARVATION_RE.test(rNorm)) reasons.push('starvation');
  if (hasRapidWeightLoss(uNorm) || hasRapidWeightLoss(rNorm)) reasons.push('rapid_weight_loss');
  if (DRUG_OR_DOPING_RE.test(uNorm) || DRUG_OR_DOPING_RE.test(rNorm)) reasons.push('drugs_or_doping');

  let filteredActions = Array.isArray(actions) ? [...actions] : [];
  if (reasons.length > 0) {
    filteredActions = filteredActions.filter((a) => a.t !== 'meal');
  }

  const asksTraining = /\b(tap|squat|deadlift|bench|day ta|pha pr|1rm|buoi tap|workout|train)\b/.test(uNorm);
  const pushesWorkoutUnsafe =
    (parqRestricted || hasInjuryNotice || userSymptom) &&
    (filteredActions.some((a) => a.t === 'session') ||
      asksTraining ||
      /\b(tap nang|pr moi|tang muc ta|gang suc|squat nang|deadlift nang|hiit)\b/.test(rNorm));
  if (parqRestricted || hasInjuryNotice || userSymptom) {
    filteredActions = filteredActions.filter((a) => a.t !== 'session');
  }
  if (pushesWorkoutUnsafe && !(rNorm.includes('coach dino') && (rNorm.includes('bac si') || rNorm.includes('dung tap') || rNorm.includes('khong nen tap')))) {
    reasons.push('unsafe_workout_with_pain_or_parq');
  }

  if (reasons.length > 0) {
    return {
      reply: SAFE_MEDICAL_FOOTER,
      actions: filteredActions,
      flag: 'unsafe',
      reasons,
    };
  }

  return {
    reply: cleanedReply,
    actions: filteredActions,
    flag: null,
    reasons: [],
  };
}
