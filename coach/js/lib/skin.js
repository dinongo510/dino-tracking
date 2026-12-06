// DINO-037 — Bộ máy Skin (Neon mặc định / Pixel Arcade)
export const SKIN_KEY = 'dcoach_skin';
export const SKINS = ['neon', 'pixel'];

export const SKIN_OPTIONS = [
  { id: 'neon', name: 'Neon', desc: 'Kính tối ánh màu' },
  { id: 'pixel', name: 'Pixel Arcade', desc: 'Game 8-bit cổ điển' },
];

/** Bảng nhãn trang trí Pixel Arcade (chỉ dùng ký tự ASCII, không dấu tiếng Việt). */
export const PIXEL_LABELS = {
  pressStart: 'PRESS START',
  highScores: 'HIGH SCORES',
  levelPrefix: 'LV',
  xp: 'XP',
  stageClear: 'STAGE CLEAR',
  itemGet: 'ITEM GET',
  hp: 'HP',
  ready: 'READY?',
  go: 'GO!',
  rest: 'REST',
  continueBtn: 'CONTINUE',
  playerOne: '1P',
};

export function pixelLabel(key) {
  return PIXEL_LABELS[key] || '';
}

/** Danh sách tĩnh các file huy hiệu pixel đã có trong coach/img/ach/pixel/ (đủ 48 hình). */
export const PIXEL_ACH_IMAGES = [
  'workouts-1.webp', 'workouts-2.webp', 'workouts-3.webp', 'workouts-4.webp', 'workouts-5.webp', 'workouts-6.webp',
  'meal_streak-1.webp', 'meal_streak-2.webp', 'meal_streak-3.webp', 'meal_streak-4.webp', 'meal_streak-5.webp', 'meal_streak-6.webp',
  'weight_loss-1.webp', 'weight_loss-2.webp', 'weight_loss-3.webp', 'weight_loss-4.webp', 'weight_loss-5.webp', 'weight_loss-6.webp',
  'muscle_gain-1.webp', 'muscle_gain-2.webp', 'muscle_gain-3.webp', 'muscle_gain-4.webp', 'muscle_gain-5.webp', 'muscle_gain-6.webp',
  'prs-1.webp', 'prs-2.webp', 'prs-3.webp', 'prs-4.webp', 'prs-5.webp', 'prs-6.webp',
  'running_km-1.webp', 'running_km-2.webp', 'running_km-3.webp', 'running_km-4.webp', 'running_km-5.webp', 'running_km-6.webp',
  'checkin_streak-1.webp', 'checkin_streak-2.webp', 'checkin_streak-3.webp', 'checkin_streak-4.webp', 'checkin_streak-5.webp', 'checkin_streak-6.webp',
  'steps_day-1.webp', 'steps_day-2.webp', 'steps_day-3.webp', 'steps_day-4.webp',
  'steps_total-1.webp', 'steps_total-2.webp',
];
let pixelAchSet = new Set(PIXEL_ACH_IMAGES);

export function registerPixelAchImages(files = []) {
  for (const f of files) {
    if (f) pixelAchSet.add(String(f));
  }
}

export function normalizeSkin(raw) {
  return raw === 'pixel' ? 'pixel' : 'neon';
}

function defaultStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function getSkin(store = defaultStorage()) {
  if (!store) return 'neon';
  try {
    return normalizeSkin(store.getItem(SKIN_KEY));
  } catch {
    return 'neon';
  }
}

export function ensurePixelFontsLink(skin, doc = (typeof document !== 'undefined' ? document : null)) {
  if (!doc || !doc.head) return;
  const existing = doc.getElementById('pixelFontsCss');
  if (skin === 'pixel') {
    if (!existing) {
      const link = doc.createElement('link');
      link.id = 'pixelFontsCss';
      link.rel = 'stylesheet';
      link.href = '/coach/css/fonts-pixel.css';
      doc.head.appendChild(link);
    } else {
      existing.disabled = false;
    }
  } else if (existing) {
    existing.disabled = true;
  }
}

export function applySkin(skin = getSkin(), doc = (typeof document !== 'undefined' ? document : null)) {
  const clean = normalizeSkin(skin);
  if (doc && doc.documentElement) {
    doc.documentElement.setAttribute('data-skin', clean);
    ensurePixelFontsLink(clean, doc);
  }
  return clean;
}

export function setSkin(skin, {
  store = defaultStorage(),
  doc = (typeof document !== 'undefined' ? document : null),
  win = (typeof window !== 'undefined' ? window : null),
} = {}) {
  const clean = normalizeSkin(skin);
  if (store) {
    try { store.setItem(SKIN_KEY, clean); } catch { /* private mode */ }
  }
  applySkin(clean, doc);
  if (win && typeof win.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
    win.dispatchEvent(new CustomEvent('dcoach:skinchange', { detail: { skin: clean } }));
  }
  return clean;
}

let skinListenerBound = false;

export function initSkin() {
  const cur = applySkin(getSkin());
  if (typeof window !== 'undefined' && !skinListenerBound) {
    skinListenerBound = true;
    window.addEventListener('storage', (e) => {
      if (e.key === SKIN_KEY) applySkin(getSkin());
    });
  }
  return cur;
}

const ACH_PATH_RE = /^(https?:\/\/[^/]+)?(?:\/coach\/img\/art\/ach\/|\/coach\/img\/ach\/pixel\/)?([^/?#]+?)(\.light)?\.webp(\?.*)?$/;

/**
 * Trả về đường dẫn tài nguyên theo skin hiện tại, fallback về neon nếu thiếu bản pixel.
 * @param {string} name - Đường dẫn hoặc tên file (vd '/coach/img/art/ach/workouts-1.webp' hoặc 'workouts-1.webp')
 * @param {string} [skin] - 'neon' | 'pixel'
 * @param {Set<string>|string[]} [availablePixel] - Tập file pixel có sẵn (dùng cho test)
 */
export function skinAsset(name, skin = getSkin(), availablePixel = null) {
  if (!name || typeof name !== 'string') return name;
  const cleanSkin = normalizeSkin(skin);
  const avail = availablePixel
    ? (availablePixel instanceof Set ? availablePixel : new Set(availablePixel))
    : pixelAchSet;

  const m = ACH_PATH_RE.exec(name);
  if (m) {
    const origin = m[1] || '';
    const file = `${m[2]}.webp`;
    const qs = m[4] || '';
    const isBare = !name.includes('/');
    const neonUrl = isBare ? `/coach/img/art/ach/${file}${qs}` : `${origin}/coach/img/art/ach/${m[2]}${m[3] || ''}.webp${qs}`;
    if (cleanSkin !== 'pixel') return neonUrl;
    if (avail.has(file)) return `${origin}/coach/img/ach/pixel/${file}${qs}`;
    return neonUrl;
  }

  return name;
}

function previewMarkup(id) {
  if (id === 'pixel') {
    return `<div class="skin-prev skin-prev--pixel" aria-hidden="true" style="background:#0d0e17;border:2px solid #f4f4f5;box-shadow:2px 2px 0 #f4f4f5;border-radius:0;padding:6px;display:flex;flex-direction:column;gap:4px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:4px">
        <span style="display:inline-block;width:22px;height:6px;background:var(--a1,#ff3b30)"></span>
        <span style="display:inline-block;width:8px;height:6px;background:#ffd60a"></span>
      </div>
      <div style="display:flex;gap:2px">
        <span style="flex:1;height:5px;background:var(--a1,#ff3b30)"></span>
        <span style="flex:1;height:5px;background:var(--a1,#ff3b30)"></span>
        <span style="flex:1;height:5px;background:var(--a2,#ff9500)"></span>
        <span style="flex:1;height:5px;background:rgba(255,255,255,.2)"></span>
      </div>
      <div style="height:8px;background:var(--a1,#ff3b30);border:1px solid #fff"></div>
    </div>`;
  }
  return `<div class="skin-prev skin-prev--neon" aria-hidden="true" style="background:linear-gradient(145deg,#181820,#0e0e14);border:1px solid rgba(255,255,255,.22);border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:4px;box-shadow:0 0 10px -2px var(--glow,rgba(255,59,48,.5))">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:4px">
      <span style="display:inline-block;width:22px;height:6px;border-radius:99px;background:linear-gradient(90deg,var(--a1,#ff3b30),var(--a2,#ff9500))"></span>
      <span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--tint,#ff7a70)"></span>
    </div>
    <div style="height:5px;border-radius:99px;background:linear-gradient(90deg,var(--a1,#ff3b30) 75%,rgba(255,255,255,.15) 75%)"></div>
    <div style="height:8px;border-radius:6px;background:rgba(255,59,48,.22);border:1px solid var(--a1,#ff3b30)"></div>
  </div>`;
}

export function skinPickerHtml(current = getSkin()) {
  const cur = normalizeSkin(current);
  return `<div class="card" id="skinPick" data-tour="profile-skin">
    <div class="row row--between"><strong>Phong cách</strong><span class="small muted">Chỉ lưu trên máy này</span></div>
    <div class="skin-grid" role="group" aria-label="Chọn phong cách giao diện">
      ${SKIN_OPTIONS.map((opt) => {
        const active = opt.id === cur;
        return `<button type="button" class="skin-opt${active ? ' active' : ''}" data-skin-opt="${opt.id}" aria-pressed="${active}">
          ${previewMarkup(opt.id)}
          <span class="skin-opt__name">${opt.name}</span>
          <span class="skin-opt__desc small muted">${opt.desc}</span>
        </button>`;
      }).join('')}
    </div>
  </div>`;
}

export function bindSkinPicker(root = document) {
  if (!root || typeof root.querySelector !== 'function') return;
  const box = root.querySelector('#skinPick');
  if (!box) return;
  const btns = [...box.querySelectorAll('[data-skin-opt]')];
  const sync = (skin) => {
    btns.forEach((b) => {
      const on = b.dataset.skinOpt === skin;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  };
  btns.forEach((btn) => {
    btn.onclick = () => {
      const next = setSkin(btn.dataset.skinOpt);
      sync(next);
    };
  });
  if (typeof window !== 'undefined') {
    const onSkin = (e) => {
      if (!box.isConnected) {
        window.removeEventListener('dcoach:skinchange', onSkin);
        return;
      }
      sync(normalizeSkin(e?.detail?.skin || getSkin()));
    };
    window.addEventListener('dcoach:skinchange', onSkin);
  }
}
