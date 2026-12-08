import { render, $, esc, toast, busy, tabbar, icon } from '../ui.js';
import { signIn, sendReset, setPassword, getProfile, homeFor, getSession, JUST_LOGGED_OUT_KEY } from '../auth.js';
import { viError } from '../supabaseClient.js';
import { go } from '../router.js';
import { initDinometric } from '../lib/dinometric.js';
import { artSrc, currentTheme } from '../lib/art.js';

let dinometricHandle = null;
addEventListener('hashchange', () => {
  if (dinometricHandle) {
    dinometricHandle.destroy();
    dinometricHandle = null;
  }
});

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
  `);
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
  if (dinometricHandle) {
    dinometricHandle.destroy();
    dinometricHandle = null;
  }
  render(`
    <canvas id="dinometricBg" style="position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:0;opacity:0.75"></canvas>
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

  bindPwToggles(document);
  const cvs = document.getElementById('dinometricBg');
  if (cvs) dinometricHandle = initDinometric(cvs);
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
    <div class="center" style="padding-bottom:16px"><img src="${artSrc('/coach/icons/logo-full.png', currentTheme())}" data-neon-src="/coach/icons/logo-full.png" alt="DINOMET" style="width:196px;height:auto;display:block;margin:0 auto 10px"><p class="muted">Nhập email, hệ thống sẽ gửi link đặt lại mật khẩu.</p></div>
    <form id="f" class="card" novalidate>
      <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="email" required></label>
      <div id="forgotStatus" class="small" hidden style="margin-bottom:8px"></div>
      <button class="btn btn--primary btn--block">Gửi link</button>
    </form>
    <p class="small"><a href="#/login">← Quay lại đăng nhập</a></p>`);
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
    <div class="center" style="padding-bottom:16px"><img src="${artSrc('/coach/icons/logo-full.png', currentTheme())}" data-neon-src="/coach/icons/logo-full.png" alt="DINOMET" style="width:196px;height:auto;display:block;margin:0 auto 10px"><p class="muted">Tạo mật khẩu cho những lần đăng nhập sau.</p></div>
    <form id="f" class="card" novalidate>
      ${pwFieldHtml({ name: 'p1', label: 'Mật khẩu mới (ít nhất 8 ký tự)', autocomplete: 'new-password', minlength: 8 })}
      ${pwFieldHtml({ name: 'p2', label: 'Nhập lại mật khẩu', autocomplete: 'new-password', minlength: 8 })}
      <div id="setPwErr" class="small text-alert" hidden style="margin-bottom:8px"></div>
      <button class="btn btn--primary btn--block">Lưu và vào app</button>
    </form>`);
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
