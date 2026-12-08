// DINO-011b, DINO-018, DINO-021, DINO-030a — Màu giao diện (kể cả Trắng/Đen) & Chủ đề Sáng/Tối/Theo giờ/Hệ thống
export const HUE_KEY = 'dcoach_hue';
export const MONO_KEY = 'dcoach_accent_mono';
export const DEFAULT_HUE = 355; // Đỏ DINOMET
export const RANGE_MIN = -30;
export const RANGE_MAX = 389;
export const PRESETS = [
  ['Đỏ DINOMET', 355], ['Cam', 25], ['Hồng đỏ', 350],
  ['Xanh lá', 142], ['Xanh dương', 217], ['Tím', 271],
];
export const MONO_PRESETS = [['Trắng', 'white'], ['Đen', 'black']];

export const THEME_MODE_KEY = 'dcoach_theme_mode';
export const THEME_MODES = [
  { mode: 'dark', label: 'Tối' },
  { mode: 'light', label: 'Sáng' },
  { mode: 'time', label: 'Theo giờ' },
  { mode: 'system', label: 'Hệ thống' },
];

export const clampHue = (h) => ((Math.round(Number(h)) % 360) + 360) % 360;

/** Đổi giá trị thanh kéo (-30..389) sang { mono, hue }: <0 = Trắng, >359 = Đen, 0..359 = hue. */
export function parseRangeValue(raw) {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return { mono: '', hue: DEFAULT_HUE };
  if (n < 0) return { mono: 'white', hue: null };
  if (n > 359) return { mono: 'black', hue: null };
  return { mono: '', hue: clampHue(n) };
}

/** Đổi trạng thái (hue, mono) về vị trí thanh kéo (-30..389). */
export function toRangeValue(hue = DEFAULT_HUE, mono = '') {
  if (mono === 'white') return -15;
  if (mono === 'black') return 374;
  return clampHue(hue);
}

export function getMono() {
  try {
    const m = localStorage.getItem(MONO_KEY);
    return m === 'white' || m === 'black' ? m : '';
  } catch {
    return '';
  }
}

export function getHue() {
  try {
    const raw = localStorage.getItem(HUE_KEY);
    const v = Number(raw);
    return Number.isFinite(v) && raw !== null ? clampHue(v) : DEFAULT_HUE;
  } catch {
    return DEFAULT_HUE;
  }
}

export function getAccent() {
  return { hue: getHue(), mono: getMono() };
}

function syncTintGradient(hue, mono) {
  if (typeof document === 'undefined') return;
  const stops = document.querySelectorAll('#tintGrad stop');
  if (stops.length < 2) return;
  const isLight = document.documentElement?.getAttribute('data-theme') === 'light';
  if (mono === 'white') {
    stops[0].setAttribute('stop-color', isLight ? '#16161a' : '#ffffff');
    stops[1].setAttribute('stop-color', isLight ? '#55555e' : '#d4d4d8');
  } else if (mono === 'black') {
    stops[0].setAttribute('stop-color', isLight ? '#16161a' : '#f4f4f5');
    stops[1].setAttribute('stop-color', isLight ? '#3f3f46' : '#a1a1aa');
  } else if (isLight) {
    const t = computeLightAccentTokens(hue, mono);
    stops[0].setAttribute('stop-color', t.tint);
    stops[1].setAttribute('stop-color', hslToHex((clampHue(hue) + 28) % 360, 92, t.inkL));
  } else {
    const h = clampHue(hue);
    stops[0].setAttribute('stop-color', `hsl(${h} 92% 62%)`);
    stops[1].setAttribute('stop-color', `hsl(${(h + 38) % 360} 92% 62%)`);
  }
}

export function hslToHex(h, sPct = 92, lPct = 50) {
  const hue = clampHue(h) / 360;
  const s = Math.max(0, Math.min(100, Number(sPct))) / 100;
  const l = Math.max(0, Math.min(100, Number(lPct))) / 100;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const toHex = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${toHex(hue2rgb(hue + 1 / 3))}${toHex(hue2rgb(hue))}${toHex(hue2rgb(hue - 1 / 3))}`;
}

function blendOverHex(fgHex, alpha, bgHex) {
  const [r1, g1, b1] = parseHexColor(fgHex);
  const [r2, g2, b2] = parseHexColor(bgHex);
  const mix = (a, b) => Math.round(a * alpha + b * (1 - alpha)).toString(16).padStart(2, '0');
  return `#${mix(r1, r2)}${mix(g1, g2)}${mix(b1, b2)}`;
}

/** Tính bảng màu nhấn chế độ Sáng bảo đảm tương phản >= 4.5:1 cho chữ, viền & nút nhấn mọi sắc độ. */
export function computeLightAccentTokens(hue, mono = '') {
  if (mono === 'white') {
    return { l: '92%', inkL: 20, tint: '#16161a', brand: '#55555e', btn1: '#ffffff', btn2: '#f5f3f1', btnFg: '#16161a' };
  }
  if (mono === 'black') {
    return { l: '16%', inkL: 16, tint: '#16161a', brand: '#18181b', btn1: '#18181b', btn2: '#27272a', btnFg: '#ffffff' };
  }
  const h = clampHue(hue);
  const okBgSample = blendOverHex(hslToHex(h, 92, 46), 0.14, '#f0eeec');
  let inkL = 46;
  while (
    inkL > 18 &&
    (contrastRatio(hslToHex(h, 92, inkL), '#f0eeec') < 4.6 || contrastRatio(hslToHex(h, 92, inkL), okBgSample) < 4.6)
  ) {
    inkL -= 2;
  }
  const tint = hslToHex(h, 92, inkL);

  let btnL = 46;
  let btnFg = '#ffffff';
  let foundWhite = false;
  for (let lTry = 46; lTry >= 36; lTry -= 2) {
    const c1 = hslToHex(h, 92, lTry);
    const c2 = hslToHex((h + 24) % 360, 92, Math.max(32, lTry - 2));
    if (contrastRatio('#ffffff', c1) >= 4.5 && contrastRatio('#ffffff', c2) >= 4.5) {
      btnL = lTry;
      foundWhite = true;
      break;
    }
  }
  if (!foundWhite) {
    btnFg = '#16161a';
    btnL = 56;
    for (let lTry = 54; lTry <= 64; lTry += 2) {
      const c1 = hslToHex(h, 92, lTry);
      const c2 = hslToHex((h + 24) % 360, 92, lTry);
      if (contrastRatio('#16161a', c1) >= 5.0 && contrastRatio('#16161a', c2) >= 5.0) {
        btnL = lTry;
        break;
      }
    }
  }
  const btn1 = hslToHex(h, 92, btnL);
  const btn2 = hslToHex((h + 24) % 360, 92, foundWhite ? Math.max(32, btnL - 2) : btnL);
  return { l: '46%', inkL, tint, brand: tint, btn1, btn2, btnFg };
}

export function applyAccent(input) {
  let mono = '';
  let hue = getHue();
  if (typeof input === 'number' || typeof input === 'string') {
    const parsed = parseRangeValue(input);
    mono = parsed.mono;
    if (parsed.hue !== null) hue = parsed.hue;
  } else if (input && typeof input === 'object') {
    mono = input.mono === 'white' || input.mono === 'black' ? input.mono : '';
    if (input.hue !== undefined && input.hue !== null) hue = clampHue(input.hue);
  }
  const cleanHue = clampHue(hue);

  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    if (root.getAttribute('data-skin') === 'pixel') {
      root.removeAttribute('data-accent');
      for (const prop of ['--tint', '--brand', '--brand-ink', '--btn-grad', '--btn-fg']) {
        root.style.removeProperty(prop);
      }
      return { hue: cleanHue, mono };
    }
    const isLight = root.getAttribute('data-theme') === 'light';
    root.style.setProperty('--h', String(cleanHue));
    if (mono === 'white') {
      root.setAttribute('data-accent', 'white');
      root.style.setProperty('--s', '0%');
      root.style.setProperty('--l', '92%');
    } else if (mono === 'black') {
      root.setAttribute('data-accent', 'black');
      root.style.setProperty('--s', '0%');
      root.style.setProperty('--l', '16%');
    } else {
      root.removeAttribute('data-accent');
      root.style.setProperty('--s', '92%');
      root.style.setProperty('--l', isLight ? '46%' : '62%');
    }

    if (isLight && !mono) {
      const t = computeLightAccentTokens(cleanHue, mono);
      root.style.setProperty('--tint', t.tint);
      root.style.setProperty('--brand', t.brand);
      root.style.setProperty('--brand-ink', t.tint);
      root.style.setProperty('--btn-grad', `linear-gradient(135deg, ${t.btn1}, ${t.btn2})`);
      root.style.setProperty('--btn-fg', t.btnFg);
    } else {
      root.style.removeProperty('--tint');
      root.style.removeProperty('--brand');
      root.style.removeProperty('--brand-ink');
      root.style.removeProperty('--btn-grad');
      root.style.removeProperty('--btn-fg');
    }
    syncTintGradient(cleanHue, mono);
  }
  return { hue: cleanHue, mono };
}

export function setAccent(input) {
  const res = applyAccent(input);
  try {
    if (!res.mono || (input && typeof input === 'object' && input.hue !== undefined)) {
      localStorage.setItem(HUE_KEY, String(res.hue));
    }
    localStorage.setItem(MONO_KEY, res.mono);
  } catch { /* private mode */ }
  return res;
}

export function applyHue(h) {
  const res = applyAccent(h);
  return res.hue;
}

export function setHue(h) {
  const res = setAccent(h);
  return res.hue;
}

/** Bảng màu nút nhấn đơn sắc & viền đảm bảo WCAG (>= 4.5:1 chữ, >= 3:1 viền). */
export function getButtonContrastPalette(mono, resolvedTheme = 'dark') {
  const light = resolvedTheme === 'light';
  if (mono === 'white') {
    return light
      ? { bg: '#FFFFFF', fg: '#16161a', border: '#55555e', hostBg: '#f5f3f1' }
      : { bg: '#F4F4F5', fg: '#111114', border: '#FFFFFF', hostBg: '#08080B' };
  }
  if (mono === 'black') {
    return light
      ? { bg: '#18181B', fg: '#FFFFFF', border: '#18181B', hostBg: '#f5f3f1' }
      : { bg: '#18181B', fg: '#FFFFFF', border: '#8A8A93', hostBg: '#08080B' };
  }
  return null;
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
      const isPx = document.documentElement.getAttribute('data-skin') === 'pixel';
      meta.setAttribute('content', isPx ? (resolved === 'light' ? '#F4F0E6' : '#1D2B53') : (resolved === 'light' ? '#f5f3f1' : '#08080b'));
    }
    applyAccent(getAccent());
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
  applyTheme(getThemeMode());
  applyAccent(getAccent());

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
  // Khi đổi skin (Neon <-> Pixel): áp lại bảng màu phù hợp
  window.addEventListener('dcoach:skinchange', () => {
    applyTheme(getThemeMode());
  });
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

export function themePickerHtml(opts = {}) {
  const { hue: h, mono } = getAccent();
  const mode = getThemeMode();
  const cls = opts?.flat ? 'menu-section' : 'card';
  return `<div class="${cls}" id="themePick" data-tour="profile-theme">
    <div class="row row--between"><strong>Giao diện</strong><span class="small muted">Chỉ lưu trên máy này</span></div>
    
    <div class="small muted" style="margin-top:10px;margin-bottom:6px">Chế độ hiển thị:</div>
    <div class="seg" id="themeModeSeg" style="margin:0 0 14px">
      ${THEME_MODES.map((m) => `
        <button type="button" class="seg-btn ${m.mode === mode ? 'active' : ''}" data-theme-mode="${m.mode}">
          ${m.label}
        </button>
      `).join('')}
    </div>

    <div class="theme-accent-section">
      <div class="row row--between"><strong>Màu sắc điểm nhấn</strong></div>
      <div class="px-only px-theme-note small muted" style="margin-top:4px">Phong cách Pixel dùng bảng màu riêng</div>
      <div class="row" data-tour="theme-accents" style="gap:10px;margin-top:10px;flex-wrap:wrap">
        ${PRESETS.map(([n, v]) => `<button type="button" class="swatch" data-hue="${v}" aria-label="Màu ${n}" aria-pressed="${!mono && v === h}" style="background:linear-gradient(135deg,hsl(${v} 92% 62%),hsl(${v + 38} 92% 62%))"></button>`).join('')}
        ${MONO_PRESETS.map(([n, k]) => `<button type="button" class="swatch" data-mono="${k}" aria-label="Màu ${n}" aria-pressed="${mono === k}"></button>`).join('')}
      </div>
      <label class="small muted" style="display:block;margin-top:10px">Kéo chọn màu (trái Trắng · phải\u00A0Đen)
        <input type="range" class="hue-range" min="${RANGE_MIN}" max="${RANGE_MAX}" step="1" value="${toRangeValue(h, mono)}" aria-label="Sắc độ màu giao diện"></label>
    </div>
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

  // Xử lý chọn màu (hue hoặc Trắng/Đen)
  const range = box.querySelector('.hue-range');
  const swatches = box.querySelectorAll('.swatch');
  const mark = ({ hue, mono }) => swatches.forEach((b) => {
    const on = b.dataset.mono ? b.dataset.mono === mono : (!mono && Math.abs(Number(b.dataset.hue) - hue) < 3);
    b.setAttribute('aria-pressed', String(on));
  });

  if (range) {
    range.addEventListener('input', () => mark(applyAccent(parseRangeValue(range.value))));
    range.addEventListener('change', () => mark(setAccent(parseRangeValue(range.value))));
  }
  swatches.forEach((b) => {
    b.onclick = () => {
      const state = b.dataset.mono
        ? setAccent({ mono: b.dataset.mono })
        : setAccent({ hue: Number(b.dataset.hue), mono: '' });
      if (range) range.value = String(toRangeValue(state.hue, state.mono));
      mark(state);
    };
  });
}
