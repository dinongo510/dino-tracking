// DINO-074 — Hình cơ thể có thớ cơ : ảnh thân người + tô đậm nhạt theo số hiệp, vẽ bằng canvas.
// Dùng canvas thay cho filter SVG để nét đều trên Safari iOS.
import { isChrome } from './skin.js';
import { artImg, artOf } from './glass.js';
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
  const mono = sat < 0.05; // màu nhấn Trắng/Đen: phân mức bằng độ sáng
  const L = mono && !light
    ? [[0.03, 0.07, 0.13, 0.22, 0.34], [0.07, 0.16, 0.30, 0.42, 0.56], [0.13, 0.32, 0.54, 0.68, 0.82], [0.26, 0.58, 0.84, 0.95, 1]][level]
    : light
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

/** Tô ảnh gốc theo mức → canvas 546 × 1040 (chưa có quầng sáng) + khung bao phần cơ sáng */
async function renderFigure(sex, side, levels, col) {
  const img = await loadImg(bodyImg(sex, side));
  const W = FIG_W * SCALE, H = FIG_H * SCALE;
  const work = document.createElement('canvas'); work.width = W; work.height = H;
  const wx = work.getContext('2d', { willReadFrequently: true });
  wx.drawImage(img, 0, 0, W, H);
  const px = wx.getImageData(0, 0, W, H);
  const base = new Uint8ClampedArray(px.data);
  const box = [W, H, 0, 0];
  const paint = (ramp, mask) => {
    for (let i = 0; i < base.length; i += 4) {
      const m = mask ? mask[i + 3] / 255 : 1;
      if (!m || !base[i + 3]) continue;
      if (mask) {
        const x = (i / 4) % W, y = (i / 4 / W) | 0;
        if (x < box[0]) box[0] = x; if (x > box[2]) box[2] = x;
        if (y < box[1]) box[1] = y; if (y > box[3]) box[3] = y;
      }
      const g = ((base[i] + base[i + 1] + base[i + 2]) / 3 | 0) * 3;
      for (let k = 0; k < 3; k++) px.data[i + k] = px.data[i + k] * (1 - m) + ramp[g + k] * m;
    }
  };
  paint(buildRamp(0, col));
  for (const lvl of [1, 2, 3]) {
    const mk = document.createElement('canvas'); mk.width = W; mk.height = H;
    const mx = mk.getContext('2d', { willReadFrequently: true });
    if (traceLevel(mx, sex, side, levels, lvl)) paint(buildRamp(lvl, col), mx.getImageData(0, 0, W, H).data);
  }
  wx.putImageData(px, 0, 0);
  return { work, box };
}

function traceLevel(cx, sex, side, levels, lvl) {
  let n = 0;
  for (const [m, [x, y, d]] of Object.entries(pathsOf(sex, side))) {
    if ((levels[m] || 0) !== lvl) continue;
    cx.save(); cx.scale(SCALE, SCALE); cx.translate(x, y); cx.fill(new Path2D(d)); cx.restore(); n += 1;
  }
  return n;
}

async function paintOne(fig) {
  const cv = fig.querySelector('canvas');
  const { bfSide: side, bfSex: sex } = fig.dataset;
  const levels = JSON.parse(fig.dataset.bfLevels || '{}');
  const col = accent();
  const { work } = await renderFigure(sex, side, levels, col);
  if (!fig.isConnected) return;
  const W = cv.width, H = cv.height;
  const cx = cv.getContext('2d');
  cx.clearRect(0, 0, W, H);
  if (!col.light) { // quầng sáng: vẽ hình ngoài khung, chỉ để bóng đổ rơi vào trong
    for (const [lvl, a, blur] of [[2, 0.5, 26], [3, 0.8, 40]]) {
      cx.save();
      cx.shadowColor = `hsl(${col.hue} ${Math.round(col.sat * 100)}% 55% / ${a})`;
      cx.shadowBlur = blur; cx.shadowOffsetX = W * 2;
      cx.translate(-W * 2, 0);
      traceLevel(cx, sex, side, levels, lvl);
      cx.restore();
    }
  }
  cx.drawImage(work, 0, 0);
  fig.classList.add('is-ready');
}

/** Ô vuông phóng vào nhóm cơ chính của một bài (dùng khi bài chưa có ảnh). '' nếu không suy ra được cơ nào. */
export function muscleThumbHtml(ex, { size = 56, sex = 'male' } = {}) {
  if (typeof document !== 'undefined' && isChrome()) return `<span class="gx-thumb" style="width:${size + 8}px;height:${size + 8}px">${artImg(ex?.category === 'run' ? 'ach/running_km-1' : artOf(ex))}</span>`; // DINO-080: hình dụng cụ thay hình cơ
  const levels = {};
  for (const m of resolveExerciseMuscles(ex)) if (m !== 'other') levels[canonicalBodymapSlug(m)] = 3;
  const n = (side) => Object.keys(pathsOf(sex, side)).filter((k) => levels[k]).length;
  const f = n('front'), b = n('back');
  if (!f && !b) return '';
  return `<canvas class="bf-thumb" width="${size * 2}" height="${size * 2}" style="width:${size}px;height:${size}px" data-bf-side="${b > f ? 'back' : 'front'}" data-bf-sex="${bodySex(sex)}" data-bf-levels='${JSON.stringify(levels)}' aria-hidden="true"></canvas>`;
}

const thumbCache = new Map();
async function paintThumb(cv) {
  const { bfSide: side, bfSex: sex, bfLevels } = cv.dataset;
  const col = accent();
  const key = [sex, side, bfLevels, col.hue, col.sat, col.light].join('|');
  if (!thumbCache.has(key)) thumbCache.set(key, renderFigure(sex, side, JSON.parse(bfLevels), col).then(({ work, box }) => {
    const span = Math.min(work.width, Math.max(230, box[2] - box[0], box[3] - box[1]) * 1.12);
    const at = (lo, hi, max) => Math.max(0, Math.min(max - span, (lo + hi) / 2 - span / 2));
    const out = document.createElement('canvas'); out.width = 168; out.height = 168;
    out.getContext('2d').drawImage(work, at(box[0], box[2], work.width), at(box[1], box[3], work.height), span, span, 0, 0, 168, 168);
    return out;
  }).catch((e) => { thumbCache.delete(key); throw e; }));
  const src = await thumbCache.get(key);
  cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
  cv.classList.add('is-ready');
}

let thumbIo = null;
/** Vẽ ô cơ khi cuộn tới (danh sách có thể dài hàng trăm bài). */
export function paintMuscleThumbs(root = document) {
  const run = (cv) => paintThumb(cv).catch((e) => console.warn('[bodyFigure]', e));
  const list = root.querySelectorAll('.bf-thumb:not(.is-ready)');
  if (typeof IntersectionObserver === 'undefined') { list.forEach(run); return; }
  thumbIo?.disconnect();
  thumbIo = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { thumbIo.unobserve(e.target); run(e.target); } }), { rootMargin: '200px' });
  list.forEach((cv) => thumbIo.observe(cv));
}

/** Vẽ mọi hình trong root. Ảnh lỗi thì hình để trống, phần còn lại của trang không bị ảnh hưởng. */
export function paintBodyFigures(root = document) {
  return Promise.all([...root.querySelectorAll('.bf-fig')].map((f) => paintOne(f).catch((e) => console.warn('[bodyFigure]', e))));
}
