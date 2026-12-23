// DINO-027 + DINO-029 + DINO-029c — Thẻ chia sẻ kiểu Strava (Chi tiết 1080×1920 · Sticker PNG trong suốt cắt sát · Ảnh của bạn 1080×1920)
// Nguyên tắc: số to đậm (Barlow Condensed), nhãn nhỏ chữ thường phía trên, căn trái, không khung viền thừa, logo DINOMET nhỏ.
// Riêng tư: không cân nặng, số đo, ảnh cơ thể hay họ tên đầy đủ. Ảnh người dùng chỉ xử lý trên máy.
import { isChrome } from './skin.js';
import { glassArt } from './glassArt.js';
import { toast } from '../ui.js';
import { badgeImage } from './achievements.js';

export const CARD_W = 1080;
export const CARD_H = 1920;
export const STICKER_SIZE = 1080; // giữ cho tương thích; sticker 029c được cắt sát nội dung
export const PHOTO_MAX_EDGE = 2160;
/** Vùng an toàn Story mới (029c): lề ngang 56, tránh trên 160, dưới 220. */
export const SAFE_ZONE = {
  top: 160,
  bottom: 220,
  side: 56,
  minX: 56,
  maxX: 1080 - 56,
  minY: 160,
  maxY: 1920 - 220,
};
export const METRIC_MAX = 4;
export const BLOCK_LAYOUTS = [
  ['stack', 'Dọc'],
  ['row', 'Ngang'],
  ['hero', 'Lớn'],
];

const FONT = '"Be Vietnam Pro", system-ui, sans-serif';
const NUM = '"Barlow Condensed", "Be Vietnam Pro", system-ui, sans-serif';
// DINO-078: thẻ chia sẻ đi theo giao diện đang chọn (Chrome: đen, trắng, bạc)
const PAL_NEON = { tint: '#ff4d5e', tintFg: '#ffffff', unit: '#ff9d7a', bg0: '#0b0b10', bg1: '#14090d', glowTop: ['rgba(255, 77, 94, 0.22)', 'rgba(255, 77, 94, 0)'], glowBot: ['rgba(255, 140, 50, 0.11)', 'rgba(255, 140, 50, 0)'], line: 'rgba(255, 77, 94, 0.32)', hot: ['#ff3e4f', '#ff8a3c'], cool: ['rgba(255, 62, 79, 0.55)', 'rgba(255, 138, 60, 0.55)'], barGlow: 'rgba(255, 62, 79, 0.72)', photo: ['#1b1b24', '#2a1018'] };
const PAL_CHROME = { tint: '#ffffff', tintFg: '#000000', unit: '#b9b9c0', bg0: '#000000', bg1: '#000000', glowTop: ['rgba(255,255,255,0.10)', 'rgba(255,255,255,0)'], glowBot: ['rgba(255,255,255,0.05)', 'rgba(255,255,255,0)'], line: 'rgba(255,255,255,0.26)', hot: ['#ffffff', '#a5a5ac'], cool: ['rgba(255,255,255,0.42)', 'rgba(255,255,255,0.24)'], barGlow: 'rgba(255,255,255,0.5)', photo: ['#1c1c1f', '#000000'] };
const pal = () => (isChrome() ? PAL_CHROME : PAL_NEON);

// ---------- Định dạng số (chính xác, không làm tròn thô) ----------
const fmtInt = (n) => (Math.round(Number(n) || 0)).toLocaleString('vi-VN');
const fmtDec = (n) => String(Math.round((Number(n) || 0) * 10) / 10).replace('.', ',');
const fmtKm = (n) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2).replace('.', ',');
export const fmtClock = (s) => {
  const sec = Math.max(0, Math.round(Number(s) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}` : `${m}:${String(rem).padStart(2, '0')}`;
};
const fmtPace = (secPerKm) => {
  const sec = Math.round(Number(secPerKm) || 0);
  if (!(sec > 0) || !Number.isFinite(sec)) return '';
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};
const fmtKg = (n) => fmtDec(n); // 62,5

/** Gom các hiệp giống nhau liên tiếp: [{reps:8,kg:60}×4,{reps:6,kg:65}] → "4×8 @ 60 kg, 1×6 @ 65 kg" */
export function groupSets(sets = []) {
  const groups = [];
  for (const s of sets) {
    const reps = Number(s.reps) || 0;
    const kg = Number(s.kg) || 0;
    const sec = Number(s.sec) || 0;
    const key = `${reps}|${kg}|${reps ? 0 : sec}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.n++;
    else groups.push({ key, n: 1, reps, kg, sec });
  }
  return groups.map((g) => {
    if (g.reps && g.kg) return `${g.n}×${g.reps} @ ${fmtKg(g.kg)} kg`;
    if (g.reps) return `${g.n}×${g.reps} rep`;
    if (g.sec) return `${g.n}×${fmtClock(g.sec)}`;
    return `${g.n} hiệp`;
  }).join(', ');
}

/** Tách riêng tên gọi (từ cuối cùng), bỏ họ/tên đệm; ẩn hoàn toàn nếu hideName = true. */
export function displayFirstName(fullName, hideName = false) {
  if (hideName || !fullName) return '';
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

const metric = (key, label, num, unit = '') => ({ key, label, num: String(num), unit, value: unit ? `${num} ${unit}` : String(num) });

/** Bật/tắt 1 chỉ số trong danh sách đã chọn (tối đa METRIC_MAX, giữ thứ tự bấm). */
export function toggleMetric(keys = [], key, max = METRIC_MAX) {
  const cur = [...keys];
  const i = cur.indexOf(key);
  if (i >= 0) { if (cur.length > 1) cur.splice(i, 1); return cur; }
  if (cur.length >= max) return cur;
  return [...cur, key];
}

/** Lấy chỉ số theo danh sách key đã chọn (giữ thứ tự chọn). */
export function pickMetrics(payload, keys) {
  const all = payload?.metrics || [];
  const list = (keys && keys.length ? keys : payload?.defaultMetricKeys || [])
    .map((k) => all.find((m) => m.key === k)).filter(Boolean);
  return (list.length ? list : all.slice(0, 3)).slice(0, METRIC_MAX);
}

/**
 * Tạo payload sạch để vẽ thẻ PNG:
 * TUYỆT ĐỐI KHÔNG chứa cân nặng, số đo, ảnh cơ thể hay họ tên đầy đủ.
 */
export function buildSharePayload({ summary = null, sessionSummary = null, fullName = '', hideName = false } = {}) {
  const firstName = displayFirstName(fullName, hideName);
  const footer = 'Coached by Dino · DINOMET';

  if (sessionSummary) {
    const s = sessionSummary;
    const run = s.run && Number(s.run.distM) > 0 ? s.run : null;
    const items = Array.isArray(s.items)
      ? s.items.filter((it) => it && it.name).map((it) => {
          const sets = Array.isArray(it.setsDetail) ? it.setsDetail : [];
          const lineMetric = it.isRun
            ? `${fmtKm(it.distanceKm || 0)} km${it.durationSec ? ` · ${fmtClock(it.durationSec)}` : ''}`
            : (sets.length
                ? groupSets(sets)
                : (it.topKg > 0
                    ? `${it.sets || 1} × ${it.topReps || 0} × ${fmtDec(it.topKg)} kg`
                    : `${it.sets || 1} × ${it.topReps || it.durationSec || 0}${it.topReps ? ' rep' : 's'}`));
          return {
            name: String(it.name).slice(0, 48),
            metric: lineMetric,
            volumeKg: Math.round(Number(it.volumeKg) || 0),
            sets: Number(it.sets) || sets.length || 0,
            reps: sets.reduce((a, x) => a + (Number(x.reps) || 0), 0),
            isRun: Boolean(it.isRun),
            isPr: Boolean(s.topPr && s.topPr.name === it.name),
          };
        })
      : [];
    const liftItems = items.filter((it) => !it.isRun);
    const totalSets = s.totalSets ?? liftItems.reduce((a, it) => a + (it.sets || 0), 0);
    const totalReps = s.totalReps ?? liftItems.reduce((a, it) => a + (it.reps || 0), 0);
    const km = run ? run.distM / 1000 : Number(s.km) || 0;
    const runSec = run ? Number(run.movingS) || 0 : Number(s.runSec) || 0;
    const durSec = Number(s.durationSec) || (Number(s.durationMin) || 0) * 60;

    const metrics = [];
    if (km > 0) {
      metrics.push(metric('dist', 'Quãng đường', fmtKm(km), 'km'));
      if (runSec > 0) metrics.push(metric('pace', 'Pace', fmtPace(runSec / km), '/km'));
      if (runSec > 0) metrics.push(metric('time', 'Thời gian', fmtClock(runSec)));
      if (run?.avgHr) metrics.push(metric('hr', 'Nhịp tim TB', Math.round(run.avgHr), 'bpm'));
      if (run?.elevM != null && Number(run.elevM) > 0) metrics.push(metric('elev', 'Độ cao', Math.round(run.elevM), 'm'));
      if (run?.calories) metrics.push(metric('kcal', 'Calo', fmtInt(run.calories), 'kcal'));
      if (run?.cadence) metrics.push(metric('cadence', 'Cadence', Math.round(run.cadence), 'spm'));
    }
    if (s.volumeKg > 0) metrics.push(metric('volume', 'Tổng tạ', fmtInt(s.volumeKg), 'kg'));
    if (totalSets > 0) metrics.push(metric('sets', 'Số hiệp', totalSets));
    if (totalReps > 0) metrics.push(metric('reps', 'Tổng rep', fmtInt(totalReps)));
    if (durSec > 0 && !(km > 0 && Math.abs(durSec - runSec) < 60)) metrics.push(metric('duration', 'Thời gian tập', fmtClock(durSec)));
    if (s.topPr) metrics.push(metric('pr', `PR · ${String(s.topPr.name).slice(0, 26)}`, fmtDec(s.topPr.e1rm), 'kg'));
    if (s.topSet) metrics.push(metric('top', `Bài chính · ${String(s.topSet.name).slice(0, 24)}`, `${fmtKg(s.topSet.kg)}×${s.topSet.reps}`, 'kg'));
    if (!metrics.length) metrics.push(metric('done', 'Buổi tập', 'Hoàn thành'));

    const isRun = km > 0 && !(s.volumeKg > 0);
    const defaultMetricKeys = (isRun
      ? ['dist', 'pace', 'time']
      : (km > 0 ? ['volume', 'dist', 'sets'] : ['volume', 'sets', s.topPr ? 'pr' : 'reps'])
    ).filter((k) => metrics.some((m) => m.key === k));

    // Khối tổng kết cũ (giữ cho thẻ chi tiết + test cũ)
    const stats = [];
    if (durSec > 0) stats.push({ label: 'THỜI LƯỢNG', value: fmtClock(durSec) });
    if (s.volumeKg > 0) stats.push({ label: 'TỔNG TẠ', value: `${fmtInt(s.volumeKg)} kg`, sub: s.volumeSub || '' });
    if (km > 0) stats.push({ label: 'CỰ LY', value: `${fmtKm(km)} km`, sub: s.distSub || '' });
    if (s.topPr) stats.push({ label: 'PR NỔI BẬT', value: `${s.topPr.name}`, sub: `${fmtDec(s.topPr.e1rm)} kg e1RM` });
    if (!stats.length) stats.push({ label: 'BUỔI TẬP', value: 'Hoàn thành!' });

    const splits = run && Array.isArray(run.splits) ? run.splits.filter((x) => Number(x.dist_m) > 0 && Number(x.sec) > 0) : [];
    return {
      mode: 'session',
      kind: isRun ? 'run' : 'strength',
      kicker: isRun ? 'BUỔI CHẠY' : 'HOÀN THÀNH BUỔI TẬP',
      title: (run?.name || s.title || 'Buổi tập DINOMET'),
      dateLabel: s.dateLabel || s.date || '',
      metaLine: [s.dateLabel || s.date || '', run?.timeLabel || '', run?.device || ''].filter(Boolean).join(' · '),
      durationText: durSec > 0 ? fmtClock(durSec) : '',
      firstName,
      artPath: glassArt(s.artPath || '/coach/img/art/eq/huy-chuong.webp'),
      stats: stats.slice(0, 4),
      items,
      totals: { volume: s.volumeKg > 0 ? fmtInt(s.volumeKg) : '', sets: totalSets, reps: totalReps },
      run: run ? {
        grid: [
          metric('dist', 'Quãng đường', fmtKm(km), 'km'),
          metric('pace', 'Pace TB', runSec > 0 ? fmtPace(runSec / km) : '—', '/km'),
          metric('time', 'Thời gian', fmtClock(runSec)),
          metric('elapsed', 'Tổng thời gian', run.elapsedS ? fmtClock(run.elapsedS) : '—'),
          metric('hr', 'Nhịp tim TB', run.avgHr ? Math.round(run.avgHr) : '—', run.avgHr ? 'bpm' : ''),
          metric('hrmax', 'Nhịp tim max', run.maxHr ? Math.round(run.maxHr) : '—', run.maxHr ? 'bpm' : ''),
          metric('elev', 'Độ cao', run.elevM != null ? Math.round(run.elevM) : '—', run.elevM != null ? 'm' : ''),
          run.calories ? metric('kcal', 'Calo', fmtInt(run.calories), 'kcal') : metric('cadence', 'Cadence', run.cadence ? Math.round(run.cadence) : '—', run.cadence ? 'spm' : ''),
        ],
        splits: splits.map((x, i) => ({
          km: x.dist_m >= 1000 ? String(Number(x.km) || i + 1) : fmtKm(x.dist_m / 1000),
          pace: fmtPace(x.sec / (x.dist_m / 1000)),
          paceSec: x.sec / (x.dist_m / 1000),
          hr: Number(x.hr) > 0 ? Math.round(Number(x.hr)) : null,
          full: x.dist_m >= 1000,
          fastest: Boolean(x.fastest),
        })),
      } : null,
      prText: s.topPr ? `PR: ${s.topPr.name} (${fmtDec(s.topPr.e1rm)} kg e1RM)` : '',
      metrics,
      defaultMetricKeys,
      stickerMetrics: pickMetrics({ metrics, defaultMetricKeys }, defaultMetricKeys),
      footer,
      filename: `dinomet-${isRun ? 'run' : 'session'}-${s.date || 'today'}.png`,
    };
  }

  const w = summary || {};
  const stats = [
    { label: 'BUỔI TẬP', value: w.plannedCount ? `${w.completedCount}/${w.plannedCount}` : `${w.completedCount || 0}` },
  ];
  if (w.totalVolumeKg > 0) stats.push({ label: 'TỔNG TẠ', value: `${fmtInt(w.totalVolumeKg)} kg`, sub: w.volumeEq?.sentence || '' });
  if (w.totalKm > 0) stats.push({ label: 'CHẠY BỘ', value: `${fmtKm(w.totalKm)} km`, sub: w.distEq?.sentence || '' });
  if (w.newPrs?.length) {
    const p = w.newPrs[0];
    stats.push({ label: 'PR MỚI', value: p.name, sub: `${fmtDec(p.e1rm)} kg e1RM` });
  } else if (w.streak > 0) {
    stats.push({ label: 'CHUỖI TẬP', value: `${w.streak} ngày liên tiếp` });
  }

  const metrics = [metric('sessions', 'Buổi tập', w.plannedCount ? `${w.completedCount || 0}/${w.plannedCount}` : `${w.completedCount || 0}`)];
  if (w.totalVolumeKg > 0) metrics.push(metric('volume', 'Tổng tạ', fmtInt(w.totalVolumeKg), 'kg'));
  if (w.totalKm > 0) metrics.push(metric('dist', 'Chạy bộ', fmtKm(w.totalKm), 'km'));
  if (w.newPrs?.length) metrics.push(metric('pr', `PR · ${String(w.newPrs[0].name).slice(0, 26)}`, fmtDec(w.newPrs[0].e1rm), 'kg'));
  if (w.streak > 0) metrics.push(metric('streak', 'Chuỗi tập', w.streak, 'ngày'));
  const defaultMetricKeys = metrics.slice(0, 3).map((m) => m.key);

  const topBadge = w.badgesEarned?.[0];
  const badgeArt = topBadge ? (topBadge.code ? badgeImage(topBadge) : topBadge.image) : null;
  const artPath = badgeArt || w.volumeEq?.milestone?.image || w.distEq?.milestone?.image || '/coach/img/art/eq/huy-chuong.webp';
  return {
    mode: 'weekly',
    kind: 'weekly',
    kicker: 'TỔNG KẾT TUẦN',
    title: `Tuần ${w.weekLabel || ''}`.trim(),
    dateLabel: w.weekLabel || '',
    metaLine: 'Tổng kết tuần',
    durationText: '',
    firstName,
    artPath: glassArt(artPath),
    stats: stats.slice(0, 4),
    items: [],
    topMuscleText: w.topMuscle?.label ? `Nhóm cơ nổi bật: ${w.topMuscle.label} (${w.topMuscle.sets} hiệp)` : '',
    prText: w.newPrs?.length ? `PR: ${w.newPrs.slice(0, 2).map((p) => `${p.name} ${fmtDec(p.e1rm)} kg`).join(' · ')}` : '',
    badgesText: w.badgesEarned?.length ? `Huy hiệu: ${w.badgesEarned.map((b) => b.name).slice(0, 2).join(', ')}` : '',
    metrics,
    defaultMetricKeys,
    stickerMetrics: metrics.slice(0, 3),
    footer,
    filename: `dinomet-wrapped-${w.weekStart || 'week'}.png`,
  };
}

// ---------- Khối chỉ số (dùng chung Sticker + Ảnh của bạn) ----------

/** Đo chữ: trên trình duyệt dùng canvas thật, trong Node ước lượng. */
let measureCtx = null;
export function measureText(text, font) {
  if (typeof document !== 'undefined') {
    if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
    measureCtx.font = font;
    return measureCtx.measureText(String(text)).width;
  }
  const size = Number(/(\d+)px/.exec(font)?.[1]) || 30;
  const ratio = font.includes('Barlow') ? 0.46 : 0.58;
  return String(text).length * size * ratio;
}

/**
 * Bố cục khối chỉ số kiểu Strava. Trả về {w, h, parts:[{text, font, x, y, kind}]} (tọa độ tương đối, textBaseline 'top').
 * layout: 'stack' (Dọc) · 'row' (Ngang) · 'hero' (Lớn). scale: hệ số phóng.
 */
export function layoutMetricBlock(metrics = [], layout = 'stack', { scale = 1, brand = true, measure = measureText } = {}) {
  const S = (n) => Math.round(n * scale);
  const parts = [];
  const list = metrics.slice(0, METRIC_MAX);
  const putValue = (m, x, y, size) => {
    const fNum = `700 ${S(size)}px ${NUM}`;
    const fUnit = `700 ${S(size * 0.42)}px ${NUM}`;
    parts.push({ kind: 'value', text: m.num, font: fNum, x, y });
    let w = measure(m.num, fNum);
    if (m.unit) {
      const gap = S(size * 0.08);
      parts.push({ kind: 'unit', text: m.unit, font: fUnit, x: x + w + gap, y: y + S(size * 0.5) });
      w += gap + measure(m.unit, fUnit);
    }
    return w;
  };
  const putLabel = (text, x, y, size) => {
    const f = `600 ${S(size)}px ${FONT}`;
    parts.push({ kind: 'label', text, font: f, x, y });
    return measure(text, f);
  };
  let w = 0;
  let h = 0;
  if (layout === 'row') {
    let x = 0;
    const gap = S(56);
    list.forEach((m, i) => {
      const lw = putLabel(m.label, x, 0, 28);
      const vw = putValue(m, x, S(40), 84);
      const cw = Math.max(lw, vw);
      x += cw + (i < list.length - 1 ? gap : 0);
    });
    w = x;
    h = S(40 + 84);
  } else if (layout === 'hero' && list.length) {
    const [first, ...rest] = list;
    w = Math.max(putLabel(first.label, 0, 0, 34), putValue(first, 0, S(44), 190));
    let y = S(44 + 190 + 20);
    if (rest.length) {
      let x = 0;
      const gap = S(48);
      rest.forEach((m, i) => {
        const lw = putLabel(m.label, x, y, 26);
        const vw = putValue(m, x, y + S(36), 64);
        x += Math.max(lw, vw) + (i < rest.length - 1 ? gap : 0);
      });
      w = Math.max(w, x);
      y += S(36 + 64);
    }
    h = y;
  } else {
    let y = 0;
    list.forEach((m, i) => {
      const lw = putLabel(m.label, 0, y, 30);
      const vw = putValue(m, 0, y + S(42), 100);
      w = Math.max(w, lw, vw);
      y += S(42 + 100) + (i < list.length - 1 ? S(30) : 0);
    });
    h = y;
  }
  if (brand) {
    const by = h + S(34);
    const logo = S(40);
    const f = `800 ${S(30)}px ${FONT}`;
    parts.push({ kind: 'logo', x: 0, y: by, size: logo });
    parts.push({ kind: 'brand', text: 'DINOMET', font: f, x: logo + S(12), y: by + S(4) });
    w = Math.max(w, logo + S(12) + measure('DINOMET', f));
    h = by + logo;
  }
  return { w: Math.ceil(w), h: Math.ceil(h), parts };
}

/** 6 vị trí hít cho khối chữ trên ảnh 1080×1920 (trong vùng an toàn). */
export function snapPoints(w, h) {
  const { minX, maxX, minY, maxY } = SAFE_ZONE;
  const midY = Math.round((minY + maxY) / 2 - h / 2);
  return {
    tl: { x: minX, y: minY },
    tr: { x: maxX - w, y: minY },
    ml: { x: minX, y: midY },
    bl: { x: minX, y: maxY - h },
    br: { x: maxX - w, y: maxY - h },
    bc: { x: Math.round((CARD_W - w) / 2), y: maxY - h },
  };
}

/** Giữ khối chữ trong vùng an toàn. */
export function clampBlockPos(x, y, w, h) {
  const { minX, maxX, minY, maxY } = SAFE_ZONE;
  return {
    x: Math.round(Math.min(Math.max(x, minX), Math.max(minX, maxX - w))),
    y: Math.round(Math.min(Math.max(y, minY), Math.max(minY, maxY - h))),
  };
}

/** Thả khối chữ: hít vào vị trí đẹp gần nhất nếu cách < radius, ngược lại giữ chỗ thả (đã kẹp vùng an toàn). */
export function snapBlockPos(x, y, w, h, radius = 140) {
  const c = clampBlockPos(x, y, w, h);
  let best = null;
  for (const [key, p] of Object.entries(snapPoints(w, h))) {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (!best || d < best.d) best = { key, d, p };
  }
  if (best && best.d <= radius) return { ...clampBlockPos(best.p.x, best.p.y, w, h), snap: best.key };
  return { ...c, snap: null };
}

/** Khối chữ quá rộng so với ảnh → thu nhỏ để vừa lề ngang. */
export function fitBlockScale(metrics, layout, maxW = SAFE_ZONE.maxX - SAFE_ZONE.minX) {
  const base = layoutMetricBlock(metrics, layout, { scale: 1 });
  return base.w > maxW ? maxW / base.w : 1;
}

function drawBlock(ctx, lay, ox, oy, { color = '#ffffff', shadow = true, logoImg = null } = {}) {
  ctx.save();
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  const dark = color !== '#ffffff';
  if (shadow) {
    ctx.shadowColor = dark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 2;
  }
  for (const p of lay.parts) {
    if (p.kind === 'logo') {
      if (logoImg) ctx.drawImage(logoImg, ox + p.x, oy + p.y, p.size, p.size);
      continue;
    }
    ctx.font = p.font;
    ctx.fillStyle = p.kind === 'label' || p.kind === 'unit'
      ? (dark ? 'rgba(20,20,24,0.78)' : 'rgba(255,255,255,0.86)')
      : color;
    ctx.fillText(p.text, ox + p.x, oy + p.y);
  }
  ctx.restore();
}

// ---------- Hộp nội dung thẻ Chi tiết (vừa để vẽ, vừa để test vùng an toàn) ----------

/** Cỡ chữ lớn nhất (<= max) để text vừa maxW. */
function fitFont(text, weightFamily, max, maxW, min = 16) {
  let size = max;
  while (size > min && measureText(text, `${weightFamily.replace('{s}', size)}`) > maxW) size -= 1;
  return size;
}

export function computeShareBoxes(style = 'detailed', payload = {}, opts = {}) {
  const { minX, maxX, minY, maxY } = SAFE_ZONE;
  if (style === 'sticker') {
    const metrics = pickMetrics(payload, opts.metricKeys);
    const lay = layoutMetricBlock(metrics, opts.blockLayout || 'stack');
    const pad = 28;
    return { width: lay.w + pad * 2, height: lay.h + pad * 2, boxes: [{ kind: 'block', left: pad, top: pad, right: pad + lay.w, bottom: pad + lay.h }] };
  }
  if (style === 'photo') {
    const metrics = pickMetrics(payload, opts.metricKeys);
    const layout = opts.blockLayout || 'stack';
    const scale = fitBlockScale(metrics, layout);
    const lay = layoutMetricBlock(metrics, layout, { scale });
    const pos = opts.blockPos ? clampBlockPos(opts.blockPos.x, opts.blockPos.y, lay.w, lay.h) : snapPoints(lay.w, lay.h).bl;
    return { width: CARD_W, height: CARD_H, boxes: [{ kind: 'block', left: pos.x, top: pos.y, right: pos.x + lay.w, bottom: pos.y + lay.h }] };
  }

  // 'detailed' 1080×1920
  const boxes = [];
  boxes.push({ kind: 'header', left: minX, top: minY, right: maxX, bottom: minY + 48, text: `DINOMET ${payload.firstName || ''}` });
  boxes.push({ kind: 'title', left: minX, top: 234, right: maxX, bottom: 306, text: payload.title || '' });
  boxes.push({ kind: 'meta', left: minX, top: 318, right: maxX, bottom: 356, text: payload.metaLine || '' });
  const footerTop = maxY - 40;
  if (payload.kind === 'run' && payload.run) {
    let y = 396;
    payload.run.grid.forEach((m, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const left = minX + col * 492;
      boxes.push({ kind: 'grid', left, top: y + row * 138, right: left + 476, bottom: y + row * 138 + 124, text: `${m.label} ${m.value}` });
    });
    y += 4 * 138 + 20;
    const splits = payload.run.splits || [];
    if (splits.length) {
      boxes.push({ kind: 'splitHead', left: minX, top: y, right: maxX, bottom: y + 44, text: 'Split' });
      y += 60;
      const rowH = Math.max(22, Math.min(64, Math.floor((footerTop - 20 - y) / splits.length)));
      splits.forEach((sp) => {
        boxes.push({ kind: 'split', left: minX, top: y, right: maxX, bottom: y + rowH - 4, text: `${sp.km} ${sp.pace} ${sp.hr || ''}` });
        y += rowH;
      });
    }
  } else if (payload.mode === 'session') {
    let y = 396;
    boxes.push({ kind: 'totals', left: minX, top: y, right: maxX, bottom: y + 128 });
    y += 160;
    const items = payload.items || [];
    if (items.length) {
      const avail = footerTop - 24 - y;
      const rowH = Math.max(34, Math.min(118, Math.floor(avail / items.length)));
      for (const it of items) {
        boxes.push({ kind: 'ex', left: minX, top: y, right: maxX, bottom: y + rowH - 6, text: `${it.name} ${it.metric}`, rowH });
        y += rowH;
      }
    }
  } else {
    let y = 400;
    const stats = (payload.metrics || []).slice(0, 5);
    for (const m of stats) {
      boxes.push({ kind: 'stat', left: minX, top: y, right: maxX, bottom: y + 190, text: `${m.label}: ${m.value}` });
      y += 224;
    }
    for (const line of [payload.topMuscleText, payload.prText, payload.badgesText].filter(Boolean)) {
      if (y + 44 > footerTop - 10) break;
      boxes.push({ kind: 'extra', left: minX, top: y, right: maxX, bottom: y + 40, text: line });
      y += 52;
    }
  }
  boxes.push({ kind: 'footer', left: minX, top: footerTop, right: maxX, bottom: maxY, text: payload.footer || '' });
  return { width: CARD_W, height: CARD_H, boxes };
}

// ---------- Ảnh ----------

function loadLocalImg(src) {
  return new Promise((resolve) => {
    if (!src || typeof Image === 'undefined') return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Nạp ảnh người dùng đúng hướng EXIF & giảm kích thước cạnh dài <= 2160px để an toàn trên iOS Safari. */
export async function preparePhotoForStory(file) {
  if (!file) throw new Error('Chưa chọn ảnh.');
  let src = null;
  let objUrl = null;
  try {
    if (typeof createImageBitmap === 'function') src = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch { /* fallback to Image below */ }
  if (!src) {
    objUrl = URL.createObjectURL(file);
    src = await loadLocalImg(objUrl);
  }
  if (!src) {
    if (objUrl) URL.revokeObjectURL(objUrl);
    throw new Error('Không đọc được file ảnh này.');
  }
  const w0 = src.width || src.naturalWidth || 0;
  const h0 = src.height || src.naturalHeight || 0;
  if (!w0 || !h0) {
    if (objUrl) URL.revokeObjectURL(objUrl);
    throw new Error('Ảnh không hợp lệ.');
  }
  const maxSide = Math.max(w0, h0);
  if (maxSide <= PHOTO_MAX_EDGE || typeof document === 'undefined') {
    return { img: src, width: w0, height: h0, revoke: () => { try { src.close?.(); } catch { /* */ } if (objUrl) URL.revokeObjectURL(objUrl); } };
  }
  const scale = PHOTO_MAX_EDGE / maxSide;
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * scale);
  c.height = Math.round(h0 * scale);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  try { src.close?.(); } catch { /* */ }
  if (objUrl) URL.revokeObjectURL(objUrl);
  return { img: c, width: c.width, height: c.height, revoke: () => {} };
}

// ---------- Vẽ thẻ Chi tiết ----------

function paintDarkBg(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, CARD_H);
  g.addColorStop(0, pal().bg0);
  g.addColorStop(1, pal().bg1);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const glowTop = ctx.createRadialGradient(CARD_W, 0, 10, CARD_W, 0, 900);
  glowTop.addColorStop(0, pal().glowTop[0]);
  glowTop.addColorStop(1, pal().glowTop[1]);
  ctx.fillStyle = glowTop;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  const glowBot = ctx.createRadialGradient(0, CARD_H, 10, 0, CARD_H, 760);
  glowBot.addColorStop(0, pal().glowBot[0]);
  glowBot.addColorStop(1, pal().glowBot[1]);
  ctx.fillStyle = glowBot;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
}

function textAt(ctx, text, x, y, font, color, align = 'left') {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(String(text), x, y);
  ctx.textAlign = 'left';
}

/** Số + đơn vị nhỏ (kiểu Strava). Trả về bề rộng. */
function numUnit(ctx, m, x, y, size, color = '#ffffff') {
  const f = `700 ${size}px ${NUM}`;
  textAt(ctx, m.num, x, y, f, color);
  ctx.font = f;
  const w = ctx.measureText(m.num).width;
  if (m.unit) textAt(ctx, m.unit, x + w + 8, y + size * 0.5, `700 ${Math.round(size * 0.42)}px ${NUM}`, pal().unit);
  return w;
}

function pillBar(ctx, x, y, w, h) {
  const r = Math.min(h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function renderDetailedCard(ctx, payload, logoImg, objImg = null) {
  const { minX, maxX, maxY } = SAFE_ZONE;
  const boxes = computeShareBoxes('detailed', payload).boxes;
  const W = maxX - minX;
  paintDarkBg(ctx);
  if (objImg) { // tạ thủy tinh ở góc dưới, chìm dần khi thẻ có nhiều bài
    const last = boxes.reduce((m, b) => Math.max(m, b.kind === 'footer' ? 0 : b.bottom || b.top || 0), 0);
    ctx.save(); ctx.globalAlpha = last > CARD_H * 0.62 ? 0.16 : 0.95;
    ctx.drawImage(objImg, CARD_W - 760, CARD_H - 900, 860, 860); ctx.restore();
  }
  ctx.textBaseline = 'top';

  // Đầu thẻ: logo nhỏ + tên gọi
  if (logoImg) ctx.drawImage(logoImg, minX, 160, 44, 44);
  textAt(ctx, 'DINOMET', minX + (logoImg ? 56 : 0), 166, `800 32px ${FONT}`, '#ffffff');
  if (payload.firstName) textAt(ctx, payload.firstName, maxX, 168, `700 30px ${FONT}`, 'rgba(255,255,255,0.75)', 'right');

  const titleSize = fitFont(payload.title || '', `800 {s}px ${FONT}`, 64, W, 36);
  textAt(ctx, payload.title || '', minX, 234, `800 ${titleSize}px ${FONT}`, '#ffffff');
  textAt(ctx, (payload.metaLine || '').slice(0, 70), minX, 318, `500 28px ${FONT}`, 'rgba(255,255,255,0.62)');

  if (payload.kind === 'run' && payload.run) {
    for (const b of boxes.filter((x) => x.kind === 'grid')) {
      const m = payload.run.grid[boxes.filter((x) => x.kind === 'grid').indexOf(b)];
      textAt(ctx, m.label, b.left, b.top, `500 28px ${FONT}`, 'rgba(255,255,255,0.62)');
      numUnit(ctx, m, b.left, b.top + 40, 76);
    }
    const head = boxes.find((x) => x.kind === 'splitHead');
    const rows = boxes.filter((x) => x.kind === 'split');
    if (head && rows.length) {
      ctx.fillStyle = pal().line;
      ctx.fillRect(minX, head.top - 14, W, 2);
      textAt(ctx, 'Split', minX, head.top + 4, `600 26px ${FONT}`, 'rgba(255,255,255,0.58)');
      const colPace = minX + 110;
      const barX = minX + 250;
      const barMaxW = W - 250 - 110;
      textAt(ctx, 'Pace', colPace, head.top + 8, `600 24px ${FONT}`, 'rgba(255,255,255,0.58)');
      textAt(ctx, 'HR', maxX, head.top + 8, `600 24px ${FONT}`, 'rgba(255,255,255,0.58)', 'right');
      const paces = payload.run.splits.filter((s) => s.full).map((s) => s.paceSec);
      const fast = Math.min(...(paces.length ? paces : [1]));
      const slow = Math.max(...(paces.length ? paces : [1]));
      rows.forEach((b, i) => {
        const sp = payload.run.splits[i];
        const rowH = b.bottom - b.top + 4;
        const fs = Math.max(18, Math.min(34, Math.round(rowH * 0.56)));
        const ty = b.top + (rowH - 4 - fs) / 2;
        const col = sp.fastest ? pal().unit : '#ffffff';
        textAt(ctx, sp.km, minX, ty, `700 ${fs}px ${NUM}`, 'rgba(255,255,255,0.8)');
        textAt(ctx, sp.pace, colPace, ty, `700 ${fs}px ${NUM}`, col);
        const ratio = slow > fast ? 0.45 + 0.55 * ((slow - sp.paceSec) / (slow - fast)) : 1;
        const bw = Math.max(16, Math.round(barMaxW * Math.min(1, Math.max(0.3, sp.full ? ratio : 0.45))));
        const bh = Math.max(8, Math.round((rowH - 4) * 0.5));
        const by = b.top + (rowH - 4 - bh) / 2;
        const barGrad = ctx.createLinearGradient(barX, by, barX + bw, by);
        if (sp.fastest) {
          barGrad.addColorStop(0, pal().hot[0]);
          barGrad.addColorStop(1, pal().hot[1]);
        } else {
          barGrad.addColorStop(0, pal().cool[0]);
          barGrad.addColorStop(1, pal().cool[1]);
        }
        ctx.save();
        if (sp.fastest) {
          ctx.shadowColor = pal().barGlow;
          ctx.shadowBlur = 18;
        }
        ctx.fillStyle = barGrad;
        pillBar(ctx, barX, by, bw, bh);
        ctx.fill();
        ctx.restore();
        if (sp.hr) textAt(ctx, String(sp.hr), maxX, ty, `700 ${fs}px ${NUM}`, 'rgba(255,255,255,0.8)', 'right');
      });
    }
  } else if (payload.mode === 'session') {
    const tb = boxes.find((x) => x.kind === 'totals');
    const tot = [
      payload.totals.volume ? { label: 'Tổng tạ', num: payload.totals.volume, unit: 'kg' } : null,
      payload.totals.sets ? { label: 'Số hiệp', num: String(payload.totals.sets), unit: '' } : null,
      payload.totals.reps ? { label: 'Tổng rep', num: fmtInt(payload.totals.reps), unit: '' } : null,
      payload.durationText ? { label: 'Thời gian tập', num: payload.durationText, unit: '' } : null,
    ].filter(Boolean).slice(0, 4);
    const colW = W / Math.max(1, tot.length);
    // Cỡ số chung cho cả hàng: lớn nhất mà số + đơn vị của mọi cột vẫn vừa bề rộng cột
    let size = 76;
    while (size > 36 && tot.some((m) => measureText(m.num, `700 ${size}px ${NUM}`) + (m.unit ? 8 + measureText(m.unit, `700 ${Math.round(size * 0.42)}px ${NUM}`) : 0) > colW - 20)) size -= 2;
    tot.forEach((m, i) => {
      textAt(ctx, m.label, minX + i * colW, tb.top, `500 28px ${FONT}`, 'rgba(255,255,255,0.62)');
      numUnit(ctx, m, minX + i * colW, tb.top + 40, size);
    });
    ctx.fillStyle = pal().line;
    ctx.fillRect(minX, tb.bottom + 14, W, 2);

    const rows = boxes.filter((x) => x.kind === 'ex');
    rows.forEach((b, i) => {
      const it = payload.items[i];
      const rowH = b.rowH;
      const vol = it.volumeKg > 0 ? `${fmtInt(it.volumeKg)} kg` : '';
      if (rowH >= 76) {
        const nf = Math.min(38, Math.round(rowH * 0.34));
        const df = Math.min(30, Math.round(rowH * 0.27));
        const volW = vol ? measureText(vol, `700 ${df}px ${NUM}`) + 24 : 0;
        const nameSize = fitFont(it.name, `700 {s}px ${FONT}`, nf, W - 90, 18);
        textAt(ctx, it.name, minX, b.top, `700 ${nameSize}px ${FONT}`, '#ffffff');
        if (it.isPr) {
          ctx.font = `700 ${nameSize}px ${FONT}`;
          const nw = ctx.measureText(it.name).width;
          drawPrPill(ctx, minX + nw + 14, b.top + 2, Math.round(nameSize * 0.8));
        }
        const dSize = fitFont(it.metric, `600 {s}px ${NUM}`, df, W - volW, 14);
        textAt(ctx, it.metric, minX, b.top + nf + 10, `600 ${dSize}px ${NUM}`, 'rgba(255,255,255,0.75)');
        if (vol) textAt(ctx, vol, maxX, b.top + nf + 10, `700 ${df}px ${NUM}`, pal().unit, 'right');
      } else {
        const fs = Math.max(14, Math.round(rowH * 0.5));
        const nameW = W * 0.5;
        const nameSize = fitFont(it.name, `700 {s}px ${FONT}`, fs, nameW - 10, 12);
        textAt(ctx, it.name, minX, b.top + (rowH - 6 - fs) / 2, `700 ${nameSize}px ${FONT}`, it.isPr ? pal().tint : '#ffffff');
        const d = vol ? `${it.metric} · ${vol}` : it.metric;
        const dSize = fitFont(d, `600 {s}px ${NUM}`, fs, W - nameW, 12);
        textAt(ctx, d, maxX, b.top + (rowH - 6 - fs) / 2, `600 ${dSize}px ${NUM}`, 'rgba(255,255,255,0.78)', 'right');
      }
    });
  } else {
    const rows = boxes.filter((x) => x.kind === 'stat');
    rows.forEach((b, i) => {
      const m = payload.metrics[i];
      textAt(ctx, m.label, b.left, b.top, `500 32px ${FONT}`, 'rgba(255,255,255,0.62)');
      const size = fitFont(m.num, `700 {s}px ${NUM}`, 136, W - 160, 40);
      numUnit(ctx, m, b.left, b.top + 46, size);
    });
    boxes.filter((x) => x.kind === 'extra').forEach((b) => {
      const size = fitFont(b.text, `600 {s}px ${FONT}`, 30, W, 18);
      textAt(ctx, b.text, b.left, b.top, `600 ${size}px ${FONT}`, 'rgba(255,255,255,0.85)');
    });
  }

  textAt(ctx, payload.footer || '', minX, maxY - 36, `600 26px ${FONT}`, 'rgba(255,255,255,0.55)');
}

function drawPrPill(ctx, x, y, h) {
  const w = Math.round(h * 1.6);
  ctx.fillStyle = pal().tint;
  const r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fill();
  textAt(ctx, 'PR', x + w / 2, y + h * 0.16, `800 ${Math.round(h * 0.66)}px ${FONT}`, pal().tintFg, 'center');
}

// ---------- Vẽ Sticker + Ảnh của bạn ----------

function drawPhotoBg(ctx, photo, opts) {
  ctx.fillStyle = '#0a0a0e';
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  if (photo?.img) {
    const iw = photo.width || photo.img.width;
    const ih = photo.height || photo.img.height;
    const baseScale = Math.max(CARD_W / iw, CARD_H / ih);
    const zoom = Math.min(3, Math.max(1, Number(opts.zoom) || 1));
    const dw = iw * baseScale * zoom;
    const dh = ih * baseScale * zoom;
    const maxPanX = Math.max(0, (dw - CARD_W) / 2);
    const maxPanY = Math.max(0, (dh - CARD_H) / 2);
    const panX = Math.max(-maxPanX, Math.min(maxPanX, Number(opts.offsetX) || 0));
    const panY = Math.max(-maxPanY, Math.min(maxPanY, Number(opts.offsetY) || 0));
    ctx.drawImage(photo.img, (CARD_W - dw) / 2 + panX, (CARD_H - dh) / 2 + panY, dw, dh);
  } else {
    const g = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    g.addColorStop(0, pal().photo[0]);
    g.addColorStop(1, pal().photo[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CARD_W, CARD_H);
  }
}

/** Độ sáng trung bình (0..1) của vùng ảnh — để gợi ý chữ trắng/đen. */
function regionLuma(ctx, x, y, w, h) {
  try {
    const d = ctx.getImageData(Math.max(0, x), Math.max(0, y), Math.max(1, Math.min(w, CARD_W - x)), Math.max(1, Math.min(h, CARD_H - y))).data;
    let sum = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 64) { sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; n++; }
    return n ? sum / n : 0;
  } catch { return 0; }
}

function drawScrim(ctx, pos, lay) {
  const pad = 120;
  const top = Math.max(0, pos.y - pad);
  const bottom = Math.min(CARD_H, pos.y + lay.h + pad);
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.3, 'rgba(0,0,0,0.5)');
  g.addColorStop(0.7, 'rgba(0,0,0,0.5)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, top, CARD_W, bottom - top);
}

/** Thông tin khối chữ của "Ảnh của bạn" (để giao diện kéo/thả). */
export function photoBlockInfo(payload, opts = {}) {
  const metrics = pickMetrics(payload, opts.metricKeys);
  const layout = opts.blockLayout || 'stack';
  const scale = fitBlockScale(metrics, layout);
  const lay = layoutMetricBlock(metrics, layout, { scale });
  const pos = opts.blockPos ? clampBlockPos(opts.blockPos.x, opts.blockPos.y, lay.w, lay.h) : snapPoints(lay.w, lay.h).bl;
  return { lay, pos, w: lay.w, h: lay.h };
}

function resolveColor(choice, luma, scrim) {
  if (choice === 'white') return '#ffffff';
  if (choice === 'black') return '#111114';
  if (scrim) return '#ffffff';
  return luma > 0.62 ? '#111114' : '#ffffff';
}

async function ensureFonts() {
  if (typeof document === 'undefined' || !document.fonts?.load) return;
  try {
    await Promise.all([
      document.fonts.load(`700 64px "Barlow Condensed"`),
      document.fonts.load(`800 40px "Be Vietnam Pro"`),
      document.fonts.load(`600 30px "Be Vietnam Pro"`),
      document.fonts.load(`500 28px "Be Vietnam Pro"`),
    ]);
  } catch { /* dùng font dự phòng */ }
}

/**
 * Vẽ thẻ. opts: { style: 'detailed'|'sticker'|'photo', metricKeys, blockLayout, blockPos, textColor:'auto'|'white'|'black',
 *   scrim (bool), photo, zoom, offsetX, offsetY, omitBlock (preview kéo thả) }
 */
export async function renderShareCardCanvas(payload, opts = {}) {
  if (typeof document === 'undefined') return null;
  const style = opts.style || 'detailed';
  await ensureFonts();
  const logoImg = await loadLocalImg('/coach/icons/logo-mark.png');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let block = null;
  let textColor = '#ffffff';

  if (style === 'sticker') {
    const metrics = pickMetrics(payload, opts.metricKeys);
    const lay = layoutMetricBlock(metrics, opts.blockLayout || 'stack');
    const pad = 28;
    canvas.width = lay.w + pad * 2;
    canvas.height = lay.h + pad * 2;
    textColor = opts.textColor === 'black' ? '#111114' : '#ffffff';
    drawBlock(ctx, lay, pad, pad, { color: textColor, logoImg });
    block = { x: pad, y: pad, w: lay.w, h: lay.h };
  } else if (style === 'photo') {
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    drawPhotoBg(ctx, opts.photo, opts);
    const { lay, pos } = photoBlockInfo(payload, opts);
    const luma = regionLuma(ctx, pos.x, pos.y, lay.w, lay.h);
    const scrim = opts.scrim !== false && !(opts.textColor === 'black');
    if (scrim) drawScrim(ctx, pos, lay);
    textColor = resolveColor(opts.textColor || 'auto', luma, scrim);
    if (!opts.omitBlock) drawBlock(ctx, lay, pos.x, pos.y, { color: textColor, logoImg });
    block = { x: pos.x, y: pos.y, w: lay.w, h: lay.h, luma };
  } else {
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    renderDetailedCard(ctx, payload, logoImg, isChrome() ? await loadLocalImg('/coach/img/chrome/dumbbell.webp') : null);
  }

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const baseName = String(payload.filename || 'dinomet-share.png').replace(/\.png$/i, '');
  const fname = style === 'detailed' ? `${baseName}.png` : `${baseName}-${style}.png`;
  const file = blob && typeof File !== 'undefined' ? new File([blob], fname, { type: 'image/png' }) : null;
  return { canvas, blob, file, filename: fname, style, dataUrl: canvas.toDataURL('image/png'), block, textColor, logoImg };
}

/** Ảnh riêng của khối chữ (để kéo trên bản xem trước). */
export async function renderBlockImage(payload, opts = {}) {
  if (typeof document === 'undefined') return null;
  await ensureFonts();
  const logoImg = await loadLocalImg('/coach/icons/logo-mark.png');
  const { lay } = photoBlockInfo(payload, opts);
  const c = document.createElement('canvas');
  c.width = lay.w;
  c.height = lay.h;
  drawBlock(c.getContext('2d'), lay, 0, 0, { color: opts.color || '#ffffff', logoImg });
  return { dataUrl: c.toDataURL('image/png'), w: lay.w, h: lay.h };
}

export function canCopySticker() {
  return typeof navigator !== 'undefined'
    && typeof navigator.clipboard?.write === 'function'
    && typeof ClipboardItem !== 'undefined';
}

export async function copyStickerPng(rendered) {
  if (!rendered?.blob || !canCopySticker()) return false;
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': rendered.blob })]);
  return true;
}

export async function shareOrDownloadCard(rendered, title = 'DINOMET Story', { forceDownload = false } = {}) {
  if (!rendered?.blob) return { method: 'none' };
  const { blob, file, filename } = rendered;
  if (!forceDownload && file && navigator.canShare?.({ files: [file] }) && typeof navigator.share === 'function') {
    try {
      await navigator.share({ files: [file], title });
      return { method: 'share' };
    } catch (err) {
      if (err?.name === 'AbortError') return { method: 'cancelled' };
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file?.name || filename || 'dinomet-story.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('Đã tải ảnh thẻ chia sẻ về máy — bạn đăng lên Story nhé!');
  return { method: 'download' };
}
