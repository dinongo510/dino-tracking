// DINO-040 — Sheet hướng dẫn kết nối đồng hồ thể thao qua Intervals.icu (5 bước, SVG minh hoạ nội bộ)
import { esc, icon } from '../ui.js';

function stepSvg(stepNo) {
  const frame = (inner) => `
    <svg width="68" height="54" viewBox="0 0 68 54" fill="none" aria-hidden="true" style="flex:none">
      <rect x="1.5" y="1.5" width="65" height="51" rx="10" fill="var(--surface-2)" stroke="var(--line)"/>
      ${inner}
    </svg>`;
  if (stepNo === 1) {
    return frame(`
      <rect x="11" y="11" width="46" height="32" rx="5" stroke="var(--tint)" stroke-width="1.8"/>
      <path d="M11 19h46" stroke="var(--line)" stroke-width="1.5"/>
      <circle cx="17" cy="15" r="1.4" fill="var(--tint)"/>
      <circle cx="22" cy="15" r="1.4" fill="var(--muted)"/>
      <path d="M23 30h22M34 24v12" stroke="var(--tint)" stroke-width="2" stroke-linecap="round"/>
    `);
  }
  if (stepNo === 2) {
    return frame(`
      <rect x="12" y="16" width="16" height="22" rx="4" stroke="var(--tint)" stroke-width="1.8"/>
      <path d="M16 12h8M16 42h8" stroke="var(--muted)" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M32 27h9M38 23l4 4-4 4" stroke="var(--tint)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="51" cy="27" r="7" stroke="var(--ok)" stroke-width="1.8"/>
      <path d="M48 27l2 2 4-4" stroke="var(--ok)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    `);
  }
  if (stepNo === 3) {
    return frame(`
      <rect x="10" y="17" width="13" height="20" rx="3.5" stroke="var(--muted)" stroke-width="1.8"/>
      <path d="M25 27h6M29 24l3 3-3 3" stroke="var(--muted)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="34" y="19" width="12" height="16" rx="3" stroke="var(--tint)" stroke-width="1.8"/>
      <path d="M48 27h6M52 24l3 3-3 3" stroke="var(--tint)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="58" cy="27" r="3.5" fill="var(--tint)"/>
    `);
  }
  if (stepNo === 4) {
    return frame(`
      <rect x="11" y="13" width="46" height="12" rx="4" stroke="var(--line)" stroke-width="1.5"/>
      <path d="M16 19h18" stroke="var(--tint)" stroke-width="2" stroke-linecap="round"/>
      <rect x="11" y="29" width="46" height="12" rx="4" stroke="var(--tint)" stroke-width="1.8"/>
      <circle cx="19" cy="35" r="2.6" stroke="var(--tint)" stroke-width="1.7"/>
      <path d="M22 35h15M33 35v3M37 35v3" stroke="var(--tint)" stroke-width="1.7" stroke-linecap="round"/>
    `);
  }
  return frame(`
    <circle cx="22" cy="27" r="10" stroke="var(--ok)" stroke-width="1.8"/>
    <path d="M18 27l3 3 5-6" stroke="var(--ok)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M36 22h18M36 28h14M36 34h10" stroke="var(--tint)" stroke-width="2" stroke-linecap="round"/>
  `);
}

export const WATCH_GUIDE_STEPS = [
  {
    no: 1,
    title: 'Tạo tài khoản Intervals.icu miễn phí',
    body: 'Vào intervals.icu đăng ký tài khoản miễn\u00A0phí.',
    extraLink: true,
  },
  {
    no: 2,
    title: 'Nối đồng hồ vào Intervals.icu',
    body: 'Trong Intervals.icu → Settings, nối Garmin, Coros, Polar, Suunto, Huawei hoặc Amazfit/Zepp. Riêng Amazfit/Zepp: vào app Zepp → Hồ sơ → Liên kết tài khoản bên thứ 3 → Intervals.icu (Zepp OS\u00A05 trở lên), mở Zepp cho đồng bộ\u00A0trước.',
  },
  {
    no: 3,
    title: 'Lưu ý với Apple Watch',
    body: 'Intervals.icu chưa nối trực tiếp Apple Watch. Hãy dùng app trung gian (như HealthFit hoặc RunGap) xuất sang Intervals.icu, hoặc tạm nhập tay buổi\u00A0chạy.',
  },
  {
    no: 4,
    title: 'Lấy Athlete ID và API Key',
    body: 'Vào Intervals.icu → Settings → Developer Settings, chép đúng hai mục Athlete ID và API Key để dán vào\u00A0DINOMET.',
  },
  {
    no: 5,
    title: 'Chạy thử và kiểm tra đồng bộ',
    body: 'Chạy 1\u00A0buổi → mở app Zepp/Garmin cho đồng bộ lên Intervals.icu → bấm Kết nối trong DINOMET để kéo ngay (sau đó tự đồng bộ mỗi ~15\u00A0phút).',
  },
];

/**
 * Mở sheet hướng dẫn 5 bước kết nối đồng hồ qua Intervals.icu.
 * Safe cho iOS 16.4+ (dùng div overlay thay vì <dialog>).
 */
export function openWatchGuideSheet({
  linked = false,
  athlete = '',
  onConnect = null,
  onUnlink = null,
} = {}) {
  if (typeof document === 'undefined') return;
  document.getElementById('watchGuideOverlay')?.remove();
  const accDlg = document.getElementById('accountSheet');
  if (accDlg?.open) {
    try { accDlg.close(); } catch { /* */ }
  }
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const ov = document.createElement('div');
  ov.id = 'watchGuideOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Kết nối đồng hồ');
  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <span class="row" style="gap:8px;align-items:center">
          <span style="color:var(--tint)">${icon('timer', 18)}</span>
          <strong style="font-size:16px">Kết nối đồng hồ</strong>
        </span>
        <button type="button" class="btn btn--ghost small" id="btnWatchGuideClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body stack" style="gap:10px">
        ${linked ? `
          <div class="card card--hi stack" style="margin:0;gap:8px">
            <div class="row row--between" style="align-items:center;gap:8px">
              <strong class="small">Đã kết nối · Athlete ${esc(athlete)}</strong>
              <span class="badge badge--ok">Đang bật</span>
            </div>
            ${typeof onUnlink === 'function' ? '<button type="button" class="btn btn--ghost small btn--block" id="btnWatchGuideUnlink" style="color:var(--danger)">Ngắt kết nối đồng hồ</button>' : ''}
          </div>
        ` : ''}
        <p class="small muted" style="margin:0">DINOMET lấy buổi chạy từ đồng hồ thông qua <strong>Intervals.icu</strong> (không lấy qua Strava).</p>
        ${WATCH_GUIDE_STEPS.map((st) => `
          <div class="card stack" data-watch-step="${st.no}" style="margin:0;gap:8px">
            <div class="row" style="gap:12px;align-items:center">
              ${stepSvg(st.no)}
              <div style="flex:1;min-width:0">
                <div class="small" style="font-weight:700;color:var(--tint);margin-bottom:2px">Bước ${st.no} · ${esc(st.title)}</div>
                <p class="small muted" style="margin:0;line-height:1.5">${esc(st.body)}</p>
              </div>
            </div>
            ${st.extraLink ? '<a class="btn btn--primary small btn--block" href="https://intervals.icu" target="_blank" rel="noopener" id="btnOpenIntervals">Mở intervals.icu</a>' : ''}
          </div>
        `).join('')}
        <div class="card" style="margin:0">
          <div class="row" style="gap:8px;align-items:flex-start">
            <span style="color:var(--tint);flex:none;margin-top:2px">${icon('shield', 16)}</span>
            <p class="small muted" style="margin:0;line-height:1.5">Dữ liệu đồng hồ chỉ đọc (chỉ lấy buổi chạy). <strong>API Key</strong> lưu phía máy chủ và không hiện lại cho bất kỳ\u00A0ai.</p>
          </div>
        </div>
        ${typeof onConnect === 'function' && !linked
          ? '<button type="button" class="btn btn--primary btn--block sheet-cta" id="btnWatchGuideConnect">Nhập Athlete ID &amp; API Key</button>'
          : '<button type="button" class="btn btn--primary btn--block sheet-cta" id="btnWatchGuideDone">Đã hiểu</button>'}
      </div>
    </div>`;
  document.body.appendChild(ov);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOverflow;
    ov.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.querySelector('#btnWatchGuideClose').onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };
  ov.querySelector('#btnWatchGuideDone')?.addEventListener('click', close);
  ov.querySelector('#btnWatchGuideConnect')?.addEventListener('click', () => {
    close();
    onConnect();
  });
  ov.querySelector('#btnWatchGuideUnlink')?.addEventListener('click', async () => {
    close();
    await onUnlink();
  });
}
