// DINO-037 / DINO-037b — Bộ tổng hợp âm thanh & nhạc nền Chiptune 8-bit WebAudio
// Toàn bộ âm SFX (<= 2.5s), 9 giai điệu nhóm huy hiệu × 6 cấp độ, 6 cấp bậc, 11 mốc quy đổi và 3 vòng nhạc chiptune (128-146 BPM).

let sharedCtx = null;
let sfxNodes = [];
let musicGain = null;
let musicTimer = null;
let musicStep = 0;
let musicNextTime = 0;
let musicTrackIdx = 0;
let musicRunning = false;
let musicDucked = false;
let musicDuckTimer = null;

const MUSIC_VOL_NORMAL = 0.22;
const MUSIC_VOL_DUCK = 0.06;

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

export function unlockPixelAudio() {
  const ctx = getCtx();
  if (!ctx) return false;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return true;
}

export function stopPixelSfx() {
  for (const item of sfxNodes) {
    try { item.stop(); } catch { /* */ }
    try { item.disconnect(); } catch { /* */ }
  }
  sfxNodes = [];
}

function scheduleNote(ctx, dest, n, start, volScale, trackArr = null) {
  const dur = Math.max(0.02, Math.min(2.4, n.dur || 0.08));
  if (n.type === 'noise') {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    const g0 = Math.max(0.002, volScale * (n.v ?? 0.5));
    gain.gain.setValueAtTime(g0, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
    src.connect(gain);
    gain.connect(dest);
    src.start(start);
    src.stop(start + dur + 0.01);
    if (trackArr) trackArr.push(src);
    return;
  }

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = n.type || 'square';
  osc.frequency.setValueAtTime(Math.max(40, n.f || 440), start);
  if (n.fEnd) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, n.fEnd), start + dur);
  }
  const g0 = Math.max(0.002, volScale * (n.v ?? 1));
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(g0, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(start);
  osc.stop(start + dur + 0.015);
  if (trackArr) trackArr.push(osc);
}

function playNotes(notes, masterVol = 0.8, { antiOverlap = true } = {}) {
  const ctx = getCtx();
  if (!ctx) return false;
  if (antiOverlap) stopPixelSfx();
  const now = ctx.currentTime + 0.01;
  const volScale = Math.max(0, Math.min(1, Number(masterVol) || 0.8)) * 0.24;
  if (volScale <= 0) return false;

  // Giới hạn toàn bộ SFX ngắn <= 2.45s
  for (const n of notes) {
    const t = Math.min(2.2, Math.max(0, n.t || 0));
    const dur = Math.min(2.45 - t, Math.max(0.02, n.dur || 0.08));
    scheduleNote(ctx, ctx.destination, { ...n, t, dur }, now + t, volScale, sfxNodes);
  }
  return true;
}

function transpose(notes, ratio = 1, stretch = 1) {
  return notes.map((n) => ({
    ...n,
    t: Math.min(2.2, (n.t || 0) * stretch),
    dur: Math.min(0.9, (n.dur || 0.08) * stretch),
    f: n.f ? Math.round(n.f * ratio * 100) / 100 : undefined,
    fEnd: n.fEnd ? Math.round(n.fEnd * ratio * 100) / 100 : undefined,
  }));
}

// 9 giai điệu riêng cho từng nhóm thành tựu
const GROUP_MELODIES = {
  running_km: [ // Sải chân lướt gió (D major)
    { t: 0, dur: 0.08, f: 587.33, type: 'square', v: 0.85 },
    { t: 0.09, dur: 0.08, f: 739.99, type: 'square', v: 0.85 },
    { t: 0.18, dur: 0.08, f: 880.0, type: 'square', v: 0.9 },
    { t: 0.27, dur: 0.26, f: 1174.66, type: 'square', v: 0.95 },
    { t: 0.27, dur: 0.26, f: 587.33, type: 'triangle', v: 0.7 },
  ],
  workouts: [ // Nhịp tạ rộn ràng (C major Power)
    { t: 0, dur: 0.07, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.08, dur: 0.07, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.16, dur: 0.08, f: 659.25, type: 'square', v: 0.9 },
    { t: 0.25, dur: 0.10, f: 783.99, type: 'square', v: 0.9 },
    { t: 0.36, dur: 0.32, f: 1046.5, type: 'square', v: 1.0 },
    { t: 0.36, dur: 0.32, f: 261.63, type: 'triangle', v: 0.8 },
  ],
  meal_streak: [ // Bếp cơm ấm áp (G major Chime)
    { t: 0, dur: 0.09, f: 392.0, type: 'triangle', v: 0.9 },
    { t: 0.09, dur: 0.09, f: 493.88, type: 'square', v: 0.75 },
    { t: 0.18, dur: 0.09, f: 587.33, type: 'square', v: 0.8 },
    { t: 0.27, dur: 0.28, f: 783.99, type: 'square', v: 0.9 },
  ],
  weight_loss: [ // Nhẹ bẫng bay cao (F major Slide)
    { t: 0, dur: 0.1, f: 349.23, fEnd: 523.25, type: 'square', v: 0.8 },
    { t: 0.11, dur: 0.09, f: 698.46, type: 'square', v: 0.85 },
    { t: 0.21, dur: 0.09, f: 880.0, type: 'square', v: 0.9 },
    { t: 0.31, dur: 0.3, f: 1046.5, type: 'square', v: 0.95 },
  ],
  muscle_gain: [ // Đô con uy lực (Low brassy bass + triad)
    { t: 0, dur: 0.11, f: 196.0, type: 'sawtooth', v: 0.8 },
    { t: 0.12, dur: 0.11, f: 261.63, type: 'sawtooth', v: 0.85 },
    { t: 0.24, dur: 0.1, f: 329.63, type: 'square', v: 0.9 },
    { t: 0.35, dur: 0.35, f: 523.25, type: 'square', v: 0.95 },
    { t: 0.35, dur: 0.35, f: 130.81, type: 'triangle', v: 0.85 },
  ],
  prs: [ // ITEM GET + Kỷ lục hào quang (A harmonic)
    { t: 0, dur: 0.08, f: 440.0, type: 'square', v: 0.85 },
    { t: 0.08, dur: 0.08, f: 554.37, type: 'square', v: 0.85 },
    { t: 0.16, dur: 0.08, f: 659.25, type: 'square', v: 0.9 },
    { t: 0.24, dur: 0.1, f: 880.0, type: 'square', v: 0.95 },
    { t: 0.35, dur: 0.4, f: 1108.73, type: 'square', v: 1.0 },
    { t: 0.35, dur: 0.4, f: 440.0, type: 'triangle', v: 0.85 },
  ],
  checkin_streak: [ // Nhịp đều tin cậy (E major)
    { t: 0, dur: 0.08, f: 659.25, type: 'square', v: 0.8 },
    { t: 0.09, dur: 0.08, f: 830.61, type: 'square', v: 0.85 },
    { t: 0.18, dur: 0.08, f: 987.77, type: 'square', v: 0.9 },
    { t: 0.27, dur: 0.26, f: 1318.51, type: 'square', v: 0.95 },
  ],
  freestyle: [ // Thần Ngẫu Hứng — tung xúc xắc vui nhộn (B major/Dorian)
    { t: 0, dur: 0.06, f: 493.88, type: 'square', v: 0.82 },
    { t: 0.07, dur: 0.06, f: 659.25, type: 'triangle', v: 0.88 },
    { t: 0.14, dur: 0.07, f: 739.99, type: 'square', v: 0.85 },
    { t: 0.22, dur: 0.08, f: 987.77, type: 'square', v: 0.9 },
    { t: 0.31, dur: 0.25, f: 1174.66, type: 'square', v: 0.95 },
  ],
  swap_master: [ // Vua Đổi Bài — biến hóa lật bài ma thuật (C# / G#)
    { t: 0, dur: 0.08, f: 369.99, type: 'square', v: 0.8 },
    { t: 0.09, dur: 0.08, f: 554.37, type: 'square', v: 0.85 },
    { t: 0.18, dur: 0.08, f: 493.88, type: 'sawtooth', v: 0.8 },
    { t: 0.27, dur: 0.10, f: 739.99, type: 'square', v: 0.92 },
    { t: 0.38, dur: 0.30, f: 1108.73, type: 'square', v: 0.98 },
  ],
};

const TIER_SCALE = [1.0, 1.06, 1.12, 1.19, 1.26, 1.33];

export function buildPixelBadgeNotes(group = 'workouts', tierLevel = 1) {
  const base = GROUP_MELODIES[group] || GROUP_MELODIES.workouts;
  const lv = Math.max(1, Math.min(6, Number(tierLevel) || 1));
  const scaled = transpose(base, TIER_SCALE[lv - 1], 1 + (lv - 1) * 0.08);
  if (lv >= 4) {
    const tail = scaled[scaled.length - 1];
    scaled.push({ t: (tail.t || 0.4) + 0.18, dur: 0.28, f: (tail.f || 880) * 1.25, type: 'square', v: 0.9 });
  }
  return scaled;
}

export function playPixelBadgeSound(group, tierLevel = 1, { volume = 0.85 } = {}) {
  try {
    return playNotes(buildPixelBadgeNotes(group, tierLevel), volume);
  } catch {
    return false;
  }
}

// Bộ preset cho mọi sự kiện sfx.js + thao tác giao diện
const PRESETS = {
  coin: [
    { t: 0, dur: 0.07, f: 987.77, type: 'square', v: 0.9 },
    { t: 0.07, dur: 0.22, f: 1318.51, type: 'square', v: 0.95 },
  ],
  ex_done: [
    { t: 0, dur: 0.07, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.07, dur: 0.07, f: 659.25, type: 'square', v: 0.9 },
    { t: 0.14, dur: 0.22, f: 783.99, type: 'square', v: 0.95 },
    { t: 0.14, dur: 0.22, f: 392.0, type: 'triangle', v: 0.7 },
  ],
  fanfare: [
    { t: 0, dur: 0.1, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.11, dur: 0.1, f: 659.25, type: 'square', v: 0.85 },
    { t: 0.22, dur: 0.1, f: 783.99, type: 'square', v: 0.9 },
    { t: 0.34, dur: 0.14, f: 1046.5, type: 'square', v: 0.95 },
    { t: 0.5, dur: 0.1, f: 783.99, type: 'square', v: 0.85 },
    { t: 0.62, dur: 0.12, f: 880.0, type: 'square', v: 0.9 },
    { t: 0.76, dur: 0.55, f: 1046.5, type: 'square', v: 1.0 },
    { t: 0.76, dur: 0.55, f: 523.25, type: 'triangle', v: 0.85 },
  ],
  pr_get: GROUP_MELODIES.prs,
  item_get: [
    { t: 0, dur: 0.09, f: 440.0, type: 'square', v: 0.85 },
    { t: 0.09, dur: 0.09, f: 466.16, type: 'square', v: 0.85 },
    { t: 0.18, dur: 0.09, f: 493.88, type: 'square', v: 0.9 },
    { t: 0.28, dur: 0.38, f: 523.25, type: 'square', v: 1.0 },
    { t: 0.28, dur: 0.38, f: 261.63, type: 'triangle', v: 0.8 },
  ],
  level_up: [
    { t: 0, dur: 0.08, f: 392.0, type: 'square', v: 0.85 },
    { t: 0.08, dur: 0.08, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.16, dur: 0.08, f: 659.25, type: 'square', v: 0.9 },
    { t: 0.24, dur: 0.08, f: 783.99, type: 'square', v: 0.9 },
    { t: 0.33, dur: 0.1, f: 659.25, type: 'square', v: 0.85 },
    { t: 0.44, dur: 0.45, f: 1046.5, type: 'square', v: 1.0 },
    { t: 0.44, dur: 0.45, f: 523.25, type: 'triangle', v: 0.85 },
  ],
  'tier-1': transpose([
    { t: 0, dur: 0.08, f: 440, type: 'square', v: 0.85 },
    { t: 0.09, dur: 0.2, f: 554.37, type: 'square', v: 0.9 },
    { t: 0.29, dur: 0.3, f: 659.25, type: 'square', v: 0.95 },
  ], 1.0, 1.0),
  'tier-2': transpose(GROUP_MELODIES.workouts, 1.06, 1.0),
  'tier-3': transpose(GROUP_MELODIES.running_km, 1.12, 1.08),
  'tier-4': transpose(GROUP_MELODIES.prs, 1.18, 1.15),
  'tier-5': [
    { t: 0, dur: 0.09, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.1, dur: 0.09, f: 659.25, type: 'square', v: 0.85 },
    { t: 0.2, dur: 0.09, f: 783.99, type: 'square', v: 0.9 },
    { t: 0.3, dur: 0.1, f: 1046.5, type: 'square', v: 0.95 },
    { t: 0.42, dur: 0.1, f: 1174.66, type: 'square', v: 0.95 },
    { t: 0.54, dur: 0.55, f: 1318.51, type: 'square', v: 1.0 },
    { t: 0.54, dur: 0.55, f: 659.25, type: 'triangle', v: 0.85 },
  ],
  'tier-6': [
    { t: 0, dur: 0.09, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.1, dur: 0.09, f: 783.99, type: 'square', v: 0.9 },
    { t: 0.2, dur: 0.09, f: 1046.5, type: 'square', v: 0.9 },
    { t: 0.31, dur: 0.11, f: 987.77, type: 'square', v: 0.9 },
    { t: 0.43, dur: 0.11, f: 1174.66, type: 'square', v: 0.95 },
    { t: 0.56, dur: 0.14, f: 1318.51, type: 'square', v: 0.95 },
    { t: 0.72, dur: 0.65, f: 1567.98, type: 'square', v: 1.0 },
    { t: 0.72, dur: 0.65, f: 523.25, type: 'triangle', v: 0.9 },
    { t: 0.72, dur: 0.65, f: 783.99, type: 'triangle', v: 0.7 },
  ],
  // Nhóm huy hiệu
  'badge-running-km': GROUP_MELODIES.running_km,
  'badge-workouts': GROUP_MELODIES.workouts,
  'badge-meal-streak': GROUP_MELODIES.meal_streak,
  'badge-weight-loss': GROUP_MELODIES.weight_loss,
  'badge-muscle-gain': GROUP_MELODIES.muscle_gain,
  'badge-prs': GROUP_MELODIES.prs,
  'badge-checkin-streak': GROUP_MELODIES.checkin_streak,
  'badge-freestyle': GROUP_MELODIES.freestyle,
  'badge-swap-master': GROUP_MELODIES.swap_master,
  'badge-steps-day': GROUP_MELODIES.freestyle,
  'badge-steps-total': GROUP_MELODIES.swap_master,
  // Mốc quy đổi tạ & cự ly (11 loại, <= 2.2s)
  'eq-rice-bag': transpose(GROUP_MELODIES.meal_streak, 1.0, 1.05),
  'eq-wave': [
    { t: 0, dur: 0.18, f: 180, fEnd: 460, type: 'sawtooth', v: 0.85 },
    { t: 0.2, dur: 0.28, f: 460, fEnd: 620, type: 'square', v: 0.9 },
  ],
  'eq-buffalo': [
    { t: 0, dur: 0.16, f: 146.83, type: 'sawtooth', v: 0.85 },
    { t: 0.18, dur: 0.34, f: 196.0, fEnd: 220, type: 'sawtooth', v: 0.9 },
  ],
  'eq-cart': [
    { t: 0, dur: 0.08, f: 220, type: 'square', v: 0.8 },
    { t: 0.09, dur: 0.08, f: 293.66, type: 'square', v: 0.85 },
    { t: 0.18, dur: 0.25, f: 440, type: 'square', v: 0.9 },
  ],
  'eq-pickup': [
    { t: 0, dur: 0.12, f: 220, fEnd: 330, type: 'sawtooth', v: 0.85 },
    { t: 0.14, dur: 0.12, f: 330, type: 'square', v: 0.85 },
    { t: 0.28, dur: 0.34, f: 523.25, type: 'square', v: 0.95 },
  ],
  'eq-bus': [
    { t: 0, dur: 0.16, f: 277.18, type: 'sawtooth', v: 0.85 },
    { t: 0.19, dur: 0.35, f: 349.23, type: 'sawtooth', v: 0.95 },
    { t: 0.19, dur: 0.35, f: 174.61, type: 'triangle', v: 0.8 },
  ],
  'eq-long-bien': [
    { t: 0, dur: 0.14, f: 392, type: 'square', v: 0.85 },
    { t: 0.17, dur: 0.14, f: 392, type: 'square', v: 0.85 },
    { t: 0.34, dur: 0.38, f: 587.33, type: 'square', v: 0.95 },
  ],
  'eq-bt-cl': [
    { t: 0, dur: 0.07, f: 1046.5, type: 'square', v: 0.85 },
    { t: 0.09, dur: 0.22, f: 1318.51, type: 'square', v: 0.9 },
  ],
  'eq-west-lake': [
    { t: 0, dur: 0.1, f: 523.25, type: 'triangle', v: 0.85 },
    { t: 0.11, dur: 0.1, f: 659.25, type: 'triangle', v: 0.85 },
    { t: 0.22, dur: 0.1, f: 783.99, type: 'square', v: 0.85 },
    { t: 0.33, dur: 0.32, f: 1046.5, type: 'square', v: 0.95 },
  ],
  'eq-sg-vt': [
    { t: 0, dur: 0.12, f: 440, fEnd: 659.25, type: 'triangle', v: 0.8 },
    { t: 0.14, dur: 0.12, f: 587.33, fEnd: 880, type: 'square', v: 0.85 },
    { t: 0.28, dur: 0.35, f: 987.77, type: 'square', v: 0.95 },
  ],
  'eq-vn': [
    { t: 0, dur: 0.1, f: 392, type: 'square', v: 0.9 },
    { t: 0.11, dur: 0.1, f: 523.25, type: 'square', v: 0.9 },
    { t: 0.22, dur: 0.1, f: 659.25, type: 'square', v: 0.95 },
    { t: 0.33, dur: 0.12, f: 783.99, type: 'square', v: 0.95 },
    { t: 0.47, dur: 0.52, f: 1046.5, type: 'square', v: 1.0 },
    { t: 0.47, dur: 0.52, f: 261.63, type: 'triangle', v: 0.9 },
  ],
  // Thao tác UI 8-bit mới
  meal_check: [
    { t: 0, dur: 0.06, f: 523.25, type: 'square', v: 0.75 },
    { t: 0.07, dur: 0.16, f: 783.99, type: 'square', v: 0.85 },
  ],
  checkin: [
    { t: 0, dur: 0.07, f: 493.88, type: 'square', v: 0.75 },
    { t: 0.08, dur: 0.07, f: 659.25, type: 'square', v: 0.8 },
    { t: 0.16, dur: 0.2, f: 987.77, type: 'square', v: 0.9 },
  ],
  chat_send: [
    { t: 0, dur: 0.045, f: 740, fEnd: 1174, type: 'square', v: 0.7 },
  ],
  wrapped_open: [
    { t: 0, dur: 0.07, f: 587.33, type: 'square', v: 0.75 },
    { t: 0.08, dur: 0.07, f: 739.99, type: 'square', v: 0.8 },
    { t: 0.16, dur: 0.07, f: 880, type: 'square', v: 0.85 },
    { t: 0.24, dur: 0.24, f: 1174.66, type: 'square', v: 0.95 },
  ],
  // Đồng hồ & điều khiển
  blip: [
    { t: 0, dur: 0.08, f: 660, type: 'square', v: 0.75 },
  ],
  blip_hi: [
    { t: 0, dur: 0.22, f: 1046.5, type: 'square', v: 0.95 },
  ],
  whistle: [
    { t: 0, dur: 0.16, f: 784, fEnd: 1318, type: 'square', v: 0.85 },
    { t: 0.17, dur: 0.14, f: 1318, type: 'square', v: 0.85 },
  ],
  rest_end: [
    { t: 0, dur: 0.09, f: 880, type: 'square', v: 0.85 },
    { t: 0.12, dur: 0.09, f: 880, type: 'square', v: 0.85 },
    { t: 0.24, dur: 0.22, f: 1174.66, type: 'square', v: 0.95 },
  ],
  bell_turn: [
    { t: 0, dur: 0.09, f: 987.77, type: 'triangle', v: 0.85 },
    { t: 0.1, dur: 0.24, f: 1318.51, type: 'square', v: 0.8 },
  ],
  ui_blip: [
    { t: 0, dur: 0.055, f: 587.33, fEnd: 880, type: 'square', v: 0.6 },
  ],
  ui_dice: [
    { t: 0, dur: 0.045, f: 440, type: 'square', v: 0.65 },
    { t: 0.05, dur: 0.045, f: 587, type: 'square', v: 0.65 },
    { t: 0.1, dur: 0.045, f: 740, type: 'square', v: 0.7 },
    { t: 0.15, dur: 0.045, f: 523, type: 'square', v: 0.7 },
    { t: 0.2, dur: 0.12, f: 880, type: 'square', v: 0.8 },
  ],
  intro: [
    { t: 0, dur: 0.08, f: 261.63, type: 'square', v: 0.7 },
    { t: 0.09, dur: 0.08, f: 329.63, type: 'square', v: 0.75 },
    { t: 0.18, dur: 0.08, f: 392.0, type: 'square', v: 0.8 },
    { t: 0.28, dur: 0.12, f: 523.25, type: 'square', v: 0.85 },
    { t: 0.42, dur: 0.35, f: 783.99, type: 'square', v: 0.9 },
    { t: 0.42, dur: 0.35, f: 261.63, type: 'triangle', v: 0.8 },
  ],
};

/** Ánh xạ tên hiệu ứng sfx.js sang preset 8-bit. Bảo đảm không sự kiện nào rơi về neon. */
export function resolvePixelPreset(name) {
  if (!name) return null;
  if (PRESETS[name]) return name;
  if (name === 'ui-set-done' || name === 'coin') return 'coin';
  if (name === 'ui-ex-done') return 'ex_done';
  if (name === 'ui-session-done' || name === 'hoan-thanh') return 'fanfare';
  if (name === 'ui-pr') return 'pr_get';
  if (name === 'ui-meal-check') return 'meal_check';
  if (name === 'ui-checkin') return 'checkin';
  if (name === 'ui-chat-send') return 'chat_send';
  if (name === 'ui-wrapped-open') return 'wrapped_open';
  if (name === 'timer-beep') return 'blip';
  if (name === 'timer-beep-hi') return 'blip_hi';
  if (name === 'timer-whistle') return 'whistle';
  if (name === 'timer-bell') return 'bell_turn';
  if (name === 'timer-rest-end') return 'rest_end';
  if (name === 'ui-dice') return 'ui_dice';
  if (name === 'ui-intro') return 'intro';
  if (name === 'ui-whoosh' || name === 'whoosh' || name === 'chime') return 'ui_blip';
  if (name.startsWith('badge-')) return 'item_get';
  if (name.startsWith('tier-')) return 'level_up';
  if (name.startsWith('eq-')) return 'fanfare';
  return 'ui_blip';
}

export function playPixelSfx(name, { volume = 0.85 } = {}) {
  const key = resolvePixelPreset(name);
  if (!key || !PRESETS[key]) return false;
  try {
    return playNotes(PRESETS[key], volume);
  } catch {
    return false;
  }
}

// =====================================================================
// NHẠC NỀN CHIPTUNE 8-BIT ĐỒNG HỒ CIRCUIT (3 bài 128 / 138 / 146 BPM)
// =====================================================================
export const CHIPTUNE_TRACKS = [
  {
    name: 'Arcade Hero Sprint',
    bpm: 128,
    lead: [523.25, 0, 659.25, 783.99, 1046.5, 0, 783.99, 659.25, 587.33, 0, 698.46, 880, 783.99, 659.25, 587.33, 0],
    bass: [130.81, 130.81, 196.0, 130.81, 146.83, 146.83, 220.0, 146.83, 174.61, 174.61, 261.63, 174.61, 196.0, 196.0, 293.66, 196.0],
  },
  {
    name: 'Power Boss Lift',
    bpm: 138,
    lead: [440, 440, 523.25, 659.25, 587.33, 523.25, 440, 0, 392, 493.88, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25],
    bass: [110, 220, 110, 220, 98, 196, 98, 196, 130.81, 261.63, 130.81, 261.63, 146.83, 293.66, 164.81, 329.63],
  },
  {
    name: 'Midnight Pixel Dash',
    bpm: 146,
    lead: [659.25, 783.99, 987.77, 1318.51, 987.77, 783.99, 659.25, 587.33, 523.25, 659.25, 783.99, 1046.5, 880, 783.99, 659.25, 493.88],
    bass: [164.81, 164.81, 196, 164.81, 146.83, 146.83, 196, 146.83, 130.81, 130.81, 196, 130.81, 110, 123.47, 146.83, 164.81],
  },
];

function ensureMusicGain(ctx) {
  if (!musicGain || musicGain.context !== ctx) {
    musicGain = ctx.createGain();
    musicGain.gain.value = musicDucked ? MUSIC_VOL_DUCK : MUSIC_VOL_NORMAL;
    musicGain.connect(ctx.destination);
  }
  return musicGain;
}

function scheduleChiptuneStep() {
  if (!musicRunning) return;
  const ctx = getCtx();
  if (!ctx) return;
  const g = ensureMusicGain(ctx);
  const tr = CHIPTUNE_TRACKS[musicTrackIdx % CHIPTUNE_TRACKS.length];
  const stepSec = 60 / tr.bpm / 2; // nốt móc đơn (8th note)

  while (musicNextTime < ctx.currentTime + 0.16) {
    const i = musicStep % tr.lead.length;
    const fLead = tr.lead[i];
    const fBass = tr.bass[i];
    if (fLead > 0) {
      scheduleNote(ctx, g, { f: fLead, dur: stepSec * 0.8, type: 'square', v: 0.72 }, musicNextTime, 0.25);
    }
    if (fBass > 0) {
      scheduleNote(ctx, g, { f: fBass, dur: stepSec * 0.85, type: 'triangle', v: 0.85 }, musicNextTime, 0.28);
    }
    if (i % 4 === 0) {
      scheduleNote(ctx, g, { type: 'noise', dur: 0.045, v: 0.22 }, musicNextTime, 0.2);
    } else if (i % 4 === 2) {
      scheduleNote(ctx, g, { type: 'noise', dur: 0.03, v: 0.14 }, musicNextTime, 0.16);
    }
    musicNextTime += stepSec;
    musicStep++;
  }
}

export function startChiptuneLoop(trackIdx = 0) {
  const ctx = getCtx();
  if (!ctx) return false;
  musicTrackIdx = Math.abs(Number(trackIdx) || 0) % CHIPTUNE_TRACKS.length;
  if (musicRunning) return true;
  ensureMusicGain(ctx);
  musicRunning = true;
  musicStep = 0;
  musicNextTime = ctx.currentTime + 0.03;
  scheduleChiptuneStep();
  clearInterval(musicTimer);
  musicTimer = setInterval(scheduleChiptuneStep, 45);
  return true;
}

export function stopChiptuneLoop() {
  musicRunning = false;
  clearInterval(musicTimer);
  musicTimer = null;
  clearTimeout(musicDuckTimer);
  musicDuckTimer = null;
  musicDucked = false;
}

export function duckChiptune(durationMs = 850) {
  if (!musicRunning || !musicGain || !sharedCtx) return;
  musicDucked = true;
  try { musicGain.gain.setTargetAtTime(MUSIC_VOL_DUCK, sharedCtx.currentTime, 0.02); } catch { /* */ }
  clearTimeout(musicDuckTimer);
  musicDuckTimer = setTimeout(() => {
    musicDucked = false;
    if (musicGain && sharedCtx) {
      try { musicGain.gain.setTargetAtTime(MUSIC_VOL_NORMAL, sharedCtx.currentTime, 0.05); } catch { /* */ }
    }
  }, durationMs);
}

export function isChiptunePlaying() {
  return musicRunning;
}

export const PIXEL_PRESET_NAMES = Object.keys(PRESETS);
