// DINO-013 + DINO-027 — Biểu đồ SVG tự vẽ (không thư viện, không CDN): màu lấy từ biến CSS của giao diện (--h, --a1…).
// Hàm thuần trả về chuỗi HTML → test được bằng Node, chạy offline trong PWA.
import { e1rm } from './formulas.js';
import { addDays, todayISO } from './plan.js';

export const COLORS = ['var(--a1)', 'var(--a2)', 'var(--a3)', 'hsl(calc(var(--h) + 150) 60% 68%)', 'hsl(calc(var(--h) + 220) 55% 72%)', '#8a8a93'];
const W = 340, H = 170, L = 38, R = 10, T = 14, B = 24;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ms = (iso) => Date.parse(iso + 'T00:00:00Z');
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const fmtNum = (v, d = 1) => (v == null ? '—' : String(Math.round(v * 10 ** d) / 10 ** d).replace('.', ','));
export const fmtPace = (sec) => (sec == null ? '—' : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`);

/** Khoảng trục y "tròn" + các vạch */
export function niceScale(min, max, ticks = 4, { zero = false } = {}) {
  if (zero) min = Math.min(0, min);
  if (min === max) { const p = Math.abs(min) * 0.05 || 1; min -= p; max += p; }
  const raw = (max - min) / ticks, mag = 10 ** Math.floor(Math.log10(raw)), n = raw / mag;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = []; for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi, step, ticks: out };
}

const frame = (title, unit, body, legend, attrs = '', force = false) => `<figure class="chart" ${attrs}>
  <figcaption><span>${esc(title)}</span>${unit ? `<span class="muted">${esc(unit)}</span>` : ''}</figcaption>
  ${body}${legend.length > 1 || (force && legend.length) ? `<div class="legend">${legend.map((s, i) => `<span><i style="background:${s.color || COLORS[i]}"></i>${esc(s.name)}</span>`).join('')}</div>` : ''}</figure>`;
const empty = (title, unit, msg = 'Chưa có dữ liệu trong khoảng này.') => frame(title, unit, `<p class="small muted chart-empty">${esc(msg)}</p>`, [], 'data-empty="1"');

const yAxis = (sc, y, fmt) => sc.ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/>
  <text x="${L - 5}" y="${y(v) + 3.5}" text-anchor="end" class="tick">${esc(fmt(v))}</text>`).join('');

/**
 * Đường theo ngày. series: [{name, points:[{x:'YYYY-MM-DD', y}], line=true, dots=true, dash=false, color}]
 * markers: [{x, label}] (đường dọc mốc giai đoạn) · from/to: khoảng trục x · yFmt: định dạng số trục y
 */
export function lineChart({ id = '', title, unit = '', series, markers = [], from, to, yFmt = (v) => fmtNum(v), zero = false, legend = false }) {
  const all = series.flatMap((s) => s.points.filter((p) => p.y != null));
  if (!all.length) return empty(title, unit);
  let x0 = ms(from || all.reduce((a, p) => (p.x < a ? p.x : a), all[0].x)), x1 = ms(to || all.reduce((a, p) => (p.x > a ? p.x : a), all[0].x));
  if (x1 - x0 < 6 * 864e5) { x0 -= 3 * 864e5; x1 += 3 * 864e5; }
  const ys = all.map((p) => p.y), sc = niceScale(Math.min(...ys), Math.max(...ys), 4, { zero });
  const x = (iso) => Math.round((L + ((ms(iso) - x0) / (x1 - x0)) * (W - L - R)) * 10) / 10;
  const y = (v) => Math.round((T + (1 - (v - sc.lo) / (sc.hi - sc.lo)) * (H - T - B)) * 10) / 10;
  const nx = 4, xt = Array.from({ length: nx }, (_, i) => new Date(x0 + ((x1 - x0) * i) / (nx - 1)).toISOString().slice(0, 10));
  const xLabels = xt.map((d, i) => `<text x="${x(d)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === nx - 1 ? 'end' : 'middle'}" class="tick">${dm(d)}</text>`).join('');
  const mk = markers.filter((m) => ms(m.x) >= x0 && ms(m.x) <= x1).map((m) => `<line x1="${x(m.x)}" x2="${x(m.x)}" y1="${T - 4}" y2="${H - B}" class="mark"/>
    <text x="${x(m.x) + 3}" y="${T + 4}" class="mark-label">${esc(m.label)}</text>`).join('');
  const lines = series.map((s, i) => {
    const c = s.color || COLORS[i], pts = s.points.filter((p) => p.y != null).sort((a, b) => a.x.localeCompare(b.x));
    const path = s.line !== false && pts.length > 1 ? `<path d="${pts.map((p, j) => `${j ? 'L' : 'M'}${x(p.x)} ${y(p.y)}`).join(' ')}" style="stroke:${c}" class="ln${s.dash ? ' ln--dash' : ''}"/>` : '';
    // dots:false vẫn giữ điểm (bán kính 0) để đọc số liệu + tooltip; chỉ không vẽ chấm
    const r = s.dots === false ? (pts.length < 2 ? 3 : 0) : s.line === false ? 3 : 2.6; // chỉ 1 điểm thì không có đường → vẫn vẽ chấm
    const dots = pts.map((p) => `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="${r}" style="fill:${c}" data-s="${i}" data-x="${p.x}" data-v="${p.y}"><title>${dm(p.x)}: ${esc(yFmt(p.y))} ${esc(unit)}</title></circle>`).join('');
    return path + dots;
  }).join('');
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}" preserveAspectRatio="xMidYMid meet">${yAxis(sc, y, yFmt)}${xLabels}${mk}${lines}</svg>`;
  return frame(title, unit, svg, series, `data-chart="${esc(id)}"`, legend);
}

/**
 * Cột theo tuần. labels: ['YYYY-MM-DD' (thứ Hai)…] · series: [{name, values:[…]}]
 * stacked: cộng dồn (khối lượng theo nhóm cơ) · grouped: cột cạnh nhau (tuân thủ) · max: trần trục y (vd 100%)
 */
export function barChart({ id = '', title, unit = '', labels, series, stacked = false, max = null, markers = [], yFmt = (v) => fmtNum(v, 0) }) {
  const has = series.some((s) => s.values.some((v) => v != null && v > 0));
  if (!labels.length || !has) return empty(title, unit);
  const totals = labels.map((_, j) => (stacked ? series.reduce((a, s) => a + (s.values[j] || 0), 0) : Math.max(0, ...series.map((s) => s.values[j] || 0))));
  const sc = niceScale(0, max ?? Math.max(...totals), 4, { zero: true });
  if (max != null) { sc.hi = max; sc.ticks = sc.ticks.filter((t) => t <= max); }
  const y = (v) => Math.round((T + (1 - v / sc.hi) * (H - T - B)) * 10) / 10;
  const n = labels.length, slot = (W - L - R) / n, bw = Math.min(26, slot * 0.7);
  const groups = stacked ? 1 : series.length, w1 = bw / groups;
  const every = Math.ceil(n / 6);
  let bars = '';
  labels.forEach((lab, j) => {
    const cx = L + slot * j + slot / 2; let acc = 0;
    series.forEach((s, i) => {
      const v = s.values[j]; if (v == null || v <= 0) return;
      const c = s.color || COLORS[i];
      const x0 = stacked ? cx - bw / 2 : cx - bw / 2 + w1 * i, yTop = y(stacked ? acc + v : v), yBot = y(stacked ? acc : 0);
      bars += `<rect x="${Math.round(x0 * 10) / 10}" y="${yTop}" width="${Math.round((w1 - (stacked ? 0 : 1.5)) * 10) / 10}" height="${Math.max(0.5, Math.round((yBot - yTop) * 10) / 10)}" rx="2" style="fill:${c}" data-s="${i}" data-x="${lab}" data-v="${v}"><title>Tuần ${dm(lab)} · ${esc(s.name)}: ${esc(yFmt(v))} ${esc(unit)}</title></rect>`;
      acc += v;
    });
  });
  const xl = labels.map((lab, j) => (j % every === 0 || j === n - 1 ? `<text x="${L + slot * j + slot / 2}" y="${H - 6}" text-anchor="middle" class="tick">${dm(lab)}</text>` : '')).join('');
  const mk = markers.map((m) => { const j = labels.findIndex((lab, k) => m.x >= lab && (k === n - 1 || m.x < labels[k + 1])); return j < 0 ? '' : `<line x1="${L + slot * j + 1}" x2="${L + slot * j + 1}" y1="${T - 4}" y2="${H - B}" class="mark"/><text x="${L + slot * j + 4}" y="${T + 4}" class="mark-label">${esc(m.label)}</text>`; }).join('');
  const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}" preserveAspectRatio="xMidYMid meet">${yAxis(sc, y, yFmt)}${xl}${mk}${bars}</svg>`;
  return frame(title, unit, svg, series, `data-chart="${esc(id)}"`);
}

const r1 = (v) => (v == null || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 10) / 10);

/**
 * Tính cân nặng theo ngày + trung bình trượt theo LỊCH 7 ngày:
 * - Nhiều lần cân trong cùng 1 ngày D được lấy trung bình ngày D trước.
 * - Mỗi ngày D có dữ liệu: TB 7 ngày = trung bình của các ngày có dữ liệu trong [D-6, D].
 */
export function computeRolling7Weight(measurements = [], fromISO = null) {
  const byDay = new Map();
  for (const m of (measurements || [])) {
    if (!m?.measured_on || m.weight_kg == null || m.weight_kg === '') continue;
    const w = Number(m.weight_kg);
    if (Number.isNaN(w) || w <= 0) continue;
    const arr = byDay.get(m.measured_on) || [];
    arr.push(w);
    byDay.set(m.measured_on, arr);
  }
  const days = [...byDay.keys()].sort();
  if (!days.length) {
    return {
      points: [], raw: [], rolling: [],
      latestRaw: null, latestAvg: null, delta7: null, delta14: null, delta30: null,
    };
  }
  const daily = days.map((d) => {
    const vals = byDay.get(d);
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    return { x: d, raw: Math.round(mean * 100) / 100 };
  });
  const allPoints = daily.map((pt) => {
    const minD = addDays(pt.x, -6);
    const win = daily.filter((w) => w.x >= minD && w.x <= pt.x);
    const avgExact = win.reduce((s, w) => s + w.raw, 0) / win.length;
    return { x: pt.x, raw: r1(pt.raw), rawExact: pt.raw, avg: Math.round(avgExact * 100) / 100, avg1: r1(avgExact) };
  });
  const vis = fromISO ? allPoints.filter((p) => p.x >= fromISO) : allPoints;
  const last = allPoints[allPoints.length - 1];
  const pickBefore = (deltaDays) => {
    const target = addDays(last.x, -deltaDays);
    const cands = allPoints.filter((p) => p.x <= target);
    return cands.length ? cands[cands.length - 1] : null;
  };
  const p7 = pickBefore(7);
  const p14 = pickBefore(14);
  const p30 = pickBefore(30);
  return {
    points: vis,
    raw: vis.map((p) => ({ x: p.x, y: p.rawExact })),
    rolling: vis.map((p) => ({ x: p.x, y: p.avg })),
    latestRaw: last.raw,
    latestAvg: last.avg1,
    delta7: p7 ? r1(last.avg - p7.avg) : null,
    delta14: p14 ? r1(last.avg - p14.avg) : null,
    delta30: p30 ? r1(last.avg - p30.avg) : null,
  };
}

/**
 * Chuỗi 1RM ước tính theo buổi tập cho 1 bài tập trong `weeks` tuần gần nhất.
 */
export function computeExerciseE1rmSeries({ logs = [], items = [], exerciseId, weeks = 12, today = todayISO() } = {}) {
  if (!exerciseId) return { points: [], prPoint: null, latest: null, delta: null };
  const itemEx = new Map((items || []).map((it) => [it.id, it.exercise_id]));
  const byDay = new Map();
  let allTimePriorMax = 0;
  const cutoff = addDays(today, -(Math.max(1, Number(weeks) || 12) * 7));

  const valid = (logs || [])
    .filter((l) => l && l.done !== false && l.logged_at && Number(l.reps) > 0 && Number(l.load_kg) > 0)
    .map((l) => {
      const exId = l.exercise_id || itemEx.get(l.block_item_id) || null;
      const day = String(l.logged_at).slice(0, 10);
      const val = r1(e1rm(Number(l.load_kg), Number(l.reps)));
      return { exId, day, reps: Number(l.reps), loadKg: Number(l.load_kg), val };
    })
    .filter((l) => l.exId === exerciseId && l.val > 0)
    .sort((a, b) => a.day.localeCompare(b.day));

  for (const row of valid) {
    if (row.day < cutoff) {
      if (row.val > allTimePriorMax) allTimePriorMax = row.val;
      continue;
    }
    const prev = byDay.get(row.day);
    if (!prev || row.val > prev.y) {
      byDay.set(row.day, { x: row.day, y: row.val, reps: row.reps, loadKg: row.loadKg });
    }
  }

  let runningMax = allTimePriorMax;
  let prPoint = null;
  const points = [...byDay.values()].sort((a, b) => a.x.localeCompare(b.x)).map((pt) => {
    const isPr = pt.y > runningMax;
    if (pt.y > runningMax) runningMax = pt.y;
    const out = { ...pt, isPr };
    if (isPr || !prPoint || out.y >= prPoint.y) prPoint = out;
    return out;
  });
  const latest = points.length ? points[points.length - 1].y : null;
  const delta = points.length >= 2 ? r1(latest - points[0].y) : null;
  return { points, prPoint, latest, delta };
}

/**
 * Biểu đồ SVG 1RM ước tính cho 1 bài tập, có điểm nổi bật PR + aria-label.
 */
export function exercise1rmSvg({ exerciseName = 'Bài tập', series } = {}) {
  const pts = series?.points || [];
  if (!pts.length) {
    return `<div class="chart-empty-box"><p class="small muted">Chưa có lịch sử set hợp lệ cho ${esc(exerciseName)} trong khoảng này.</p></div>`;
  }
  let x0 = ms(pts[0].x), x1 = ms(pts[pts.length - 1].x);
  if (x1 - x0 < 6 * 864e5) { x0 -= 3 * 864e5; x1 += 3 * 864e5; }
  const ys = pts.map((p) => p.y);
  const sc = niceScale(Math.min(...ys), Math.max(...ys), 4);
  const x = (iso) => Math.round((L + ((ms(iso) - x0) / (x1 - x0)) * (W - L - R)) * 10) / 10;
  const y = (v) => Math.round((T + (1 - (v - sc.lo) / (sc.hi - sc.lo)) * (H - T - B)) * 10) / 10;
  const nx = Math.min(4, Math.max(2, pts.length));
  const xt = Array.from({ length: nx }, (_, i) => new Date(x0 + ((x1 - x0) * i) / (nx - 1)).toISOString().slice(0, 10));
  const xLabels = xt.map((d, i) => `<text x="${x(d)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === nx - 1 ? 'end' : 'middle'}" class="tick">${dm(d)}</text>`).join('');
  const path = pts.length > 1
    ? `<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.x)} ${y(p.y)}`).join(' ')}" style="stroke:var(--a1)" class="ln ln--prominent"/>`
    : '';
  const dots = pts.map((p) => {
    const isBest = series.prPoint && p.x === series.prPoint.x && p.y === series.prPoint.y;
    const cx = x(p.x), cy = y(p.y);
    return `<circle cx="${cx}" cy="${cy}" r="${isBest ? 4.8 : 3}" style="fill:${isBest ? 'var(--a2)' : 'var(--a1)'}" class="${isBest ? 'pr-dot' : ''}" data-s="0" data-x="${p.x}" data-v="${p.y}"><title>${dm(p.x)}: ${fmtNum(p.y)} kg (${p.loadKg}×${p.reps})${isBest ? ' · PR' : ''}</title></circle>${isBest ? `<text x="${cx}" y="${Math.max(T + 6, cy - 8)}" text-anchor="middle" class="mark-label">PR</text>` : ''}`;
  }).join('');
  const label = `Biểu đồ 1RM ước tính cho ${exerciseName}, ${pts.length} buổi${series.latest != null ? `, hiện tại ${fmtNum(series.latest)} kg` : ''}`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">${yAxis(sc, y, (v) => fmtNum(v, 0))}${xLabels}${path}${dots}</svg>`;
}

/**
 * Bảng dữ liệu thuần cho nút "Xem dạng bảng" (trợ năng & đối chiếu nhanh).
 */
export function accessibleTableHtml({ headers = [], rows = [], caption = '' }) {
  if (!rows.length) return '<p class="small muted">Chưa có dòng dữ liệu.</p>';
  return `<div class="chart-table-wrap"><table class="tbl chart-table">
    ${caption ? `<caption class="sr-only">${esc(caption)}</caption>` : ''}
    <thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

// ---------- DINO-073: xu hướng thông minh ----------
const DAY = 864e5;

/** Hồi quy tuyến tính theo ngày: points [{x:'YYYY-MM-DD', y}] → {slopePerDay, at(iso)} (null nếu < 2 điểm hoặc cùng 1 ngày). */
export function linearFit(points = []) {
  const pts = (points || []).filter((p) => p && p.x && p.y != null);
  if (pts.length < 2) return null;
  const t0 = ms(pts[0].x);
  const xs = pts.map((p) => (ms(p.x) - t0) / DAY), ys = pts.map((p) => Number(p.y));
  const n = xs.length, mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  if (!den) return null;
  const slope = num / den, icpt = my - slope * mx;
  return { slopePerDay: slope, at: (iso) => icpt + slope * ((ms(iso) - t0) / DAY) };
}

/**
 * Đường xu hướng cân nặng kiểu EWMA theo thời gian (giống Happy Scale / MacroFactor):
 * mỗi ngày có cân, trend += (1-(1-α)^Δngày)·(cân − trend). α = 0,1/ngày.
 * Trả về {points:[{x,y}], latest, ratePerWeek (kg/tuần, hồi quy trên xu hướng 21 ngày gần nhất)}.
 */
export function weightTrendEwma(measurements = [], { alpha = 0.1, fromISO = null } = {}) {
  const byDay = new Map();
  for (const m of (measurements || [])) {
    const w = Number(m?.weight_kg);
    if (!m?.measured_on || !(w > 0)) continue;
    const arr = byDay.get(m.measured_on) || []; arr.push(w); byDay.set(m.measured_on, arr);
  }
  const days = [...byDay.keys()].sort();
  if (!days.length) return { points: [], latest: null, ratePerWeek: null };
  let trend = null, prev = null;
  const all = days.map((d) => {
    const v = byDay.get(d).reduce((a, b) => a + b, 0) / byDay.get(d).length;
    if (trend == null) trend = v;
    else { const k = 1 - (1 - alpha) ** Math.max(1, (ms(d) - ms(prev)) / DAY); trend += k * (v - trend); }
    prev = d;
    return { x: d, y: Math.round(trend * 100) / 100 };
  });
  const last = all[all.length - 1];
  const win = all.filter((p) => p.x >= addDays(last.x, -21));
  const fit = win.length >= 3 && ms(last.x) - ms(win[0].x) >= 7 * DAY ? linearFit(win) : null;
  return {
    points: fromISO ? all.filter((p) => p.x >= fromISO) : all,
    latest: r1(last.y),
    ratePerWeek: fit ? Math.round(fit.slopePerDay * 7 * 100) / 100 : null,
  };
}

/** Đánh giá tốc độ đổi cân theo mục tiêu giai đoạn. Trả {tone:'ok'|'warn'|'info', text}. */
export function weightRateVerdict(ratePerWeek, weightKg, goal) {
  if (ratePerWeek == null || !(weightKg > 0)) return null;
  const pct = (ratePerWeek / weightKg) * 100;
  const v = `${ratePerWeek > 0 ? '+' : ''}${fmtNum(ratePerWeek, 2)} kg/tuần`;
  if (goal === 'fat_loss') {
    if (pct <= -1.0) return { tone: 'warn', text: `${v} — giảm hơi nhanh, dễ mất cơ` };
    if (pct <= -0.25) return { tone: 'ok', text: `${v} — đúng nhịp giảm mỡ` };
    if (pct < 0.15) return { tone: 'info', text: `${v} — đang chững` };
    return { tone: 'warn', text: `${v} — đang tăng, xem lại ăn uống` };
  }
  if (goal === 'muscle_gain') {
    if (pct >= 0.6) return { tone: 'warn', text: `${v} — tăng hơi nhanh, dễ tích mỡ` };
    if (pct >= 0.1) return { tone: 'ok', text: `${v} — đúng nhịp tăng cơ` };
    return { tone: 'info', text: `${v} — chưa tăng` };
  }
  if (Math.abs(pct) <= 0.25) return { tone: 'ok', text: `${v} — ổn định` };
  return { tone: 'info', text: v };
}

/**
 * Xu hướng 1RM ước tính: hồi quy trên các buổi (≥3) → đường xu hướng, dự phóng 4 tuần,
 * mốc tròn 5 kg kế tiếp và số tuần ước tính để đạt (chỉ khi đang tăng).
 */
export function e1rmTrend(series, { projectDays = 28, today = null } = {}) {
  const pts = series?.points || [];
  if (pts.length < 3) return null;
  const fit = linearFit(pts);
  if (!fit) return null;
  const first = pts[0].x, last = pts[pts.length - 1].x;
  const end = addDays(today && today > last ? today : last, projectDays);
  const perWeek = Math.round(fit.slopePerDay * 7 * 10) / 10;
  const latest = series.latest ?? pts[pts.length - 1].y;
  const milestone = Math.floor(latest / 5) * 5 + 5;
  let etaWeeks = null;
  if (fit.slopePerDay > 0.01) {
    const days = (milestone - fit.at(last)) / fit.slopePerDay;
    etaWeeks = days > 0 && days < 365 ? Math.max(1, Math.round(days / 7)) : null;
  }
  return {
    perWeek,
    milestone,
    etaWeeks,
    fitLine: [{ x: first, y: Math.round(fit.at(first) * 10) / 10 }, { x: last, y: Math.round(fit.at(last) * 10) / 10 }],
    projLine: fit.slopePerDay > 0 ? [{ x: last, y: Math.round(fit.at(last) * 10) / 10 }, { x: end, y: Math.round(fit.at(end) * 10) / 10 }] : [],
    end,
  };
}

/** Biểu đồ 1RM có đường xu hướng, dự phóng và mốc kế tiếp (giữ nguyên chấm PR + tooltip). */
export function exercise1rmTrendSvg({ exerciseName = 'Bài tập', series, trend } = {}) {
  const pts = series?.points || [];
  if (!trend || !pts.length) return exercise1rmSvg({ exerciseName, series });
  let x0 = ms(pts[0].x), x1 = ms(trend.end || pts[pts.length - 1].x);
  if (x1 - x0 < 6 * DAY) { x0 -= 3 * DAY; x1 += 3 * DAY; }
  const ys = [...pts.map((p) => p.y), ...trend.fitLine.map((p) => p.y), ...trend.projLine.map((p) => p.y)];
  if (trend.etaWeeks) ys.push(trend.milestone);
  const sc = niceScale(Math.min(...ys), Math.max(...ys), 4);
  const x = (iso) => Math.round((L + ((ms(iso) - x0) / (x1 - x0)) * (W - L - R)) * 10) / 10;
  const y = (v) => Math.round((T + (1 - (v - sc.lo) / (sc.hi - sc.lo)) * (H - T - B)) * 10) / 10;
  const xt = Array.from({ length: 4 }, (_, i) => new Date(x0 + ((x1 - x0) * i) / 3).toISOString().slice(0, 10));
  const xLabels = xt.map((d, i) => `<text x="${x(d)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 3 ? 'end' : 'middle'}" class="tick">${dm(d)}</text>`).join('');
  const seg = (arr, cls) => (arr.length === 2 ? `<path d="M${x(arr[0].x)} ${y(arr[0].y)} L${x(arr[1].x)} ${y(arr[1].y)}" class="${cls}"/>` : '');
  const goal = trend.etaWeeks
    ? `<line x1="${L}" x2="${W - R}" y1="${y(trend.milestone)}" y2="${y(trend.milestone)}" class="goal-ln"/><text x="${W - R - 2}" y="${y(trend.milestone) - 4}" text-anchor="end" class="mark-label">Mốc ${fmtNum(trend.milestone, 0)} kg</text>`
    : '';
  const path = pts.length > 1 ? `<path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.x)} ${y(p.y)}`).join(' ')}" style="stroke:var(--a1)" class="ln ln--soft"/>` : '';
  const dots = pts.map((p) => {
    const isBest = series.prPoint && p.x === series.prPoint.x && p.y === series.prPoint.y;
    return `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="${isBest ? 4.8 : 3}" style="fill:${isBest ? 'var(--a2)' : 'var(--a1)'}" class="${isBest ? 'pr-dot' : ''}" data-s="0" data-x="${p.x}" data-v="${p.y}"><title>${dm(p.x)}: ${fmtNum(p.y)} kg (${p.loadKg}×${p.reps})${isBest ? ' · PR' : ''}</title></circle>`;
  }).join('');
  const label = `Biểu đồ 1RM ước tính cho ${exerciseName}, xu hướng ${trend.perWeek > 0 ? '+' : ''}${fmtNum(trend.perWeek)} kg mỗi tuần`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">${yAxis(sc, y, (v) => fmtNum(v, 0))}${xLabels}${goal}${seg(trend.fitLine, 'trend-ln')}${seg(trend.projLine, 'trend-ln trend-ln--proj')}${path}${dots}</svg>`;
}
