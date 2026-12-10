// DINO-025a / DINO-046 — Màn mở đầu DINOMET (2,8s, 1 lần mỗi phiên bằng sessionStorage)
// Chế độ:
// - prefers-reduced-motion → skip (khi chạy trực tiếp hoặc CSS reduced-motion: hiện tĩnh mờ vào 400ms)
// - Đã hiện trong phiên (sessionStorage dcoach_intro_shown) → skip
// - Âm thanh tắt → silent (chạy luôn không tiếng, không cần chạm)
// - Âm thanh bật (kể cả chưa đăng nhập) → tap_gate ("Chạm để vào" + nút "Bỏ qua") → chạm để phát tiếng + chạy animation

import { playSfx, soundOn } from './sfx.js';
import { getSkin } from './skin.js';
import { DINO_ICON_ROWS, PX_PALETTE, dinoMarkUri } from './pixelArt.js';

export const INTRO_KEY = 'dcoach_intro_shown';
const LEGACY_DAY_KEY = 'dcoach_intro_day';
const WORD = 'DINOMET';
const SUBTEXT = 'METRIC-DRIVEN COACHING';
export const INTRO_DURATION_MS = 2800; // coach/sfx/intro.mp3 = 2.4s (< 2.5s) → animation 2.8s

// Nguồn vector trích từ coach/icons/source/dinomet-mark.svg
export const DINOMET_MARK_VIEWBOX = '-2 -0.5 104 96.5';
export const DINOMET_MARK_CLIP = { x: -20, y: 3.4, width: 140, height: 93.3 };
export const DINOMET_MARK_PATHS = {
  d: 'M22.23 33L8.75 8.50H53.55A41.50 41.50 0 0 1 53.55 91.60H29.75L39.29 74.25',
  m: 'M-22.35 140L33.75 38.0L48.88 65.5L64.01 38.0L77.21 62.0',
};

function isReducedMotion() {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Quyết định chế độ intro: 'skip' | 'silent' | 'tap_gate'.
 * Tách hàm thuần để dễ unit test.
 */
export function resolveIntroMode({
  soundEnabled = soundOn(),
  reducedMotion = isReducedMotion(),
  sessionStore = (typeof sessionStorage !== 'undefined' ? sessionStorage : null),
} = {}) {
  if (reducedMotion) return 'skip';
  try {
    if (sessionStore && sessionStore.getItem(INTRO_KEY) === '1') return 'skip';
  } catch { /* */ }
  return soundEnabled ? 'tap_gate' : 'silent';
}

export function shouldShowIntro(opts = {}) {
  return resolveIntroMode(opts) !== 'skip';
}

export function buildIntroMarkSvg({
  animated = true,
  clipId = 'introMarkClip',
  size = { w: 96, h: 88 },
  cls = '',
} = {}) {
  const pl = animated ? ' pathLength="100"' : '';
  const clsM = animated ? 'intro-mark-m' : 'intro-mark-m intro-mark--static';
  const clsD = animated ? 'intro-mark-d' : 'intro-mark-d intro-mark--static';
  return `<svg class="intro-mark-svg${cls ? ` ${cls}` : ''}" viewBox="${DINOMET_MARK_VIEWBOX}" width="${size.w}" height="${size.h}" role="img" aria-label="DINOMET" data-art-fixed>
    <defs><clipPath id="${clipId}"><rect x="${DINOMET_MARK_CLIP.x}" y="${DINOMET_MARK_CLIP.y}" width="${DINOMET_MARK_CLIP.width}" height="${DINOMET_MARK_CLIP.height}"/></clipPath></defs>
    <g clip-path="url(#${clipId})" fill="none" stroke="currentColor" stroke-width="10.2" stroke-miterlimit="20">
      <path class="${clsM}"${pl} d="${DINOMET_MARK_PATHS.m}"/>
      <path class="${clsD}"${pl} d="${DINOMET_MARK_PATHS.d}"/>
    </g>
  </svg>`;
}

export function buildPixelIntroMarkSvg({ animated = true } = {}) {
  const rects = [];
  const rows = DINO_ICON_ROWS;
  const cols = rows[0]?.length || 24;
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const fill = PX_PALETTE[row[x]];
      if (!fill) continue;
      const delay = animated ? 300 + Math.round((x / Math.max(1, cols - 1)) * 820) : 0;
      const style = animated ? ` style="--d:${delay}ms"` : '';
      const cls = animated ? ' class="intro-px-cell"' : ' class="intro-px-cell intro-px-cell--static"';
      rects.push(`<rect${cls} x="${x}" y="${y}" width="1" height="1" fill="${fill}"${style}/>`);
    }
  }
  return `<svg class="intro-px-svg" viewBox="0 0 ${cols} ${rows.length}" width="88" height="88" shape-rendering="crispEdges" role="img" aria-label="DINOMET" data-art-fixed>${rects.join('')}</svg>`;
}

export function buildIntroStageHtml({
  skin = getSkin(),
  reducedMotion = isReducedMotion(),
} = {}) {
  const wordHtml = [...WORD]
    .map((ch, i) => `<span class="intro-ch" style="--i:${i}">${ch}</span>`)
    .join('');
  const animated = !reducedMotion;
  const logoInner = skin === 'pixel'
    ? buildPixelIntroMarkSvg({ animated })
    : `${buildIntroMarkSvg({ animated, clipId: 'introMarkClip' })}${animated ? '<span class="intro-sheen" aria-hidden="true"></span>' : ''}`;

  return `
    <div class="intro-bottom-glow" aria-hidden="true"></div>
    <div class="intro-core${reducedMotion ? ' intro-core--reduced' : ''}" id="introCore">
      <div class="intro-logo-wrap">
        <div class="intro-glow" aria-hidden="true"></div>
        <div class="intro-logo">${logoInner}</div>
      </div>
      <div class="intro-word" aria-label="${WORD}">${wordHtml}</div>
      <div class="intro-sub">${SUBTEXT}</div>
    </div>`;
}

export function showIntro({ hasSession = false } = {}) {
  if (typeof document === 'undefined') return Promise.resolve(false);
  try { localStorage.removeItem(LEGACY_DAY_KEY); } catch { /* */ }

  const mode = resolveIntroMode({ hasSession });
  if (mode === 'skip') return Promise.resolve(false);

  try { sessionStorage.setItem(INTRO_KEY, '1'); } catch { /* */ }

  const el = document.createElement('div');
  el.id = 'introSplash';
  document.body.appendChild(el);

  let finished = false;
  let timers = [];
  const after = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
  const clearAll = () => { timers.forEach(clearTimeout); timers = []; };

  return new Promise((resolve) => {
    const finishEarly = () => {
      if (finished) return;
      finished = true;
      clearAll();
      el.classList.add('intro-out');
      setTimeout(() => { el.remove(); resolve(true); }, 350);
    };

    const runAnimation = (withAudio) => {
      const reduced = isReducedMotion();
      el.className = reduced ? 'intro-running intro-reduced' : 'intro-running';
      el.setAttribute('aria-hidden', 'true');
      el.removeAttribute('role');
      el.removeAttribute('tabindex');
      el.removeAttribute('aria-label');
      el.innerHTML = buildIntroStageHtml({ skin: getSkin(), reducedMotion: reduced });

      if (withAudio) {
        // Phát ngay trong tick chạm (cần cho iOS/Safari)
        playSfx('ui-intro', { volume: 0.9, delay: 0 });
      }

      // 2.4s bắt đầu mờ dần vào app; 2.8s kết thúc hoàn toàn
      after(() => {
        if (finished) return;
        el.classList.add('intro-out');
      }, 2400);
      after(() => {
        if (finished) return;
        finished = true;
        clearAll();
        el.remove();
        resolve(true);
      }, INTRO_DURATION_MS);

      el.onclick = () => finishEarly();
    };

    if (mode === 'tap_gate') {
      const skin = getSkin();
      const gateLogo = skin === 'pixel'
        ? `<img src="${dinoMarkUri()}" alt="DINOMET" data-art-fixed width="88" height="88">`
        : buildIntroMarkSvg({ animated: false, clipId: 'introGateClip' });

      el.className = 'intro-gate';
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', 'Chạm để vào DINOMET và bật âm thanh chào');
      el.innerHTML = `
        <div class="intro-bottom-glow" aria-hidden="true"></div>
        <button type="button" class="btn btn--ghost small intro-skip" id="introSkip">Bỏ qua</button>
        <div class="intro-gate-core">
          <div class="intro-logo intro-logo--breathe">${gateLogo}</div>
          <div class="intro-tap-hint">Chạm để vào</div>
        </div>`;

      const skipBtn = el.querySelector('#introSkip');
      skipBtn.onclick = (e) => {
        e.stopPropagation();
        finishEarly();
      };
      const startWithTap = () => {
        if (el.dataset.started) return;
        el.dataset.started = '1';
        el.onclick = null;
        el.onkeydown = null;
        runAnimation(true);
      };
      el.onclick = startWithTap;
      el.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startWithTap(); }
      };
      return;
    }

    runAnimation(false);
  });
}
