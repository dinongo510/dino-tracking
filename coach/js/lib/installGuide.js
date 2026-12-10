// DINO-036 — Hướng dẫn cài đặt DINOMET lên màn hình chính (iPhone Safari + Android Chrome)
import { icon } from '../ui.js';

export const INSTALL_GUIDE_SEEN_KEY = 'dcoach_install_guide_seen';

export function isStandaloneMode({
  navStandalone = (typeof navigator !== 'undefined' ? navigator.standalone === true : false),
  matchMediaFn = (typeof window !== 'undefined' ? window.matchMedia?.bind(window) : null),
} = {}) {
  if (navStandalone) return true;
  try {
    return matchMediaFn?.('(display-mode: standalone)')?.matches === true;
  } catch {
    return false;
  }
}

export function shouldAutoShowInstallGuide({
  role = null,
  store = (typeof localStorage !== 'undefined' ? localStorage : null),
  standalone = isStandaloneMode(),
} = {}) {
  if (role !== 'client' || standalone) return false;
  try {
    return store?.getItem(INSTALL_GUIDE_SEEN_KEY) !== '1';
  } catch {
    return false;
  }
}

export function markInstallGuideSeen(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { store?.setItem(INSTALL_GUIDE_SEEN_KEY, '1'); } catch { /* */ }
}

function iosIllustrationSvg() {
  return `
    <svg width="72" height="56" viewBox="0 0 72 56" fill="none" aria-hidden="true" style="flex:none">
      <rect x="2" y="2" width="68" height="52" rx="10" fill="var(--surface-2)" stroke="var(--line)"/>
      <rect x="18" y="10" width="36" height="36" rx="6" stroke="var(--tint)" stroke-width="2"/>
      <path d="M36 28V14M30 20l6-6 6 6" stroke="var(--tint)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M26 38h20" stroke="var(--muted)" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
}

function androidIllustrationSvg() {
  return `
    <svg width="72" height="56" viewBox="0 0 72 56" fill="none" aria-hidden="true" style="flex:none">
      <rect x="2" y="2" width="68" height="52" rx="10" fill="var(--surface-2)" stroke="var(--line)"/>
      <rect x="16" y="10" width="40" height="36" rx="6" stroke="var(--line)"/>
      <circle cx="48" cy="18" r="2" fill="var(--tint)"/>
      <circle cx="48" cy="24" r="2" fill="var(--tint)"/>
      <circle cx="48" cy="30" r="2" fill="var(--tint)"/>
      <path d="M22 36h22" stroke="var(--muted)" stroke-width="2" stroke-linecap="round"/>
      <path d="M31 24l4 4 7-7" stroke="var(--ok)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
}

export function openInstallGuideSheet({ auto = false } = {}) {
  if (typeof document === 'undefined') return;
  document.getElementById('installGuideOverlay')?.remove();
  markInstallGuideSeen();
  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const ov = document.createElement('div');
  ov.id = 'installGuideOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Cài DINOMET lên màn hình chính');
  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <span class="row" style="gap:8px;align-items:center">
          <span style="color:var(--tint)">${icon('smartphone', 18)}</span>
          <strong style="font-size:16px">Cài DINOMET lên màn hình chính</strong>
        </span>
        <button type="button" class="btn btn--ghost small" id="btnInstallClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body stack" style="gap:10px">
        ${auto ? '<p class="small muted" style="margin:0">Cài DINOMET ra màn hình chính để mở toàn màn hình nhanh như app thật và nhận thông báo nhắc tập trên iPhone.</p>' : ''}
        <div class="card stack" style="margin:0;gap:10px">
          <strong style="color:var(--tint)">iPhone / iPad (Safari)</strong>
          <div class="row" style="gap:12px;align-items:center">
            ${iosIllustrationSvg()}
            <ol class="small muted" style="margin:0;padding-left:18px;line-height:1.55">
              <li>Mở trang này bằng trình duyệt <strong>Safari</strong>.</li>
              <li>Bấm nút <strong>Chia sẻ</strong> (ô vuông mũi tên lên) ở thanh dưới.</li>
              <li>Chọn <strong>Thêm vào MH chính</strong> → bấm <strong>Thêm</strong>.</li>
              <li>Mở lại DINOMET từ biểu tượng ngoài màn hình chính để bật được thông báo đẩy (iOS 16.4+).</li>
            </ol>
          </div>
        </div>
        <div class="card stack" style="margin:0;gap:10px">
          <strong>Android (Chrome)</strong>
          <div class="row" style="gap:12px;align-items:center">
            ${androidIllustrationSvg()}
            <ol class="small muted" style="margin:0;padding-left:18px;line-height:1.55">
              <li>Mở trang bằng trình duyệt <strong>Chrome</strong>.</li>
              <li>Bấm nút menu <strong>⋮</strong> ở góc trên bên phải.</li>
              <li>Chọn <strong>Cài đặt ứng dụng</strong> (hoặc <em>Thêm vào Màn hình chính</em>) → <strong>Cài đặt</strong>.</li>
            </ol>
          </div>
        </div>
        <button type="button" class="btn btn--primary btn--block sheet-cta" id="btnInstallDone">Đã hiểu</button>
      </div>
    </div>`;
  document.body.appendChild(ov);

  const close = () => {
    ov.remove();
    document.body.style.overflow = prevOv;
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  ov.querySelector('#btnInstallClose').onclick = close;
  ov.querySelector('#btnInstallDone').onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };
  document.addEventListener('keydown', onKey);
}
