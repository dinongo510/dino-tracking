// DINO-011b, DINO-018, DINO-021 — Màu giao diện & Chủ đề Sáng/Tối/Theo giờ/Hệ thống
export const HUE_KEY = 'dcoach_hue';
export const DEFAULT_HUE = 355; // Đỏ DINOMET
export const PRESETS = [['Đỏ DINOMET', 355], ['Cam', 25], ['Hồng đỏ', 350], ['Xanh lá', 142], ['Xanh dương', 217], ['Tím', 271]];

export const THEME_MODE_KEY = 'dcoach_theme_mode';
export const THEME_MODES = [
  { mode: 'dark', label: 'Tối' },
  { mode: 'light', label: 'Sáng' },
  { mode: 'time', label: 'Theo giờ' },
  { mode: 'system', label: 'Hệ thống' },
];

export function getHue() {
  try {
    const v = Number(localStorage.getItem(HUE_KEY));
    return Number.isFinite(v) && localStorage.getItem(HUE_KEY) !== null ? clampHue(v) : DEFAULT_HUE;
  } catch {
    return DEFAULT_HUE;
  }
}

export const clampHue = (h) => ((Math.round(Number(h)) % 360) + 360) % 360;

export function applyHue(h) {
  const v = clampHue(h);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.style.setProperty('--h', String(v));
  }
  return v;
}

export function setHue(h) {
  const v = applyHue(h);
  try { localStorage.setItem(HUE_KEY, String(v)); } catch { /* private mode */ }
  return v;
}

// ---------- Theme Mode (DINO-021) ----------

export function getThemeMode() {
  try {
    const m = localStorage.getItem(THEME_MODE_KEY);
    return ['dark', 'light', 'time', 'system'].includes(m) ? m : 'dark';
  } catch {
    return 'dark';
  }
}

/**
 * Suy ra theme thực tế ('dark' hoặc 'light') từ mode và thời gian/hệ thống
 * @param {string} mode - 'dark' | 'light' | 'time' | 'system'
 * @param {Date} [now] - thời điểm xét (mặc định new Date())
 */
export function resolveTheme(mode, now = new Date()) {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  if (mode === 'time') {
    const hr = now.getHours();
    return hr >= 6 && hr < 18 ? 'light' : 'dark';
  }
  if (mode === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia) {
      if (window.matchMedia('(prefers-color-scheme: light)').matches) return 'light';
    }
    return 'dark';
  }
  return 'dark';
}

export function applyTheme(mode = getThemeMode(), now = new Date()) {
  const resolved = resolveTheme(mode, now);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', resolved);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolved === 'light' ? '#F6F1EC' : '#08080b');
    }
  }
  return { mode, resolved };
}

export function setThemeMode(mode) {
  const safeMode = ['dark', 'light', 'time', 'system'].includes(mode) ? mode : 'dark';
  try { localStorage.setItem(THEME_MODE_KEY, safeMode); } catch { /* private mode */ }
  return applyTheme(safeMode);
}

let themeInterval = null;
let themeListenersAttached = false;

export function initTheme() {
  applyHue(getHue());
  applyTheme(getThemeMode());

  if (typeof window === 'undefined' || themeListenersAttached) return;
  themeListenersAttached = true;

  // Kiểm tra lại mỗi 5 phút (cho mode 'time')
  if (themeInterval) clearInterval(themeInterval);
  themeInterval = setInterval(() => {
    if (getThemeMode() === 'time') applyTheme('time');
  }, 5 * 60 * 1000);

  // Khi app được mở lại hoặc focus tab
  window.addEventListener('focus', () => {
    if (getThemeMode() === 'time') applyTheme('time');
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && getThemeMode() === 'time') applyTheme('time');
  });

  // Lắng nghe thay đổi theme của hệ điều hành (cho mode 'system')
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (getThemeMode() === 'system') applyTheme('system');
    });
  }
}

// ---------- WCAG Contrast Ratio Checker ----------

function parseHexColor(hex) {
  let c = hex.replace('#', '').trim();
  if (c.length === 3) c = c.split('').map((x) => x + x).join('');
  const num = parseInt(c, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function srgbToLinear(c8) {
  const v = c8 / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex) {
  const [r, g, b] = parseHexColor(hex);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function contrastRatio(hex1, hex2) {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const brighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (brighter + 0.05) / (darker + 0.05);
}

// ---------- UI Pickers ----------

export function themePickerHtml() {
  const h = getHue();
  const mode = getThemeMode();
  return `<div class="card" id="themePick">
    <div class="row row--between"><strong>Giao diện</strong><span class="small muted">Chỉ lưu trên máy này</span></div>
    
    <div class="small muted" style="margin-top:10px;margin-bottom:6px">Chế độ hiển thị:</div>
    <div class="seg" id="themeModeSeg" style="margin:0 0 14px">
      ${THEME_MODES.map((m) => `
        <button type="button" class="seg-btn ${m.mode === mode ? 'active' : ''}" data-theme-mode="${m.mode}">
          ${m.label}
        </button>
      `).join('')}
    </div>

    <div class="row row--between"><strong>Màu sắc điểm nhấn</strong></div>
    <div class="row" style="gap:12px;margin-top:10px;flex-wrap:wrap">
      ${PRESETS.map(([n, v]) => `<button type="button" class="swatch" data-hue="${v}" aria-label="Màu ${n}" aria-pressed="${v === h}" style="background:linear-gradient(135deg,hsl(${v} 92% 62%),hsl(${v + 38} 92% 62%))"></button>`).join('')}
    </div>
    <label class="small muted" style="display:block;margin-top:10px">Hoặc kéo để chọn màu bất kỳ
      <input type="range" class="hue-range" min="0" max="359" step="1" value="${h}" aria-label="Sắc độ màu giao diện"></label>
  </div>`;
}

export function bindThemePicker(root = document) {
  const box = root.querySelector('#themePick');
  if (!box) return;

  // Xử lý chọn theme mode
  const modeBtns = box.querySelectorAll('#themeModeSeg [data-theme-mode]');
  modeBtns.forEach((btn) => {
    btn.onclick = () => {
      const mode = btn.dataset.themeMode;
      setThemeMode(mode);
      modeBtns.forEach((b) => b.classList.toggle('active', b === btn));
    };
  });

  // Xử lý chọn hue
  const range = box.querySelector('.hue-range');
  const swatches = box.querySelectorAll('.swatch');
  const mark = (v) => swatches.forEach((b) => b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.hue) - v) < 3)));

  if (range) {
    range.addEventListener('input', () => mark(applyHue(range.value)));
    range.addEventListener('change', () => mark(setHue(range.value)));
  }
  swatches.forEach((b) => {
    b.onclick = () => {
      const v = setHue(b.dataset.hue);
      if (range) range.value = v;
      mark(v);
    };
  });
}
