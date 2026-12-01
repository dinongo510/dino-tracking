// DINO-016 — Công cụ hỗ trợ: đổi pace ⇄ tốc độ, Riegel dự đoán giải chạy, tính 1RM & % tạ, lắp đĩa tạ, quay WOD
import { e1rm } from './formulas.js';

export const STANDARD_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

/** Đổi pace (giây/km) sang vận tốc (km/h) làm tròn 1 chữ số thập phân */
export function paceToSpeed(secPerKm) {
  if (!secPerKm || secPerKm <= 0) return 0;
  return Math.round((3600 / secPerKm) * 10) / 10;
}

/** Đổi vận tốc (km/h) sang pace (giây/km) làm tròn số nguyên */
export function speedToPace(kmh) {
  if (!kmh || kmh <= 0) return 0;
  return Math.round(3600 / kmh);
}

/** Định dạng giây/km thành chuỗi m:ss (ví dụ: 330 -> '5:30') */
export function fmtPace(secPerKm) {
  if (!secPerKm || secPerKm <= 0 || !isFinite(secPerKm)) return '—';
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Chuyển chuỗi m:ss hoặc số thập phân sang số giây/km */
export function parsePace(str) {
  if (!str) return 0;
  const s = String(str).trim();
  if (s.includes(':')) {
    const [m, sec] = s.split(':').map(Number);
    return (m || 0) * 60 + (sec || 0);
  }
  const n = parseFloat(s.replace(',', '.'));
  if (isNaN(n) || n <= 0) return 0;
  // Nếu người dùng nhập 5.30 -> xem là 5:30 hay 5.3 phút?
  // Theo chuẩn thể thao, 5.30 thường là gõ 5 phút 30 giây thay vì dấu hai chấm
  const m = Math.floor(n);
  const part = Math.round((n - m) * 100);
  if (part > 0 && part < 60) return m * 60 + part;
  return Math.round(n * 60);
}

/** Định dạng giây thành h:mm:ss hoặc m:ss */
export function formatDuration(totalSec) {
  if (!totalSec || totalSec <= 0 || !isFinite(totalSec)) return '—';
  const sec = Math.round(totalSec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Dự đoán thành tích giải chạy theo công thức Riegel:
 * T2 = T1 * (D2 / D1)^1.06
 */
export function predictRace(distKm, timeSec, targetKm) {
  if (!distKm || distKm <= 0 || !timeSec || timeSec <= 0 || !targetKm || targetKm <= 0) return 0;
  return Math.round(timeSec * Math.pow(targetKm / distKm, 1.06));
}

export const RACE_TARGETS = [
  { key: '5k', label: '5 km', distKm: 5 },
  { key: '10k', label: '10 km', distKm: 10 },
  { key: 'hm', label: '21,1 km (Half Marathon)', distKm: 21.0975 },
  { key: 'fm', label: '42,2 km (Full Marathon)', distKm: 42.195 },
];

/** Dự đoán thời gian cho 4 cự ly tiêu chuẩn (5K, 10K, 21.1K, 42.2K) */
export function predictStandardRaces(distKm, timeSec) {
  if (!distKm || distKm <= 0 || !timeSec || timeSec <= 0) return [];
  return RACE_TARGETS.map((t) => {
    const sec = predictRace(distKm, timeSec, t.distKm);
    const p = sec / t.distKm;
    return {
      ...t,
      sec,
      timeFormatted: formatDuration(sec),
      paceFormatted: fmtPace(p),
    };
  });
}

/** Tính 1RM theo Epley (chuẩn hệ thống) và Brzycki (đối chiếu) */
export function oneRm(load, reps) {
  const l = Number(load) || 0;
  const r = Number(reps) || 0;
  if (l <= 0 || r <= 0) return { epley: 0, brzycki: 0 };
  const ep = e1rm(l, r);
  let brz = l;
  if (r > 1) {
    brz = r >= 37 ? ep : Math.round(l * (36 / (37 - r)) * 10) / 10;
  }
  return { epley: ep, brzycki: brz };
}

/** Bảng phần trăm 1RM từ 100% đến 50% bước 5% */
export function oneRmPercentages(rmLoad) {
  const rm = Number(rmLoad) || 0;
  if (rm <= 0) return [];
  const pcts = [100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50];
  const estReps = { 100: 1, 95: 2, 90: 4, 85: 6, 80: 8, 75: 10, 70: 12, 65: 15, 60: 18, 55: 20, 50: 24 };
  return pcts.map((pct) => ({
    pct,
    repsEst: estReps[pct] || null,
    load: Math.round(((rm * pct) / 100) * 2) / 2,
  }));
}

/**
 * Tính số đĩa tạ lắp mỗi bên đòn tạ:
 * @param {number} targetKg - Tổng khối lượng mong muốn (kg)
 * @param {number} barKg - Khối lượng đòn tạ (mặc định 20 kg)
 * @param {Array<number>} plates - Danh sách đĩa có sẵn [25, 20, 15, 10, 5, 2.5, 1.25]
 * @returns {{ eachSide: Array<{plate: number, count: number}>, remainder: number, totalLoaded: number, barKg: number }}
 */
export function plateLoad(targetKg, barKg = 20, plates = STANDARD_PLATES) {
  const target = Number(targetKg) || 0;
  const bar = Number(barKg) || 0;
  const sorted = [...plates].sort((a, b) => b - a);
  if (target < bar) {
    return {
      eachSide: [],
      remainder: target > 0 ? target : 0,
      totalLoaded: bar,
      barKg: bar,
    };
  }
  let remSide = (target - bar) / 2;
  const eachSide = [];
  for (const p of sorted) {
    const count = Math.floor((remSide + 1e-6) / p);
    if (count > 0) {
      eachSide.push({ plate: p, count });
      remSide -= count * p;
      remSide = Math.round(remSide * 1000) / 1000;
    }
  }
  const remainder = Math.round(remSide * 2 * 1000) / 1000;
  const totalLoaded = Math.round((target - remainder) * 100) / 100;
  return {
    eachSide,
    remainder,
    totalLoaded,
    barKg: bar,
  };
}

/**
 * Quay WOD ngẫu nhiên:
 * @param {Array} list - Danh sách WOD
 * @param {Object} options
 * @param {string} [options.type] - amrap | emom | fortime | hyrox | chipper | all
 * @param {number} [options.minutes] - Thời lượng tối đa (phút)
 * @param {Function} [options.rng] - Hàm sinh số ngẫu nhiên [0, 1), truyền vào để test ổn định
 */
export function randomWod(list, { type, minutes, rng = Math.random } = {}) {
  let pool = list || [];
  if (type && type !== 'all') {
    pool = pool.filter((w) => w.type === type);
  }
  if (minutes && minutes > 0) {
    const fitMin = pool.filter((w) => w.minutes <= minutes);
    if (fitMin.length) pool = fitMin;
  }
  if (!pool.length) return null;
  const idx = Math.floor(rng() * pool.length);
  return pool[idx];
}

// ---------- DINO-022c: WOD → buổi tự do để ghi lại ----------

const singular = (w) => (w.length > 2 && /s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w);
const cleanWords = (txt) => normTxt(txt).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(singular);
const normTxt = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'd').toLowerCase();
// Từ mô tả (không phải tên động tác) cần bỏ khi dò thư viện
const STOP = new Set(['max', 'rep', 'reps', 'heavy', 'for', 'time', 'tabata', 'calo', 'cal', 'phut', 'vong', 'hiep', 'moi', 'ben', 'nang',
  'nuoc', 'rut', 'lien', 'mach', 'kg', 'the', 'trong', 'chia', 'cung', 'nhau', 've', 'dich', 'alternating', 'strict', 'empty', 'giu', 'than', 'nhay', 'day']);

// Từ quá chung, không đủ để đoán bài nếu đứng một mình
const GENERIC = new Set(['bar', 'press', 'jump', 'ball', 'push', 'pull', 'raise', 'walk', 'hold', 'carry', 'drag', 'rock', 'wiper', 'swing', 'bench']);

/** Tách 1 dòng WOD thành các phần {reps, distance_m, text}. */
export function parseWodLine(line) {
  const out = [];
  const body = String(line).replace(/^[^:]*:\s*/, (m) => (/\d+\s*(m|km)\b/i.test(m) ? m : '')); // bỏ "5 vòng:" / "Trong 20 phút:"
  for (let part of body.split(/\s\+\s|\s-\s/)) {
    part = part.trim(); if (!part) continue;
    let reps = null, distance_m = null, m;
    if ((m = /^(\d+(?:-\d+)+)\s+/.exec(part))) { reps = m[1].split('-').reduce((a, b) => a + Number(b), 0); part = part.slice(m[0].length); }
    if ((m = /(\d+(?:[.,]\d+)?)\s*(km|m)\b/i.exec(part))) {
      const v = Number(m[1].replace(',', '.')); distance_m = Math.round(m[2].toLowerCase() === 'km' ? v * 1000 : v); part = part.replace(m[0], ' ');
    } else if ((m = /(\d+(?:[.,]\d+)?)\s*mile/i.exec(part))) {
      distance_m = Math.round(Number(m[1].replace(',', '.')) * 1609); part = part.replace(m[0], ' ');
    } else if (reps == null && (m = /^(\d{1,3}(?:\.\d{3})?)\s+/.exec(part))) {
      reps = Number(m[1].replace('.', '')); part = part.slice(m[0].length);
    }
    out.push({ reps, distance_m, text: part.trim() });
  }
  return out;
}

/** Dò bài trong thư viện cho 1 đoạn mô tả động tác (ưu tiên tên trong ngoặc, thường là tiếng Anh). */
export function matchWodMovement(text, exList, filterFn) {
  const tries = [];
  const paren = /\(([^)]+)\)/.exec(text);
  if (paren) tries.push(paren[1]);
  tries.push(text.replace(/\([^)]*\)/g, ' '));
  for (const t of tries) {
    const words = cleanWords(t).filter((w) => !STOP.has(w) && !/^\d+$/.test(w));
    if (!words.length) continue;
    const last = words[words.length - 1];
    const qs = [words.join(' ')];
    if (words.length > 2) qs.push(words.slice(-2).join(' '));
    if (words.length > 1 && last.length >= 4 && !GENERIC.has(last)) qs.push(last);
    for (const q of qs) {
      if (q.length < 3) continue;
      const hit = filterFn(exList, { q })[0];
      if (hit) return hit;
    }
  }
  return null;
}

/** Kiểu WOD → kiểu khối + đồng hồ của phiếu tập. */
export function wodBlockMeta(wod) {
  const lines = wod.items || [];
  const m = /^(\d+)\s*(vòng|chu kỳ|rounds?)/i.exec(lines[0] || '');
  const rounds = m ? Number(m[1]) : null;
  const cap = wod.minutes ? wod.minutes * 60 : null;
  switch (wod.type) {
    case 'amrap': return { block_type: 'amrap', rounds: null, time_cap_sec: cap, work_sec: null, rest_sec: null };
    case 'emom': return { block_type: 'emom', rounds: null, time_cap_sec: cap, work_sec: null, rest_sec: null };
    case 'hyrox': return { block_type: 'hyrox', rounds: rounds || 1, time_cap_sec: cap, work_sec: null, rest_sec: null };
    default: return { block_type: 'for_time', rounds: rounds || 1, time_cap_sec: cap, work_sec: null, rest_sec: null };
  }
}

/**
 * Chuyển 1 WOD thành dữ liệu buổi tự do (DINO-017): giữ ĐÚNG THỨ TỰ động tác (HYROX: chạy – trạm – chạy…),
 * mỗi động tác 1 dòng kèm ghi chú thông số gốc; khối có kiểu + đồng hồ (For time / AMRAP / EMOM / HYROX).
 */
export function wodToAdhoc(wod, exList, filterFn) {
  const items = [];
  const unmatched = [];
  for (const line of wod.items || []) {
    for (const p of parseWodLine(line)) {
      const isRun = /\b(run|chay)\b/i.test(normTxt(p.text)) && !/row|ski|sled/i.test(p.text);
      const runEx = isRun ? (exList.find((e) => e.category === 'run' && /easy run/i.test(e.name_en || '')) || exList.find((e) => e.category === 'run')) : null;
      const ex = runEx || (p.text ? matchWodMovement(p.text, exList, filterFn) : null);
      if (!ex) { if (p.text) unmatched.push(p.text); continue; }
      const raw = String(line).replace(/^[^:]*:\s*/, '').trim();
      items.push({
        exercise_id: ex.id, sets: 1,
        reps_min: p.reps ?? (p.distance_m ? null : 10), reps_max: p.reps ?? (p.distance_m ? null : 10),
        load_kg: null, distance_m: p.distance_m, duration_sec: null, rest_sec: 0,
        note: raw.length <= 80 ? raw : raw.slice(0, 77) + '…',
      });
    }
  }
  const rx = [wod.rxMale && `Rx Nam: ${wod.rxMale}`, wod.rxFemale && `Rx Nữ: ${wod.rxFemale}`].filter(Boolean).join(' · ');
  const note = [`WOD ${wod.name} — ${String(wod.type || '').toUpperCase()} ${wod.minutes ? wod.minutes + ' phút' : ''}`.trim(),
    ...(wod.items || []).map((x) => `• ${x}`), rx, wod.note].filter(Boolean).join('\n');
  return {
    title: `WOD ${wod.name}`,
    session_type: wod.type === 'hyrox' ? 'hyrox' : 'circuit',
    coach_note: note,
    block: wodBlockMeta(wod),
    items,
    unmatched,
  };
}
