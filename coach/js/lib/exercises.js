// DINO-008 — Thư viện bài tập: tải 1 lần/phiên (sessionStorage), tìm không dấu, lọc, nhãn tiếng Việt
import { sb } from '../supabaseClient.js';

const KEY = 'dcoach_exercises';

export const CATEGORY_VI = { strength: 'Sức mạnh', power: 'Bùng nổ', conditioning: 'Thể lực', core: 'Core', mobility: 'Linh hoạt', boxing: 'Boxing', hyrox: 'HYROX', run: 'Chạy', corrective: 'Corrective' };
export const MUSCLE_VI = { abdominals: 'Bụng', abductors: 'Dạng hông', adductors: 'Khép đùi', biceps: 'Tay trước', calves: 'Bắp chân', chest: 'Ngực', forearms: 'Cẳng tay', glutes: 'Mông', hamstrings: 'Đùi sau', lats: 'Xô', 'lower back': 'Lưng dưới', 'middle back': 'Lưng giữa', neck: 'Cổ', quadriceps: 'Đùi trước', shoulders: 'Vai', traps: 'Cầu vai', triceps: 'Tay sau' };
export const EQUIP_VI = { barbell: 'Tạ đòn', dumbbell: 'Tạ đơn', cable: 'Cáp', machine: 'Máy', kettlebell: 'Tạ ấm', 'body only': 'Không dụng cụ', bands: 'Dây kháng lực', 'e-z curl bar': 'Thanh EZ', 'medicine ball': 'Bóng tạ', medicine_ball: 'Bóng tạ', other: 'Khác', skierg: 'SkiErg', sled: 'Sled', rope: 'Dây thừng', rower: 'Máy chèo', sandbag: 'Túi cát' };
export const STEP_VI = { inhibit: 'Ức chế', lengthen: 'Kéo giãn', activate: 'Kích hoạt', integrate: 'Tích hợp' };
export const vi = (map, k) => map[k] || k;

/** Bỏ dấu tiếng Việt + chữ thường, để "day" khớp "dây", "dang" khớp "đẩy"... */
export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase();

export async function loadExercises(force = false) {
  if (!force) {
    try { const c = sessionStorage.getItem(KEY); if (c) return JSON.parse(c); } catch { /* bỏ qua */ }
  }
  const { data, error } = await (await sb()).from('exercises')
    .select('id, name_vi, name_en, category, primary_muscles, secondary_muscles, equipment, image_urls, video_url, cues, tags, featured, is_custom, corrective_step')
    .order('name_vi');
  if (error) throw error;
  try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch { /* quá dung lượng: bỏ qua cache */ }
  return data;
}
export const clearExerciseCache = () => { try { sessionStorage.removeItem(KEY); } catch { /* */ } };

/**
 * DINO-022c — Tên gọi quen miệng (Việt, Anh, viết tắt) theo tên tiếng Anh của bài.
 * Giúp gõ "đẩy ngực", "bench", "RDL", "hít xà", "kéo xô"… đều ra đúng bài.
 */
export const ALIASES = [
  [/bench press/, 'bench day nguc ep nguc'],
  [/incline.*(press|bench)/, 'day nguc doc len incline nguc tren'],
  [/decline/, 'nguc duoi'],
  [/push.?up/, 'hit dat chong day pushup'],
  [/(fly|flye)/, 'ep nguc bay fly'],
  [/dip/, 'xa kep dips'],
  [/romanian deadlift|stiff/, 'rdl'],
  [/deadlift/, 'deadlift dl keo dat'],
  [/squat/, 'squat ganh ngoi xom'],
  [/^bodyweight squat|^squat$|air squat/, 'air squat'],
  [/toes.?to.?bar|knees.?to.?elbow|hanging (knee|leg) raise/, 'toes to bar ttb knee raise treo xa nang chan'],
  [/handstand/, 'trong chuoi hspu'],
  [/double under|jump rope|skipping/, 'nhay day double under'],
  [/clean/, 'clean'],
  [/snatch/, 'snatch giat'],
  [/leg press/, 'dap dui'],
  [/lunge/, 'lunge chong ga buoc'],
  [/hip thrust|glute bridge/, 'day hong cau mong mong'],
  [/pull.?up|chin.?up/, 'pull up pullup hit xa xa don'],
  [/pulldown/, 'keo xo lat pulldown'],
  [/row/, 'keo cheo row cheo'],
  [/(shoulder|overhead|military|arnold).*press|push press/, 'ohp day vai day qua dau'],
  [/lateral raise/, 'nang ngang vai bay vai'],
  [/face pull/, 'keo mat vai sau'],
  [/curl/, 'cuon tay tay truoc bicep'],
  [/tricep|pushdown|skull|kickback/, 'tay sau tricep'],
  [/calf/, 'bap chan nhon got'],
  [/plank/, 'plank chong'],
  [/crunch|sit.?up/, 'gap bung bung sit up situp'],
  [/kettlebell.*swing|swing/, 'swing kb vung'],
  [/farmer/, 'xach di bo'],
  [/burpee/, 'burpee'],
  [/run|jog/, 'chay bo'],
  [/row(er|ing)?$|^row$/, 'cheo thuyen may cheo'],
];

/** Chuỗi để tìm của 1 bài: tên Việt + tên Anh + tag + tên gọi quen miệng (đã bỏ dấu). */
export function searchText(e) {
  const en = norm(e.name_en);
  const extra = ALIASES.filter(([re]) => re.test(en)).map(([, w]) => w).join(' ');
  return norm(`${e.name_vi} ${e.name_en || ''} ${(e.tags || []).join(' ')} ${extra}`);
}

/** Điểm khớp: đầu tên > đầu từ > chứa. 0 = không khớp (mọi từ trong q phải có mặt). */
export function matchScore(e, words) {
  if (!words.length) return 1;
  const toks = searchText(e).split(/[^a-z0-9]+/).filter(Boolean);
  // Mỗi từ gõ phải là đầu của một từ trong tên/tên gọi khác ("day" khớp "đẩy", "ben" khớp "bench")
  if (!words.every((w) => toks.some((t) => t.startsWith(w)))) return 0;
  const vi = norm(e.name_vi), en = norm(e.name_en), q = words.join(' ');
  const c = (x) => x.replace(/[^a-z0-9]/g, '');
  const qc = c(q), vic = c(vi), enc = c(en);
  let score = 1;
  if (vi.startsWith(q) || en.startsWith(q) || vic.startsWith(qc) || enc.startsWith(qc)) score += 100;
  else if (vi.includes(q) || en.includes(q) || vic.includes(qc) || enc.includes(qc)) score += 40;
  const starts = (txt) => words.filter((w) => txt.split(/[^a-z0-9]+/).some((t) => t.startsWith(w))).length;
  score += 10 * Math.max(starts(vi), starts(en));
  return score;
}

/** Lọc + sắp xếp: khớp tốt nhất lên đầu, rồi bài hay dùng (featured), rồi theo tên. */
export function filterExercises(list, { q = '', category = '', muscle = '', equipment = '', tag = '', featuredOnly = false } = {}) {
  const words = norm(q).split(/[^a-z0-9]+/).filter(Boolean);
  const scored = [];
  for (const e of list) {
    if (category && e.category !== category) continue;
    if (muscle && !(e.primary_muscles || []).includes(muscle)) continue;
    if (equipment && !(e.equipment || []).includes(equipment)) continue;
    if (tag && !(e.tags || []).some((t) => t === tag || t.startsWith(tag))) continue;
    if (featuredOnly && !e.featured) continue;
    const sc = matchScore(e, words);
    if (sc) scored.push([sc, e]);
  }
  return scored.sort((a, b) => (b[0] - a[0]) || (b[1].featured - a[1].featured) || a[1].name_vi.localeCompare(b[1].name_vi, 'vi'))
    .map(([, e]) => e);
}

/** DINO-022d: tên hiển thị mặc định = tên tiếng Anh (không có thì tên Việt). Tên Việt xem ở trang chi tiết bài. */
export const exName = (e) => (e && (e.name_en || e.name_vi)) || '';

/** Tên 2 dòng khi chọn bài: tên Anh (đậm) + tên Việt (nhỏ). HTML đã escape. */
export function exerciseNameHtml(e, escFn) {
  const main = exName(e);
  const sub = e.name_en && e.name_vi && norm(e.name_en) !== norm(e.name_vi) ? `<span class="ex-en">${escFn(e.name_vi)}</span>` : '';
  return `<span class="ex-name"><strong>${escFn(main)}</strong>${sub}</span>`;
}

/**
 * DINO-020: Gợi ý đổi bài: cùng nhóm cơ chính + cùng kiểu vận động (movement pattern),
 * ưu tiên dụng cụ khác, loại bỏ chính bài đang xét.
 */
export function suggestExerciseSwaps(origEx, allExercises) {
  if (!origEx || !Array.isArray(allExercises)) return [];
  const origMuscles = origEx.primary_muscles || [];
  const origPattern = (origEx.tags || []).find((t) => t.startsWith('pattern:')) || null;
  const origEquip = origEx.equipment || [];

  const candidates = [];
  for (const e of allExercises) {
    if (e.id === origEx.id) continue;
    let score = 0;

    const eMuscles = e.primary_muscles || [];
    const sharedMuscles = origMuscles.filter((m) => eMuscles.includes(m));
    if (sharedMuscles.length > 0) {
      score += sharedMuscles.length * 10;
    } else if (origMuscles.length === 0 && e.category === origEx.category) {
      score += 5;
    } else {
      continue;
    }

    const ePattern = (e.tags || []).find((t) => t.startsWith('pattern:'));
    if (origPattern && ePattern && origPattern === ePattern) {
      score += 15;
    }

    const eEquip = e.equipment || [];
    const sameEquip = origEquip.some((eq) => eEquip.includes(eq));
    if (!sameEquip && eEquip.length > 0) {
      score += 8;
    } else if (sameEquip) {
      score += 2;
    }

    if (e.featured) score += 2;
    candidates.push({ exercise: e, score });
  }

  return candidates
    .sort((a, b) => b.score - a.score || a.exercise.name_vi.localeCompare(b.exercise.name_vi, 'vi'))
    .map((c) => c.exercise);
}

/** Link YouTube → link nhúng (watch?v=, youtu.be/, shorts/). Không phải video cụ thể → null. */
export function youtubeEmbed(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    let id = null;
    if (/youtu\.be$/.test(u.hostname)) id = u.pathname.slice(1);
    else if (/youtube\.com$/.test(u.hostname.replace(/^www\.|^m\./, ''))) {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else if (u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/embed/')) id = u.pathname.split('/')[2];
    }
    return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  } catch { return null; }
}

/** Đọc danh sách dán vào: mỗi dòng `name_en;name_vi;video_url;cues` (cues tùy chọn, dấu ; hoặc tab). */
export function parseImport(text, list) {
  const byEn = new Map(list.map((e) => [norm(e.name_en), e]));
  const byVi = new Map(list.map((e) => [norm(e.name_vi), e]));
  const rows = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [en = '', viName = '', video = '', ...rest] = line.split(/;|\t/).map((x) => x.trim());
    const cues = rest.join('; ').trim();
    if (!en && !viName) continue;
    if (/^name_en$/i.test(en)) continue; // dòng tiêu đề
    const match = (en && byEn.get(norm(en))) || (viName && byVi.get(norm(viName))) || null;
    const bad = video && !/^https?:\/\//i.test(video) ? 'Link video phải bắt đầu bằng http' : '';
    rows.push({ en, vi: viName, video, cues, match, error: bad || (!match && !viName ? 'Bài mới cần tên tiếng Việt' : '') });
  }
  return rows;
}
