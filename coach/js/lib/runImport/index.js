// DINO-029 — Cổng vào parser file đồng hồ (.gpx / .tcx / .fit), Worker wrapper & biểu đồ split SVG
import { parseGpx } from './gpx.js';
import { parseTcx } from './tcx.js';
import { parseFit } from './fit.js';

export const MAX_RUN_FILE_BYTES = 15 * 1024 * 1024;

export const WATCH_EXPORT_GUIDE = [
  {
    app: 'Zepp / Amazfit',
    steps: [
      'Mở ứng dụng Zepp → mục Tập luyện → chọn buổi chạy vừa hoàn thành.',
      'Bấm biểu tượng Chia sẻ / Thêm (⋮) → Xuất dữ liệu → chọn GPX hoặc FIT.',
      'Chọn "Lưu vào Tệp" (iPhone) hoặc "Tải xuống" (Android), sau đó chọn file này trong DINOMET.',
    ],
  },
  {
    app: 'Strava',
    steps: [
      'Mở buổi chạy trên Strava Web hoặc app → bấm ⋮ (Thêm) → Export GPX (hoặc Export Original cho FIT).',
      'Lưu file .gpx / .fit vào Tệp trên điện thoại rồi mở từ DINOMET.',
    ],
  },
  {
    app: 'Garmin Connect',
    steps: [
      'Mở hoạt động trên Garmin Connect Web → biểu tượng Cài đặt → Export to GPX / TCX / Original (.fit).',
      'Lưu file vào Tệp/Tải xuống và chọn trong DINOMET.',
    ],
  },
];

export function detectRunFormat(filename = '') {
  const ext = String(filename || '').trim().toLowerCase().split('.').pop();
  if (ext === 'gpx' || ext === 'tcx' || ext === 'fit') return ext;
  return null;
}

export function parseRunBuffer(bufferOrBytes, filename = '') {
  const bytes = bufferOrBytes instanceof Uint8Array
    ? bufferOrBytes
    : new Uint8Array(bufferOrBytes);

  if (!bytes || !bytes.byteLength) throw new Error('File trống, không có dữ liệu.');
  if (bytes.byteLength > MAX_RUN_FILE_BYTES) {
    throw new Error('File vượt quá 15 MB — vui lòng chọn file nhỏ hơn.');
  }

  let fmt = detectRunFormat(filename);
  if (!fmt) {
    if (bytes.byteLength >= 14 && String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === '.FIT') fmt = 'fit';
    else {
      const head = new TextDecoder().decode(bytes.subarray(0, 600)).toLowerCase();
      if (head.includes('<gpx')) fmt = 'gpx';
      else if (head.includes('<trainingcenterdatabase')) fmt = 'tcx';
    }
  }
  if (!fmt) throw new Error('Chỉ hỗ trợ file đồng hồ .gpx, .tcx hoặc .fit.');

  if (fmt === 'fit') return parseFit(bytes);
  const text = new TextDecoder('utf-8').decode(bytes);
  return fmt === 'tcx' ? parseTcx(text) : parseGpx(text);
}

/** Chạy parser trong Web Worker (fallback chạy trực tiếp nếu Worker không khởi tạo được). */
export async function parseRunFile(file) {
  if (!file) throw new Error('Chưa chọn file.');
  if (file.size > MAX_RUN_FILE_BYTES) throw new Error('File vượt quá 15 MB — vui lòng chọn file nhỏ hơn.');
  const buf = await file.arrayBuffer();

  if (typeof Worker !== 'undefined') {
    try {
      return await new Promise((resolve, reject) => {
        const w = new Worker('/coach/js/lib/runImport/worker.js', { type: 'module' });
        const cleanup = () => { try { w.terminate(); } catch { /* */ } };
        w.onmessage = (e) => {
          cleanup();
          if (e.data?.ok) resolve(e.data.data);
          else reject(new Error(e.data?.error || 'Không đọc được file chạy.'));
        };
        w.onerror = () => {
          cleanup();
          try { resolve(parseRunBuffer(buf, file.name)); } catch (err) { reject(err); }
        };
        w.postMessage({ buffer: buf, filename: file.name });
      });
    } catch {
      return parseRunBuffer(buf, file.name);
    }
  }
  return parseRunBuffer(buf, file.name);
}

export function fmtPaceSec(sec) {
  if (!sec || !Number.isFinite(sec)) return '—';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function fmtDurHMS(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}` : `${m}:${String(rem).padStart(2, '0')}`;
}

/** Tự vẽ SVG biểu đồ pace (cột) + nhịp tim TB (đường) theo từng km. */
export function buildRunSplitsSvg(splits = []) {
  if (!splits.length) return '';
  const W = 320, H = 136, padL = 32, padR = 26, padT = 14, padB = 24;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const n = splits.length;
  const slotW = innerW / Math.max(1, n);
  const barW = Math.min(26, Math.max(8, slotW * 0.56));

  const paces = splits.map((s) => s.pace_sec).filter((v) => v > 0);
  const minP = paces.length ? Math.min(...paces) * 0.88 : 240;
  const maxP = paces.length ? Math.max(...paces) * 1.12 : 480;
  const pSpan = Math.max(20, maxP - minP);

  const hrs = splits.map((s) => s.avg_hr).filter((v) => v > 0);
  const minHr = hrs.length ? Math.min(...hrs) - 10 : 110;
  const maxHr = hrs.length ? Math.max(...hrs) + 10 : 190;
  const hrSpan = Math.max(15, maxHr - minHr);

  const bars = [];
  const hrPts = [];
  const labels = [];

  splits.forEach((sp, i) => {
    const cx = padL + slotW * (i + 0.5);
    if (sp.pace_sec > 0) {
      // Nhanh hơn (pace nhỏ) -> cột cao hơn để trực quan tốc độ
      const ratio = 1 - ((sp.pace_sec - minP) / pSpan);
      const bh = Math.max(10, Math.min(innerH, (0.25 + 0.72 * ratio) * innerH));
      const y = padT + innerH - bh;
      bars.push(`<rect x="${(cx - barW / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="var(--a1)" opacity="0.55"></rect>`);
    }
    if (sp.avg_hr > 0) {
      const hy = padT + innerH - (((sp.avg_hr - minHr) / hrSpan) * innerH);
      hrPts.push(`${cx.toFixed(1)},${hy.toFixed(1)}`);
    }
    if (n <= 10 || i === 0 || i === n - 1 || i % Math.ceil(n / 6) === 0) {
      labels.push(`<text x="${cx.toFixed(1)}" y="${H - 6}" text-anchor="middle" class="tick">${sp.km}k</text>`);
    }
  });

  const hrLine = hrPts.length >= 2
    ? `<polyline fill="none" stroke="var(--a2)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${hrPts.join(' ')}"></polyline>`
    : '';

  return `
    <svg class="run-splits-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Biểu đồ pace và nhịp tim từng km" style="width:100%;height:auto;display:block">
      <line x1="${padL}" y1="${padT + innerH}" x2="${W - padR}" y2="${padT + innerH}" class="grid"></line>
      ${bars.join('')}
      ${hrLine}
      ${labels.join('')}
    </svg>
  `;
}
