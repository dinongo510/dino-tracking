// DINO-026 / DINO-030b / DINO-030b fix — Âm thanh & câu nhắc giọng thu sẵn cho đồng hồ circuit toàn màn hình.
// Bỏ tíc tắc từng giây; 1 Audio nhạc sống suốt phiên đồng hồ (không qua stopAllSfx, không load() khi bấm nút khác).
import { soundOn, playSfx, SFX_BASE, SFX_FILES } from './sfx.js';
import { getSkin } from './skin.js';
import { unlockPixelAudio, startChiptuneLoop, stopChiptuneLoop, duckChiptune, CHIPTUNE_TRACKS } from './pixelAudio.js';

export const VOICE_BASE = '/coach/sfx/voice/';
export const VOICE_FILES = [
  'bat-dau', 'tiep-tuc', 'nghi', 'hiep-tiep-theo', 'doi-tram', 'con-muoi-giay',
  'nua-chang-roi', 'vong-cuoi', 'co-len', 'hoan-thanh', 'tuyet-voi',
  ...Array.from({ length: 20 }, (_, i) => `vong-${i + 1}`),
];

export const MUSIC_TRACKS = [
  '/coach/sfx/music/track-1.mp3',
  '/coach/sfx/music/track-2.mp3',
  '/coach/sfx/music/track-3.mp3',
  '/coach/sfx/music/track-4.mp3',
];

export const VOICE_KEY = 'dcoach_fs_voice';
export const FS_COUNT_KEY = 'dcoach_fs_count';
export const FS_MUSIC_KEY = 'dcoach_fs_music';
export const FS_TRACK_KEY = 'dcoach_fs_track';

const MUSIC_NORMAL_VOL = 0.65;
const MUSIC_DUCK_VOL = 0.2;

function readToggle(key, store = (typeof localStorage !== 'undefined' ? localStorage : null), fallbackKey = null) {
  try {
    const v = store?.getItem(key) ?? (fallbackKey ? store?.getItem(fallbackKey) : null);
    return v !== 'off' && v !== '0';
  } catch {
    return true;
  }
}

function writeToggle(key, on, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { store?.setItem(key, on ? 'on' : 'off'); } catch { /* */ }
}

export const voiceOn = (store) => readToggle(VOICE_KEY, store, 'dcoach_voice');
export const setVoice = (on, store) => writeToggle(VOICE_KEY, on, store);
export const fsCountOn = (store) => readToggle(FS_COUNT_KEY, store, 'dcoach_fs_tick');
export const setFsCount = (on, store) => writeToggle(FS_COUNT_KEY, on, store);
export const fsMusicOn = (store) => readToggle(FS_MUSIC_KEY, store);
export const setFsMusic = (on, store) => writeToggle(FS_MUSIC_KEY, on, store);

export function canSpeak({ soundEnabled = soundOn(), voiceEnabled = voiceOn() } = {}) {
  return Boolean(soundEnabled && voiceEnabled);
}

const PHRASE_MAP = new Map([
  ['bắt đầu', 'bat-dau'],
  ['tiếp tục', 'tiep-tuc'],
  ['nghỉ', 'nghi'],
  ['hiệp tiếp theo', 'hiep-tiep-theo'],
  ['đổi trạm', 'doi-tram'],
  ['còn mười giây', 'con-muoi-giay'],
  ['nửa chặng rồi', 'nua-chang-roi'],
  ['vòng cuối', 'vong-cuoi'],
  ['cố lên', 'co-len'],
  ['hoàn thành', 'hoan-thanh'],
  ['tuyệt vời', 'tuyet-voi'],
]);

/** Chuẩn hóa khóa hoặc câu lệnh tiếng Việt sang tên file clip trong VOICE_FILES. */
export function resolveVoiceClip(keyOrText) {
  const raw = String(keyOrText || '').trim();
  if (!raw) return null;
  if (VOICE_FILES.includes(raw)) return raw;
  const low = raw.toLowerCase();
  if (low.startsWith('đổi trạm')) return 'doi-tram';
  if (PHRASE_MAP.has(low)) return PHRASE_MAP.get(low);
  const m = low.match(/^vòng\s+(\d+)/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 20) return `vong-${n}`;
    return 'hiep-tiep-theo';
  }
  return null;
}

// ---------- iOS Safari Audio Engine (1 nhạc duy nhất + 1 giọng + pool nhỏ bíp/còi/chuông) ----------
const pools = new Map();
const poolCursor = new Map();
const pendingCueTimers = new Set();
let musicEl = null;
let voiceEl = null;
let duckTimer = null;
let activeTrackIdx = -1;
let audioUnlocked = false;

function mkAudio(src, { loop = false } = {}) {
  if (typeof Audio === 'undefined') return null;
  const a = new Audio(src);
  a.preload = 'auto';
  a.loop = loop;
  return a;
}

function getPool(name, size = 1) {
  let list = pools.get(name);
  if (!list && SFX_FILES.includes(name)) {
    list = Array.from({ length: size }, () => mkAudio(`${SFX_BASE}${name}.mp3`)).filter(Boolean);
    if (list.length) pools.set(name, list);
  }
  return list || [];
}

function ensureMusicEl() {
  if (!musicEl && typeof Audio !== 'undefined') {
    if (activeTrackIdx < 0) activeTrackIdx = 0;
    musicEl = mkAudio(MUSIC_TRACKS[activeTrackIdx % MUSIC_TRACKS.length], { loop: true });
    if (musicEl) musicEl.volume = MUSIC_NORMAL_VOL;
  }
  return musicEl;
}

function ensureVoiceEl() {
  if (!voiceEl && typeof Audio !== 'undefined') {
    voiceEl = mkAudio(`${VOICE_BASE}bat-dau.mp3`);
  }
  return voiceEl;
}

function primeNode(node) {
  if (!node || node._dinoPrimed || !node.paused || node._dinoPlayingReal) return;
  node._dinoPrimed = true;
  try {
    const prevMuted = node.muted;
    node.muted = true;
    const p = node.play();
    if (p && p.then) {
      p.then(() => {
        if (!node._dinoPlayingReal) {
          try { node.pause(); node.currentTime = 0; } catch { /* */ }
        }
        node.muted = prevMuted;
      }).catch(() => { node.muted = prevMuted; });
    } else {
      if (!node._dinoPlayingReal) {
        try { node.pause(); node.currentTime = 0; } catch { /* */ }
      }
      node.muted = prevMuted;
    }
  } catch { /* */ }
}

/**
 * Mở khóa các kênh âm thanh ngay trong user gesture trên iOS Safari.
 * AN TOÀN VỚI NHẠC: KHÔNG gọi load() hoặc động tới thẻ nhạc đang phát.
 */
export function unlockFsAudio({ includeMusic = false } = {}) {
  if (getSkin() === 'pixel') {
    unlockPixelAudio();
  }
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
  getPool('timer-beep', 2);
  getPool('timer-beep-hi', 1);
  getPool('timer-whistle', 1);
  getPool('timer-bell', 1);
  const v = ensureVoiceEl();
  if (includeMusic) {
    const m = ensureMusicEl();
    if (m && m.paused && !m._dinoPrimed) primeNode(m);
  }
  if (audioUnlocked) return;
  audioUnlocked = true;
  for (const list of pools.values()) {
    for (const node of list) primeNode(node);
  }
  if (v && v.src) primeNode(v);
}

/** Chọn bài nhạc kế tiếp khi mở mới một phiên đồng hồ toàn màn hình (khi chưa chạy & nhạc đang dừng). */
export function selectNextMusicTrack(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  let prev = -1;
  try {
    const raw = store?.getItem(FS_TRACK_KEY);
    if (raw != null && !Number.isNaN(Number(raw))) prev = Number(raw);
  } catch { /* */ }
  const total = getSkin() === 'pixel' ? CHIPTUNE_TRACKS.length : MUSIC_TRACKS.length;
  activeTrackIdx = (prev + 1) % total;
  try { store?.setItem(FS_TRACK_KEY, String(activeTrackIdx)); } catch { /* */ }
  const src = MUSIC_TRACKS[activeTrackIdx % MUSIC_TRACKS.length];
  const m = ensureMusicEl();
  if (m && m.paused && !m.src?.endsWith(src)) {
    m.src = src;
    m._dinoPlayingReal = false;
  }
  return src;
}

/** Hủy hẹn giờ hạ âm lượng và trả nhạc về mức bình thường ngay lập tức. */
export function clearDuck() {
  clearTimeout(duckTimer);
  duckTimer = null;
  if (musicEl) {
    try { musicEl.volume = MUSIC_NORMAL_VOL; } catch { /* */ }
  }
}

/** Hạ nhạc nền xuống ~30% khi có bíp hoặc giọng nhắc rồi tự trả lại mức cũ. */
export function duckMusic(durationMs = 850) {
  if (getSkin() === 'pixel') {
    duckChiptune(durationMs);
    return;
  }
  if (!musicEl || musicEl.paused) return;
  try { musicEl.volume = MUSIC_DUCK_VOL; } catch { /* */ }
  clearTimeout(duckTimer);
  duckTimer = setTimeout(() => {
    clearDuck();
  }, durationMs);
}

/** Hủy các âm cue/giọng hẹn giờ đang chờ (khi bấm Tạm dừng / Đóng lúc đếm ngược pre-roll) và trả lại mức nhạc. */
export function cancelPendingCues() {
  for (const id of pendingCueTimers) clearTimeout(id);
  pendingCueTimers.clear();
  clearDuck();
}

/** Bật/tắt nhạc nền CHỈ khi trạng thái phát thay đổi (tránh play/pause thừa làm ngắt nhạc trên iOS). */
export function syncFsMusic({ running = false, visible = true, store } = {}) {
  const shouldPlay = Boolean(running && visible && soundOn() && fsMusicOn(store));
  if (getSkin() === 'pixel') {
    if (musicEl && !musicEl.paused) { try { musicEl.pause(); } catch { /* */ } }
    if (shouldPlay) startChiptuneLoop(activeTrackIdx < 0 ? 0 : activeTrackIdx);
    else stopChiptuneLoop();
    return shouldPlay;
  }
  const m = ensureMusicEl();
  if (!m) return false;
  if (!shouldPlay) {
    if (!m.paused) {
      try { m.pause(); } catch { /* */ }
    }
    clearDuck();
    return false;
  }
  const want = MUSIC_TRACKS[(activeTrackIdx < 0 ? 0 : activeTrackIdx) % MUSIC_TRACKS.length];
  if (!m.src || !m.src.endsWith(want)) {
    m.src = want;
  }
  try {
    m._dinoPrimed = true;
    m._dinoPlayingReal = true;
    m.muted = false;
    if (!duckTimer) m.volume = MUSIC_NORMAL_VOL;
    if (m.paused) {
      const p = m.play();
      if (p && p.catch) p.catch(() => {});
    }
  } catch { /* */ }
  return true;
}

export function stopFsMusic() {
  cancelPendingCues();
  stopChiptuneLoop();
  if (!musicEl) return;
  try {
    if (!musicEl.paused) musicEl.pause();
    musicEl.currentTime = 0;
  } catch { /* */ }
}

export function playFsEffect(name, { volume = 0.85, duck = false } = {}) {
  if (!soundOn()) return false;
  if (getSkin() === 'pixel') {
    playSfx(name, { volume });
    if (duck) duckMusic(700);
    return true;
  }
  if (typeof Audio === 'undefined' || !SFX_FILES.includes(name)) return false;
  const list = getPool(name, name === 'timer-beep' ? 2 : 1);
  if (!list.length) return false;
  const idx = (poolCursor.get(name) || 0) % list.length;
  poolCursor.set(name, idx + 1);
  const node = list[idx];
  try {
    node._dinoPrimed = true;
    node._dinoPlayingReal = true;
    node.muted = false;
    node.volume = Math.max(0, Math.min(1, volume));
    try { node.currentTime = 0; } catch { /* */ }
    const p = node.play();
    if (p && p.catch) p.catch(() => {});
    if (duck) duckMusic(700);
    return true;
  } catch {
    return false;
  }
}

/** Phát câu nhắc giọng thu sẵn (/coach/sfx/voice/<clip>.mp3). */
export function speak(keyOrText, {
  playClip = null,
  soundEnabled = soundOn(),
  voiceEnabled = voiceOn(),
} = {}) {
  if (!canSpeak({ soundEnabled, voiceEnabled })) {
    return { spoken: false, mode: 'muted' };
  }
  const clip = resolveVoiceClip(keyOrText);
  if (!clip) return { spoken: false, mode: 'empty' };

  if (typeof playClip === 'function') {
    playClip(clip);
    return { spoken: true, mode: 'clip', clip };
  }

  if (getSkin() === 'pixel') {
    playSfx('ui_blip', { volume: 0.75 });
  }

  const v = ensureVoiceEl();
  if (!v) return { spoken: false, mode: 'no_audio' };
  const url = `${VOICE_BASE}${clip}.mp3`;
  try {
    v._dinoPrimed = true;
    v._dinoPlayingReal = true;
    v.muted = false;
    v.volume = 0.95;
    if (!v.src || !v.src.endsWith(url)) v.src = url;
    try { v.currentTime = 0; } catch { /* */ }
    duckMusic(1100);
    const p = v.play();
    if (p && p.catch) p.catch(() => {});
    return { spoken: true, mode: 'clip', clip };
  } catch {
    return { spoken: false, mode: 'error' };
  }
}

function scheduleCue(delayMs, fn) {
  if (delayMs <= 0) {
    fn();
    return;
  }
  const id = setTimeout(() => {
    pendingCueTimers.delete(id);
    fn();
  }, delayMs);
  pendingCueTimers.add(id);
}

/** Chạy toàn bộ cues do cuesAt(...) sinh ra, tôn trọng dcoach_sound / dcoach_fs_count / dcoach_fs_voice. */
export function playFsCues(cues, { store } = {}) {
  if (!Array.isArray(cues) || !cues.length || !soundOn()) return;
  const countEnabled = fsCountOn(store);
  const voiceEnabled = voiceOn(store);
  let delayGoMs = 0;
  let delayVoiceMs = 0;

  for (const cue of cues) {
    if (cue.type === 'beep3' || cue.type === 'beep2' || cue.type === 'beep1') {
      if (countEnabled) playFsEffect('timer-beep', { volume: 0.85, duck: true });
      continue;
    }
    if (cue.type === 'beep0') {
      if (countEnabled) {
        playFsEffect('timer-beep-hi', { volume: 0.9, duck: true });
        delayGoMs = 160;
        delayVoiceMs = 260;
      }
      continue;
    }
    if (cue.type === 'go') {
      scheduleCue(delayGoMs, () => {
        if (soundOn()) playFsEffect('timer-whistle', { volume: 0.85, duck: true });
      });
      delayVoiceMs = Math.max(delayVoiceMs, delayGoMs + 280);
      continue;
    }
    if (cue.type === 'rest') {
      scheduleCue(delayGoMs, () => {
        if (soundOn()) playFsEffect('timer-bell', { volume: 0.82, duck: true });
      });
      delayVoiceMs = Math.max(delayVoiceMs, delayGoMs + 280);
      continue;
    }
    if (cue.type === 'voice' && cue.voice && voiceEnabled) {
      const k = cue.voice;
      scheduleCue(delayVoiceMs, () => {
        speak(k, { soundEnabled: soundOn(), voiceEnabled: voiceOn(store) });
      });
    }
  }
}

export function warmupSpeech() {
  unlockFsAudio({ includeMusic: true });
  return true;
}
