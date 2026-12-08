import { render, $, toast, busy, tabbar } from '../ui.js';
import { signIn, sendReset, setPassword, getProfile, homeFor, getSession } from '../auth.js';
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

export async function loginView() {
  tabbar(null);
  if (await getSession()) return go(homeFor(await getProfile()));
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
        <label class="field"><span>Mật khẩu</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
        <button class="btn btn--primary btn--block">Đăng nhập</button>
      </form>
      <p class="center small" style="padding:8px 0"><a href="#/forgot">Quên mật khẩu?</a></p>
      <p class="center small muted" style="padding:0">Chưa có tài khoản? Liên hệ Coach Dino để nhận link mời.</p>
    </div>`);

  const cvs = document.getElementById('dinometricBg');
  if (cvs) dinometricHandle = initDinometric(cvs);
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await busy(e.submitter, async () => {
      try {
        await signIn(fd.get('email'), fd.get('password'));
        const prof = await getProfile(true);
        window.addEventListener('dino:route-done', () => {
          window.dispatchEvent(new CustomEvent('dino:trigger-auto-tour'));
        }, { once: true });
        go(homeFor(prof));
      } catch (err) { toast(viError(err), 'error'); }
    });
  });
}

export async function forgotView() {
  tabbar(null);
  render(`
    <div class="center" style="padding-bottom:16px"><img src="${artSrc('/coach/icons/logo-full.png', currentTheme())}" data-neon-src="/coach/icons/logo-full.png" alt="DINOMET" style="width:196px;height:auto;display:block;margin:0 auto 10px"><p class="muted">Nhập email, Coach sẽ gửi link đặt lại mật khẩu.</p></div>
    <form id="f" class="card">
      <label class="field"><span>Email</span><input class="input" name="email" type="email" autocomplete="email" required></label>
      <button class="btn btn--primary btn--block">Gửi link</button>
    </form>
    <p class="small"><a href="#/login">← Quay lại đăng nhập</a></p>`);
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    await busy(e.submitter, async () => {
      try { await sendReset(new FormData(e.target).get('email')); toast('Đã gửi. Kiểm tra hộp thư (cả mục Spam).'); }
      catch (err) { toast(viError(err), 'error'); }
    });
  });
}

/** Dùng cho link mời (invite) và link đặt lại mật khẩu (recovery). */
export async function setPasswordView() {
  tabbar(null);
  if (!(await getSession())) {
    render(`<div class="card card--flag"><h2>Link đã hết hạn hoặc đã dùng</h2>
      <p class="muted">Nhờ Coach gửi lại link mời, hoặc dùng “Quên mật khẩu”.</p><a class="btn" href="#/forgot">Quên mật khẩu</a></div>`);
    return;
  }
  render(`
    <div class="center" style="padding-bottom:16px"><img src="${artSrc('/coach/icons/logo-full.png', currentTheme())}" data-neon-src="/coach/icons/logo-full.png" alt="DINOMET" style="width:196px;height:auto;display:block;margin:0 auto 10px"><p class="muted">Dùng mật khẩu này cho những lần đăng nhập sau.</p></div>
    <form id="f" class="card">
      <label class="field"><span>Mật khẩu mới (ít nhất 8 ký tự)</span><input class="input" name="p1" type="password" minlength="8" autocomplete="new-password" required></label>
      <label class="field"><span>Nhập lại</span><input class="input" name="p2" type="password" minlength="8" autocomplete="new-password" required></label>
      <button class="btn btn--primary btn--block">Lưu và vào app</button>
    </form>`);
  $('#f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (fd.get('p1').length < 8) return toast('Mật khẩu cần ít nhất 8 ký tự.', 'error');
    if (fd.get('p1') !== fd.get('p2')) return toast('Hai mật khẩu chưa khớp.', 'error');
    await busy(e.submitter, async () => {
      try {
        await setPassword(fd.get('p1'));
        toast('Đã lưu mật khẩu.');
        const prof = await getProfile(true);
        window.addEventListener('dino:route-done', () => {
          window.dispatchEvent(new CustomEvent('dino:trigger-auto-tour'));
        }, { once: true });
        go(homeFor(prof));
      } catch (err) { toast(viError(err), 'error'); }
    });
  });
}
