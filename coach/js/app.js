// DINO Coach — điểm khởi động (DINO-006)
import { route, start, go, setClientGuard, setSelfCheck } from './router.js';
import { selfMode, lockState } from './lib/packages.js';
import { loadPackages } from './lib/packageStore.js';
import { todayISO } from './lib/plan.js';
import { watchOnline, render, esc, toast } from './ui.js';
import { linkType, linkError, onAuthChange, getSession, getProfile, homeFor, isSigningOut } from './auth.js';
import { loginView, forgotView, setPasswordView, linkErrorView } from './views/auth.js';
import { privacyView } from './views/shared/privacy.js';
import { coachHomeView } from './views/coach/home.js';
import { clientHomeView } from './views/client/home.js';
import { clientLibraryView } from './views/client/library.js';
import { intakeView } from './views/client/intake.js';
import { clientBodyView, clientProfileView } from './views/client/body.js';
import { coachClientView } from './views/coach/client.js';
import { coachLibraryView } from './views/coach/library.js';
import { exerciseView } from './views/shared/exercise.js';
import { coachPlanView } from './views/coach/plan.js';
import { coachSessionView } from './views/coach/session.js';
import { clientPlanView } from './views/client/plan.js';
import { clientSessionView } from './views/client/log.js';
import { coachReviewView } from './views/coach/review.js';
import { coachInboxView } from './views/coach/inbox.js';
import { coachAlertView } from './views/coach/alert.js';
import { flushPending } from './lib/logStore.js';
import { applyHue, getHue, initTheme } from './lib/theme.js';
import { initSkin } from './lib/skin.js';
import { watchGlassArt } from './lib/glassArt.js';
initSkin(); watchGlassArt(); // giao diện trước, màu sau (DINO-077)
initTheme(); // khởi tạo màu & chế độ sáng/tối (DINO-021)
import { initDesktop } from './lib/desktop.js';
initDesktop(); // DINO-054: phím tắt + thanh bên trên máy tính (chỉ khi màn rộng)
import { initDeskInbox } from './views/coach/deskInbox.js';
import { initChartTap } from './lib/chartTap.js';
initDeskInbox(); // DINO-055: Hộp việc chia đôi trên máy tính
initChartTap(); // DINO-073: chạm biểu đồ xem số liệu

(function initDebugOverlay() {
  try {
    const qSearch = new URLSearchParams(location.search);
    const qHash = new URLSearchParams(location.hash.split('?')[1] || '');
    const param = qSearch.get('debug') ?? qHash.get('debug');
    if (param === '1') localStorage.setItem('dcoach_debug', '1');
    else if (param === '0') localStorage.removeItem('dcoach_debug');
    if (localStorage.getItem('dcoach_debug') !== '1') return;
  } catch { return; }

  const errs = [];
  const renderBox = () => {
    if (!document.body || !errs.length) return;
    let box = document.getElementById('dinoDebugBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'dinoDebugBox';
      box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;background:#7f1d1d;color:#fff;border:1.5px solid #fca5a5;border-radius:12px;padding:10px 12px;font:12px/1.4 monospace;box-shadow:0 8px 28px rgba(0,0,0,.6);max-height:42vh;overflow:auto';
      document.body.appendChild(box);
    }
    box.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><strong>DEBUG LỖI (${errs.length})</strong><button type="button" id="dinoDebugClose" style="background:#fff;color:#7f1d1d;border:0;border-radius:6px;padding:2px 8px;font-weight:700;cursor:pointer">Đóng</button></div>`
      + errs.map((e) => `<div style="padding:4px 0;border-top:1px solid rgba(255,255,255,.2)">${esc(e)}</div>`).join('');
    box.querySelector('#dinoDebugClose').onclick = () => box.remove();
  };
  const pushErr = (msg) => {
    errs.push(String(msg));
    if (errs.length > 5) errs.shift();
    renderBox();
  };
  window.addEventListener('error', (e) => {
    const loc = e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno || 0})` : '';
    pushErr(`${e.message || 'Error'}${loc}`);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    const msg = r?.message || String(r || 'Unhandled rejection');
    const m = String(r?.stack || '').match(/([^\s/()]+\.m?js:\d+)/);
    pushErr(`${msg}${m ? ` (${m[1]})` : ''}`);
  });
})();
import { coachNutritionView } from './views/coach/nutrition.js';
import { coachFoodsView } from './views/coach/foods.js';
import { clientEatView } from './views/client/eat.js';
import { clientCheckinView } from './views/client/checkin.js';
import { coachCheckinView, coachCheckinListView } from './views/coach/checkin.js';
import { phaseReportView } from './views/shared/phaseReport.js';
import { dashView, clientDashView } from './views/shared/dashboard.js';
import { toolsView } from './views/shared/tools.js';
import { clientAdhocView } from './views/client/adhoc.js';
import { clientAiView } from './views/client/ai.js';
import { clientAssessmentView } from './views/client/assessment.js';
import { coachMonthlyReportView, clientMonthlyReportsView } from './views/shared/monthlyReport.js';
import { recipesView, recipeView } from './views/shared/recipes.js';
import { achievementsView, clientAchievementsView } from './views/shared/achievements.js';
import { initArtTheme } from './lib/art.js';
import { initSfx } from './lib/sfx.js';
import { showIntro } from './lib/intro.js';
import { syncMiniBar } from './lib/activeSession.js';
import {
  initUpdateWatcher,
  canReloadOnControllerChange,
  markSwReloadAttempt,
  ensureCoachSwRegistration,
} from './lib/appUpdate.js';
import { shouldShowOnboarding, showOnboarding } from './views/client/onboarding.js';

route('/', async () => {
  const s = await getSession();
  const p = s ? await getProfile().catch(() => null) : null;
  go(!s || !p ? '#/login' : p.role === 'coach' && selfMode() ? '#/client' : homeFor(p));
}, 'public');
route('/login', loginView, 'public');
route('/forgot', forgotView, 'public');
route('/set-password', setPasswordView, 'public');
route('/link-error', linkErrorView, 'public');
route('/privacy', privacyView, 'public');
route('/coach', coachHomeView, 'coach');
route('/client', clientHomeView, 'client');
route('/client/adhoc/new', clientAdhocView, 'auth');
route('/client/adhoc/:id/edit', clientAdhocView, 'auth');
route('/client/intake', intakeView, 'client');
route('/client/intake/:step', intakeView, 'client');
route('/client/body', clientBodyView, 'client');
route('/client/profile', clientProfileView, 'client');
route('/client/library', clientLibraryView, 'client');
route('/coach/client/:id', coachClientView, 'coach');
route('/coach/library', coachLibraryView, 'coach');
route('/exercise/:id', exerciseView, 'auth');
route('/coach/client/:id/plan', coachPlanView, 'coach');
route('/coach/session/:id', coachSessionView, 'coach');
route('/client/plan', clientPlanView, 'client');
route('/client/session/:id', clientSessionView, 'auth');
route('/client/ai', clientAiView, 'client'); // DINO-024
route('/client/assessment', clientAssessmentView, 'client'); // DINO-070
route('/coach/client/:id/report', coachMonthlyReportView, 'coach'); // DINO-072
route('/client/reports', clientMonthlyReportsView, 'client'); // DINO-072
route('/coach/review/:id', coachReviewView, 'coach');
route('/coach/alert/:id', coachAlertView, 'coach');
route('/coach/inbox', coachInboxView, 'coach');
route('/coach/client/:id/nutrition', coachNutritionView, 'coach');
route('/coach/foods', coachFoodsView, 'coach');
route('/client/eat', clientEatView, 'client');
route('/client/checkin', clientCheckinView, 'client');
route('/coach/checkin/:id', coachCheckinView, 'coach');
route('/coach/client/:id/checkins', coachCheckinListView, 'coach');
route('/phase/:id', phaseReportView, 'auth');
route('/dash/:id', dashView, 'coach');
route('/client/dash', clientDashView, 'client');
route('/tools', toolsView, 'auth');
route('/recipes', recipesView, 'auth'); // DINO-023
route('/recipes/:id', recipeView, 'auth');
route('/client/achievements', clientAchievementsView, 'client');
route('/coach/client/:id/achievements', (ctx) => achievementsView({ params: { id: ctx.params.id }, profile: ctx.profile }), 'coach');
route('/achievements/:id', achievementsView, 'auth');

// DINO-014: khách hết gói quá 3 ngày → màn hình khóa (kiểm tra lại mỗi 60 giây)
setSelfCheck(selfMode);
let lockCache = { at: 0, id: null, st: null };
setClientGuard(async (profile) => {
  if (Date.now() - lockCache.at > 60000 || lockCache.id !== profile.id) {
    try { const { packages } = await loadPackages(profile.id); lockCache = { at: Date.now(), id: profile.id, st: lockState(packages, todayISO()) }; }
    catch { return false; } // lỗi mạng: không khóa
  }
  const st = lockCache.st; if (!st?.locked) return false;
  const { tabbar } = await import('./ui.js'); tabbar(null);
  const d = st.lastEnd ? `${st.lastEnd.slice(8, 10)}/${st.lastEnd.slice(5, 7)}/${st.lastEnd.slice(0, 4)}` : '';
  render(`<div class="card card--flag" style="margin-top:40px;text-align:center" id="locked">
    <div class="art-frame center" style="margin:0 auto 12px;width:120px;height:120px"><img src="/coach/img/art/type/khoa-goi.webp" width="120" height="120" alt="Khóa gói" loading="lazy" style="width:100%;height:100%;object-fit:contain"></div>
    <h1>Gói tập đã hết hạn</h1>
    <p class="muted">${d ? `Gói của bạn hết hạn ngày ${d}. ` : ''}Liên hệ Coach để gia hạn — dữ liệu của bạn vẫn được giữ nguyên.</p>
    <button class="btn btn--block" id="lout" style="margin-top:12px">Đăng xuất</button></div>`);
  const { handleLogoutClick } = await import('./auth.js');
  const loutBtn = document.getElementById('lout');
  loutBtn.onclick = () => handleLogoutClick(loutBtn);
  return true;
});

watchOnline();
initArtTheme(); // DINO-022c: ảnh & logo theo Sáng/Tối
initSfx();
initUpdateWatcher();
addEventListener('dino:route-done', (e) => {
  syncMiniBar();
  const prof = e?.detail?.profile;
  if (prof?.id) {
    import('./lib/notifications.js').then((m) => m.initNotificationsWatcher(prof)).catch(() => {});
    import('./lib/whatsNew.js').then((m) => m.maybeAutoShowWhatsNew({ profile: prof })).catch(() => {});
  } else {
    import('./lib/notifications.js').then((m) => m.stopNotificationsWatcher()).catch(() => {});
  }
});
addEventListener('online', () => flushPending().catch(() => {})); // hiệp ghi lúc mất mạng tự gửi khi có mạng
const handlePushOpen = async ({ kind = null, refId = null, hash = null, refreshBadge = false } = {}) => {
  try {
    const s = await getSession();
    if (!s?.user?.id) return;
    const p = await getProfile().catch(() => null);
    if (!p?.id) return;
    const { openNotificationDetailFromPush } = await import('./lib/notifications.js');
    await openNotificationDetailFromPush(p, { kind, refId, hash });
    if (refreshBadge) {
      const { refreshAppBadgeForProfile } = await import('./lib/appBadge.js');
      refreshAppBadgeForProfile(p).catch(() => {});
    }
  } catch { /* */ }
};
const triggerAppBadgeRefresh = async () => {
  try {
    const s = await getSession();
    const p = s?.user?.id ? await getProfile().catch(() => null) : null;
    const { refreshAppBadgeForProfile } = await import('./lib/appBadge.js');
    await refreshAppBadgeForProfile(p);
  } catch { /* */ }
};
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' || document.visibilityState === 'visible') {
      triggerAppBadgeRefresh();
    }
  });
}
window.addEventListener('dino:badge-refresh', () => { triggerAppBadgeRefresh(); });
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'PUSH_NAVIGATE') {
      handlePushOpen({ kind: e.data.kind || null, refId: e.data.refId || null, hash: e.data.hash || null, refreshBadge: Boolean(e.data.refreshBadge) });
    }
  });
  // DINO-062: Fallback nếu trang không có script bootstrap inline (vd test harness gọi app.js trực tiếp)
  if (!window.__dcoachSwInit) {
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    let cleaningSw = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!canReloadOnControllerChange({ hadController, alreadyReloaded: reloaded, cleaning: cleaningSw })) return;
      reloaded = true;
      markSwReloadAttempt();
      location.reload();
    });
    const isLocalHttp = location.protocol === 'http:' && (location.hostname === '127.0.0.1' || location.hostname === 'localhost');
    if (!isLocalHttp || location.search.includes('sw=1')) {
      ensureCoachSwRegistration({
        onCleaningChange: (v) => { cleaningSw = v; },
      }).catch(console.warn);
    }
  }
}

(async () => {
  try {
    // Link mời / đặt lại mật khẩu: để supabase-js đọc token từ hash xong rồi mới chuyển trang
    const sess = await getSession();
    const introDone = showIntro({ hasSession: !!sess }); // DINO-025a: intro chạy phủ trên nền, không chặn tải app
    await onAuthChange((event) => {
      if (event === 'PASSWORD_RECOVERY') go('#/set-password');
      else if (event === 'SIGNED_OUT' && !isSigningOut()) {
        const cur = location.hash || '';
        const onPublic = cur.startsWith('#/login') || cur.startsWith('#/forgot') || cur.startsWith('#/set-password') || cur.startsWith('#/link-error') || cur.startsWith('#/privacy');
        if (!onPublic) {
          toast('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.', 'error');
          go('#/login');
        }
      }
    });
    if (linkType === 'invite' || linkType === 'recovery') { history.replaceState(null, '', location.pathname); location.hash = '#/set-password'; }
    if (linkError) {
      history.replaceState(null, '', location.pathname);
      location.hash = `#/link-error?code=${encodeURIComponent(linkError)}`;
      await start();
      syncMiniBar();
      return;
    }
    await start();
    syncMiniBar();
    // Nếu app được mở lạnh từ click thông báo đẩy (?notif_kind=...&notif_ref=...), đánh dấu đã đọc
    try {
      const qNotif = new URLSearchParams(location.search);
      const nKind = qNotif.get('notif_kind');
      const nRef = qNotif.get('notif_ref');
      if (nKind || nRef) {
        qNotif.delete('notif_kind');
        qNotif.delete('notif_ref');
        const cleanSearch = qNotif.toString();
        history.replaceState(null, '', location.pathname + (cleanSearch ? `?${cleanSearch}` : '') + location.hash);
        handlePushOpen({ kind: nKind, refId: nRef, hash: location.hash });
      }
    } catch { /* */ }
    // DINO-035: Hướng dẫn từng bước tự động cho khách/coach mới sau khi intro xong
    const tryAutoTour = async () => {
      try {
        const sNow = await getSession();
        if (!sNow) return;
        const p = await getProfile();
        const h = location.hash || '';
        const blocked = h.startsWith('#/client/intake') || h.startsWith('#/login') || h.startsWith('#/forgot') || h.startsWith('#/set-password') || h.startsWith('#/link-error') || h.startsWith('#/terms') || h.startsWith('#/privacy');
        if (blocked || document.getElementById('introSplash') || document.querySelector('dialog[open]')) return;
        const [{ shouldShowAutoTour, isTourActive, startTour }] = await Promise.all([
          import('./lib/tour.js'),
          import('./lib/tourSteps.js'),
        ]);
        if (isTourActive()) return;
        if (p?.role === 'coach' && h.startsWith('#/coach') && shouldShowAutoTour({ role: 'coach' })) {
          startTour('coach_app_tour');
        } else if (p?.role === 'client' && !h.startsWith('#/coach') && shouldShowAutoTour({ role: 'client' })) {
          startTour('client_app_tour');
        }
      } catch { /* bỏ qua lỗi mạng khi kiểm tra tour */ }
    };
    Promise.resolve(introDone).then(() => tryAutoTour());
    window.addEventListener('dino:trigger-auto-tour', () => {
      Promise.resolve(introDone).then(() => setTimeout(tryAutoTour, 80));
    });
    window.addEventListener('dino:tour-done', async (e) => {
      try {
        const d = e?.detail || {};
        if (d.id !== 'client_app_tour' || !d.finished || !d.firstTime) return;
        const { shouldAutoShowInstallGuide, openInstallGuideSheet } = await import('./lib/installGuide.js');
        if (!shouldAutoShowInstallGuide({ role: 'client' })) return;
        setTimeout(() => {
          if (!document.querySelector('#tourOverlay, #consentGateOverlay, .tour-help-overlay, .tools-overlay, dialog[open]')) {
            openInstallGuideSheet({ auto: true });
          }
        }, 280);
      } catch { /* */ }
    });
  } catch (err) {
    console.error(err);
    render(`<div class="card card--flag"><h2>Không kết nối được</h2>
      <p class="muted">Kiểm tra mạng rồi thử lại. ${esc(navigator.onLine ? '' : '(Đang mất mạng)')}</p>
      <button class="btn" onclick="location.reload()">Thử lại</button></div>`);
  }
})();
