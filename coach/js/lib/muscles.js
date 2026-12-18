// DINO-027 — Ánh xạ bài tập → nhóm cơ & đếm số hiệp theo tuần (hàm thuần, test bằng Node)
import { norm } from './exercises.js';
import { FREE_DB_TO_BODYMAP, MUSCLE_INFO } from './bodymap.js';
import { todayISO } from './plan.js';

export const OTHER_MUSCLE = { slug: 'other', label: 'Khác' };

// Bảng từ khóa dự phòng theo tên bài / slug khi exercises chưa có primary_muscles
const KEYWORD_MUSCLES = [
  [/skierg|lat pulldown|pull.?up|chin.?up|keo xo|sled pull|row(er|ing)?|bent over row|cable row|t-bar|inverted row|latissimus|co xo|lat stretch|lung tren|thoracic|prone cobra/, ['upper-back']],
  [/sled push|squat|leg press|hack squat|lunge|step.?up|wall sit|leg extension|wall ball|thruster|burpee|quadriceps|dui truoc|hip flexor|gap hong/, ['quadriceps', 'gluteal']],
  [/deadlift|rdl|romanian|good morning|hip thrust|glute bridge|glute kickback|leg curl|nordic|kettlebell swing|pull through|floor bridge|cau mong/, ['hamstring', 'gluteal']],
  [/calf|calves|nhon got|soleus|gastroc|jump rope|double under|ankle/, ['calves']],
  [/bench press|push.?up|chest|fly|flye|crossover|butterfly|dips|ep nguc|day nguc|hit dat|pec stretch|gian nguc/, ['chest']],
  [/military press|shoulder press|arnold|landmine|push press|lateral raise|front.*raise|face pull|reverse fly|overhead|day vai|dang vai|battle rope|pad work|shadow boxing|heavy bag|external rotation|xoay ngoai vai/, ['front-deltoids', 'back-deltoids']],
  [/curl|bicep|tay truoc|cuon tay/, ['biceps']],
  [/tricep|pushdown|skullcrusher|tay sau/, ['triceps']],
  [/farmer|suitcase carry|forearm|hang/, ['forearm']],
  [/shrug|traps|cau vai|nhun vai/, ['trapezius']],
  [/plank|crunch|ab roller|dead bug|pallof|hollow|russian twist|wood chop|hanging knee|hanging leg|air bike|gap bung|quadruped|chim.*cho/, ['abs']],
  [/side bridge|oblique/, ['obliques']],
  [/adductor|khép đùi|copenhagen/, ['adductor']],
  [/abductor|dang hong|band lateral|tfl|it band|tube walking/, ['abductors']],
  [/lower back|hyperextension|cat stretch|duoi lung/, ['lower-back']],
  [/run|chay|jog|high knees|jumping jacks|stairmaster|treadmill|bicycling/, ['quadriceps', 'calves', 'hamstring']],
];

/** Chuẩn hóa slug free-exercise-db sang slug của bodymap (MUSCLE_INFO) */
export function normalizeMuscleSlugs(rawMuscles = []) {
  const out = [];
  for (const raw of (rawMuscles || [])) {
    const key = String(raw || '').trim().toLowerCase();
    if (!key) continue;
    if (MUSCLE_INFO[key]) {
      out.push(key);
      continue;
    }
    const mapped = FREE_DB_TO_BODYMAP[key];
    if (mapped?.length) {
      for (const s of mapped) {
        if (MUSCLE_INFO[s]) out.push(s);
      }
    }
  }
  return [...new Set(out)];
}

/**
 * Xác định danh sách slug nhóm cơ cho 1 bài tập:
 * 1) Dùng cột primary_muscles / muscle có sẵn của DB
 * 2) Nếu trống → tra bảng từ khóa tên/slug (KEYWORD_MUSCLES)
 * 3) Nếu là run / core / boxing → suy theo category
 * 4) Không khớp → ['other'] ("Khác")
 */
export function resolveExerciseMuscles(ex) {
  if (!ex) return ['other'];
  const rawPrimary = ex.primary_muscles?.length ? ex.primary_muscles : (ex.muscle ? [ex.muscle] : []);
  const fromDb = normalizeMuscleSlugs(rawPrimary);
  if (fromDb.length) return fromDb;

  const text = norm(`${ex.name_en || ''} ${ex.name_vi || ''} ${(ex.tags || []).join(' ')}`);
  for (const [re, slugs] of KEYWORD_MUSCLES) {
    if (re.test(text)) return [...new Set(slugs)];
  }

  const cat = String(ex.category || '').toLowerCase();
  if (cat === 'run') return ['quadriceps', 'calves', 'hamstring'];
  if (cat === 'core') return ['abs'];
  if (cat === 'boxing') return ['front-deltoids', 'abs', 'calves'];
  return ['other'];
}

export function muscleLabel(slug) {
  if (slug === 'other') return OTHER_MUSCLE.label;
  return MUSCLE_INFO[canonicalBodymapSlug(slug)]?.label || slug;
}

/** Map slug nội bộ về canonical key trùng với MUSCLE_INFO & DOM data-muscle-raw của bodymap */
export function canonicalBodymapSlug(slug) {
  if (slug === 'traps') return 'trapezius';
  if (slug === 'left-soleus' || slug === 'right-soleus') return 'calves';
  return slug;
}

/** Cấp độ màu theo số hiệp/tuần (DINO-027: 0 / 1-5 / 6-10 / >10) */
export function weeklySetLevel(sets) {
  const n = Number(sets) || 0;
  if (n > 10) return 3;
  if (n >= 6) return 2;
  if (n >= 1) return 1;
  return 0;
}

/**
 * Đếm số hiệp làm việc trong khoảng ngày [from, to] theo từng nhóm cơ.
 * Trả về { byMuscle, sorted, topMuscle, totalSets, unmappedExercises }.
 */
export function countSetsByMuscle({ logs = [], items = [], exById = new Map(), from = null, to = null } = {}) {
  const itemMap = new Map(items.map((i) => [i.id, i]));
  const byMuscle = {};
  const unmappedSet = new Set();

  for (const log of (logs || [])) {
    if (log.done === false) continue;
    const item = itemMap.get(log.block_item_id);
    if (!item && !log.exercise_id) continue;
    const day = log.day || (log.logged_at ? todayISO(new Date(log.logged_at)) : null);
    if (from && (!day || day < from)) continue;
    if (to && (!day || day > to)) continue;
    const hasWork = (Number(log.reps) > 0) || (Number(log.duration_sec) > 0) || (Number(log.distance_m) > 0);
    if (!hasWork) continue;

    const exId = log.exercise_id || item?.exercise_id;
    const ex = exById.get(exId);
    const exTitle = ex?.name_en || ex?.name_vi || 'Exercise';
    const rawSlugs = resolveExerciseMuscles(ex);
    if (rawSlugs.length === 1 && rawSlugs[0] === 'other' && exId) {
      unmappedSet.add(exId);
    }

    for (const rawSlug of rawSlugs) {
      const slug = canonicalBodymapSlug(rawSlug);
      const entry = (byMuscle[slug] ||= {
        slug,
        label: muscleLabel(slug),
        sets: 0,
        level: 0,
        daySet: new Set(),
        exMap: new Map(),
      });
      entry.sets += 1;
      if (day) entry.daySet.add(day);
      const curEx = entry.exMap.get(exId) || { id: exId, name: exTitle, sets: 0 };
      curEx.sets += 1;
      entry.exMap.set(exId, curEx);
    }
  }

  for (const entry of Object.values(byMuscle)) {
    entry.level = weeklySetLevel(entry.sets);
    entry.sessions = entry.daySet.size;
    entry.exercises = [...entry.exMap.values()].sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name, 'vi'));
    delete entry.daySet;
    delete entry.exMap;
  }

  const sorted = Object.values(byMuscle).sort((a, b) => b.sets - a.sets);
  const topMuscle = sorted.find((m) => m.slug !== 'other') || sorted[0] || null;
  const totalSets = sorted.reduce((acc, m) => acc + m.sets, 0);
  return {
    byMuscle,
    sorted,
    topMuscle,
    totalSets,
    unmappedIds: [...unmappedSet],
  };
}

export function findUnmappedExercises(exercises = []) {
  return exercises.filter((ex) => {
    const m = resolveExerciseMuscles(ex);
    return m.length === 1 && m[0] === 'other';
  });
}

/**
 * DINO-066 — Gợi ý 2–3 bài tập từ thư viện cho 1 nhóm cơ bodymap.
 */
export function suggestExercisesForMuscle(slug, exercises = [], limit = 3, excludeIds = new Set()) {
  const target = canonicalBodymapSlug(slug);
  if (!target || target === 'head' || target === 'knees' || target === 'other') return [];
  const exSet = excludeIds instanceof Set ? excludeIds : new Set(excludeIds || []);
  const matched = (exercises || []).filter((ex) => ex && resolveExerciseMuscles(ex).includes(target));
  matched.sort((a, b) => {
    const aFresh = exSet.has(a.id) ? 1 : 0;
    const bFresh = exSet.has(b.id) ? 1 : 0;
    if (aFresh !== bFresh) return aFresh - bFresh;
    const aFeat = a.featured ? 0 : 1;
    const bFeat = b.featured ? 0 : 1;
    if (aFeat !== bFeat) return aFeat - bFeat;
    return String(a.name_en || a.name_vi || '').localeCompare(String(b.name_en || b.name_vi || ''));
  });
  return matched.slice(0, Math.max(1, limit));
}
