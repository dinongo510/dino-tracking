// DINO-037 — Bộ tổng hợp âm thanh 8-bit tự tạo bằng code WebAudio (không cần file MP3 ngoài)
// Hỗ trợ: coin (xong hiệp), ex-done (xong bài), fanfare (xong buổi <= 2.5s),
// item-get (mở huy hiệu), level-up (lên cấp), blip (đếm 3-2-1), rest-end (hết giờ nghỉ), ui.

let sharedCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) sharedCtx = new Ctor();
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

function playNotes(notes, masterVol = 0.7) {
  const ctx = getCtx();
  if (!ctx) return false;
  const now = ctx.currentTime + 0.01;
  const volScale = Math.max(0, Math.min(1, Number(masterVol) || 0.7)) * 0.24;
  if (volScale <= 0) return false;

  for (const n of notes) {
    const start = now + (n.t || 0);
    const dur = Math.max(0.02, n.dur || 0.08);
    if (n.type === 'noise') {
      const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      const g0 = volScale * (n.v ?? 0.6);
      gain.gain.setValueAtTime(g0, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(start);
      src.stop(start + dur);
      continue;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = n.type || 'square';
    osc.frequency.setValueAtTime(n.f || 440, start);
    if (n.fEnd) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, n.fEnd), start + dur);
    }
    const g0 = volScale * (n.v ?? 1);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(g0, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + dur + 0.01);
  }
  return true;
}

const PRESETS = {
  // Chạm hoàn thành hiệp: tiếng coin 2 nốt B5 -> E6
  coin: [
    { t: 0, dur: 0.075, f: 987.77, type: 'square', v: 0.9 },
    { t: 0.075, dur: 0.24, f: 1318.51, type: 'square', v: 0.95 },
  ],
  // Xong toàn bộ bài tập: 3 nốt arpeggio nhanh
  ex_done: [
    { t: 0, dur: 0.07, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.07, dur: 0.07, f: 659.25, type: 'square', v: 0.9 },
    { t: 0.14, dur: 0.2, f: 783.99, type: 'square', v: 0.95 },
    { t: 0.14, dur: 0.2, f: 392.0, type: 'triangle', v: 0.7 },
  ],
  // Xong buổi: fanfare 8-bit <= 1.7s (STAGE CLEAR)
  fanfare: [
    { t: 0, dur: 0.1, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.11, dur: 0.1, f: 659.25, type: 'square', v: 0.85 },
    { t: 0.22, dur: 0.1, f: 783.99, type: 'square', v: 0.9 },
    { t: 0.34, dur: 0.14, f: 1046.5, type: 'square', v: 0.95 },
    { t: 0.5, dur: 0.1, f: 783.99, type: 'square', v: 0.85 },
    { t: 0.62, dur: 0.12, f: 880.0, type: 'square', v: 0.9 },
    { t: 0.76, dur: 0.55, f: 1046.5, type: 'square', v: 1.0 },
    { t: 0.76, dur: 0.55, f: 523.25, type: 'triangle', v: 0.85 },
    { t: 0.76, dur: 0.55, f: 659.25, type: 'triangle', v: 0.65 },
  ],
  // Mở huy hiệu: ITEM GET
  item_get: [
    { t: 0, dur: 0.09, f: 440.0, type: 'square', v: 0.85 },
    { t: 0.09, dur: 0.09, f: 466.16, type: 'square', v: 0.85 },
    { t: 0.18, dur: 0.09, f: 493.88, type: 'square', v: 0.9 },
    { t: 0.28, dur: 0.38, f: 523.25, type: 'square', v: 1.0 },
    { t: 0.28, dur: 0.38, f: 261.63, type: 'triangle', v: 0.8 },
  ],
  // Lên cấp: LEVEL UP
  level_up: [
    { t: 0, dur: 0.08, f: 392.0, type: 'square', v: 0.85 },
    { t: 0.08, dur: 0.08, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.16, dur: 0.08, f: 659.25, type: 'square', v: 0.9 },
    { t: 0.24, dur: 0.08, f: 783.99, type: 'square', v: 0.9 },
    { t: 0.33, dur: 0.1, f: 659.25, type: 'square', v: 0.85 },
    { t: 0.44, dur: 0.45, f: 1046.5, type: 'square', v: 1.0 },
    { t: 0.44, dur: 0.45, f: 523.25, type: 'triangle', v: 0.85 },
  ],
  // Đếm 3-2-1 đồng hồ: blip
  blip: [
    { t: 0, dur: 0.08, f: 660, type: 'square', v: 0.75 },
  ],
  // Đếm về 0 / Go: blip cao + chirp
  blip_hi: [
    { t: 0, dur: 0.22, f: 1046.5, type: 'square', v: 0.95 },
  ],
  whistle: [
    { t: 0, dur: 0.16, f: 784, fEnd: 1318, type: 'square', v: 0.85 },
    { t: 0.17, dur: 0.14, f: 1318, type: 'square', v: 0.85 },
  ],
  // Hết giờ nghỉ
  rest_end: [
    { t: 0, dur: 0.09, f: 880, type: 'square', v: 0.85 },
    { t: 0.12, dur: 0.09, f: 880, type: 'square', v: 0.85 },
    { t: 0.24, dur: 0.22, f: 1174.66, type: 'square', v: 0.95 },
  ],
  // UI thao tác nhẹ
  ui_blip: [
    { t: 0, dur: 0.055, f: 587.33, fEnd: 880, type: 'square', v: 0.6 },
  ],
  // Quay WOD xúc xắc
  ui_dice: [
    { t: 0, dur: 0.045, f: 440, type: 'square', v: 0.65 },
    { t: 0.05, dur: 0.045, f: 587, type: 'square', v: 0.65 },
    { t: 0.1, dur: 0.045, f: 740, type: 'square', v: 0.7 },
    { t: 0.15, dur: 0.045, f: 523, type: 'square', v: 0.7 },
    { t: 0.2, dur: 0.12, f: 880, type: 'square', v: 0.8 },
  ],
  // Intro arcade
  intro: [
    { t: 0, dur: 0.08, f: 261.63, type: 'square', v: 0.7 },
    { t: 0.09, dur: 0.08, f: 329.63, type: 'square', v: 0.75 },
    { t: 0.18, dur: 0.08, f: 392.0, type: 'square', v: 0.8 },
    { t: 0.28, dur: 0.12, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.42, dur: 0.35, f: 783.99, type: 'square', v: 0.9 },
    { t: 0.42, dur: 0.35, f: 261.63, type: 'triangle', v: 0.8 },
  ],
};

/** Ánh xạ tên hiệu ứng sfx.js sang preset 8-bit. */
export function resolvePixelPreset(name) {
  if (!name) return null;
  if (PRESETS[name]) return name;
  if (name === 'ui-set-done' || name === 'coin') return 'coin';
  if (name === 'ui-ex-done') return 'ex_done';
  if (name === 'ui-session-done' || name === 'hoan-thanh' || name.startsWith('eq-')) return 'fanfare';
  if (name.startsWith('badge-')) return 'item_get';
  if (name.startsWith('tier-')) return 'level_up';
  if (name === 'timer-beep') return 'blip';
  if (name === 'timer-beep-hi') return 'blip_hi';
  if (name === 'timer-whistle') return 'whistle';
  if (name === 'timer-bell' || name === 'timer-rest-end') return 'rest_end';
  if (name === 'ui-dice') return 'ui_dice';
  if (name === 'ui-intro') return 'intro';
  if (name === 'ui-whoosh' || name === 'whoosh' || name === 'chime') return 'ui_blip';
  return 'ui_blip';
}

export function playPixelSfx(name, { volume = 0.8 } = {}) {
  const key = resolvePixelPreset(name);
  if (!key || !PRESETS[key]) return false;
  try {
    return playNotes(PRESETS[key], volume);
  } catch {
    return false;
  }
}

export const PIXEL_PRESET_NAMES = Object.keys(PRESETS);
