// DINO-025a — Màn mở đầu DINOMET (2,8s, mỗi lần mở app trong tab dùng sessionStorage)
// Chế độ:
// - prefers-reduced-motion → skip
// - Đã hiện trong phiên (sessionStorage dcoach_intro_shown) → skip
// - Âm thanh tắt → silent (chạy luôn không tiếng, không cần chạm)
// - Âm thanh bật (kể cả chưa đăng nhập) → tap_gate ("Chạm để vào" + nút "Bỏ qua") → chạm để phát tiếng + chạy animation

import { playSfx, soundOn } from './sfx.js';
import { getSkin } from './skin.js';
import { dinoMarkUri } from './pixelArt.js';

export const INTRO_KEY = 'dcoach_intro_shown';
const LEGACY_DAY_KEY = 'dcoach_intro_day';
const WORD = 'DINOMET';
const SUBTEXT = 'METRIC-DRIVEN COACHING';
const METRICS = [['BPM', 142], ['KG', 120], ['KM', 21.1], ['RPE', 8]];
export const INTRO_DURATION_MS = 2800; // coach/sfx/intro.mp3 = 2.4s (< 2.5s) → animation 2.8s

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

function buildIntroStageHtml() {
  const wordHtml = [...WORD]
    .map((ch, i) => `<span class="intro-ch" style="--i:${i}">${ch}</span>`)
    .join('');
  const markSrc = getSkin() === 'pixel' ? dinoMarkUri() : '/coach/icons/logo-mark.png';
  return `
    <div class="intro-grid"></div>
    <div class="intro-scan"></div>
    <div class="intro-core" id="introCore">
      <div class="intro-logo-wrap">
        <div class="intro-flash"></div>
        <div class="intro-ring intro-ring--1"></div>
        <div class="intro-ring intro-ring--2"></div>
        <div class="intro-logo">
          <img class="intro-slice intro-slice--r" src="${markSrc}" alt="" data-art-fixed width="96" height="88">
          <img class="intro-slice intro-slice--g" src="${markSrc}" alt="" data-art-fixed width="96" height="88">
          <img class="intro-slice intro-slice--b" src="${markSrc}" alt="DINOMET" data-art-fixed width="96" height="88">
        </div>
      </div>
      <div class="intro-word" aria-label="${WORD}">${wordHtml}</div>
      <div class="intro-sub">${SUBTEXT}</div>
      <div class="intro-metrics">${METRICS.map(([k]) => `<span><b class="num" data-k="${k}">0</b><i>${k}</i></span>`).join('')}</div>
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
      setTimeout(() => { el.remove(); resolve(true); }, 300);
    };

    const runAnimation = (withAudio) => {
      el.className = 'intro-running';
      el.setAttribute('aria-hidden', 'true');
      el.removeAttribute('role');
      el.removeAttribute('tabindex');
      el.removeAttribute('aria-label');
      el.innerHTML = buildIntroStageHtml();

      if (withAudio) {
        // Phát ngay trong tick chạm (cần cho iOS/Safari)
        playSfx('ui-intro', { volume: 0.9, delay: 0 });
      }

      // Rung nhẹ 120ms đúng nhịp logo đập (~1.2s)
      after(() => { el.classList.add('intro-shake'); }, 1180);
      after(() => { el.classList.remove('intro-shake'); }, 1310);

      // Chạy chỉ số từ 1,3s kéo dài 1,2s (1,3s → 2,5s) rồi khóa số chuẩn
      after(() => {
        const t0 = performance.now();
        const dur = 1200;
        const tick = (t) => {
          if (finished) return;
          const p = Math.min(1, (t - t0) / dur);
          for (const [k, v] of METRICS) {
            const b = el.querySelector(`[data-k="${k}"]`);
            if (!b) continue;
            const val = p < 1 ? v * (0.35 + Math.random() * 0.95) : v;
            b.textContent = Number.isInteger(v) ? Math.round(val) : val.toFixed(1).replace('.', ',');
          }
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, 1280);

      // 2.4s bắt đầu thu nhỏ + fade; 2.8s kết thúc hoàn toàn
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
      el.className = 'intro-gate';
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', 'Chạm để vào DINOMET và bật âm thanh chào');
      el.innerHTML = `
        <div class="intro-grid intro-grid--idle"></div>
        <button type="button" class="btn btn--ghost small intro-skip" id="introSkip">Bỏ qua</button>
        <div class="intro-gate-core">
          <div class="intro-logo intro-logo--breathe">
            <img src="${getSkin() === 'pixel' ? dinoMarkUri() : '/coach/icons/logo-mark.png'}" alt="DINOMET" data-art-fixed width="96" height="88">
          </div>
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
