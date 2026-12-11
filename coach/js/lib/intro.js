// DINO-025a / DINO-046 / DINO-047 — Màn mở đầu DINOMET (Neon dùng video MP4, Pixel giữ 8-bit 046)
// Chế độ:
// - prefers-reduced-motion → skip (khi chạy trực tiếp: hiện poster tĩnh 1,2s rồi mờ vào app, không tạo video)
// - Đã hiện trong phiên (sessionStorage dcoach_intro_shown) → skip
// - Âm thanh tắt → silent (video muted autoplay, không cần chạm)
// - Âm thanh bật (kể cả chưa đăng nhập) → tap_gate (poster đầy đủ + "Chạm để vào" + nút "Bỏ qua") → chạm để phát có tiếng

import { playSfx, soundOn } from './sfx.js';
import { getSkin } from './skin.js';
import { DINO_INTRO_ROWS, PX_PALETTE } from './pixelArt.js';

export const INTRO_KEY = 'dcoach_intro_shown';
const LEGACY_DAY_KEY = 'dcoach_intro_day';
const WORD = 'DINOMET';
const SUBTEXT = 'METRIC-DRIVEN COACHING';
export const INTRO_DURATION_MS = 6200;
export const PIXEL_INTRO_DURATION_MS = 2800;
export const INTRO_FALLBACK_TIMEOUT_MS = 7000;
export const INTRO_POSTER_HOLD_MS = 1200;
export const INTRO_FADE_MS = 350;
export const INTRO_VIDEO_SRC = '/coach/media/dinomet-intro.mp4';
export const INTRO_POSTER_SRC = '/coach/media/dinomet-intro-poster.jpg';

// Nguồn vector trích từ coach/icons/source/dinomet-mark.svg (dùng cho nền đăng nhập auth.js)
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
  const rows = DINO_INTRO_ROWS; // DINO-052: lưới 34x32 quét từ logo vector, đủ nét M + D
  const cols = rows[0]?.length || 34;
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
  return `<svg class="intro-px-svg" viewBox="0 0 ${cols} ${rows.length}" width="104" height="98" shape-rendering="crispEdges" role="img" aria-label="DINOMET" data-art-fixed>${rects.join('')}</svg>`;
}

export function buildIntroPosterHtml({ breathe = false } = {}) {
  // DINO-052: breathe = tap_gate (logo nhỏ + tối); static = poster giữ lại khi giảm chuyển động
  const cls = breathe ? 'intro-poster-stage intro-poster-stage--breathe intro-poster-stage--gate' : 'intro-poster-stage intro-poster-stage--static';
  return `
    <div class="${cls}" aria-hidden="true">
      ${breathe ? '<div class="intro-poster-glow"></div>' : ''}
      <img class="intro-poster-img" src="${INTRO_POSTER_SRC}" alt="DINOMET" data-art-fixed>
    </div>`;
}

export function buildIntroGateHtml({ skin = getSkin() } = {}) {
  if (skin === 'pixel') {
    return `
      <button type="button" class="btn btn--ghost small intro-skip" id="introSkip">Bỏ qua</button>
      <div class="intro-gate-core">
        <div class="intro-logo intro-logo--breathe">${buildPixelIntroMarkSvg({ animated: false })}</div>
        <div class="intro-tap-hint">Chạm để vào</div>
      </div>`;
  }
  return `
    <video class="intro-video intro-video--waiting" id="introVideo" src="${INTRO_VIDEO_SRC}" poster="${INTRO_POSTER_SRC}" playsinline webkit-playsinline preload="auto"></video>
    ${buildIntroPosterHtml({ breathe: true })}
    <button type="button" class="btn btn--ghost small intro-skip" id="introSkip">Bỏ qua</button>
    <div class="intro-tap-overlay">
      <div class="intro-tap-hint">Chạm để vào</div>
    </div>`;
}

export function buildIntroStageHtml({
  skin = getSkin(),
  reducedMotion = isReducedMotion(),
  muted = true,
} = {}) {
  if (skin === 'pixel') {
    const wordHtml = [...WORD]
      .map((ch, i) => `<span class="intro-ch" style="--i:${i}">${ch}</span>`)
      .join('');
    const animated = !reducedMotion;
    return `
      <div class="intro-core${reducedMotion ? ' intro-core--reduced' : ''}" id="introCore">
        <div class="intro-logo-wrap">
          <div class="intro-glow" aria-hidden="true"></div>
          <div class="intro-logo">${buildPixelIntroMarkSvg({ animated })}</div>
        </div>
        <div class="intro-word" aria-label="${WORD}">${wordHtml}</div>
        <div class="intro-sub">${SUBTEXT}</div>
      </div>`;
  }

  if (reducedMotion) {
    return buildIntroPosterHtml({ breathe: false });
  }

  return `
    <button type="button" class="btn btn--ghost small intro-skip" id="introSkip">Bỏ qua</button>
    <video class="intro-video" id="introVideo" src="${INTRO_VIDEO_SRC}" poster="${INTRO_POSTER_SRC}" playsinline webkit-playsinline preload="auto"${muted ? ' muted' : ''}></video>`;
}

export function showIntro({ hasSession = false } = {}) {
  if (typeof document === 'undefined') return Promise.resolve(false);
  try { localStorage.removeItem(LEGACY_DAY_KEY); } catch { /* */ }

  const mode = resolveIntroMode({ hasSession });
  if (mode === 'skip') return Promise.resolve(false);

  try { sessionStorage.setItem(INTRO_KEY, '1'); } catch { /* */ }

  const skin = getSkin();
  const el = document.createElement('div');
  el.id = 'introSplash';
  document.body.appendChild(el);

  let finished = false;
  let timers = [];
  const after = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
  const clearAll = () => { timers.forEach(clearTimeout); timers = []; };

  return new Promise((resolve) => {
    const stopVideo = () => {
      const vid = el.querySelector('#introVideo');
      if (vid) {
        try { vid.pause(); } catch { /* */ }
      }
    };

    const fadeOutAndClose = () => {
      if (finished) return;
      finished = true;
      clearAll();
      stopVideo();
      el.classList.add('intro-out');
      setTimeout(() => { el.remove(); resolve(true); }, INTRO_FADE_MS);
    };

    const runPixelAnimation = (withAudio) => {
      const reduced = isReducedMotion();
      el.className = reduced ? 'intro-running intro-reduced' : 'intro-running';
      el.setAttribute('aria-hidden', 'true');
      el.removeAttribute('role');
      el.removeAttribute('tabindex');
      el.removeAttribute('aria-label');
      el.innerHTML = buildIntroStageHtml({ skin: 'pixel', reducedMotion: reduced });

      if (withAudio) {
        // Phát ngay trong tick chạm (cần cho iOS/Safari)
        playSfx('ui-intro', { volume: 0.9, delay: 0 });
      }

      after(() => {
        if (!finished) el.classList.add('intro-out');
      }, 2400);
      after(() => {
        if (finished) return;
        finished = true;
        clearAll();
        el.remove();
        resolve(true);
      }, PIXEL_INTRO_DURATION_MS);

      el.onclick = () => fadeOutAndClose();
    };

    const runNeonVideo = ({ withAudio, existingVideo = null }) => {
      const reduced = isReducedMotion();
      el.className = reduced ? 'intro-running intro-reduced' : 'intro-running';
      el.setAttribute('aria-hidden', 'true');
      el.removeAttribute('role');
      el.removeAttribute('tabindex');
      el.removeAttribute('aria-label');

      if (reduced) {
        el.innerHTML = buildIntroStageHtml({ skin: 'neon', reducedMotion: true });
        after(fadeOutAndClose, INTRO_POSTER_HOLD_MS);
        el.onclick = fadeOutAndClose;
        return;
      }

      let video = existingVideo;
      if (video) {
        // Đã gắn sẵn trong tap_gate -> bỏ lớp poster chờ và bật hiện video
        el.querySelector('.intro-poster-stage')?.remove();
        el.querySelector('.intro-tap-overlay')?.remove();
        video.classList.remove('intro-video--waiting');
      } else {
        el.innerHTML = buildIntroStageHtml({ skin: 'neon', reducedMotion: false, muted: !withAudio });
        video = el.querySelector('#introVideo');
      }

      const skipBtn = el.querySelector('#introSkip');
      if (skipBtn) {
        skipBtn.onclick = (e) => {
          e.stopPropagation();
          fadeOutAndClose();
        };
      }
      el.onclick = () => fadeOutAndClose();

      let fallbackStarted = false;
      const enterPosterFallback = () => {
        if (finished || fallbackStarted) return;
        fallbackStarted = true;
        clearAll();
        stopVideo();
        el.innerHTML = buildIntroPosterHtml({ breathe: false });
        after(fadeOutAndClose, INTRO_POSTER_HOLD_MS);
      };

      if (!video) {
        enterPosterFallback();
        return;
      }

      video.addEventListener('ended', fadeOutAndClose, { once: true });
      video.addEventListener('error', enterPosterFallback, { once: true });
      after(enterPosterFallback, INTRO_FALLBACK_TIMEOUT_MS);

      try {
        if (withAudio) {
          try { video.currentTime = 0; } catch { /* */ }
          video.muted = false;
        } else {
          video.muted = true;
        }
        const p = video.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => enterPosterFallback());
        }
      } catch {
        enterPosterFallback();
      }
    };

    if (mode === 'tap_gate') {
      el.className = 'intro-gate';
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', 'Chạm để vào DINOMET và bật âm thanh chào');
      el.innerHTML = buildIntroGateHtml({ skin });

      const skipBtn = el.querySelector('#introSkip');
      skipBtn.onclick = (e) => {
        e.stopPropagation();
        fadeOutAndClose();
      };
      const startWithTap = () => {
        if (el.dataset.started) return;
        el.dataset.started = '1';
        el.onclick = null;
        el.onkeydown = null;
        if (skin === 'pixel') {
          runPixelAnimation(true);
        } else {
          const vid = el.querySelector('#introVideo');
          runNeonVideo({ withAudio: true, existingVideo: vid });
        }
      };
      el.onclick = startWithTap;
      el.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startWithTap(); }
      };
      return;
    }

    if (skin === 'pixel') runPixelAnimation(false);
    else runNeonVideo({ withAudio: false });
  });
}
