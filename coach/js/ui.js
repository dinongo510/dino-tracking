// Tiện ích giao diện dùng chung DINOMET
import { snapshotActive, endSnapshot } from './lib/viewSnapshot.js';
import { artSrc, currentTheme } from './lib/art.js';
import { selfMode } from './lib/packages.js';
export const $ = (sel, root = document) => root.querySelector(sel);

/** Escape chuỗi trước khi chèn vào HTML (chống XSS từ dữ liệu người dùng). */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Ghép số và đơn vị bằng khoảng trắng không ngắt (\u00A0) để không bị rớt dòng lẻ đơn vị. */
export const nbUnit = (val, unit) => `${val}\u00A0${unit}`;
/** Giữ các cụm ngắn (số+đơn vị, ngày, Tuần X) liền dòng bằng \u00A0. */
export const keepUnits = (text) => String(text ?? '')
  .replace(/(\d+(?:[.,/]\d+)?)\s+(kg|km|kcal|g|phút|bước|%|giây|buổi|tuần|ngày|vòng|hiệp|m|cm|rep|lít|bữa|lần|chặng|bao|chiếc|con)\b/gi, '$1\u00A0$2')
  .replace(/\b(Tuần|Tháng|Cấp|Hiệp|Vòng|Mức)\s+(\d)/gi, '$1\u00A0$2');

export function render(html) {
  // DINO-049: đang hiện ảnh cũ của màn (mở tức thì) thì bỏ qua skeleton, chỉ thay khi có nội dung thật
  if (snapshotActive()) {
    if (typeof html === 'string' && /aria-busy="true"/.test(html) && html.length < 6000) return;
    endSnapshot();
  }
  $('#app').innerHTML = html; window.scrollTo(0, 0);
}

let toastTimer;
export function toast(msg, type = 'info') {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast' + (type === 'error' ? ' toast--error' : ''); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3500);
}

/** Rút gọn họ tên lấy 2 chữ cuối (tên gọi). Vd "Ngô Đức Anh" -> "Đức Anh", "Minh Anh" -> "Minh Anh" */
export function shortName(name) {
  if (!name) return 'bạn';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 2) return parts.join(' ');
  return parts.slice(-2).join(' ');
}

/** Chữ viết tắt cho avatar (2 chữ cái) */
export function getInitials(name) {
  if (!name) return 'D';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const lastTwo = parts.slice(-2);
  return (lastTwo[0][0] + lastTwo[1][0]).toUpperCase();
}

/** Vòng tròn tiến độ SVG với số % ở tâm */
export function ringSvg(pct, size = 68, stroke = 6) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(100, pct ?? 0));
  const offset = c - (p / 100) * c;
  const displayVal = pct == null ? '—' : `${Math.round(pct)}%`;
  return `
    <div class="ring-box" style="width:${size}px;height:${size}px">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="${stroke}" />
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--a1)" stroke-width="${stroke}" stroke-linecap="round"
          stroke-dasharray="${c}" stroke-dashoffset="${offset}" style="transition: stroke-dashoffset .4s ease" />
      </svg>
      <span class="ring-val num">${displayVal}</span>
    </div>
  `;
}

/** Tab bar: items = [{href, label, disabled, dot, badge}] ; null để ẩn */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1.5 1.5 0 0 1-1.5 1.5H15v-6h-6v6H4.5A1.5 1.5 0 0 1 3 20z"/>',
  plan: '<path d="M6 4v16M18 4v16M2 8v8M22 8v8M6 12h12"/>',
  eat: '<path d="M4 3v6a2.5 2.5 0 0 0 2.5 2.5H8A2.5 2.5 0 0 0 10.5 9V3M7 3v18M20 14V3a4 4 0 0 0-4 4v7a2 2 0 0 0 2 2h2zm0 0v5"/>',
  body: '<path d="M3 4v16h17M7 15l4-5 4 4 5-7"/>',
  user: '<circle cx="12" cy="7.5" r="4"/><path d="M4 20.5a8 8 0 0 1 16 0"/>',
  users: '<path d="M16 20.5v-1.5a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1.5"/><circle cx="9" cy="7" r="4"/><path d="M22 20.5v-1.5a4 4 0 0 0-3-3.8M16 3.2a4 4 0 0 1 0 7.6"/>',
  book: '<path d="M4 19.5v-15A2 2 0 0 1 6 2.5H20v18H6a2 2 0 0 1-2-1zM20 16.5H6a2 2 0 0 0-2 1"/>',
  inbox: '<path d="M21 12h-5l-2 3h-4l-2-3H3"/><path d="M5.5 5 2 12v6.5a1.5 1.5 0 0 0 1.5 1.5h17a1.5 1.5 0 0 0 1.5-1.5V12l-3.5-7z"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H3v2a3 3 0 0 0 3 3h1M17 6h4v2a3 3 0 0 1-3 3h-1"/>',
  tool: '<path d="m14.7 6.3 3 3-9.5 9.5a2.1 2.1 0 0 1-3-3zM15 6l2-2a2.8 2.8 0 0 1 4 4l-2 2M5 19l-2 2"/>',
  dumbbell: '<path d="M6 5v14M18 5v14M2 8v8M22 8v8M6 12h12"/>',
  lightning: '<path d="M13 2 4 14h7l-1 8 10-12h-7z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  dice: '<rect width="18" height="18" x="3" y="3" rx="3"/><circle cx="8" cy="8" r="1.2"/><circle cx="16" cy="8" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="8" cy="16" r="1.2"/><circle cx="16" cy="16" r="1.2"/>',
  lock: '<rect width="16" height="11" x="4" y="10" rx="2"/><path d="M8 10V6.5a4 4 0 0 1 8 0V10"/>',
  camera: '<path d="M14.5 4h-5L7.5 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.5z"/><circle cx="12" cy="13" r="3.5"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  bellOff: '<path d="M8.66 8.66A6 6 0 0 0 6 8c0 7-3 9-3 9h14.5M10.27 2.18A6 6 0 0 1 18 8c0 2.22-.5 4.12-1.35 5.65M13.73 21a2 2 0 0 1-3.46 0M2 2l20 20"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M10 2h4M12 2v3"/>',
  check: '<path d="m4.5 12.5 5 5 10-10"/>',
  close: '<path d="m18 6-12 12M6 6l12 12"/>',
  arrowLeft: '<path d="m15 19-7-7 7-7"/>',
  arrowRight: '<path d="m9 5 7 7-7 7"/>',
  party: '<path d="m4 20 5-16 11 11zM14.5 8.5l4 4M9 14l-5 6M21 3l-1.5 1.5M17 2l-.5 2M22 7l-2 .5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16h.01"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  starFill: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="currentColor"/>',
  video: '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor"/>',
  scale: '<path d="m16 16 3-8 3 8a3 3 0 0 1-6 0zM2 16l3-8 3 8a3 3 0 0 1-6 0zM7 21h10M12 3v18M3 7h18"/>',
  running: '<path d="m13 4 2 3-3 4 3 4M6 9l4 2-1 5-4 3M17 11l4 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M9.9 4.2A10.4 10.4 0 0 1 12 4c6.5 0 10 8 10 8a17.7 17.7 0 0 1-2.2 3.2M6.6 6.6A17.6 17.6 0 0 0 2 12s3.5 8 10 8a10 10 0 0 0 5.4-1.6M2 2l20 20"/><path d="M14.1 14.1a3 3 0 0 1-4.2-4.2"/>',
  shield: '<path d="M12 2 4 5v6.5c0 5 3.4 9.3 8 10.5 4.6-1.2 8-5.5 8-10.5V5z"/><path d="m9 12 2 2 4-4"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  smartphone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
};
export const icon = (name, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

let currentTabs = null;
export const getCurrentTabs = () => currentTabs;

/** Thanh tab nổi: mọi tab hiện biểu tượng + nhãn dưới biểu tượng; tab đang chọn tô màu nhấn */
export function tabbar(items) {
  currentTabs = items;
  const nav = $('#tabbar');
  if (!items) { nav.hidden = true; nav.innerHTML = ''; return; }
  const cur = location.hash.split('?')[0];
  const hit = (h) => cur === h || cur.startsWith(h + '/');
  const active = items.find((i) => (i.also || []).some(hit)) || items.filter((i) => hit(i.href)).sort((a, b) => b.href.length - a.href.length)[0];
  nav.innerHTML = items.map((i) => `
    <a href="${i.href}"${i === active ? ' aria-current="page"' : ''}${i.disabled ? ' aria-disabled="true"' : ''}${i.dot ? ' class="tab-dot"' : ''}${i.tour ? ` data-tour="${esc(i.tour)}"` : ''}>
      ${icon(i.icon)}
      <span class="tab-label">${esc(i.label)}</span>
      ${i.badge ? `<span class="tab-badge">${i.badge}</span>` : ''}
    </a>
  `).join('');
  nav.hidden = false;
}

/** Thanh trên cùng (Top bar) chuẩn DINOMET v2 */
export function topbar(profile) {
  const bar = $('#topbar');
  if (!bar) return;
  if (!profile) { bar.hidden = true; bar.innerHTML = ''; return; }
  const isCoach = profile.role === 'coach';
  const inSelf = isCoach && selfMode();
  const initials = getInitials(profile.full_name);
  const avatarContent = profile.avatar_url
    ? `<img src="${esc(profile.avatar_url)}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`
    : esc(initials);
  const cachedUnread = typeof window !== 'undefined' ? Math.max(0, Math.floor(Number(window.__dcoachUnreadCount) || 0)) : 0;
  const badgeTxt = cachedUnread > 9 ? '9+' : (cachedUnread > 0 ? String(cachedUnread) : '');
  bar.innerHTML = `
    <div class="topbar-left">
      <img src="${artSrc('/coach/icons/logo-mark.png', currentTheme())}" data-neon-src="/coach/icons/logo-mark.png" alt="DINOMET" style="width:26px;height:26px;object-fit:contain;flex:none;vertical-align:middle">
      <span class="topbar-brand">DINOMET</span>
      ${isCoach ? `<span class="badge small" style="padding:2px 7px;font-size:11px;font-weight:700">${inSelf ? 'Tập' : 'Coach'}</span>` : ''}
    </div>
    <div class="topbar-right">
      <button id="btnBell" type="button" data-tour="topbar-bell" class="bell-btn" aria-label="${badgeTxt ? `Thông báo (${cachedUnread} chưa đọc)` : 'Thông báo'}">
        ${icon('bell', 19)}
        <span id="bellBadge" class="bell-badge"${badgeTxt ? '' : ' hidden'}>${esc(badgeTxt)}</span>
      </button>
      <button id="btnAvatar" data-tour="topbar-avatar" class="avatar-btn" aria-label="Tài khoản" style="padding:0;overflow:hidden">${avatarContent}</button>
    </div>
  `;
  bar.hidden = false;
  $('#btnBell').onclick = () => {
    import('./lib/notifications.js').then(({ openNotificationsSheet }) => openNotificationsSheet(profile)).catch(() => {});
  };
  $('#btnAvatar').onclick = () => accountSheet(profile);

  if (profile.avatar_path && !profile.avatar_url) {
    import('./lib/avatar.js').then(({ getAvatarUrl }) => {
      getAvatarUrl(profile.avatar_path).then((url) => {
        if (url) {
          profile.avatar_url = url;
          const btn = $('#btnAvatar');
          if (btn) btn.innerHTML = `<img src="${esc(url)}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
        }
      });
    }).catch(() => {});
  }
}

/** Mở sheet kết nối đồng hồ Intervals (dùng chung cho menu Tài khoản & tab Hồ sơ) */
export async function openConnectWatchSheet(profile, onConnected = null) {
  const watch = await import('./lib/watchLink.js');
  document.getElementById('watchLinkOverlay')?.remove();
  const dlg = document.getElementById('accountSheet');
  if (dlg?.open) {
    try { dlg.close(); } catch { /* */ }
  }
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const ov = document.createElement('div');
  ov.id = 'watchLinkOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Kết nối đồng hồ thể thao');
  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:16px">Kết nối đồng hồ</strong>
        <button type="button" class="btn btn--ghost small" id="btnWatchClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body stack" style="gap:12px">
        <div class="card stack" style="margin:0;gap:8px">
          <div class="row row--between" style="align-items:center;gap:8px">
            <strong class="small">Hướng dẫn nhanh</strong>
            <button type="button" class="btn btn--ghost small" id="btnWatchOpenGuide">Xem chi tiết 5 bước →</button>
          </div>
          <ol class="small muted" style="margin:0;padding-left:18px;line-height:1.5">
            <li>Tạo tài khoản miễn phí tại <a href="https://intervals.icu" target="_blank" rel="noopener">intervals.icu</a>.</li>
            <li>Trong app Zepp (Amazfit): <strong>Hồ sơ → Liên kết tài khoản bên thứ 3 → Intervals.icu</strong>. <span class="muted">(Garmin/Coros/Polar/Suunto: nối trong intervals.icu → Settings; Apple Watch: qua HealthFit/RunGap.)</span></li>
            <li>Trên intervals.icu: <strong>Settings → Developer Settings</strong> → copy <strong>Athlete ID</strong> và <strong>API Key</strong> dán vào đây.</li>
          </ol>
          <p class="small muted" style="margin:2px 0 0">Không liên kết qua Strava — dữ liệu Strava không chuyển được. API Key chỉ lưu phía máy chủ.</p>
        </div>
        <form id="watchConnectForm" class="card stack" style="margin:0;gap:10px" autocomplete="off">
          <label class="field">
            <span>Athlete ID</span>
            <input type="text" id="inpWatchAthlete" placeholder="i123456" autocomplete="off" spellcheck="false" required>
          </label>
          <label class="field">
            <span>API Key</span>
            <div class="row" style="gap:6px">
              <input type="password" id="inpWatchKey" placeholder="Dán API Key" autocomplete="off" spellcheck="false" required style="flex:1;min-width:0">
              <button type="button" class="btn btn--ghost small" id="btnWatchToggleKey" style="flex:none">Hiện</button>
            </div>
          </label>
          <div id="watchErr" class="small" style="color:var(--danger)" hidden></div>
          <button type="submit" class="btn btn--primary btn--block" id="btnWatchSubmit">Kết nối</button>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(ov);

  let closed = false;
  const closeOv = (connected = false) => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOverflow;
    ov.remove();
    if (connected) {
      if (typeof onConnected === 'function') onConnected();
      else accountSheet(profile);
    }
  };
  const onKey = (e) => { if (e.key === 'Escape') closeOv(false); };
  document.addEventListener('keydown', onKey);
  ov.querySelector('#btnWatchClose').onclick = () => closeOv(false);
  ov.onclick = (e) => { if (e.target === ov) closeOv(false); };
  ov.querySelector('#btnWatchOpenGuide')?.addEventListener('click', async () => {
    closeOv(false);
    const { openWatchGuideSheet } = await import('./lib/watchGuide.js');
    openWatchGuideSheet({ onConnect: () => openConnectWatchSheet(profile, onConnected) });
  });

  const keyInp = ov.querySelector('#inpWatchKey');
  const toggleBtn = ov.querySelector('#btnWatchToggleKey');
  toggleBtn.onclick = () => {
    const show = keyInp.type === 'password';
    keyInp.type = show ? 'text' : 'password';
    toggleBtn.textContent = show ? 'Ẩn' : 'Hiện';
  };

  const errEl = ov.querySelector('#watchErr');
  const subBtn = ov.querySelector('#btnWatchSubmit');
  ov.querySelector('#watchConnectForm').onsubmit = async (e) => {
    e.preventDefault();
    const aidEl = ov.querySelector('#inpWatchAthlete');
    const aid = aidEl.value;
    const akey = keyInp.value;
    aidEl.value = '';
    keyInp.value = '';
    keyInp.type = 'password';
    toggleBtn.textContent = 'Hiện';
    errEl.hidden = true;
    errEl.textContent = '';
    subBtn.disabled = true;
    subBtn.textContent = 'Đang kết nối…';
    try {
      const res = await watch.linkWatch(aid, akey);
      if (!res.ok) {
        errEl.textContent = res.error || 'Không kết nối được đồng hồ.';
        errEl.hidden = false;
        return;
      }
      toast('Đã kết nối đồng hồ thành công.');
      closeOv(true);
    } finally {
      if (!closed) {
        subBtn.disabled = false;
        subBtn.textContent = 'Kết nối';
      }
    }
  };
}

/** Hiển thị & điều khiển 5 trạng thái Thông báo đẩy dùng chung cho Hồ sơ & Tài khoản. */
export function mountPushPanel({
  root = document,
  stateEl,
  bodyEl,
  prefsEl = null,
  isCoach = false,
  ids = {
    toggle: 'btnPushToggle',
    test: 'btnPushTest',
    guide: 'btnPushInstallGuide',
    retry: 'btnPushRetry',
    msg: '',
  },
  onBeforeInstallGuide = null,
} = {}) {
  if (!stateEl || !bodyEl) return async () => {};
  const appendBadgeNote = () => {
    if (!bodyEl || !bodyEl.isConnected) return;
    if (bodyEl.querySelector('.push-badge-note')) return;
    const p = document.createElement('p');
    p.className = 'small muted push-badge-note';
    p.style.margin = '6px 0 0';
    p.textContent = 'Số trên biểu tượng cần cài app ra màn hình chính và bật thông báo; Android có thể chỉ hiện chấm.';
    bodyEl.appendChild(p);
  };

  const draw = async () => {
    appendBadgeNote();
    const push = await import('./lib/push.js');
    let st;
    try {
      st = await push.getSubscriptionStatus();
    } catch {
      st = { supported: false, iosNotInstalled: false, permission: 'default', subscribed: false, swError: true };
    }
    if (!stateEl.isConnected || !bodyEl.isConnected) return;

    if (st.iosNotInstalled) {
      stateEl.textContent = 'Chưa cài ra MH chính';
      bodyEl.innerHTML = `
        <p class="small muted" style="margin:0 0 8px">Trên iPhone/iPad (iOS 16.4+): bấm Chia sẻ → <strong>Thêm vào MH chính</strong> từ Safari trước khi bật thông báo đẩy.</p>
        <button type="button" class="btn small btn--ghost btn--block" id="${ids.guide}">Hướng dẫn cài app</button>`;
      appendBadgeNote();
      bodyEl.querySelector(`#${ids.guide}`)?.addEventListener('click', async () => {
        onBeforeInstallGuide?.();
        const { openInstallGuideSheet } = await import('./lib/installGuide.js');
        openInstallGuideSheet({ auto: false });
      });
      if (prefsEl) prefsEl.innerHTML = '';
      return;
    }

    if (st.permission === 'denied') {
      stateEl.textContent = 'Đang bị chặn';
      bodyEl.innerHTML = `
        <p class="small muted" style="margin:0 0 8px">${esc(push.explainPushError('denied'))}</p>
        <button type="button" class="btn small btn--ghost btn--block" id="${ids.retry}">Thử lại</button>`;
      appendBadgeNote();
      bodyEl.querySelector(`#${ids.retry}`)?.addEventListener('click', () => draw());
      if (prefsEl) prefsEl.innerHTML = '';
      return;
    }

    if (!st.supported || st.swError) {
      stateEl.textContent = st.swError ? 'Chưa sẵn sàng' : 'Không hỗ trợ';
      const note = st.swError
        ? 'Service Worker chưa sẵn sàng. Bấm Thử lại để kiểm tra hoặc tải lại\u00A0trang.'
        : push.explainPushError('unsupported');
      bodyEl.innerHTML = `
        <p class="small muted" style="margin:0 0 8px">${esc(note)}</p>
        <button type="button" class="btn small btn--ghost btn--block" id="${ids.retry}">Thử lại</button>`;
      appendBadgeNote();
      bodyEl.querySelector(`#${ids.retry}`)?.addEventListener('click', () => draw());
      if (prefsEl) prefsEl.innerHTML = '';
      return;
    }

    stateEl.textContent = st.subscribed ? 'Đang bật' : 'Đang tắt';
    bodyEl.innerHTML = `
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button type="button" class="btn small ${st.subscribed ? 'btn--ghost' : 'btn--primary'}" id="${ids.toggle}" style="flex:1">${st.subscribed ? 'Tắt' : 'Bật thông báo'}</button>
        ${st.subscribed ? `<button type="button" class="btn small btn--primary" id="${ids.test}" style="flex:1">Gửi thông báo thử</button>` : ''}
      </div>
      <p class="small muted push-badge-note" style="margin:6px 0 0">Số trên biểu tượng cần cài app ra màn hình chính và bật thông báo; Android có thể chỉ hiện chấm.</p>
      ${ids.msg ? `<div id="${ids.msg}" class="small" hidden></div>` : ''}`;

    bodyEl.querySelector(`#${ids.toggle}`)?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        if (st.subscribed) {
          await push.unsubscribe();
          toast('Đã tắt thông báo.');
        } else {
          const r = await push.subscribe();
          if (r.ok) {
            push.markPushPrompted();
            toast('Đã bật thông báo.');
          } else {
            toast(push.explainPushError(r.reason), 'error');
          }
        }
      } catch (err) {
        toast(push.explainPushError(err?.reason) || err?.message || push.explainPushError('network'), 'error');
      } finally {
        await draw();
      }
    });

    bodyEl.querySelector(`#${ids.test}`)?.addEventListener('click', async (ev) => {
      const msgEl = ids.msg ? root.querySelector(`#${ids.msg}`) : null;
      await busy(ev.currentTarget, async () => {
        const res = await push.sendTestNotification();
        if (msgEl) {
          msgEl.hidden = false;
          msgEl.className = res.ok ? 'small' : 'small text-alert';
          if (res.ok) msgEl.style.color = 'var(--ok)';
          msgEl.textContent = res.ok ? 'Đã gửi thông báo thử tới thiết bị này.' : res.error;
        }
        toast(res.ok ? 'Đã gửi thông báo thử tới thiết bị này.' : res.error, res.ok ? 'info' : 'error');
      });
    });

    if (!prefsEl) return;
    if (!st.subscribed) {
      prefsEl.innerHTML = '';
      return;
    }
    const prefs = await push.loadPrefs();
    const rows = isCoach
      ? [['client_activity', 'Tin nhắn khách & khách hoàn thành buổi / check-in']]
      : [
          ['coach_msg', 'Tin nhắn từ Coach'],
          ['new_plan', 'Giáo án mới'],
          ['workout_reminder', 'Nhắc buổi tập buổi sáng'],
          ['checkin_reminder', 'Nhắc check-in Chủ nhật'],
        ];
    prefsEl.innerHTML = rows.map(([k, label]) => `
      <label class="row row--between small" style="padding:4px 0;cursor:pointer">
        <span>${esc(label)}</span>
        <input type="checkbox" data-push-pref="${k}"${prefs[k] !== false ? ' checked' : ''} style="width:18px;height:18px;accent-color:var(--tint)">
      </label>`).join('');
    prefsEl.querySelectorAll('[data-push-pref]').forEach((chk) => {
      chk.onchange = async () => {
        try { await push.savePrefs({ [chk.dataset.pushPref]: chk.checked }); }
        catch { toast('Không lưu được tùy chọn thông báo.', 'error'); }
      };
    });
  };
  draw();
  return draw;
}

/** Sheet tài khoản dưới đáy (Account bottom sheet) */
export async function accountSheet(profile) {
  const dlg = $('#accountSheet');
  if (!dlg) return;
  const [{ themePickerHtml, bindThemePicker }, { skinPickerHtml, bindSkinPicker }, backupLib, appUpdateLib] = await Promise.all([
    import('./lib/theme.js'),
    import('./lib/skin.js'),
    import('./lib/backup.js'),
    import('./lib/appUpdate.js'),
  ]);
  const isCoach = profile.role === 'coach';
  const inSelf = isCoach && selfMode();
  const initials = getInitials(profile.full_name);
  const avatarContent = profile.avatar_url
    ? `<img src="${esc(profile.avatar_url)}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`
    : esc(initials);
  const lastBk = backupLib.formatBackupStatus(backupLib.getLastBackupAt());

  dlg.innerHTML = `
    <div class="sheet-handle"></div>
    <div class="row" style="gap:12px;margin-bottom:14px;align-items:center">
      <div class="avatar-btn" style="width:48px;height:48px;font-size:16px;padding:0;overflow:hidden">${avatarContent}</div>
      <div style="flex:1;min-width:0">
        <div style="font-weight:700;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(profile.full_name || 'Tài khoản')}</div>
        <div class="small muted">${isCoach ? (inSelf ? 'Coach (Chế độ tập)' : 'Coach') : 'Học viên'}</div>
      </div>
    </div>

    <div class="card menu-card" style="margin-bottom:12px">
      ${isCoach && inSelf ? `<button type="button" class="menu-row" id="actBackCoach"><span class="menu-row__ico">${icon('arrowLeft', 18)}</span><span class="menu-row__main"><span class="menu-row__title">Về giao diện Coach</span></span><span class="menu-row__chev">${icon('chevronRight', 16)}</span></button>` : ''}
      ${isCoach && !inSelf ? `<button type="button" class="menu-row" id="actSelfMode"><span class="menu-row__ico">${icon('dumbbell', 18)}</span><span class="menu-row__main"><span class="menu-row__title">Mở "Dino Training"</span></span><span class="menu-row__chev">${icon('chevronRight', 16)}</span></button>` : ''}
      ${isCoach ? `<button type="button" class="menu-row" id="actCoachBroadcast"><span class="menu-row__ico">${icon('bell', 18)}</span><span class="menu-row__main"><span class="menu-row__title">Gửi thông báo cho khách</span></span><span class="menu-row__chev">${icon('chevronRight', 16)}</span></button>` : ''}
      ${isCoach ? `<button type="button" class="menu-row" id="actCoachBackup"><span class="menu-row__ico">${icon('download', 18)}</span><span class="menu-row__main"><span class="menu-row__title">Sao lưu dữ liệu (JSON)</span><span class="menu-row__sub" id="actBackupMeta">Lần sao lưu gần nhất: ${esc(lastBk)}</span></span><span class="menu-row__chev">${icon('chevronRight', 16)}</span></button>` : ''}
      ${!isCoach ? `<a class="menu-row" href="#/client/profile" id="actProfile"><span class="menu-row__ico">${icon('user', 18)}</span><span class="menu-row__main"><span class="menu-row__title">Xem Hồ sơ cá nhân</span></span><span class="menu-row__chev">${icon('chevronRight', 16)}</span></a>` : ''}
      ${(!isCoach || inSelf) ? `<a class="menu-row" href="#/client/library" id="actClientLib"><span class="menu-row__ico">${icon('book', 18)}</span><span class="menu-row__main"><span class="menu-row__title">Kho bài tập cá nhân</span></span><span class="menu-row__chev">${icon('chevronRight', 16)}</span></a>` : ''}
    </div>

    <div class="list-group-label" style="margin-top:8px">Cài đặt</div>
    <div class="card menu-card" style="margin-bottom:12px">
      ${themePickerHtml({ flat: true })}
      ${skinPickerHtml(undefined, { flat: true })}
      <label class="menu-row" data-tour="account-sound" style="cursor:pointer">
        <span class="menu-row__ico">${icon('volume', 18)}</span>
        <span class="menu-row__main">
          <span class="menu-row__title">Âm thanh hiệu ứng</span>
          <span class="menu-row__sub">Tiếng hoàn thành buổi, huy hiệu, chuông\u00A0nghỉ</span>
        </span>
        <input type="checkbox" id="actSound" style="width:22px;height:22px;accent-color:var(--tint);flex:none">
      </label>
      <div class="menu-section stack" id="pushBox" data-tour="account-push" style="gap:8px">
        <div class="row row--between" style="align-items:center;gap:8px">
          <span style="display:inline-flex;align-items:center;gap:8px">${icon('bell', 16)} <strong>Thông báo</strong></span>
          <span id="pushStatusText" class="small muted">Đang kiểm tra…</span>
        </div>
        <div id="pushActionWrap"></div>
        <div id="pushPrefsWrap" class="stack" style="gap:6px"></div>
      </div>
      ${!isCoach ? `
      <div class="menu-section stack" id="watchBox" data-tour="account-watch" style="gap:8px">
        <div class="row row--between" style="align-items:center;gap:8px">
          <span style="display:inline-flex;align-items:center;gap:8px">${icon('timer', 16)} <strong>Đồng hồ thể thao</strong></span>
          <span id="watchStatusText" class="small muted">Đang kiểm tra…</span>
        </div>
        <div id="watchActionWrap" class="stack" style="gap:6px"></div>
      </div>` : ''}
    </div>

    <div class="list-group-label" style="margin-top:8px">Trợ giúp &amp; thông tin</div>
    <div class="card menu-card menu-card--compact" style="margin-bottom:12px">
      ${isCoach
        ? `<button type="button" class="menu-row" id="actCoachHelp"><span class="menu-row__ico">${icon('book', 16)}</span><span class="menu-row__main"><span class="menu-row__title">Hướng dẫn sử dụng</span></span><span class="menu-row__chev">${icon('chevronRight', 15)}</span></button>`
        : `<button type="button" class="menu-row" id="actOnboarding"><span class="menu-row__ico">${icon('book', 16)}</span><span class="menu-row__main"><span class="menu-row__title">Hướng dẫn sử dụng</span></span><span class="menu-row__chev">${icon('chevronRight', 15)}</span></button>`}
      ${!isCoach ? `<button type="button" class="menu-row" id="actWatchGuide"><span class="menu-row__ico">${icon('timer', 16)}</span><span class="menu-row__main"><span class="menu-row__title">Kết nối đồng hồ</span></span><span class="menu-row__chev">${icon('chevronRight', 15)}</span></button>` : ''}
      <button type="button" class="menu-row" id="actInstallGuide"><span class="menu-row__ico">${icon('smartphone', 16)}</span><span class="menu-row__main"><span class="menu-row__title">Cài app lên màn hình chính</span></span><span class="menu-row__chev">${icon('chevronRight', 15)}</span></button>
      <a class="menu-row" href="#/privacy" id="actPrivacy"><span class="menu-row__ico">${icon('shield', 16)}</span><span class="menu-row__main"><span class="menu-row__title">Chính sách quyền riêng tư</span></span><span class="menu-row__chev">${icon('chevronRight', 15)}</span></a>
      <button type="button" class="menu-row" id="actWhatsNew"><span class="menu-row__ico">${icon('star', 16)}</span><span class="menu-row__main"><span class="menu-row__title">Có gì mới</span></span><span class="menu-row__chev">${icon('chevronRight', 15)}</span></button>
      <button type="button" class="menu-row" id="actRefreshApp"><span class="menu-row__ico">${icon('refresh', 16)}</span><span class="menu-row__main"><span class="menu-row__title">Làm mới app</span></span><span class="menu-row__chev">${icon('chevronRight', 15)}</span></button>
      <button type="button" class="menu-row" id="actAudioCredits"><span class="menu-row__ico">${icon('music', 16)}</span><span class="menu-row__main"><span class="menu-row__title">Ghi công âm thanh &amp; font</span></span><span class="menu-row__chev">${icon('chevronRight', 15)}</span></button>
    </div>

    <div class="card menu-card" style="margin-bottom:8px">
      <button type="button" class="menu-row menu-row--danger" id="actSignOut"><span class="menu-row__ico">${icon('logOut', 18)}</span><span class="menu-row__main"><span class="menu-row__title">Đăng xuất</span></span><span class="menu-row__chev">${icon('chevronRight', 16)}</span></button>
      <button type="button" class="menu-row" id="actCloseSheet"><span class="menu-row__ico">${icon('close', 18)}</span><span class="menu-row__main"><span class="menu-row__title muted">Đóng</span></span></button>
    </div>
    <p class="app-version-foot" id="accountVersionFoot" style="margin:6px 0 0">${esc(appUpdateLib.formatVersionFoot(appUpdateLib.getCachedServerVersion()))}</p>
    <p class="app-version-foot" style="margin:4px 0 0"><a href="/coach/reset.html" id="actHardReset" style="color:var(--muted);text-decoration:underline">App tải lỗi? Làm mới app</a></p>
  `;
  bindThemePicker(dlg);
  bindSkinPicker(dlg);
  // DINO-022d: bật/tắt âm thanh hiệu ứng (dùng chung cho cả app)
  const sfx = await import('./lib/sfx.js');
  const snd = $('#actSound'); snd.checked = sfx.soundOn();
  snd.onchange = () => { sfx.setSound(snd.checked); if (snd.checked) sfx.playSfx('ui-whoosh', { volume: 0.5 }); };

  // DINO-025b / DINO-040: Web Push status & preferences (5 trạng thái + timeout an toàn)
  mountPushPanel({
    root: dlg,
    stateEl: $('#pushStatusText', dlg),
    bodyEl: $('#pushActionWrap', dlg),
    prefsEl: $('#pushPrefsWrap', dlg),
    isCoach,
    ids: {
      toggle: 'btnPushToggle',
      test: 'btnPushTest',
      guide: 'btnPushInstallGuide',
      retry: 'btnPushRetry',
      msg: '',
    },
    onBeforeInstallGuide: () => dlg.close(),
  });

  if (!isCoach) {
    const watch = await import('./lib/watchLink.js');
    const drawWatchBox = async () => {
      const stEl = $('#watchStatusText', dlg);
      const actEl = $('#watchActionWrap', dlg);
      if (!stEl || !actEl) return;
      const st = await watch.getWatchStatus();
      if (!st?.linked) {
        stEl.textContent = 'Chưa kết nối';
        actEl.innerHTML = `<button type="button" class="btn small btn--primary btn--block" id="btnWatchConnect" data-tour="account-watch-btn">Kết nối đồng hồ</button>`;
        $('#btnWatchConnect', dlg).onclick = () => openConnectWatchSheet(profile, () => accountSheet(profile));
        return;
      }
      stEl.textContent = 'Đã kết nối';
      const rel = watch.formatRelativeSyncTime(st.last_synced_at);
      const nRuns = Number(st.runs_imported || 0);
      actEl.innerHTML = `
        <p id="watchInfoLine" class="small" style="margin:0">Đã kết nối · Athlete ${esc(st.athlete || '')} · Lần đồng bộ: ${esc(rel)} · Đã nhập ${nRuns} buổi chạy</p>
        ${st.last_error ? `<p id="watchWarn" class="small" style="margin:0;color:var(--danger)">Lần đồng bộ gần nhất lỗi — thử kết nối lại</p>` : ''}
        <button type="button" class="btn small btn--ghost btn--block" id="btnWatchUnlink" style="color:var(--danger)">Ngắt kết nối</button>
        <p class="small muted" style="margin:0">Buổi chạy mới tự vào app trong ~15 phút sau khi đồng hồ đồng bộ lên Zepp.</p>
      `;
      $('#btnWatchUnlink', dlg).onclick = async () => {
        const ok = await confirmModal({
          title: 'Ngắt kết nối đồng hồ?',
          body: 'Các buổi chạy đã nhập trước đó vẫn được giữ lại, chỉ dừng đồng bộ tự động.',
          confirmText: 'Ngắt kết nối',
          cancelText: 'Hủy',
          danger: true,
        });
        if (!ok) return;
        const btn = $('#btnWatchUnlink', dlg);
        if (btn) btn.disabled = true;
        const r = await watch.unlinkWatch();
        if (!r.ok) {
          toast(r.error || 'Không ngắt được kết nối.', 'error');
          if (btn) btn.disabled = false;
          return;
        }
        toast('Đã ngắt kết nối đồng hồ.');
        await drawWatchBox();
      };
    };
    drawWatchBox();
  }

  dlg.showModal();
  dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
  $('#actCloseSheet').onclick = () => dlg.close();
  if ($('#actClientLib')) $('#actClientLib').onclick = () => dlg.close();
  if ($('#actProfile')) $('#actProfile').onclick = () => dlg.close();
  if ($('#actAudioCredits')) $('#actAudioCredits').onclick = () => { dlg.close(); openAudioCreditsSheet(); };
  if ($('#actWhatsNew')) {
    $('#actWhatsNew').onclick = async () => {
      dlg.close();
      const { openWhatsNewSheet } = await import('./lib/whatsNew.js');
      openWhatsNewSheet({ role: isCoach ? 'coach' : 'client', showHistory: true, markSeen: true });
    };
  }
  if ($('#actRefreshApp')) {
    $('#actRefreshApp').onclick = async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        await appUpdateLib.manualCheckAndUpdate({ onBeforeReload: () => dlg.close() });
      } finally {
        if (btn.isConnected) btn.disabled = false;
      }
    };
  }
  if ($('#actCoachBroadcast')) {
    $('#actCoachBroadcast').onclick = async () => {
      dlg.close();
      const { openCoachBroadcastSheet } = await import('./views/coach/broadcast.js');
      openCoachBroadcastSheet(profile);
    };
  }
  appUpdateLib.getVersionFooterText().then((txt) => {
    const foot = $('#accountVersionFoot', dlg);
    if (foot) foot.textContent = txt;
  }).catch(() => {});
  if ($('#actPrivacy')) $('#actPrivacy').onclick = () => dlg.close();
  if ($('#actWatchGuide')) {
    $('#actWatchGuide').onclick = async () => {
      dlg.close();
      const { openWatchGuideSheet } = await import('./lib/watchGuide.js');
      openWatchGuideSheet({ onConnect: () => openConnectWatchSheet(profile, () => accountSheet(profile)) });
    };
  }
  if ($('#actInstallGuide')) {
    $('#actInstallGuide').onclick = async () => {
      dlg.close();
      const { openInstallGuideSheet } = await import('./lib/installGuide.js');
      openInstallGuideSheet({ auto: false });
    };
  }
  if ($('#actCoachBackup')) {
    $('#actCoachBackup').onclick = async (ev) => {
      const row = ev.currentTarget;
      const metaEl = $('#actBackupMeta', dlg);
      if (metaEl) metaEl.textContent = 'Đang xuất toàn bộ dữ liệu…';
      row.disabled = true;
      try {
        const payload = await backupLib.exportCoachBackupJson({ coachId: profile.id });
        backupLib.triggerBackupDownload(payload);
        const nowIso = backupLib.markBackupDone(payload.exported_at);
        if (metaEl) metaEl.textContent = `Lần sao lưu gần nhất: ${backupLib.formatBackupStatus(nowIso)}`;
        toast('Đã tải xuống file sao lưu JSON đầy đủ.');
      } catch (err) {
        toast(err?.message || 'Không sao lưu được lúc này.', 'error');
        if (metaEl) metaEl.textContent = `Lần sao lưu gần nhất: ${backupLib.formatBackupStatus(backupLib.getLastBackupAt())}`;
      } finally {
        row.disabled = false;
      }
    };
  }
  if ($('#actOnboarding')) {
    $('#actOnboarding').onclick = async () => {
      dlg.close();
      await import('./lib/tourSteps.js');
      const { openHelpCenter } = await import('./lib/tour.js');
      openHelpCenter({ role: 'client' });
    };
  }
  if ($('#actCoachHelp')) {
    $('#actCoachHelp').onclick = async () => {
      dlg.close();
      await import('./lib/tourSteps.js');
      const { openHelpCenter } = await import('./lib/tour.js');
      openHelpCenter({ role: 'coach' });
    };
  }

  const signOutBtn = $('#actSignOut', dlg);
  if (signOutBtn) {
    signOutBtn.onclick = async () => {
      const { handleLogoutClick } = await import('./auth.js');
      await handleLogoutClick(signOutBtn, signOutBtn.querySelector('.menu-row__title'));
    };
  }

  if ($('#actBackCoach')) {
    $('#actBackCoach').onclick = async () => {
      dlg.close();
      const { setSelfMode } = await import('./lib/packages.js');
      setSelfMode(false);
      location.hash = '#/coach';
    };
  }
  if ($('#actSelfMode')) {
    $('#actSelfMode').onclick = async () => {
      dlg.close();
      const { setSelfMode } = await import('./lib/packages.js');
      setSelfMode(true);
      toast('Đã mở Dino Training.');
      location.hash = '#/client';
    };
  }
}

/** Khóa nút trong lúc chờ, tự mở lại. */
export async function busy(btn, fn) {
  const label = btn.textContent; btn.disabled = true; btn.textContent = 'Đang xử lý…';
  try { return await fn(); } finally { btn.disabled = false; btn.textContent = label; }
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('vi-VN') : '');

export function watchOnline() {
  const b = $('#offline');
  const upd = () => (b.hidden = navigator.onLine);
  addEventListener('online', upd); addEventListener('offline', upd); upd();
}

/** Modal xác nhận dùng chung DINOMET (thay thế window.confirm) */
/** DINO-043: nhấp nháy xác nhận ngắn trên phần tử vừa bấm (tôn trọng giảm chuyển động). */
export function pulseOk(el) {
  if (!el || !el.classList) return;
  el.classList.remove('pulse-ok');
  void el.offsetWidth; // khởi động lại animation
  el.classList.add('pulse-ok');
  setTimeout(() => { try { el.classList.remove('pulse-ok'); } catch { /* */ } }, 650);
}

/** DINO-043: hỏi xác nhận trước khi xoá — nút đỏ, chữ rõ. */
export function confirmDelete(what, detail = 'Không hoàn tác được.') {
  return confirmModal({ title: `Xóa ${what}?`, body: detail, confirmText: 'Xóa', cancelText: 'Giữ lại', danger: true });
}

export function confirmModal({ title, body, confirmText = 'Thoát', cancelText = 'Ở lại', danger = true }) {
  return new Promise((resolve) => {
    let dlg = document.getElementById('confirmModal');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'confirmModal';
      document.body.appendChild(dlg);
    }
    dlg.innerHTML = `
      <h3 style="margin:0 0 8px">${esc(title)}</h3>
      <p class="muted" style="margin:0 0 20px;font-size:14px;line-height:1.5">${esc(body)}</p>
      <div class="row" style="gap:10px;justify-content:flex-end">
        <button type="button" class="btn btn--ghost" id="dlgCancel" style="flex:1">${esc(cancelText)}</button>
        <button type="button" class="btn ${danger ? 'btn--danger' : 'btn--primary'}" id="dlgConfirm" style="flex:1">${esc(confirmText)}</button>
      </div>
    `;
    let settled = false;
    const clean = (val) => {
      if (settled) return;
      settled = true;
      try { dlg.close(); } catch { /* */ }
      resolve(val);
    };
    dlg.querySelector('#dlgCancel').onclick = () => clean(false);
    dlg.querySelector('#dlgConfirm').onclick = () => clean(true);
    dlg.oncancel = (e) => { e.preventDefault(); clean(false); };
    dlg.onclick = (e) => { if (e.target === dlg) clean(false); };
    // DINO-043: nếu trình duyệt không mở được hộp thoại thì hỏi bằng confirm gốc — KHÔNG tự đồng ý (tránh xoá nhầm)
    try { dlg.showModal(); } catch {
      let ok = false;
      try { ok = typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(`${title}\n\n${body}`) : false; } catch { ok = false; }
      clean(ok);
    }
  });
}

/** Skeleton loading cho các màn hình chờ dữ liệu (cards | list | chart | session | recipe-grid) */
export function skeleton(kind = 'cards') {
  const bar = (cls = '') => `<div class="skel ${cls}"></div>`;
  if (kind === 'list') {
    return `<div class="skel-stack" aria-busy="true" aria-label="Đang tải">${Array.from({ length: 5 }, () => `<div class="skel-row card"><div class="skel skel--avatar"></div><div class="skel-lines">${bar('skel--line')}${bar('skel--line skel--short')}</div></div>`).join('')}</div>`;
  }
  if (kind === 'chart') {
    return `<div class="skel-stack" aria-busy="true" aria-label="Đang tải biểu đồ">
      <div class="card">${bar('skel--title')}${bar('skel--chart')}</div>
      <div class="card">${bar('skel--title')}${bar('skel--chart')}</div>
    </div>`;
  }
  if (kind === 'session') {
    return `<div class="skel-stack" aria-busy="true" aria-label="Đang tải buổi tập">
      <div class="card">${bar('skel--title')}${bar('skel--line skel--short')}<div class="skel-grid">${bar('skel--pill')}${bar('skel--pill')}${bar('skel--pill')}</div></div>
      <div class="card">${bar('skel--title')}${bar('skel--line')}${bar('skel--line')}${bar('skel--line skel--short')}</div>
    </div>`;
  }
  if (kind === 'recipe-grid') {
    return `<div class="skel-recipe-grid" aria-busy="true" aria-label="Đang tải công thức">${Array.from({ length: 6 }, () => `<div class="card skel-recipe">${bar('skel--thumb')}${bar('skel--line')}${bar('skel--line skel--short')}</div>`).join('')}</div>`;
  }
  return `<div class="skel-stack" aria-busy="true" aria-label="Đang tải">
    <div class="card skel-hero">${bar('skel--line skel--short')}${bar('skel--title')}${bar('skel--chart skel--sm')}</div>
    <div class="card">${bar('skel--line')}${bar('skel--line skel--short')}</div>
  </div>`;
}

/** DINO-031 / DINO-037 — Overlay Ghi công âm thanh & font. Safe cho iOS 16.4+ (dùng div). */
export function openAudioCreditsSheet() {
  document.getElementById('audioCreditsOverlay')?.remove();
  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const ov = document.createElement('div');
  ov.id = 'audioCreditsOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Ghi công âm thanh & font');
  ov.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:16px">Ghi công âm thanh &amp; font</strong>
        <button type="button" class="btn btn--ghost small" id="btnCreditsClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body stack" style="gap:10px">
        <div class="card stack" style="margin:0;gap:6px">
          <strong>Giọng đọc tiếng Việt đồng hồ</strong>
          <p class="small muted" style="margin:0">Piper TTS (MIT) — giọng <code>vi_VN vais1000</code> (medium) dựa trên bộ dữ liệu <strong>VAIS-1000</strong> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>).</p>
          <p class="small muted" style="margin:0">Nguồn dữ liệu: <a href="https://ieee-dataport.org/documents/vais-1000-vietnamese-speech-synthesis-corpus" target="_blank" rel="noopener">IEEE DataPort VAIS-1000</a> · Mô hình: <a href="https://huggingface.co/rhasspy/piper-voices/tree/main/vi/vi_VN/vais1000/medium" target="_blank" rel="noopener">rhasspy/piper-voices</a></p>
        </div>
        <div class="card stack" style="margin:0;gap:6px">
          <strong>Hiệu ứng âm thanh &amp; nhạc chiptune</strong>
          <p class="small muted" style="margin:0">Mixkit (<a href="https://mixkit.co/license/#sfxFree" target="_blank" rel="noopener">Mixkit Sound Effects Free License</a>) cùng các tín hiệu tổng hợp trong skin Neon.</p>
          <p class="small muted" style="margin:0"><strong>Skin Pixel Arcade:</strong> Âm 8-bit &amp; nhạc chiptune tạo bằng code trong app (WebAudio square/triangle/noise) — Project-owned / CC0.</p>
        </div>
        <div class="card stack" style="margin:0;gap:6px">
          <strong>Nhạc nền đồng hồ toàn màn hình</strong>
          <p class="small muted" style="margin:0">Pixabay (<a href="https://pixabay.com/service/license-summary/" target="_blank" rel="noopener">Pixabay Content License</a> — bộ track luyện tập được cấp phép sử dụng trong DINOMET).</p>
        </div>
        <div class="card stack" style="margin:0;gap:6px">
          <strong>Phông chữ Pixel Arcade</strong>
          <p class="small muted" style="margin:0"><strong>VT323</strong> (Peter Hull) và <strong>Press Start 2P</strong> (CodeMan38) — phát hành theo <a href="https://scripts.sil.org/OFL" target="_blank" rel="noopener">SIL Open Font License 1.1 (OFL)</a>, lưu cục bộ tại <code>/coach/fonts/</code>.</p>
        </div>
      </div>
    </div>`;
  document.body.appendChild(ov);

  const close = () => {
    ov.remove();
    document.body.style.overflow = prevOv;
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  ov.querySelector('#btnCreditsClose').onclick = close;
  ov.onclick = (ev) => { if (ev.target === ov) close(); };
  document.addEventListener('keydown', onKey);
}
