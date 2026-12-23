// DINO-011b, DINO-018, DINO-021, DINO-030a, DINO-040 — Màu giao diện liền mạch (Trắng → Cầu vồng → Đen) & Chủ đề
export const HUE_KEY = 'dcoach_hue';
export const MONO_KEY = 'dcoach_accent_mono';
export const ACCENT_POS_KEY = 'dcoach_accent_pos';
export const DEFAULT_HUE = 355; // Đỏ DINOMET
export const RANGE_MIN = -30;
export const RANGE_MAX = 389;
export const PRESETS = [
  ['Đỏ DINOMET', 355],
  ['Vàng hổ phách', 38],
  ['Xanh lá neon', 135],
  ['Xanh ngọc neon', 175],
  ['Tím neon', 275],
  ['Hồng neon', 315],
];
export const MONO_PRESETS = [['Trắng', 'white'], ['Đen', 'black']];
// DINO-040: Thứ tự chấm chọn nhanh: Signature DINOMET -> Trắng -> Đen -> 5 màu từ bộ hình thành tựu Neon
export const QUICK_SWATCHES = [
  { name: 'Đỏ DINOMET', hue: 355, hex: '#E5293D' },
  { name: 'Trắng', mono: 'white', hex: '#ffffff' },
  { name: 'Đen', mono: 'black', hex: '#18181b' },
  { name: 'Vàng hổ phách', hue: 38, hex: '#f7b645' },
  { name: 'Xanh lá neon', hue: 135, hex: '#45f772' },
  { name: 'Xanh ngọc neon', hue: 175, hex: '#45f7e8' },
  { name: 'Tím neon', hue: 275, hex: '#ad45f7' },
  { name: 'Hồng neon', hue: 315, hex: '#f745cb' },
];

export const THEME_MODE_KEY = 'dcoach_theme_mode';
export const THEME_MODES = [
  { mode: 'dark', label: 'Tối' },
  { mode: 'light', label: 'Sáng' },
  { mode: 'time', label: 'Theo giờ' },
  { mode: 'system', label: 'Hệ thống' },
];

export const clampHue = (h) => ((Math.round(Number(h)) % 360) + 360) % 360;

/**
 * Đổi giá trị thanh kéo (-30..389) sang nội suy HSL liên tục không có "khối":
 * -30 = Trắng tinh (mono:'white'); -29..-1 = sáng dần từ Trắng sang Đỏ (s 0→92%, l 96→62%);
 * 0..359 = dải màu đầy đủ (s 92%, l 62%);
 * 360..388 = tối dần từ Đỏ/Hồng sang Đen (s 92→0%, l 62→12%); 389 = Đen (mono:'black').
 */
export function parseRangeValue(raw) {
  const nRaw = Math.round(Number(raw));
  if (!Number.isFinite(nRaw)) return { mono: '', hue: DEFAULT_HUE, s: 92, l: 62, pos: DEFAULT_HUE };
  const n = Math.max(RANGE_MIN, Math.min(RANGE_MAX, nRaw));
  if (n <= RANGE_MIN) return { mono: 'white', hue: null, s: 0, l: 96, pos: RANGE_MIN };
  if (n < 0) {
    const t = (n - RANGE_MIN) / (0 - RANGE_MIN);
    return {
      mono: '',
      hue: 0,
      s: Math.round(t * 92),
      l: Math.round(96 - t * (96 - 62)),
      pos: n,
    };
  }
  if (n <= 359) {
    const h = clampHue(n);
    return { mono: '', hue: h, s: 92, l: 62, pos: h };
  }
  if (n < RANGE_MAX) {
    const t = (n - 359) / (RANGE_MAX - 359);
    return {
      mono: '',
      hue: 355,
      s: Math.round(92 * (1 - t)),
      l: Math.round(62 - t * (62 - 12)),
      pos: n,
    };
  }
  return { mono: 'black', hue: null, s: 0, l: 12, pos: RANGE_MAX };
}

/** Đổi trạng thái (hue, mono, pos) về vị trí thanh kéo (-30..389). */
export function toRangeValue(hue = DEFAULT_HUE, mono = '', pos = null) {
  if (mono === 'white') return RANGE_MIN;
  if (mono === 'black') return RANGE_MAX;
  if (pos !== null && pos !== undefined && Number.isFinite(Number(pos))) {
    const p = Math.round(Number(pos));
    if (p > RANGE_MIN && p < RANGE_MAX) return p;
  }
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

export function getAccentPos() {
  try {
    const raw = localStorage.getItem(ACCENT_POS_KEY);
    if (raw === null || raw === '') return null;
    const v = Math.round(Number(raw));
    return Number.isFinite(v) ? Math.max(RANGE_MIN, Math.min(RANGE_MAX, v)) : null;
  } catch {
    return null;
  }
}

export function getAccent() {
  const mono = getMono();
  const hue = getHue();
  if (mono) return { hue, mono, s: 0, l: mono === 'white' ? 96 : 12, pos: toRangeValue(hue, mono) };
  const savedPos = getAccentPos();
  if (savedPos !== null && (savedPos < 0 || savedPos > 359)) {
    const parsed = parseRangeValue(savedPos);
    return { hue: parsed.hue ?? hue, mono: '', s: parsed.s, l: parsed.l, pos: savedPos };
  }
  return { hue, mono: '', s: 92, l: 62, pos: hue };
}

function syncTintGradient(hue, mono, sat = 92, light = 62) {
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
    const t = computeLightAccentTokens(hue, mono, sat, light);
    stops[0].setAttribute('stop-color', t.tint);
    stops[1].setAttribute('stop-color', hslToHex((clampHue(hue) + 28) % 360, sat, t.inkL));
  } else {
    const h = clampHue(hue);
    const safeL = Math.max(54, Math.min(92, light));
    stops[0].setAttribute('stop-color', `hsl(${h} ${sat}% ${safeL}%)`);
    stops[1].setAttribute('stop-color', `hsl(${(h + 38) % 360} ${sat}% ${safeL}%)`);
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
export function computeLightAccentTokens(hue, mono = '', sat = 92, baseL = 46) {
  if (mono === 'white') {
    return { l: '92%', inkL: 20, tint: '#16161a', brand: '#55555e', btn1: '#ffffff', btn2: '#f5f3f1', btnFg: '#16161a' };
  }
  if (mono === 'black') {
    return { l: '16%', inkL: 16, tint: '#16161a', brand: '#18181b', btn1: '#18181b', btn2: '#27272a', btnFg: '#ffffff' };
  }
  const h = clampHue(hue);
  const s = Math.max(0, Math.min(100, Math.round(Number(sat) ?? 92)));
  const bL = Math.max(12, Math.min(92, Math.round(Number(baseL) ?? 46)));
  const okBgSample = blendOverHex(hslToHex(h, s, Math.min(54, bL)), 0.14, '#f0eeec');
  let inkL = Math.min(46, bL);
  while (
    inkL > 14 &&
    (contrastRatio(hslToHex(h, s, inkL), '#f0eeec') < 4.6 || contrastRatio(hslToHex(h, s, inkL), okBgSample) < 4.6)
  ) {
    inkL -= 2;
  }
  const tint = hslToHex(h, s, inkL);

  let btnL = bL < 46 ? Math.max(14, bL) : 46;
  let btnFg = '#ffffff';
  let foundWhite = false;
  if (bL <= 66) {
    for (let lTry = Math.min(46, btnL); lTry >= 14; lTry -= 2) {
      const c1 = hslToHex(h, s, lTry);
      const c2 = hslToHex((h + 24) % 360, s, Math.max(12, lTry - 2));
      if (contrastRatio('#ffffff', c1) >= 4.5 && contrastRatio('#ffffff', c2) >= 4.5) {
        btnL = lTry;
        foundWhite = true;
        break;
      }
    }
  }
  if (!foundWhite) {
    btnFg = '#16161a';
    btnL = Math.max(56, Math.min(90, bL));
    for (let lTry = Math.max(54, btnL); lTry <= 92; lTry += 2) {
      const c1 = hslToHex(h, s, lTry);
      const c2 = hslToHex((h + 24) % 360, s, Math.min(92, lTry));
      if (contrastRatio('#16161a', c1) >= 5.0 && contrastRatio('#16161a', c2) >= 5.0) {
        btnL = lTry;
        break;
      }
    }
  }
  const btn1 = hslToHex(h, s, btnL);
  const btn2 = hslToHex((h + 24) % 360, s, foundWhite ? Math.max(12, btnL - 2) : Math.min(92, btnL));
  return { l: `${bL}%`, inkL, tint, brand: tint, btn1, btn2, btnFg };
}

export function applyAccent(input) {
  let mono = '';
  let hue = getHue();
  let sat = 92;
  let light = 62;
  let pos = null;

  if (typeof input === 'number' || typeof input === 'string') {
    const parsed = parseRangeValue(input);
    mono = parsed.mono;
    if (parsed.hue !== null) hue = parsed.hue;
    sat = parsed.s ?? 92;
    light = parsed.l ?? 62;
    pos = parsed.pos ?? null;
  } else if (input && typeof input === 'object') {
    mono = input.mono === 'white' || input.mono === 'black' ? input.mono : '';
    if (input.hue !== undefined && input.hue !== null) hue = clampHue(input.hue);
    sat = mono ? (mono === 'white' ? 0 : 0) : (input.s ?? 92);
    light = mono ? (mono === 'white' ? 96 : 12) : (input.l ?? 62);
    pos = input.pos ?? (mono ? toRangeValue(hue, mono) : clampHue(hue));
  }
  const cleanHue = clampHue(hue);

  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    if (root.getAttribute('data-skin') === 'chrome') { // DINO-077: Chrome chỉ có đen, trắng, bạc
      root.setAttribute('data-accent', 'white');
      root.style.setProperty('--s', '0%');
      root.style.setProperty('--l', '92%');
      for (const prop of ['--tint', '--brand', '--brand-ink', '--btn-grad', '--btn-fg']) root.style.removeProperty(prop);
      syncTintGradient(cleanHue, 'white', 0, 92);
      return { hue: cleanHue, mono, s: sat, l: light, pos };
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
      // DINO-052: Đỏ DINOMET mặc định dùng bộ màu "đỏ crimson + bạc chrome" theo logo mới (không còn cam)
      if (cleanHue === DEFAULT_HUE && sat === 92 && light === 62) root.setAttribute('data-accent', 'dinomet');
      else root.removeAttribute('data-accent');
      root.style.setProperty('--s', `${sat}%`);
      const cssL = isLight ? (sat < 92 || light !== 62 ? Math.max(16, Math.min(86, light)) : 46) : light;
      root.style.setProperty('--l', `${cssL}%`);
    }

    if (isLight && !mono) {
      const t = computeLightAccentTokens(cleanHue, mono, sat, sat < 92 || light !== 62 ? light : 46);
      root.style.setProperty('--tint', t.tint);
      root.style.setProperty('--brand', t.brand);
      root.style.setProperty('--brand-ink', t.tint);
      // DINO-052: Đỏ DINOMET ở nền sáng: nút crimson → đỏ rượu (không pha cam)
      const dino = root.getAttribute('data-accent') === 'dinomet';
      root.style.setProperty('--btn-grad', dino ? 'linear-gradient(135deg, #C8172B, #7A1020)' : `linear-gradient(135deg, ${t.btn1}, ${t.btn2})`);
      root.style.setProperty('--btn-fg', t.btnFg);
    } else if (!isLight && !mono) {
      root.style.removeProperty('--brand');
      root.style.removeProperty('--btn-grad');
      if (sat !== 92 || light !== 62) {
        let tintL = Math.max(light + 12, 54);
        while (tintL < 96 && contrastRatio(hslToHex(cleanHue, sat, tintL), '#121216') < 4.6) {
          tintL += 2;
        }
        const darkTint = hslToHex(cleanHue, sat, Math.min(96, tintL));
        const a1Hex = hslToHex(cleanHue, sat, light);
        const fg = contrastRatio('#ffffff', a1Hex) >= 4.5 ? '#ffffff' : '#111114';
        root.style.setProperty('--tint', darkTint);
        root.style.setProperty('--brand-ink', darkTint);
        root.style.setProperty('--btn-fg', fg);
      } else {
        const a1Hex = hslToHex(cleanHue, sat, light);
        const fg = contrastRatio('#ffffff', a1Hex) >= 4.5 ? '#ffffff' : '#111114';
        root.style.removeProperty('--tint');
        root.style.removeProperty('--brand-ink');
        if (fg !== '#ffffff') root.style.setProperty('--btn-fg', fg);
        else root.style.removeProperty('--btn-fg');
      }
    } else {
      root.style.removeProperty('--tint');
      root.style.removeProperty('--brand');
      root.style.removeProperty('--brand-ink');
      root.style.removeProperty('--btn-grad');
      root.style.removeProperty('--btn-fg');
    }
    syncTintGradient(cleanHue, mono, sat, isLight ? 46 : light);
  }
  return { hue: cleanHue, mono, s: sat, l: light, pos };
}

export function setAccent(input) {
  const res = applyAccent(input);
  try {
    if (!res.mono || (input && typeof input === 'object' && input.hue !== undefined)) {
      localStorage.setItem(HUE_KEY, String(res.hue));
    }
    localStorage.setItem(MONO_KEY, res.mono);
    if (!res.mono && res.pos !== null && (res.pos < 0 || res.pos > 359)) {
      localStorage.setItem(ACCENT_POS_KEY, String(res.pos));
    } else {
      localStorage.removeItem(ACCENT_POS_KEY);
    }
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
  const chrome = typeof document !== 'undefined' && document.documentElement?.getAttribute('data-skin') === 'chrome';
  const resolved = chrome ? 'dark' : resolveTheme(mode, now); // Chrome luôn nền đen
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.setAttribute('data-theme', resolved);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', chrome ? '#000000' : (resolved === 'light' ? '#f5f3f1' : '#08080b'));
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
  // Khi đổi skin (Chrome / Cổ điển): áp lại bảng màu phù hợp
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
  const { hue: h, mono, pos, s, l } = getAccent();
  const mode = getThemeMode();
  const cls = opts?.flat ? 'menu-section' : 'card';
  const isPureHue = !mono && s === 92 && l === 62;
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
      <div class="row" data-tour="theme-accents" style="gap:10px;margin-top:10px;flex-wrap:wrap">
        ${QUICK_SWATCHES.map((sw) => {
          if (sw.mono) {
            return `<button type="button" class="swatch" data-mono="${sw.mono}" aria-label="Màu ${sw.name}" aria-pressed="${mono === sw.mono}" style="background:${sw.hex}"></button>`;
          }
          const bg = sw.hue === DEFAULT_HUE
            ? 'linear-gradient(135deg,#ff3b30,#ff9500)'
            : `linear-gradient(135deg,${sw.hex},hsl(${(sw.hue + 32) % 360} 92% 62%))`;
          return `<button type="button" class="swatch" data-hue="${sw.hue}" aria-label="Màu ${sw.name}" aria-pressed="${isPureHue && sw.hue === h}" style="background:${bg}"></button>`;
        }).join('')}
      </div>
      <label class="small muted" style="display:block;margin-top:10px">Kéo chọn màu (Trắng → dải màu →\u00A0Đen)
        <input type="range" class="hue-range" min="${RANGE_MIN}" max="${RANGE_MAX}" step="1" value="${toRangeValue(h, mono, pos)}" aria-label="Sắc độ màu giao diện"></label>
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

  // Xử lý chọn màu (dải liên tục HSL + chấm chọn nhanh)
  const range = box.querySelector('.hue-range');
  const swatches = box.querySelectorAll('.swatch');
  const mark = ({ hue, mono, s = 92, l = 62 }) => swatches.forEach((b) => {
    const isPureHue = !mono && s === 92 && l === 62;
    const on = b.dataset.mono ? b.dataset.mono === mono : (isPureHue && Math.abs(Number(b.dataset.hue) - hue) < 3);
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
        : setAccent({ hue: Number(b.dataset.hue), mono: '', s: 92, l: 62, pos: Number(b.dataset.hue) });
      if (range) range.value = String(toRangeValue(state.hue, state.mono, state.pos));
      mark(state);
    };
  });
}
