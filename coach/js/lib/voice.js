// DINO-026 — Giọng đọc tiếng Việt khi bấm giờ toàn màn hình (fallback sang sfx nếu không có giọng vi-VN)
import { soundOn, playSfx } from './sfx.js';

export const VOICE_KEY = 'dcoach_voice';

export function voiceOn(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try {
    const v = store?.getItem(VOICE_KEY);
    return v !== 'off' && v !== '0';
  } catch {
    return true;
  }
}

export function setVoice(on, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { store?.setItem(VOICE_KEY, on ? 'on' : 'off'); } catch { /* */ }
}

export function canSpeak({ soundEnabled = soundOn(), voiceEnabled = voiceOn() } = {}) {
  return Boolean(soundEnabled && voiceEnabled);
}

/** Chọn giọng đọc tiếng Việt ưu tiên vi-VN (nếu máy có). */
export function pickViVoice(voices = []) {
  const list = Array.isArray(voices) ? voices : [];
  return list.find((v) => /^vi([-_]|$)/i.test(String(v?.lang || ''))) || null;
}

/** Khởi tạo speechSynthesis bên trong user gesture (bắt buộc cho iOS Safari). */
export function warmupSpeech({ synth = globalThis.speechSynthesis, UtteranceCtor = globalThis.SpeechSynthesisUtterance } = {}) {
  if (!synth || !UtteranceCtor || typeof synth.speak !== 'function') return false;
  try {
    const u = new UtteranceCtor('');
    u.volume = 0;
    u.lang = 'vi-VN';
    synth.speak(u);
    return true;
  } catch {
    return false;
  }
}

/** Đọc câu lệnh tiếng Việt; không có giọng vi-VN thì phát tiếng bíp sfx thay thế. */
export function speak(text, {
  synth = globalThis.speechSynthesis,
  UtteranceCtor = globalThis.SpeechSynthesisUtterance,
  sfxFallback = () => playSfx('ting', { volume: 0.7 }),
  soundEnabled = soundOn(),
  voiceEnabled = voiceOn(),
} = {}) {
  if (!canSpeak({ soundEnabled, voiceEnabled })) {
    return { spoken: false, mode: 'muted' };
  }
  const clean = String(text || '').trim();
  if (!clean) return { spoken: false, mode: 'empty' };

  if (synth && UtteranceCtor && typeof synth.getVoices === 'function' && typeof synth.speak === 'function') {
    const viVoice = pickViVoice(synth.getVoices());
    if (viVoice) {
      try {
        synth.cancel?.();
        const u = new UtteranceCtor(clean);
        u.lang = 'vi-VN';
        u.voice = viVoice;
        u.rate = 1.02;
        synth.speak(u);
        return { spoken: true, mode: 'speech', voice: viVoice.name || viVoice.lang };
      } catch { /* fallback to beep */ }
    }
  }

  sfxFallback?.();
  return { spoken: true, mode: 'sfx' };
}
