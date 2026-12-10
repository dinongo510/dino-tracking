import { render, $, esc, toast, busy, tabbar, icon } from '../ui.js';
import { signIn, sendReset, setPassword, getProfile, homeFor, getSession, JUST_LOGGED_OUT_KEY } from '../auth.js';
import { viError } from '../supabaseClient.js';
import { go } from '../router.js';
import { artSrc, currentTheme } from '../lib/art.js';
import { DINOMET_MARK_CLIP, DINOMET_MARK_PATHS, DINOMET_MARK_VIEWBOX } from '../lib/intro.js';

// DINO-046: Chỗ chờ video nền thật cho màn đăng nhập (null = dùng đồ họa SVG biểu đồ sống)
export const LOGIN_BG_VIDEO = null;

const CHART_LINE_1 = 'M0 220 L55 185 L90 202 L150 128 L190 168 L255 95 L295 148 L355 178 L400 220 L455 185 L490 202 L550 128 L590 168 L655 95 L695 148 L755 178 L800 220';
const CHART_LINE_2 = 'M0 240 L65 210 L110 226 L175 158 L220 196 L290 134 L340 182 L400 240 L465 210 L510 226 L575 158 L620 196 L690 134 L740 182 L800 240';
const CHART_LINE_3 = 'M0 190 L80 148 L125 172 L200 110 L250 146 L320 124 L365 156 L400 190 L480 148 L525 172 L600 110 L650 146 L720 124 L765 156 L800 190';

export function authWatermarkSvg() {
  return `<svg viewBox="${DINOMET_MARK_VIEWBOX}" aria-hidden="true">
    <defs><clipPath id="authWmClip"><rect x="${DINOMET_MARK_CLIP.x}" y="${DINOMET_MARK_CLIP.y}" width="${DINOMET_MARK_CLIP.width}" height="${DINOMET_MARK_CLIP.height}"/></clipPath></defs>
    <g clip-path="url(#authWmClip)" fill="none" stroke="currentColor" stroke-width="10.2" stroke-miterlimit="20">
      <path d="${DINOMET_MARK_PATHS.d}"/>
      <path d="${DINOMET_MARK_PATHS.m}"/>
    </g>
  </svg>`;
}

export function authBgHtml({ videoSrc = LOGIN_BG_VIDEO } = {}) {
  if (videoSrc) {
    return `<div class="auth-bg auth-bg--video" id="authBg" aria-hidden="true">
      <video class="auth-bg__video" src="${esc(videoSrc)}" muted playsinline loop autoplay></video>
      <div class="auth-bg__scrim"></div>
    </div>`;
  }
  return `<div class="auth-bg" id="authBg" aria-hidden="true">
    <div class="auth-bg__glow"></div>
    <div class="auth-bg__wm">${authWatermarkSvg()}</div>
    <div class="auth-bg__chart-wrap">
      <svg class="auth-bg__chart" viewBox="0 0 800 280" preserveAspectRatio="none">
        <path class="auth-chart-ln auth-chart-ln--3" d="${CHART_LINE_3}"/>
        <path class="auth-chart-ln auth-chart-ln--2" d="${CHART_LINE_2}"/>
        <path class="auth-chart-ln auth-chart-ln--1" d="${CHART_LINE_1}"/>
        <path class="auth-chart-dot" pathLength="100" d="${CHART_LINE_1}"/>
      </svg>
    </div>
  </div>`;
}

let authBgCleanup = null;
function destroyAuthBg() {
  if (authBgCleanup) {
    authBgCleanup();
    authBgCleanup = null;
  }
}

function bindAuthBgLifecycle() {
  destroyAuthBg();
  if (typeof document === 'undefined') return;
  const sync = () => {
    const el = document.getElementById('authBg');
    if (!el) return;
    el.classList.toggle('is-paused', Boolean(document.hidden));
    const vid = el.querySelector('video');
    if (vid) {
      if (document.hidden) vid.pause?.();
      else vid.play?.().catch?.(() => {});
    }
  };
  document.addEventListener('visibilitychange', sync);
  sync();
  authBgCleanup = () => document.removeEventListener('visibilitychange', sync);
}

if (typeof addEventListener === 'function') {
  addEventListener('hashchange', destroyAuthBg);
}

function pwFieldHtml({ name, label, autocomplete, minlength = 0 }) {
  return `
    <label class="field">
      <span>${esc(label)}</span>
      <div class="row" style="gap:6px;align-items:center">
        <input class="input" name="${esc(name)}" type="password"${minlength ? ` minlength="${minlength}"` : ''} autocomplete="${esc(autocomplete)}" required style="flex:1;min-width:0">
        <button type="button" class="btn btn--ghost small" data-toggle-pw="${esc(name)}" aria-label="Hiện mật khẩu" aria-pressed="false" style="flex:none;min-height:44px;min-width:44px;padding:0 10px;display:inline-flex;align-items:center;justify-content:center;gap:4px">
          <span data-pw-ico>${icon('eye', 18)}</span>
        </button>
      </div>
    </label>`;
}

function bindPwToggles(root = document) {
  root.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = root.querySelector(`input[name="${btn.dataset.togglePw}"]`);
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(show));
      btn.setAttribute('aria-label', show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
      const ico = btn.querySelector('[data-pw-ico]');
      if (ico) ico.innerHTML = icon(show ? 'eyeOff' : 'eye', 18);
    });
  });
}

function renderResendLinkBlock({ title, desc }) {
  render(`
    ${authBgHtml()}
    <div style="position:relative;z-index:1">
      <div class="center" style="padding-bottom:16px">
        <img src="${artSrc('/coach/icons/logo-full.png', currentTheme())}" data-neon-src="/coach/icons/logo-full.png" alt="DINOMET" style="width:196px;height:auto;display:block;margin:0 auto 10px">
      </div>
      <div class="card card--flag" id="linkErrorCard">
        <h1 style="margin:0 0 8px;font-size:20px">${esc(title)}</h1>
        <p class="muted" style="margin:0 0 14px">${esc(desc)}</p>
        <form id="resendLinkForm" class="stack" style="gap:10px" novalidate>
          <label class="field" style="margin:0">
            <span>Email của bạn</span>
            <input class="input" id="resendEmail" name="email" type="email" autocomplete="email" placeholder="ten@email.com" required>
          </label>
          <div id="resendStatus" class="small" hidden></div>
          <button type="submit" class="btn btn--primary btn--block" id="btnResendLink">Gửi lại link</button>
        </form>
        <div class="row" style="gap:8px;margin-top:10px">
          <a class="btn btn--ghost btn--block small" href="#/login">← Quay lại đăng nhập</a>
        </div>
      </div>
      <p class="center small muted" style="margin-top:12px"><a href="#/privacy">Chính sách quyền riêng tư</a></p>
    </div>
  `);
  bindAuthBgLifecycle();
  const form = $('#resendLinkForm');
  const statusEl = $('#resendStatus');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = String(new FormData(e.target).get('email') || '').trim();
    if (!email || !email.includes('@')) {
      statusEl.hidden = false;
      statusEl.className = 'small text-alert';
      statusEl.textContent = 'Nhập địa chỉ email hợp lệ.';
      return;
    }
    await busy(e.submitter, async () => {
      try {
        await sendReset(email);
        statusEl.hidden = false;
        statusEl.className = 'small';
        statusEl.style.color = 'var(--ok)';
        statusEl.textContent = 'Đã gửi link mới vào email của bạn. Kiểm tra cả mục Spam nếu chưa thấy.';
        toast('Đã gửi link mới vào hộp thư.');
      } catch (err) {
        const msg = viError(err);
        statusEl.hidden = false;
        statusEl.className = 'small text-alert';
        statusEl.textContent = msg;
        toast(msg, 'error');
      }
    });
  });
}

export async function loginView() {
  tabbar(null);
  let justLoggedOut = false;
  try {
    justLoggedOut = sessionStorage.getItem(JUST_LOGGED_OUT_KEY) === '1';
    if (justLoggedOut) sessionStorage.removeItem(JUST_LOGGED_OUT_KEY);
  } catch { /* */ }
  if (!justLoggedOut && await getSession()) {
    const prof = await getProfile().catch(() => null);
    if (prof) return go(homeFor(prof));
  }
  render(`
    ${authBgHtml()}
    <div style="position:relative;z-index:1">
      <div class="center" style="padding-bottom:16px"><img src="${artSrc('/coach/icons/logo-full.png', currentTheme())}" data-neon-src="/coach/icons/logo-full.png" alt="DINOMET" style="width:196px;height:auto;display:block;margin:0 auto 10px"><p class="muted">Đăng nhập để xem kế hoạch của bạn</p></div>
      <form id="f" class="card" novalidate>
        <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="email" required></label>
        ${pwFieldHtml({ name: 'password', label: 'Mật khẩu', autocomplete: 'current-password' })}
        <div id="loginErr" class="small text-alert" hidden style="margin-bottom:8px"></div>
        <button class="btn btn--primary btn--block">Đăng nhập</button>
      </form>
      <p class="center small" style="padding:8px 0"><a href="#/forgot">Quên mật khẩu?</a></p>
      <p class="center small muted" style="padding:0 0 8px">Chưa có tài khoản? Liên hệ Coach Dino để nhận link mời.</p>
      <p class="center small muted" style="padding:0"><a href="#/privacy" id="loginPrivacyLink">Chính sách quyền riêng tư</a></p>
    </div>`);

  bindAuthBgLifecycle();
  bindPwToggles(document);
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('#loginErr');
    errEl.hidden = true;
    const fd = new FormData(e.target);
    const email = String(fd.get('email') || '').trim();
    const password = String(fd.get('password') || '');
    if (!email || !email.includes('@')) {
      errEl.textContent = 'Nhập địa chỉ email hợp lệ.';
      errEl.hidden = false;
      return;
    }
    if (!password) {
      errEl.textContent = 'Nhập mật khẩu của bạn.';
      errEl.hidden = false;
      return;
    }
    await busy(e.submitter, async () => {
      try {
        await signIn(email, password);
        const prof = await getProfile(true);
        window.addEventListener('dino:route-done', () => {
          window.dispatchEvent(new CustomEvent('dino:trigger-auto-tour'));
        }, { once: true });
        go(homeFor(prof));
      } catch (err) {
        const msg = viError(err);
        errEl.textContent = msg;
        errEl.hidden = false;
        toast(msg, 'error');
      }
    });
  });
}

export async function forgotView() {
  tabbar(null);
  render(`
    ${authBgHtml()}
    <div style="position:relative;z-index:1">
      <div class="center" style="padding-bottom:16px"><img src="${artSrc('/coach/icons/logo-full.png', currentTheme())}" data-neon-src="/coach/icons/logo-full.png" alt="DINOMET" style="width:196px;height:auto;display:block;margin:0 auto 10px"><p class="muted">Nhập email, hệ thống sẽ gửi link đặt lại mật khẩu.</p></div>
      <form id="f" class="card" novalidate>
        <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="email" required></label>
        <div id="forgotStatus" class="small" hidden style="margin-bottom:8px"></div>
        <button class="btn btn--primary btn--block">Gửi link</button>
      </form>
      <p class="small"><a href="#/login">← Quay lại đăng nhập</a></p>
    </div>`);
  bindAuthBgLifecycle();
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const st = $('#forgotStatus');
    const email = String(new FormData(e.target).get('email') || '').trim();
    if (!email || !email.includes('@')) {
      st.hidden = false;
      st.className = 'small text-alert';
      st.textContent = 'Nhập địa chỉ email hợp lệ.';
      return;
    }
    await busy(e.submitter, async () => {
      try {
        await sendReset(email);
        st.hidden = false;
        st.className = 'small';
        st.style.color = 'var(--ok)';
        st.textContent = 'Đã gửi link đặt lại mật khẩu. Kiểm tra hộp thư (cả mục Spam).';
        toast('Đã gửi. Kiểm tra hộp thư (cả mục Spam).');
      } catch (err) {
        const msg = viError(err);
        st.hidden = false;
        st.className = 'small text-alert';
        st.textContent = msg;
        toast(msg, 'error');
      }
    });
  });
}

export async function linkErrorView() {
  tabbar(null);
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const code = qs.get('code') || 'otp_expired';
  const expired = code === 'otp_expired' || code === 'access_denied';
  renderResendLinkBlock({
    title: expired ? 'Link đã hết hạn hoặc đã dùng' : 'Link đăng nhập không hợp lệ',
    desc: expired
      ? 'Link mời hoặc link đặt lại mật khẩu chỉ dùng được một lần trong thời gian ngắn. Nhập email bên dưới để nhận link mới hoặc nhờ Coach Dino gửi lại lời mời.'
      : 'Link truy cập bị thiếu hoặc không hợp lệ. Nhập email bên dưới để nhận link mới.',
  });
}

/** Dùng cho link mời (invite) và link đặt lại mật khẩu (recovery). */
export async function setPasswordView() {
  tabbar(null);
  if (!(await getSession())) {
    renderResendLinkBlock({
      title: 'Link đã hết hạn hoặc đã dùng',
      desc: 'Phiên tạo mật khẩu đã hết hạn hoặc link chỉ dùng được 1 lần. Nhập email bên dưới để nhận link mới, hoặc nhờ Coach Dino gửi lại lời mời.',
    });
    return;
  }
  render(`
    ${authBgHtml()}
    <div style="position:relative;z-index:1">
      <div class="center" style="padding-bottom:16px"><img src="${artSrc('/coach/icons/logo-full.png', currentTheme())}" data-neon-src="/coach/icons/logo-full.png" alt="DINOMET" style="width:196px;height:auto;display:block;margin:0 auto 10px"><p class="muted">Tạo mật khẩu cho những lần đăng nhập sau.</p></div>
      <form id="f" class="card" novalidate>
        ${pwFieldHtml({ name: 'p1', label: 'Mật khẩu mới (ít nhất 8 ký tự)', autocomplete: 'new-password', minlength: 8 })}
        ${pwFieldHtml({ name: 'p2', label: 'Nhập lại mật khẩu', autocomplete: 'new-password', minlength: 8 })}
        <div id="setPwErr" class="small text-alert" hidden style="margin-bottom:8px"></div>
        <button class="btn btn--primary btn--block">Lưu và vào app</button>
      </form>
    </div>`);
  bindAuthBgLifecycle();
  bindPwToggles(document);
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = $('#setPwErr');
    errEl.hidden = true;
    const fd = new FormData(e.target);
    const p1 = String(fd.get('p1') || '');
    const p2 = String(fd.get('p2') || '');
    if (p1.length < 8) {
      errEl.textContent = 'Mật khẩu cần ít nhất 8 ký tự.';
      errEl.hidden = false;
      return toast('Mật khẩu cần ít nhất 8 ký tự.', 'error');
    }
    if (p1 !== p2) {
      errEl.textContent = 'Hai mật khẩu chưa khớp.';
      errEl.hidden = false;
      return toast('Hai mật khẩu chưa khớp.', 'error');
    }
    await busy(e.submitter, async () => {
      try {
        await setPassword(p1);
        toast('Đã lưu mật khẩu.');
        const prof = await getProfile(true);
        window.addEventListener('dino:route-done', () => {
          window.dispatchEvent(new CustomEvent('dino:trigger-auto-tour'));
        }, { once: true });
        go(homeFor(prof));
      } catch (err) {
        const msg = viError(err);
        errEl.textContent = msg;
        errEl.hidden = false;
        toast(msg, 'error');
      }
    });
  });
}
