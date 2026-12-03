// DINO-022c — Âm thanh sự kiện (nẹt pô, trâu rống, trống đồng…).
// File nhỏ trong /coach/sfx/*.mp3 (đã cắt gọn + chỉnh âm lượng). Tôn trọng nút tắt âm (dcoach_sound).
// Chỉ phát khi có sự kiện do người dùng tạo ra (hoàn thành buổi, mở huy hiệu, đổi bài, mở app).

export const SFX_BASE = '/coach/sfx/';
export const SFX_FILES = ['banh-mi', 'bao-gao', 'ca-phe', 'con-trau', 'den-long', 'fansipan', 'hoan-thanh', 'intro', 'lua',
  'pr', 'song-bien', 'tau-hoa', 'trong-dong', 'whoosh', 'xe-buyt', 'xe-may', 'xe-tai', 'xuc-xac'];

/** Mốc quy đổi tạ / km → tiếng. */
export const EQ_SOUND = {
  bus: 'xe-buyt', pickup: 'xe-tai', cart: 'xe-tai', buffalo: 'con-trau', wave: 'xe-may', rice_bag: 'bao-gao',
  vn: 'trong-dong', sg_vt: 'song-bien', west_lake: 'song-bien', bt_cl: 'xe-may', long_bien: 'tau-hoa',
};
/** Cấp bậc 1..6 → tiếng. */
export const TIER_SOUND = { 1: 'ca-phe', 2: 'banh-mi', 3: 'xe-may', 4: 'den-long', 5: 'fansipan', 6: 'trong-dong' };
/** Nhóm huy hiệu → tiếng (nhóm không có thì dùng 'ting' mặc định). */
export const GROUP_SOUND = {
  prs: 'pr', steps_total: 'lua', checkin_streak: 'lua', meal_streak: 'ca-phe', workouts: 'hoan-thanh',
  running_km: 'tau-hoa', steps_day: 'whoosh', weight_loss: 'bao-gao', muscle_gain: 'xe-may',
};

/** Bật/tắt toàn bộ âm thanh app (tiếng sự kiện + chuông hết giờ nghỉ). Lưu 'on' / 'off' (bản cũ dùng '1' / '0'). */
export const soundOn = () => {
  try { const v = localStorage.getItem('dcoach_sound'); return v !== 'off' && v !== '0'; } catch { return true; }
};
export const setSound = (on) => { try { localStorage.setItem('dcoach_sound', on ? 'on' : 'off'); } catch { /* */ } };

const cache = new Map();
let unlocked = false;

/** Phát 1 tiếng theo tên. Trả về Promise<boolean> (false nếu tắt âm / không phát được). */
export function playSfx(name, { volume = 0.9, delay = 0, maxMs = 0 } = {}) {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return Promise.resolve(false);
  if (!name || !SFX_FILES.includes(name) || !soundOn()) return Promise.resolve(false);
  const fire = () => {
    try {
      let a = cache.get(name);
      if (!a) { a = new Audio(SFX_BASE + name + '.mp3'); a.preload = 'auto'; cache.set(name, a); }
      const node = a.paused ? a : a.cloneNode();
      node.volume = Math.max(0, Math.min(1, volume));
      node.currentTime = 0;
      if (maxMs > 0) fadeOutAfter(node, maxMs, node.volume);
      const p = node.play();
      if (p && p.then) return p.then(() => true).catch(() => false);
      return Promise.resolve(true);
    } catch { return Promise.resolve(false); }
  };
  if (delay <= 0) return fire();
  return new Promise((resolve) => { setTimeout(() => fire().then(resolve), delay); });
}

/** DINO-029d: cắt ngắn 1 tiếng (VD tiếng vỗ tay) — sau maxMs giảm dần âm lượng trong ~450ms rồi dừng. */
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

/** DINO-029d: tiếng của 1 huy hiệu / mốc quy đổi (để bấm vào hình nghe lại). */
export const badgeSound = (b) => (b && GROUP_SOUND[b.group]) || null;

/** Dừng mọi tiếng đang phát (trước khi phát tiếng thành tựu để không bị át). */
export function stopAllSfx() {
  for (const a of cache.values()) { try { if (!a.paused) a.pause(); } catch { /* */ } }
}

/** Nạp trước vài tiếng hay dùng (gọi sau lần chạm đầu tiên của người dùng). */
export function warmSfx(names = ['whoosh', 'hoan-thanh']) {
  if (typeof Audio === 'undefined') return;
  for (const n of names) if (!cache.has(n)) { const a = new Audio(SFX_BASE + n + '.mp3'); a.preload = 'auto'; cache.set(n, a); }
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
