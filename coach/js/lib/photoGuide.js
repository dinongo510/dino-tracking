// DINO-064 — Hướng dẫn 5 bước chụp ảnh tiến độ chuẩn (SVG đơn giản, không emoji)
import { esc, icon } from '../ui.js';

export const PHOTO_GUIDE_KEY = 'dcoach_photo_guide_seen';

export function hasSeenPhotoGuide(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { return store?.getItem(PHOTO_GUIDE_KEY) === '1'; } catch { return false; }
}

export function markPhotoGuideSeen(store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { store?.setItem(PHOTO_GUIDE_KEY, '1'); } catch { /* */ }
}

const SVG_ATTR = 'viewBox="0 0 80 64" width="68" height="54" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const PHOTO_GUIDE_STEPS = [
  {
    id: 'distance',
    title: '1. Đặt máy cách 2–2,5 m, ngang hông/ngực',
    desc: 'Dựng thẳng điện thoại trên giá đỡ hoặc kệ ngang tầm hông–ngực, lấy trọn từ đầu tới mắt cá.',
    svg: `<svg ${SVG_ATTR}>
      <rect x="6" y="22" width="12" height="20" rx="2"/>
      <line x1="12" y1="42" x2="8" y2="56"/><line x1="12" y1="42" x2="16" y2="56"/>
      <path d="M22 33h30m-5-4 5 4-5 4m-20-4-5 4 5 4" stroke-dasharray="3 2"/>
      <circle cx="64" cy="14" r="5"/>
      <path d="M56 26c0-4 3-6 8-6s8 2 8 6v14h-4v16h-8V40h-4z"/>
      <text x="27" y="27" fill="currentColor" stroke="none" font-size="8" font-weight="700">2-2,5m</text>
    </svg>`,
  },
  {
    id: 'lighting',
    title: '2. Tường trơn, ánh sáng phía trước',
    desc: 'Đứng trước nền tường phẳng ít đồ đạc, nguồn sáng chiếu đều từ phía trước (tránh ngược sáng cửa sổ).',
    svg: `<svg ${SVG_ATTR}>
      <rect x="44" y="8" width="28" height="48" rx="3" stroke-dasharray="3 2"/>
      <circle cx="18" cy="18" r="6"/>
      <path d="M18 7v3M18 26v3M7 18h3M26 18h3M11 11l2 2M25 25l2 2M25 11l-2 2M11 25l-2 2"/>
      <path d="M28 24l14 4M28 32h14M28 40l14-4"/>
      <circle cx="58" cy="24" r="4"/>
      <path d="M51 36c0-4 3-5 7-5s7 1 7 5v14H51z"/>
    </svg>`,
  },
  {
    id: 'morning',
    title: '3. Buổi sáng trước ăn, mặc đồ ôm gọn',
    desc: 'Chụp ngay buổi sáng sau khi đi vệ sinh và trước khi ăn; mặc đồ tập ôm gọn để thấy rõ form và số đo.',
    svg: `<svg ${SVG_ATTR}>
      <path d="M10 42h30"/>
      <path d="M14 42a11 11 0 0 1 22 0"/>
      <path d="M25 22v4M13 27l3 3M37 27l-3 3"/>
      <path d="M52 14h16l3 10-5 2v26H54V26l-5-2z"/>
      <path d="M56 14a4 4 0 0 0 8 0"/>
    </svg>`,
  },
  {
    id: 'angles',
    title: '4. Chụp đủ 3 góc: Trước · Nghiêng · Sau',
    desc: 'Trước: tay mở nhẹ ~15°. Nghiêng phải: nhìn thẳng, tay xuôi. Sau: quay lưng thẳng, hai tay xuôi tự nhiên.',
    svg: `<svg ${SVG_ATTR}>
      <circle cx="15" cy="14" r="4"/><path d="M10 21h10l3 14m-13-14-3 14m4 1v18m8-18v18"/>
      <circle cx="40" cy="14" r="4"/><path d="M37 21h6v18l-1 15m-4-15v15m3-30v14"/>
      <circle cx="65" cy="14" r="4"/><path d="M60 21h10l1 15m-11-15-1 15m3 0v18m6-18v18"/>
      <text x="8" y="62" fill="currentColor" stroke="none" font-size="7">15°</text>
      <text x="34" y="62" fill="currentColor" stroke="none" font-size="7">Phải</text>
      <text x="59" y="62" fill="currentColor" stroke="none" font-size="7">Sau</text>
    </svg>`,
  },
  {
    id: 'ghost',
    title: '5. Dùng bóng mờ giữ đúng vị trí cũ',
    desc: 'Bật lớp bóng mờ ảnh cũ và canh theo đường trục giữa, vạch vai/hông để mỗi mốc so sánh thật chuẩn.',
    svg: `<svg ${SVG_ATTR}>
      <rect x="20" y="6" width="40" height="52" rx="4"/>
      <line x1="40" y1="6" x2="40" y2="58" stroke-dasharray="3 2"/>
      <line x1="22" y1="24" x2="58" y2="24" stroke-dasharray="2 2"/>
      <line x1="22" y1="38" x2="58" y2="38" stroke-dasharray="2 2"/>
      <circle cx="40" cy="16" r="4" opacity=".6"/>
      <path d="M32 24c0-3 3-4 8-4s8 1 8 4v14h-3v14h-10V38h-3z" opacity=".6"/>
    </svg>`,
  },
];

export function openPhotoGuideSheet({ onConfirm = null, confirmLabel = 'Đã hiểu' } = {}) {
  if (typeof document === 'undefined') return;
  document.getElementById('photoGuideOverlay')?.remove();
  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const ov = document.createElement('div');
  ov.id = 'photoGuideOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Chụp ảnh chuẩn');
  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:17px">Chụp ảnh chuẩn (5 bước)</strong>
        <button type="button" class="btn btn--ghost small" id="btnPhotoGuideClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body stack" style="gap:10px">
        ${PHOTO_GUIDE_STEPS.map((st) => `
          <div class="card photo-guide-step" style="margin:0">
            <div class="photo-guide-step__art">${st.svg}</div>
            <div class="photo-guide-step__copy">
              <strong>${esc(st.title)}</strong>
              <p class="small muted" style="margin:3px 0 0">${esc(st.desc)}</p>
            </div>
          </div>
        `).join('')}
        <button type="button" class="btn btn--primary btn--block" id="btnPhotoGuideOk" style="margin-top:4px">${esc(confirmLabel)}</button>
      </div>
    </div>`;

  document.body.appendChild(ov);
  let closed = false;
  const close = (confirmed = false) => {
    if (closed) return;
    closed = true;
    markPhotoGuideSeen();
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOv;
    ov.remove();
    if (confirmed && typeof onConfirm === 'function') onConfirm();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(false); };
  document.addEventListener('keydown', onKey);
  ov.querySelector('#btnPhotoGuideClose').onclick = () => close(false);
  ov.querySelector('#btnPhotoGuideOk').onclick = () => close(true);
  ov.onclick = (e) => { if (e.target === ov) close(false); };
}
