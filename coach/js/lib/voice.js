// DINO-026 / DINO-030b — Âm thanh & câu nhắc giọng thu sẵn cho đồng hồ circuit toàn màn hình.
// Bỏ speechSynthesis: dùng clip thu sẵn trong /coach/sfx/voice/*.mp3 + nhạc nền /coach/sfx/music/*.mp3 + bíp/tick pool an toàn iOS Safari.
import { soundOn, SFX_BASE, SFX_FILES } from './sfx.js';

export const VOICE_BASE = '/coach/sfx/voice/';
export const VOICE_FILES = [
  'bat-dau', 'nghi', 'hiep-tiep-theo', 'doi-tram', 'con-muoi-giay',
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
export const FS_TICK_KEY = 'dcoach_fs_tick';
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
export const fsTickOn = (store) => readToggle(FS_TICK_KEY, store);
export const setFsTick = (on, store) => writeToggle(FS_TICK_KEY, on, store);
export const fsMusicOn = (store) => readToggle(FS_MUSIC_KEY, store);
export const setFsMusic = (on, store) => writeToggle(FS_MUSIC_KEY, on, store);

export function canSpeak({ soundEnabled = soundOn(), voiceEnabled = voiceOn() } = {}) {
  return Boolean(soundEnabled && voiceEnabled);
}

const PHRASE_MAP = new Map([
  ['bắt đầu', 'bat-dau'],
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

// ---------- iOS Safari Audio Engine (1 nhạc + 1 giọng + pool nhỏ bíp/tick) ----------
const pools = new Map();
const poolCursor = new Map();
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
  if (!node || node._dinoPrimed) return;
  node._dinoPrimed = true;
  if (node._dinoPlayingReal) return;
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

/** Mở khóa toàn bộ Audio pool + thẻ nhạc ngay trong user gesture (bấm Bắt đầu / mở đồng hồ). */
export function unlockFsAudio({ includeMusic = false } = {}) {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
  getPool('timer-tick', 2);
  getPool('timer-beep', 2);
  getPool('timer-beep-hi', 1);
  getPool('timer-whistle', 1);
  getPool('timer-bell', 1);
  const v = ensureVoiceEl();
  if (includeMusic) {
    const m = ensureMusicEl();
    if (m) m.load?.();
  }
  if (audioUnlocked) return;
  audioUnlocked = true;
  for (const list of pools.values()) {
    for (const node of list) primeNode(node);
  }
  if (v && v.src) primeNode(v);
}

/** Chọn bài nhạc kế tiếp khi mở đồng hồ toàn màn hình (xoay vòng 4 bài). */
export function selectNextMusicTrack(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  let prev = -1;
  try {
    const raw = store?.getItem(FS_TRACK_KEY);
    if (raw != null && !Number.isNaN(Number(raw))) prev = Number(raw);
  } catch { /* */ }
  activeTrackIdx = (prev + 1) % MUSIC_TRACKS.length;
  try { store?.setItem(FS_TRACK_KEY, String(activeTrackIdx)); } catch { /* */ }
  const src = MUSIC_TRACKS[activeTrackIdx];
  const m = ensureMusicEl();
  if (m && !m.src?.endsWith(src)) {
    const wasPlaying = !m.paused;
    try { m.pause(); } catch { /* */ }
    m.src = src;
    m.load?.();
    if (wasPlaying) m.play?.().catch(() => {});
  }
  return src;
}

/** Hạ nhạc nền xuống ~30% khi có bíp hoặc giọng nhắc rồi trả lại. */
export function duckMusic(durationMs = 850) {
  if (!musicEl || musicEl.paused) return;
  try { musicEl.volume = MUSIC_DUCK_VOL; } catch { /* */ }
  clearTimeout(duckTimer);
  duckTimer = setTimeout(() => {
    duckTimer = null;
    try { if (musicEl) musicEl.volume = MUSIC_NORMAL_VOL; } catch { /* */ }
  }, durationMs);
}

/** Bật/tắt nhạc nền đồng bộ theo trạng thái chạy, công tắc Nhạc, công tắc chung & hiển thị trang. */
export function syncFsMusic({ running = false, visible = true, store } = {}) {
  const shouldPlay = Boolean(running && visible && soundOn() && fsMusicOn(store));
  const m = ensureMusicEl();
  if (!m) return false;
  if (!shouldPlay) {
    try { m.pause(); } catch { /* */ }
    clearTimeout(duckTimer);
    duckTimer = null;
    try { m.volume = MUSIC_NORMAL_VOL; } catch { /* */ }
    return false;
  }
  const want = MUSIC_TRACKS[(activeTrackIdx < 0 ? 0 : activeTrackIdx) % MUSIC_TRACKS.length];
  if (!m.src || !m.src.endsWith(want)) {
    m.src = want;
  }
  try {
    m._dinoPrimed = true;
    m._dinoPlayingReal = true;
    m.volume = duckTimer ? m.volume : MUSIC_NORMAL_VOL;
    m.muted = false;
    if (m.paused) {
      const p = m.play();
      if (p && p.catch) p.catch(() => {});
    }
  } catch { /* */ }
  return true;
}

export function stopFsMusic() {
  if (!musicEl) return;
  try { musicEl.pause(); musicEl.currentTime = 0; } catch { /* */ }
  clearTimeout(duckTimer);
}

export function playFsEffect(name, { volume = 0.85, duck = false } = {}) {
  if (typeof Audio === 'undefined' || !soundOn() || !SFX_FILES.includes(name)) return false;
  const list = getPool(name, name === 'timer-tick' || name === 'timer-beep' ? 2 : 1);
  if (!list.length) return false;
  const idx = (poolCursor.get(name) || 0) % list.length;
  poolCursor.set(name, idx + 1);
  const node = list[idx];
  try {
    node._dinoPrimed = true;
    node._dinoPlayingReal = true;
    node.muted = false;
    node.volume = Math.max(0, Math.min(1, volume));
    node.currentTime = 0;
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

  const v = ensureVoiceEl();
  if (!v) return { spoken: false, mode: 'no_audio' };
  const url = `${VOICE_BASE}${clip}.mp3`;
  try {
    v._dinoPrimed = true;
    v._dinoPlayingReal = true;
    v.muted = false;
    v.volume = 0.95;
    v.src = url;
    v.currentTime = 0;
    duckMusic(1100);
    const p = v.play();
    if (p && p.catch) p.catch(() => {});
    return { spoken: true, mode: 'clip', clip };
  } catch {
    return { spoken: false, mode: 'error' };
  }
}

/** Chạy toàn bộ cues do cuesAt(...) sinh ra, tôn trọng dcoach_sound / dcoach_fs_tick / dcoach_fs_voice. */
export function playFsCues(cues, { store } = {}) {
  if (!Array.isArray(cues) || !cues.length || !soundOn()) return;
  const tickEnabled = fsTickOn(store);
  const voiceEnabled = voiceOn(store);
  let delayVoiceMs = 0;

  for (const cue of cues) {
    if (cue.type === 'tick') {
      if (tickEnabled) playFsEffect('timer-tick', { volume: 0.35, duck: false });
      continue;
    }
    if (cue.type === 'beep3' || cue.type === 'beep2' || cue.type === 'beep1') {
      playFsEffect('timer-beep', { volume: 0.85, duck: true });
      continue;
    }
    if (cue.type === 'beep0') {
      playFsEffect('timer-beep-hi', { volume: 0.92, duck: true });
      delayVoiceMs = 260;
      continue;
    }
    if (cue.type === 'go') {
      if (delayVoiceMs > 0) setTimeout(() => playFsEffect('timer-whistle', { volume: 0.85, duck: true }), 180);
      else playFsEffect('timer-whistle', { volume: 0.85, duck: true });
      delayVoiceMs = Math.max(delayVoiceMs, 380);
      continue;
    }
    if (cue.type === 'rest') {
      if (delayVoiceMs > 0) setTimeout(() => playFsEffect('timer-bell', { volume: 0.82, duck: true }), 180);
      else playFsEffect('timer-bell', { volume: 0.82, duck: true });
      delayVoiceMs = Math.max(delayVoiceMs, 380);
      continue;
    }
    if (cue.type === 'voice' && cue.voice && voiceEnabled) {
      const k = cue.voice;
      if (delayVoiceMs > 0) setTimeout(() => speak(k, { soundEnabled: soundOn(), voiceEnabled: voiceOn(store) }), delayVoiceMs);
      else speak(k, { soundEnabled: soundOn(), voiceEnabled: voiceOn(store) });
    }
  }
}

/** Giữ tương thích chữ ký cũ nếu có nơi gọi khi chạm mở đồng hồ. */
export function warmupSpeech() {
  unlockFsAudio({ includeMusic: true });
  return true;
}
