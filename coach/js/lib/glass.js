// DINO-079 — Bộ chất liệu kính: chữ số bằng ảnh, hình dụng cụ, tiếng kính chạm. Không phụ thuộc DOM khi import.
import { soundOn } from './sfx.js';

const DIR = '/coach/img/glass/';
const W = [149, 86, 137, 141, 158, 141, 145, 141, 142, 143];

/** Số hiện bằng ảnh kính. Trình đọc màn hình vẫn đọc đúng số. */
export function glassNum(v, label = '') {
  const s = String(v ?? '').replace('.', ',');
  const body = [...s].map((c) => (c === ','
    ? `<img class="c" src="${DIR}dc.webp" width="50" height="88" alt="">`
    : /\d/.test(c) ? `<img src="${DIR}d${c}.webp" width="${W[c]}" height="200" alt="">` : '')).join('');
  return `<span class="gx-n" role="img" aria-label="${label || s}">${body}</span>`;
}

/** 95 giây → 1:35 bằng số kính. */
export function glassClock(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${glassNum(Math.floor(s / 60))}<u><i></i><i></i></u>${glassNum(String(s % 60).padStart(2, '0'))}`;
}

/** Dụng cụ của bài → tên hình. Không rõ dụng cụ hoặc tập với thân mình thì dùng vòng treo. */
export function artOf(ex) {
  const eq = (ex?.equipment || []).map((x) => String(x).toLowerCase());
  const n = `${ex?.name_en || ''} ${ex?.name_vi || ''}`.toLowerCase();
  if (/leg press|hack squat|smith|belt squat|landmine|plate|t-bar/.test(n)) return 'plates';
  if (eq.includes('kettlebell') || /kettlebell|goblet/.test(n)) return 'kettlebell';
  if (eq.includes('barbell') || eq.includes('e-z curl bar') || /barbell/.test(n)) return 'barbell';
  if (eq.includes('dumbbell') || /dumbbell/.test(n)) return 'dumbbell';
  if (eq.includes('cable') || /cable|pulldown|pushdown|face pull/.test(n)) return 'cable';
  if (eq.includes('bands') || /\bband/.test(n)) return 'band';
  if (eq.includes('machine')) return 'stack';
  return 'rings';
}
export const artImg = (name, cls = '') => `<img class="gx-a gx-a--${name} ${cls}" src="${DIR}${name}.webp" alt="" decoding="async">`;

/** Bài không cần tạ: chỉ hỏi số lần, tạ thêm vào khi cần. */
export function isBodyweight(ex) {
  const eq = (ex?.equipment || []).map((x) => String(x).toLowerCase());
  return !eq.some((x) => !['body only', 'bodyweight', 'none', 'other', 'exercise ball', 'foam roll', 'bands'].includes(x))
    && !/barbell|dumbbell|kettlebell|goblet|cable|machine|press\b/.test(`${ex?.name_en || ''}`.toLowerCase());
}

let ac = null;
function ring(freq, dur, gain) {
  if (typeof window === 'undefined' || !soundOn()) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state !== 'running') ac.resume();
    const t = ac.currentTime;
    for (const [k, a] of [[1, 1], [2.76, 0.5], [5.4, 0.28], [8.9, 0.12]]) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = freq * k;
      g.gain.setValueAtTime(gain * a, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur / Math.sqrt(k));
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
    }
  } catch { /* máy không cho phát tiếng */ }
}
export const clink = () => { ring(620, 0.7, 0.09); setTimeout(() => ring(910, 0.5, 0.05), 70); };
export const tick = () => ring(2100, 0.03, 0.02);
