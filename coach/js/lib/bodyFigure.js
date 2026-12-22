// DINO-074 — Hình cơ thể có thớ cơ (skin Neon): ảnh thân người + tô đậm nhạt theo số hiệp, vẽ bằng canvas.
// Skin Pixel vẫn dùng bodymapSvgHtml. Dùng canvas thay cho filter SVG để nét đều trên Safari iOS.
import { BODY_PATHS } from './bodyPaths.js';
import { MUSCLE_INFO } from './bodymap.js';
import { weeklySetLevel, canonicalBodymapSlug, resolveExerciseMuscles, muscleLabel } from './muscles.js';

export const FIG_W = 273;
export const FIG_H = 520;
const SCALE = 2; // ảnh gốc 546 × 1040

export const bodySex = (sex) => (sex === 'female' ? 'female' : 'male');
export const bodyImg = (sex, side) => `/coach/img/body/${bodySex(sex)}-${side === 'back' ? 'back' : 'front'}.webp`;
const pathsOf = (sex, side) => BODY_PATHS[`${bodySex(sex)}-${side === 'back' ? 'back' : 'front'}`];

/** Nhóm cơ không vẽ được trên hình (nằm sâu hoặc bị che) → hiện thành nút bên dưới khi tuần đó có tập */
export function hiddenTrainedMuscles(byMuscle = {}, sex = 'male') {
  const drawn = new Set([...Object.keys(pathsOf(sex, 'front')), ...Object.keys(pathsOf(sex, 'back'))]);
  return Object.entries(byMuscle)
    .map(([slug, v]) => ({ slug, label: muscleLabel(slug), sets: Number(v?.sets || 0) }))
    .filter((m) => m.sets > 0 && MUSCLE_INFO[m.slug] && !drawn.has(m.slug))
    .sort((a, b) => b.sets - a.sets);
}

export const levelsFromSets = (byMuscle = {}) =>
  Object.fromEntries(Object.entries(byMuscle).map(([k, v]) => [canonicalBodymapSlug(k), weeklySetLevel(v?.sets)]));

/**
 * Mức sáng cho một buổi tập: cơ nhiều hiệp nhất = 3, từ nửa số đó trở lên = 2, còn lại = 1.
 * Trả về { levels, side } — side là mặt có nhiều cơ được tập hơn; null nếu không suy ra được cơ nào.
 */
export function sessionMuscleLevels(items = [], exById = new Map(), sex = 'male') {
  const sum = {};
  for (const it of items) {
    const ex = exById.get(it.exercise_id);
    if (!ex) continue;
    for (const m of resolveExerciseMuscles(ex)) {
      if (m === 'other') continue;
      const k = canonicalBodymapSlug(m);
      sum[k] = (sum[k] || 0) + (Number(it.sets) || 1);
    }
  }
  const score = (side) => Object.keys(pathsOf(sex, side)).reduce((n, k) => n + (sum[k] || 0), 0);
  const front = score('front');
  const back = score('back');
  if (!front && !back) return null;
  const max = Math.max(...Object.values(sum));
  const levels = Object.fromEntries(Object.entries(sum).map(([k, n]) => [k, n === max ? 3 : n * 2 >= max ? 2 : 1]));
  return { levels, side: back >= front ? 'back' : 'front' };
}

/** HTML khung hình. Gọi paintBodyFigures(root) sau khi đã gắn vào trang. */
export function bodyFigureHtml({ side = 'front', sex = 'male', levels = {}, interactive = false, label = '' } = {}) {
  const paths = pathsOf(sex, side);
  const overlay = interactive
    ? `<svg id="${side === 'back' ? 'svgPosterior' : 'svgAnterior'}" class="bf-hit" viewBox="0 0 ${FIG_W} ${FIG_H}" aria-hidden="true">${Object.entries(paths).flatMap(([m, [x, y, d]]) => d.split(/(?<=z) ?(?=M)/i).map((part) =>
      `<path class="muscle-path muscle-poly bf-poly m-lvl-${levels[m] || 0}" data-muscle="${m === 'trapezius' ? 'traps' : m}" data-muscle-raw="${m}" transform="translate(${x} ${y})" d="${part}"/>`)).join('')}</svg>`
    : '';
  const aria = label || (side === 'back' ? 'Sơ đồ nhóm cơ mặt sau' : 'Sơ đồ nhóm cơ mặt trước');
  return `<div class="bf-fig" data-bf-side="${side === 'back' ? 'back' : 'front'}" data-bf-sex="${bodySex(sex)}" data-bf-levels='${JSON.stringify(levels)}'><canvas width="${FIG_W * SCALE}" height="${FIG_H * SCALE}" role="img" aria-label="${aria}"></canvas>${overlay}</div>`;
}

function hslToRgb(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + (((h % 360) + 360) % 360) / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

/** Bảng 256 màu: độ sáng ảnh gốc → màu theo mức. hue/sat lấy từ màu nhấn khách đang chọn. */
export function buildRamp(level, { hue = 355, sat = 0.92, light = false } = {}) {
  const L = light
    ? [[0.34, 0.52, 0.68, 0.80, 0.90], [0.34, 0.48, 0.62, 0.72, 0.82], [0.26, 0.40, 0.52, 0.62, 0.74], [0.18, 0.34, 0.46, 0.56, 0.72]][level]
    : [[0.05, 0.11, 0.21, 0.36, 0.54], [0.07, 0.14, 0.26, 0.37, 0.54], [0.11, 0.24, 0.40, 0.53, 0.70], [0.17, 0.40, 0.58, 0.70, 0.88]][level];
  const S = [0.08, sat * 0.6, sat * 0.88, sat * 1.06][level];
  const out = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    // kéo tương phản để rãnh cơ sâu hơn
    const v = Math.max(0, Math.min(1, (i / 255) * 1.75 - 0.32)) * 4;
    const k = Math.min(3, Math.floor(v));
    const l = L[k] + (L[k + 1] - L[k]) * (v - k);
    const c = hslToRgb(level ? hue : 228, Math.min(1, S), l);
    out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2];
  }
  return out;
}

const imgCache = new Map();
function loadImg(src) {
  if (!imgCache.has(src)) {
    imgCache.set(src, new Promise((ok, no) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => { imgCache.delete(src); no(new Error(`Không tải được ${src}`)); };
      im.src = src;
    }));
  }
  return imgCache.get(src);
}

function accent() {
  const cs = getComputedStyle(document.documentElement);
  const hue = parseFloat(cs.getPropertyValue('--h'));
  const sat = parseFloat(cs.getPropertyValue('--s'));
  return {
    hue: Number.isFinite(hue) ? hue : 355,
    sat: Number.isFinite(sat) ? sat / 100 : 0.92,
    light: document.documentElement.getAttribute('data-theme') === 'light',
  };
}

async function paintOne(fig) {
  const cv = fig.querySelector('canvas');
  const { bfSide: side, bfSex: sex } = fig.dataset;
  const levels = JSON.parse(fig.dataset.bfLevels || '{}');
  const img = await loadImg(bodyImg(sex, side));
  if (!fig.isConnected) return;
  const W = cv.width, H = cv.height;
  const col = accent();
  const work = document.createElement('canvas'); work.width = W; work.height = H;
  const wx = work.getContext('2d', { willReadFrequently: true });
  wx.drawImage(img, 0, 0, W, H);
  const px = wx.getImageData(0, 0, W, H);
  const base = new Uint8ClampedArray(px.data);
  const paint = (ramp, mask) => {
    for (let i = 0; i < base.length; i += 4) {
      const m = mask ? mask[i + 3] / 255 : 1;
      if (!m || !base[i + 3]) continue;
      const g = ((base[i] + base[i + 1] + base[i + 2]) / 3 | 0) * 3;
      for (let c = 0; c < 3; c++) px.data[i + c] = px.data[i + c] * (1 - m) + ramp[g + c] * m;
    }
  };
  paint(buildRamp(0, col));
  const paths = pathsOf(sex, side);
  const trace = (cx, lvl) => {
    let n = 0;
    for (const [m, [x, y, d]] of Object.entries(paths)) {
      if ((levels[m] || 0) !== lvl) continue;
      cx.save(); cx.scale(SCALE, SCALE); cx.translate(x, y); cx.fill(new Path2D(d)); cx.restore(); n += 1;
    }
    return n;
  };
  for (const lvl of [1, 2, 3]) {
    const mk = document.createElement('canvas'); mk.width = W; mk.height = H;
    const mx = mk.getContext('2d', { willReadFrequently: true });
    if (trace(mx, lvl)) paint(buildRamp(lvl, col), mx.getImageData(0, 0, W, H).data);
  }
  wx.putImageData(px, 0, 0);
  const cx = cv.getContext('2d');
  cx.clearRect(0, 0, W, H);
  if (!col.light) { // quầng sáng: vẽ hình ngoài khung, chỉ để bóng đổ rơi vào trong
    for (const [lvl, a, blur] of [[2, 0.5, 26], [3, 0.8, 40]]) {
      cx.save();
      cx.shadowColor = `hsl(${col.hue} ${Math.round(col.sat * 100)}% 55% / ${a})`;
      cx.shadowBlur = blur; cx.shadowOffsetX = W * 2;
      cx.translate(-W * 2, 0);
      trace(cx, lvl);
      cx.restore();
    }
  }
  cx.drawImage(work, 0, 0);
  fig.classList.add('is-ready');
}

/** Vẽ mọi hình trong root. Ảnh lỗi thì hình để trống, phần còn lại của trang không bị ảnh hưởng. */
export function paintBodyFigures(root = document) {
  return Promise.all([...root.querySelectorAll('.bf-fig')].map((f) => paintOne(f).catch((e) => console.warn('[bodyFigure]', e))));
}
