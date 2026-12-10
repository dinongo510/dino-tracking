// DINO-050 — Ăn mừng kỷ lục cá nhân (PR) skin Neon: logo D–M "ngoạm" một cái + rung + âm ui-pr.
// Overlay tự đóng sau 1,8s, bấm để đóng. Không dùng <dialog>. prefers-reduced-motion: chỉ hiện chữ.
import { esc } from '../ui.js';

const P_M = 'M-22.35 140L33.75 38.0L48.88 65.5L64.01 38.0L77.21 62.0';
const P_UP = 'M22.23 33L8.75 8.50H53.55A41.50 41.50 0 0 1 95.05 50.05';
const P_LO = 'M95.05 50.05A41.50 41.50 0 0 1 53.55 91.60H29.75L39.29 74.25';

/** PR theo 1RM ước tính: phải có lịch sử (>0) và vượt mức cao nhất trước đó. */
export function isPR(e1rmNow, prevMax) {
  return Number(prevMax) > 0 && Number(e1rmNow) > Number(prevMax) + 1e-9;
}

export function prBiteHtml({ title, detail }) {
  return `<div id="prBite" class="pr-bite" role="status" aria-live="polite">
    <div class="pr-bite__glow"></div>
    <svg class="pr-bite__mark" viewBox="-2 -0.5 104 96.5" width="132" height="122" aria-hidden="true">
      <defs><clipPath id="prBiteClip"><rect x="-30" y="3.4" width="160" height="93.3"/></clipPath>
        <linearGradient id="prBiteMetal" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#e6e6eb"/><stop offset=".52" stop-color="#a3a3ad"/><stop offset=".62" stop-color="#f3f3f6"/><stop offset="1" stop-color="#8a8a95"/></linearGradient></defs>
      <g fill="none" stroke="url(#prBiteMetal)" stroke-width="10.2" stroke-miterlimit="20">
        <path d="${P_M}" clip-path="url(#prBiteClip)"/>
        <path class="pr-bite__up" d="${P_UP}"/>
        <path class="pr-bite__lo" d="${P_LO}"/>
      </g>
    </svg>
    <div class="pr-bite__title">${esc(title || 'KỶ LỤC MỚI')}</div>
    ${detail ? `<div class="pr-bite__detail">${esc(detail)}</div>` : ''}
  </div>`;
}

let closeTimer = null;
export function showPrBite({ title = 'KỶ LỤC MỚI', detail = '', ms = 1800 } = {}) {
  if (typeof document === 'undefined') return null;
  document.getElementById('prBite')?.remove();
  clearTimeout(closeTimer);
  document.body.insertAdjacentHTML('beforeend', prBiteHtml({ title, detail }));
  const el = document.getElementById('prBite');
  const close = () => { clearTimeout(closeTimer); el?.classList.add('pr-bite--out'); setTimeout(() => el?.remove(), 260); };
  el.addEventListener('click', close);
  closeTimer = setTimeout(close, ms);
  return el;
}
