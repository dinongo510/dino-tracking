// DINO-022c / DINO-030b — Âm thanh sự kiện (tiền tố riêng theo nhóm: eq-*, tier-*, badge-*, ui-*, timer-*).
// MỖI FILE CHỈ DÙNG CHO 1 SỰ KIỆN giữa EQ_SOUND, TIER_SOUND, GROUP_SOUND. Tôn trọng nút tắt âm (dcoach_sound).

import { isChrome } from './skin.js';

export const SFX_BASE = '/coach/sfx/';
/** DINO-080: giao diện Chrome dùng bộ tiếng kính cho thao tác, cấp bậc và huy hiệu (tự tổng hợp). Mốc quy đổi và đồng hồ giữ tiếng riêng. */
export const GLASS_SFX = new Set(['ui-tap', 'ui-set-done', 'ui-ex-done', 'ui-rest-end', 'ui-session-done', 'ui-pr', 'ui-whoosh', 'tier-1', 'tier-2', 'tier-3', 'tier-4', 'tier-5', 'tier-6',
  'badge-running-km', 'badge-freestyle', 'badge-swap-master', 'badge-workouts', 'badge-prs', 'badge-muscle-gain', 'badge-weight-loss', 'badge-meal-streak', 'badge-checkin-streak']);
export const sfxUrl = (name, glass = isChrome()) => `${SFX_BASE}${glass && GLASS_SFX.has(name) ? 'glass/' : ''}${name}.mp3`;

export const SFX_FILES = [
  // eq-* (11 mốc quy đổi tạ & cự ly)
  'eq-rice-bag', 'eq-wave', 'eq-buffalo', 'eq-cart', 'eq-pickup', 'eq-bus',
  'eq-long-bien', 'eq-bt-cl', 'eq-west-lake', 'eq-sg-vt', 'eq-vn',
  // tier-* (6 cấp bậc tăng dần độ hoành tráng)
  'tier-1', 'tier-2', 'tier-3', 'tier-4', 'tier-5', 'tier-6',
  // badge-* (9 nhóm huy hiệu)
  'badge-running-km', 'badge-freestyle', 'badge-swap-master', 'badge-workouts',
  'badge-prs', 'badge-muscle-gain', 'badge-weight-loss', 'badge-meal-streak', 'badge-checkin-streak',
  // ui-* (thao tác giao diện)
  'ui-intro', 'ui-whoosh', 'ui-dice',
  // DINO-050: âm Neon đồng bộ màn chào (bass trap/cinematic, tự tổng hợp)
  'ui-set-done', 'ui-ex-done', 'ui-rest-end', 'ui-session-done', 'ui-pr', 'ui-tap',
  // timer-* (đồng hồ circuit toàn màn hình)
  'timer-beep', 'timer-beep-hi', 'timer-whistle', 'timer-bell',
];

/** Mốc quy đổi tạ / km → tiếng riêng. */
export const EQ_SOUND = {
  rice_bag: 'eq-rice-bag',
  wave: 'eq-wave',
  buffalo: 'eq-buffalo',
  cart: 'eq-cart',
  pickup: 'eq-pickup',
  bus: 'eq-bus',
  long_bien: 'eq-long-bien',
  bt_cl: 'eq-bt-cl',
  west_lake: 'eq-west-lake',
  sg_vt: 'eq-sg-vt',
  vn: 'eq-vn',
};

/** Cấp bậc 1..6 → bộ level-up riêng (không dùng lại tiếng vật ở mốc quy đổi). */
export const TIER_SOUND = {
  1: 'tier-1',
  2: 'tier-2',
  3: 'tier-3',
  4: 'tier-4',
  5: 'tier-5',
  6: 'tier-6',
};

/** Nhóm huy hiệu → tiếng riêng (tách hẳn bộ chạy / tập / tạ / thói quen / tự do / đổi bài). */
export const GROUP_SOUND = {
  running_km: 'badge-running-km',
  freestyle: 'badge-freestyle',
  swap_master: 'badge-swap-master',
  workouts: 'badge-workouts',
  prs: 'badge-prs',
  muscle_gain: 'badge-muscle-gain',
  weight_loss: 'badge-weight-loss',
  meal_streak: 'badge-meal-streak',
  checkin_streak: 'badge-checkin-streak',
};

/** Bật/tắt toàn bộ âm thanh app (tiếng sự kiện + đồng hồ). Lưu 'on' / 'off' (bản cũ dùng '1' / '0'). */
export const soundOn = () => {
  try { const v = localStorage.getItem('dcoach_sound'); return v !== 'off' && v !== '0'; } catch { return true; }
};
export const setSound = (on) => { try { localStorage.setItem('dcoach_sound', on ? 'on' : 'off'); } catch { /* */ } };

const cache = new Map();
let unlocked = false;

/** Phát 1 tiếng theo tên. Trả về Promise<boolean> (false nếu tắt âm / không phát được). */
export function playSfx(name, { volume = 0.9, delay = 0, maxMs = 0 } = {}) {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (!name || !soundOn()) return Promise.resolve(false);
  if (typeof Audio === 'undefined' || !SFX_FILES.includes(name)) return Promise.resolve(false);
  const fire = () => {
    try {
      let a = cache.get(name);
      if (!a) { a = new Audio(sfxUrl(name)); a.preload = 'auto'; cache.set(name, a); }
      const node = a.paused ? a : a.cloneNode();
      node.volume = Math.max(0, Math.min(1, volume));
      try { node.currentTime = 0; } catch { /* */ }
      if (maxMs > 0) fadeOutAfter(node, maxMs, node.volume);
      const p = node.play();
      if (p && p.then) return p.then(() => true).catch(() => false);
      return Promise.resolve(true);
    } catch { return Promise.resolve(false); }
  };
  if (delay <= 0) return fire();
  return new Promise((resolve) => { setTimeout(() => fire().then(resolve), delay); });
}

/** DINO-029d: cắt ngắn 1 tiếng — sau maxMs giảm dần âm lượng trong ~450ms rồi dừng. */
function fadeOutAfter(node, maxMs, vol) {
  setTimeout(() => {
    if (node.paused) return;
    const steps = 9;
    let i = 0;
    const t = setInterval(() => {
      i++;
      try { node.volume = Math.max(0, vol * (1 - i / steps)); } catch { /* iOS có thể bỏ qua volume */ }
      if (i >= steps) { clearInterval(t); try { node.pause(); node.volume = vol; } catch { /* */ } }
    }, 50);
  }, maxMs);
}

/** DINO-029d: tiếng của 1 huy hiệu (để bấm vào hình nghe lại). */
export const badgeSound = (b) => (b && GROUP_SOUND[b.group]) || null;

/** Dừng mọi tiếng đang phát (trước khi phát tiếng thành tựu để không bị át). */
export function stopAllSfx() {
  for (const a of cache.values()) { try { if (!a.paused) a.pause(); } catch { /* */ } }
}

/** Nạp trước vài tiếng hay dùng (gọi sau lần chạm đầu tiên của người dùng). */
export function warmSfx(names = ['ui-whoosh', 'ui-set-done']) {
  if (typeof Audio === 'undefined') return;
  for (const n of names) if (!cache.has(n) && SFX_FILES.includes(n)) {
    const a = new Audio(sfxUrl(n)); a.preload = 'auto'; cache.set(n, a);
  }
}

/** iOS chỉ cho phát âm sau một lần chạm: mở khóa ở lần chạm đầu. */
export function initSfx() {
  if (typeof window === 'undefined' || unlocked) return;
  const unlock = () => {
    unlocked = true; warmSfx();
    removeEventListener('pointerdown', unlock, true); removeEventListener('keydown', unlock, true);
  };
  addEventListener('pointerdown', unlock, true);
  addEventListener('keydown', unlock, true);
}

export const eqSound = (milestoneKey) => EQ_SOUND[milestoneKey] || null;
export const tierSound = (level) => TIER_SOUND[level] || null;
export const groupSound = (group) => GROUP_SOUND[group] || null;
