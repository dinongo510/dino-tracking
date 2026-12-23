import { themePickerHtml, bindThemePicker } from '../../lib/theme.js';
import { skinPickerHtml, bindSkinPicker, getSkin } from '../../lib/skin.js';
import { render, $, esc, icon, toast, busy, openAudioCreditsSheet, openConnectWatchSheet, mountPushPanel, confirmModal } from '../../ui.js';
import { handleLogoutClick } from '../../auth.js';
import { renderBody } from '../shared/body.js';
import { renderPhotos } from '../shared/photos.js';
import { clientTabs } from './home.js';
import { hapticsOn, setHaptics, haptic } from '../../lib/haptics.js';
import { wakeLockPref, setWakeLockPref } from '../../lib/wakeLock.js';
import { loadIntake } from './intake.js';
import { STEPS, GOAL_VI, getVal } from '../../lib/intake.js';
import { countDoneToursForRole, openHelpCenter } from '../../lib/tour.js';
import { exportClientDataJson, triggerJsonDownload, sendDeleteAccountRequest, CONSENT_TEXT, getSavedConsentAt } from '../../lib/privacy.js';
import { openInstallGuideSheet } from '../../lib/installGuide.js';
import { openWatchGuideSheet } from '../../lib/watchGuide.js';
import { formatVersionFoot, getCachedServerVersion, getVersionFooterText, manualCheckAndUpdate } from '../../lib/appUpdate.js';
import { openWhatsNewSheet } from '../../lib/whatsNew.js';
import { loadPackages } from '../../lib/packageStore.js';
import { currentPackage, pkgStatus, pkgLine, autoName } from '../../lib/packages.js';
import { todayISO, mondayOf } from '../../lib/plan.js';
import { soundOn, setSound } from '../../lib/sfx.js';
import * as watch from '../../lib/watchLink.js';
import '../../lib/tourSteps.js';

export async function clientBodyView({ profile }) {
  clientTabs();
  render(`
    <h1>Cơ thể &amp; Tiến độ</h1>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin:6px 0 10px">
      <a class="btn btn--primary" href="#/client/dash" id="btnClientDash" data-tour="body-dash-btn" style="flex:1 1 130px;text-align:center">Biểu đồ tiến độ →</a>
      <a class="btn" href="#/client/achievements" id="btnClientAchievements" data-tour="body-ach-btn" style="flex:1 1 130px;text-align:center;display:inline-flex;align-items:center;justify-content:center;gap:6px">${icon('trophy', 16)} Thành tựu</a>
    </div>
    <button type="button" class="card menu-row" id="btnBodyWrapped" style="margin:0 0 12px;width:100%">
      <span class="menu-row__ico">${icon('star', 16)}</span>
      <span class="menu-row__main"><span class="menu-row__title">Tổng kết tuần</span></span>
      <span class="menu-row__right">Xem story</span>
      <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
    </button>
    <p class="muted small">Cân vào buổi sáng, sau khi đi vệ sinh, trước khi ăn. Đo vòng eo ngang rốn.</p>
    <div id="body" data-tour="body-entry"></div>
    <div id="photos" data-tour="body-photos"></div>
  `);
  $('#btnBodyWrapped')?.addEventListener('click', async (ev) => {
    await busy(ev.currentTarget, async () => {
      try {
        const [{ loadWeeklyBundle }, { loadExercises }, { targetWrappedWeek, computeWeeklySummary, vnNowParts }, { openWrappedStory }] = await Promise.all([
          import('../../lib/dashboardStore.js'),
          import('../../lib/exercises.js'),
          import('../../lib/weekly.js'),
          import('../shared/wrapped.js'),
        ]);
        const [bundle, exList] = await Promise.all([loadWeeklyBundle(profile.id), loadExercises()]);
        const exById = new Map(exList.map((e) => [e.id, e]));
        const now = new Date();
        const tryWeeks = [targetWrappedWeek(now), mondayOf(vnNowParts(now).iso)];
        let picked = null;
        for (const ws of tryWeeks) {
          const sum = computeWeeklySummary({ weekStart: ws, ...bundle, exById });
          if (sum?.hasActivity) { picked = sum; break; }
        }
        if (picked) {
          openWrappedStory({ summary: picked, fullName: profile.full_name, canShare: true, now });
        } else {
          toast('Chưa có dữ liệu buổi tập trong tuần gần đây.');
        }
      } catch {
        toast('Không mở được Tổng kết tuần lúc này.', 'error');
      }
    });
  });
  await renderBody($('#body'), profile.id, profile.id);
  await renderPhotos($('#photos'), profile.id, profile.id);
  const hasBodyData = Boolean($('#body ul.list li'));
  const hasPhotoData = Boolean($('#photos img'));
  if (!hasBodyData) $('#body')?.setAttribute('data-tour-empty', '1');
  if (!hasPhotoData) $('#photos')?.setAttribute('data-tour-empty', '1');
  import('../../lib/tour.js').then(async ({ maybeRenderScreenHint }) => {
    await import('../../lib/tourSteps.js');
    maybeRenderScreenHint(document.querySelector('main'), { screen: 'progress', tourId: 'client_progress', hasContent: hasBodyData || hasPhotoData });
  }).catch(() => {});
}

export async function clientProfileView({ profile }) {
  clientTabs();
  const { getAvatarUrl, openAvatarCropModal, uploadAvatar } = await import('../../lib/avatar.js');
  let avatarUrl = profile.avatar_url;
  if (!avatarUrl && profile.avatar_path) {
    avatarUrl = await getAvatarUrl(profile.avatar_path);
    profile.avatar_url = avatarUrl;
  }
  const initials = (profile.full_name || 'U').trim().split(/\s+/).slice(-2).map((w) => w[0]?.toUpperCase()).join('');

  const [h, pk] = await Promise.all([
    loadIntake(profile.id),
    loadPackages(profile.id).catch(() => ({ packages: [], usedById: {} })),
  ]);
  const today = todayISO();
  const curPkg = currentPackage(pk.packages, pk.usedById, today);
  const pkgSt = curPkg ? pkgStatus(curPkg, pk.usedById[curPkg.id] || 0, today) : null;
  const pkgSummary = curPkg ? (curPkg.name || autoName(curPkg)) : 'Chưa có gói';
  const pkgDetailLine = curPkg && pkgSt ? pkgLine(curPkg, pkgSt) : '';
  const goalSummary = GOAL_VI[h?.goal] || 'Chưa chốt mục tiêu';
  const showField = (f) => {
    let v = getVal({ ...h, profile }, f.key);
    if (v == null || v === '') return '';
    if (f.options) v = (f.options.find(([k]) => k === String(v)) || [, v])[1];
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) v = String(v).split('-').reverse().join('/');
    return `<li style="display:block"><div class="small muted">${esc(f.label)}</div><div>${esc(v)}</div></li>`;
  };
  const helpStats = countDoneToursForRole('client');

  const openPersonalInfoSheet = () => {
    document.getElementById('personalInfoOverlay')?.remove();
    const prevOv = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const ov = document.createElement('div');
    ov.id = 'personalInfoOverlay';
    ov.className = 'tools-overlay share-sheet-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Thông tin cá nhân');
    ov.innerHTML = `
      <div class="tools-overlay__panel">
        <div class="sheet-handle"></div>
        <div class="row row--between" style="flex:none;margin-bottom:8px">
          <strong style="font-size:16px">Thông tin cá nhân</strong>
          <button type="button" class="btn btn--ghost small" id="btnPersonalClose" aria-label="Đóng">${icon('close', 18)}</button>
        </div>
        <div class="tools-sheet__body stack" style="gap:10px">
          <div class="card" style="margin:0">
            <div class="row row--between" style="align-items:center">
              <div><strong>Ảnh đại diện</strong><div class="small muted">Cập nhật ảnh hiển thị</div></div>
              <button type="button" class="btn btn--ghost small" id="btnSheetChangeAvatar">${icon('camera', 15)} Đổi ảnh</button>
            </div>
          </div>
          ${h ? STEPS.map((s, i) => `
            <div class="card" style="margin:0">
              <div class="row row--between" style="margin-bottom:6px">
                <strong style="font-size:14.5px">${esc(s.title)}</strong>
                <a class="small" href="#/client/intake/${i}" data-personal-edit>Sửa</a>
              </div>
              <ul class="list small">${s.fields.filter((f) => f.key && !f.key.startsWith('parq.') && !f.key.startsWith('measure.')).map(showField).join('') || '<li class="muted small">—</li>'}</ul>
            </div>
          `).join('') : `<div class="card" style="margin:0"><p class="muted small" style="margin:0 0 8px">Bạn chưa điền hồ sơ cá nhân.</p><a class="btn btn--primary btn--block" href="#/client/intake" data-personal-edit>Điền hồ sơ</a></div>`}
        </div>
      </div>`;
    document.body.appendChild(ov);
    let closed = false;
    const closeOv = () => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOv;
      ov.remove();
    };
    const onKey = (ev) => { if (ev.key === 'Escape') closeOv(); };
    document.addEventListener('keydown', onKey);
    ov.querySelector('#btnPersonalClose').onclick = closeOv;
    ov.onclick = (ev) => { if (ev.target === ov) closeOv(); };
    ov.querySelectorAll('[data-personal-edit]').forEach((el) => { el.onclick = closeOv; });
    ov.querySelector('#btnSheetChangeAvatar')?.addEventListener('click', () => {
      closeOv();
      $('#avatarFileInput')?.click();
    });
  };

  render(`
    <h1 style="margin:2px 0 10px">Hồ sơ của bạn</h1>
    <div class="card" id="profileAvatarCard" style="margin-bottom:var(--gap)">
      <div class="row" style="gap:14px;align-items:center">
        <div id="avatarPreviewBox" class="avatar-btn" style="width:58px;height:58px;font-size:19px;padding:0;overflow:hidden;flex:none">
          ${avatarUrl ? `<img src="${esc(avatarUrl)}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : esc(initials)}
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-weight:700;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(profile.full_name || 'Học viên')}</div>
          <div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(goalSummary)} · ${esc(pkgSummary)}</div>
          ${profile.phone ? `<div class="small muted">${esc(profile.phone)}</div>` : ''}
        </div>
        <button type="button" class="btn btn--ghost small" id="btnChangeAvatar" aria-label="Đổi ảnh đại diện" style="flex:none;padding:6px 10px">
          ${icon('camera', 16)}
        </button>
        <input type="file" id="avatarFileInput" accept="image/*" style="display:none">
      </div>
    </div>

    <div class="card menu-card">
      ${curPkg && pkgSt ? `<div class="menu-section row row--between" id="profilePkgCard" style="gap:10px;align-items:center">
        <div style="min-width:0">
          <div class="small muted">Gói: ${esc(pkgSummary)}</div>
          <strong style="font-size:14.5px">${esc(pkgDetailLine)}</strong>
        </div>
        ${pkgSt.warn?.length ? `<span class="badge badge--warn">${esc(pkgSt.warn[0])}</span>` : ''}
      </div>` : ''}
      <button type="button" class="menu-row" id="btnPersonalInfo">
        <span class="menu-row__ico">${icon('user', 18)}</span>
        <span class="menu-row__main">
          <span class="menu-row__title">Thông tin cá nhân</span>
          <span class="menu-row__sub">Họ tên, ngày sinh, chiều cao, mục tiêu, liên hệ</span>
        </span>
        <span class="menu-row__right">${h?.updated_at ? 'Xem & sửa' : 'Chưa điền'}</span>
        <span class="menu-row__chev">${icon('chevronRight', 16)}</span>
      </button>
    </div>

    <div class="list-group-label">Công cụ của bạn</div>
    <div class="card menu-card">
      <a class="menu-row" href="#/client/assessment" id="btnClientAssessment">
        <span class="menu-row__ico">${icon('camera', 18)}</span>
        <span class="menu-row__main">
          <span class="menu-row__title">Kiểm tra tư thế</span>
          <span class="menu-row__sub">Quay/chụp 4 bước gửi Coach xem</span>
        </span>
        <span class="menu-row__chev">${icon('chevronRight', 16)}</span>
      </a>
      <a class="menu-row" href="#/client/reports" id="btnClientMonthlyReports">
        <span class="menu-row__ico">${icon('calendar', 18)}</span>
        <span class="menu-row__main">
          <span class="menu-row__title">Báo cáo tháng</span>
          <span class="menu-row__sub">Xem tổng kết tháng &amp; lưu PDF</span>
        </span>
        <span class="menu-row__chev">${icon('chevronRight', 16)}</span>
      </a>
      <a class="menu-row" href="#/client/library" id="btnClientLib">
        <span class="menu-row__ico">${icon('book', 18)}</span>
        <span class="menu-row__main"><span class="menu-row__title">Kho bài tập cá nhân</span></span>
        <span class="menu-row__chev">${icon('chevronRight', 16)}</span>
      </a>
      <a class="menu-row" href="#/tools" id="btnTools" data-tour="profile-tools">
        <span class="menu-row__ico">${icon('tool', 18)}</span>
        <span class="menu-row__main">
          <span class="menu-row__title">Công cụ hỗ trợ</span>
          <span class="menu-row__sub">Pace, 1RM, đĩa tạ, quay WOD</span>
        </span>
        <span class="menu-row__chev">${icon('chevronRight', 16)}</span>
      </a>
      <button type="button" class="menu-row" id="btnProfileWatch" data-tour="profile-watch">
        <span class="menu-row__ico">${icon('timer', 18)}</span>
        <span class="menu-row__main">
          <span class="menu-row__title">Đồng hồ thể thao</span>
          <span class="menu-row__sub" id="profileWatchSub">Intervals / Zepp / Garmin</span>
        </span>
        <span class="menu-row__right" id="profileWatchStatus">Đang kiểm tra…</span>
        <span class="menu-row__chev">${icon('chevronRight', 16)}</span>
      </button>
    </div>

    <div class="list-group-label">Cài đặt</div>
    <div class="card menu-card">
      ${themePickerHtml({ flat: true })}
      ${skinPickerHtml(getSkin(), { flat: true })}
      <label class="menu-row" style="cursor:pointer">
        <span class="menu-row__ico">${icon('volume', 18)}</span>
        <span class="menu-row__main">
          <span class="menu-row__title">Âm thanh hiệu ứng</span>
          <span class="menu-row__sub">Chuông nghỉ, huy hiệu, ăn mừng</span>
        </span>
        <input type="checkbox" id="chkProfileSound" style="width:22px;height:22px;accent-color:var(--tint);flex:none">
      </label>
      <label class="menu-row" style="cursor:pointer">
        <span class="menu-row__ico">${icon('lightning', 18)}</span>
        <span class="menu-row__main">
          <span class="menu-row__title">Rung phản hồi</span>
          <span class="menu-row__sub">Rung nhẹ khi xong hiệp, hết giờ nghỉ, phá kỷ lục</span>
        </span>
        <input type="checkbox" id="chkProfileHaptics" style="width:22px;height:22px;accent-color:var(--tint);flex:none">
      </label>
      <label class="menu-row" style="cursor:pointer">
        <span class="menu-row__ico">${icon('smartphone', 18)}</span>
        <span class="menu-row__main">
          <span class="menu-row__title">Giữ màn hình sáng khi tập</span>
          <span class="menu-row__sub">Không tự tắt màn hình trong lúc ghi buổi tập</span>
        </span>
        <input type="checkbox" id="chkProfileWake" style="width:22px;height:22px;accent-color:var(--tint);flex:none">
      </label>
      <div class="menu-section stack" id="profilePushCard" style="gap:8px">
        <div class="row row--between" style="align-items:center">
          <strong style="display:inline-flex;align-items:center;gap:8px;font-size:14.5px">${icon('bell', 17)} Thông báo đẩy</strong>
          <span class="small muted" id="profilePushState">Đang kiểm tra…</span>
        </div>
        <div id="profilePushBody" class="stack" style="gap:8px"></div>
      </div>
      <div class="menu-section stack" id="myDataCard" style="gap:8px;padding-bottom:0">
        <div class="row row--between" style="align-items:center">
          <strong style="display:inline-flex;align-items:center;gap:8px;font-size:14.5px">${icon('shield', 17)} Dữ liệu của tôi</strong>
          <span class="badge">Nghị định 13/2023</span>
        </div>
        <p class="small muted" style="margin:0">${profile.consent_at || h?.lifestyle?.consent_at || getSavedConsentAt(profile.id) ? 'Bạn đã đồng ý xử lý dữ liệu sức khỏe để huấn luyện.' : esc(CONSENT_TEXT)}</p>
        <div id="deleteReqStatus" class="small" hidden></div>
        <div style="margin:2px -14px 0;border-top:1px solid var(--line)">
          <button type="button" class="menu-row" id="btnExportMyData">
            <span class="menu-row__ico">${icon('download', 16)}</span>
            <span class="menu-row__main"><span class="menu-row__title">Tải dữ liệu của tôi (JSON)</span></span>
            <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
          </button>
          <button type="button" class="menu-row menu-row--danger" id="btnDeleteAccountReq">
            <span class="menu-row__ico">${icon('alert', 16)}</span>
            <span class="menu-row__main"><span class="menu-row__title">Yêu cầu xóa tài khoản</span></span>
            <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
          </button>
        </div>
      </div>
    </div>

    <div class="list-group-label">Trợ giúp &amp; thông tin</div>
    <div class="card menu-card menu-card--compact">
      <button type="button" class="menu-row" id="btnProfileHelp" data-tour="profile-help">
        <span class="menu-row__ico">${icon('book', 16)}</span>
        <span class="menu-row__main"><span class="menu-row__title">Hướng dẫn sử dụng</span></span>
        <span class="menu-row__right" id="profileHelpCount">đã xem ${helpStats.done}/${helpStats.total}</span>
        <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
      </button>
      <button type="button" class="menu-row" id="btnProfileWatchGuide" data-tour="profile-watch-guide">
        <span class="menu-row__ico">${icon('timer', 16)}</span>
        <span class="menu-row__main"><span class="menu-row__title">Kết nối đồng hồ</span></span>
        <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
      </button>
      <button type="button" class="menu-row" id="btnProfileInstall">
        <span class="menu-row__ico">${icon('smartphone', 16)}</span>
        <span class="menu-row__main"><span class="menu-row__title">Cài app lên màn hình chính</span></span>
        <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
      </button>
      <a class="menu-row" href="#/privacy" id="btnProfilePrivacy">
        <span class="menu-row__ico">${icon('shield', 16)}</span>
        <span class="menu-row__main"><span class="menu-row__title">Chính sách quyền riêng tư</span></span>
        <span class="menu-row__right">NĐ 13/2023</span>
        <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
      </a>
      <button type="button" class="menu-row" id="btnProfileWhatsNew">
        <span class="menu-row__ico">${icon('star', 16)}</span>
        <span class="menu-row__main"><span class="menu-row__title">Có gì mới</span></span>
        <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
      </button>
      <button type="button" class="menu-row" id="btnProfileRefreshApp">
        <span class="menu-row__ico">${icon('refresh', 16)}</span>
        <span class="menu-row__main"><span class="menu-row__title">Làm mới app</span></span>
        <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
      </button>
      <button type="button" class="menu-row" id="btnAudioCredits" data-tour="profile-credits">
        <span class="menu-row__ico">${icon('music', 16)}</span>
        <span class="menu-row__main"><span class="menu-row__title">Ghi công âm thanh &amp; font</span></span>
        <span class="menu-row__chev">${icon('chevronRight', 15)}</span>
      </button>
    </div>

    <div class="card menu-card">
      <button type="button" class="menu-row menu-row--danger" id="btnProfileSignOut">
        <span class="menu-row__ico">${icon('logOut', 18)}</span>
        <span class="menu-row__main"><span class="menu-row__title">Đăng xuất</span></span>
        <span class="menu-row__chev">${icon('chevronRight', 16)}</span>
      </button>
    </div>
    <p class="app-version-foot" id="profileVersionFoot">${esc(formatVersionFoot(getCachedServerVersion()))}</p>
    <p class="app-version-foot" style="margin-top:4px"><a href="/coach/reset.html" id="lnkProfileHardReset" style="color:var(--muted);text-decoration:underline">App tải lỗi? Làm mới app</a></p>
  `);
  bindThemePicker();
  bindSkinPicker();
  $('#btnPersonalInfo')?.addEventListener('click', openPersonalInfoSheet);
  $('#btnProfileInstall')?.addEventListener('click', () => openInstallGuideSheet({ auto: false }));
  $('#btnProfileWatchGuide')?.addEventListener('click', () => {
    openWatchGuideSheet({ onConnect: () => openConnectWatchSheet(profile, drawProfileWatch) });
  });
  const sndChk = $('#chkProfileSound');
  if (sndChk) {
    sndChk.checked = soundOn();
    sndChk.onchange = () => { setSound(sndChk.checked); };
  }
  const hapChk = $('#chkProfileHaptics');
  if (hapChk) { hapChk.checked = hapticsOn(); hapChk.onchange = () => { setHaptics(hapChk.checked); if (hapChk.checked) haptic('medium'); }; }
  const wakeChk = $('#chkProfileWake');
  if (wakeChk) { wakeChk.checked = wakeLockPref(); wakeChk.onchange = () => setWakeLockPref(wakeChk.checked);
  }
  const btnSignOut = $('#btnProfileSignOut');
  btnSignOut?.addEventListener('click', () => handleLogoutClick(btnSignOut, btnSignOut.querySelector('.menu-row__title')));

  const drawProfileWatch = async () => {
    const stEl = $('#profileWatchStatus');
    const subEl = $('#profileWatchSub');
    if (!stEl) return;
    const btnW = $('#btnProfileWatch');
    let curStatus = { linked: false };
    try {
      const st = await watch.getWatchStatus();
      curStatus = st || { linked: false };
      if (st?.linked) {
        stEl.textContent = 'Đã kết nối';
        if (subEl) subEl.textContent = `Athlete ${st.athlete || ''} · ${Number(st.runs_imported || 0)} buổi chạy`;
      } else {
        stEl.textContent = 'Chưa kết nối';
        if (subEl) subEl.textContent = 'Intervals / Zepp / Garmin';
      }
    } catch {
      stEl.textContent = 'Chưa kết nối';
    }
    if (btnW) {
      btnW.onclick = () => {
        openWatchGuideSheet({
          linked: Boolean(curStatus?.linked),
          athlete: curStatus?.athlete || '',
          onConnect: () => openConnectWatchSheet(profile, drawProfileWatch),
          onUnlink: async () => {
            const ok = await confirmModal({
              title: 'Ngắt kết nối đồng hồ?',
              body: `Đang kết nối Athlete ${curStatus?.athlete || ''}. Ngắt kết nối sẽ dừng đồng bộ tự động (giữ nguyên các buổi chạy đã nhập).`,
              confirmText: 'Ngắt kết nối',
              cancelText: 'Giữ lại',
              danger: true,
            });
            if (!ok) return;
            const res = await watch.unlinkWatch();
            toast(res?.ok ? 'Đã ngắt kết nối đồng hồ.' : (res?.error || 'Không ngắt được kết nối.'), res?.ok ? 'info' : 'error');
            drawProfileWatch();
          },
        });
      };
    }
  };
  drawProfileWatch();

  mountPushPanel({
    root: document,
    stateEl: $('#profilePushState'),
    bodyEl: $('#profilePushBody'),
    prefsEl: null,
    isCoach: false,
    ids: {
      toggle: 'btnProfilePushToggle',
      test: 'btnProfilePushTest',
      guide: 'btnProfilePushGuide',
      retry: 'btnProfilePushRetry',
      msg: 'profilePushMsg',
    },
  });

  $('#btnExportMyData')?.addEventListener('click', async (ev) => {
    await busy(ev.currentTarget, async () => {
      try {
        const payload = await exportClientDataJson(profile.id);
        triggerJsonDownload(payload);
        toast('Đã tải dữ liệu JSON của bạn (không gồm ảnh).');
      } catch (err) {
        toast(err?.message || 'Không xuất được dữ liệu lúc này.', 'error');
      }
    });
  });

  $('#btnDeleteAccountReq')?.addEventListener('click', () => {
    document.getElementById('deleteAccountOverlay')?.remove();
    const prevOv = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const ov = document.createElement('div');
    ov.id = 'deleteAccountOverlay';
    ov.className = 'tools-overlay share-sheet-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Xác nhận yêu cầu xóa tài khoản');
    ov.innerHTML = `
      <div class="tools-overlay__panel">
        <div class="sheet-handle"></div>
        <div class="row row--between" style="flex:none;margin-bottom:8px">
          <strong style="font-size:16px;color:var(--danger)">Yêu cầu xóa tài khoản</strong>
          <button type="button" class="btn btn--ghost small" id="btnDelClose" aria-label="Đóng">${icon('close', 18)}</button>
        </div>
        <div class="tools-sheet__body stack" style="gap:12px">
          <p class="small muted" style="margin:0;line-height:1.5">
            App không tự xóa ngay để tránh mất nhầm lịch sử tập luyện. Khi xác nhận, hệ thống sẽ gửi yêu cầu tới <strong>Coach Dino</strong> qua tin nhắn để xóa toàn bộ tài khoản và dữ liệu của bạn trong vòng <strong>7 ngày</strong>.
          </p>
          <div class="row" style="gap:8px">
            <button type="button" class="btn btn--ghost" id="btnDelCancel" style="flex:1">Hủy</button>
            <button type="button" class="btn btn--primary" id="btnDelConfirm" style="flex:1">Gửi yêu cầu</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(ov);
    const closeOv = () => { ov.remove(); document.body.style.overflow = prevOv; };
    ov.querySelector('#btnDelClose').onclick = closeOv;
    ov.querySelector('#btnDelCancel').onclick = closeOv;
    ov.onclick = (e) => { if (e.target === ov) closeOv(); };
    ov.querySelector('#btnDelConfirm').onclick = async (ev) => {
      await busy(ev.currentTarget, async () => {
        try {
          await sendDeleteAccountRequest(profile);
          const stEl = $('#deleteReqStatus');
          if (stEl) {
            stEl.hidden = false;
            stEl.style.color = 'var(--ok)';
            stEl.textContent = 'Đã gửi yêu cầu tới Coach Dino. Tài khoản sẽ được xóa trong tối đa 7 ngày.';
          }
          toast('Đã gửi yêu cầu xóa tài khoản tới Coach Dino.');
          closeOv();
        } catch (err) {
          toast(err?.message || 'Không gửi được yêu cầu lúc này.', 'error');
        }
      });
    };
  });
  const refreshHelpCount = () => {
    const cntEl = $('#profileHelpCount');
    if (!cntEl) return;
    const st = countDoneToursForRole('client');
    cntEl.textContent = `đã xem ${st.done}/${st.total}`;
  };
  $('#btnProfileHelp')?.addEventListener('click', () => {
    openHelpCenter({ role: 'client', onUpdate: refreshHelpCount });
  });
  const onTourDone = () => refreshHelpCount();
  window.addEventListener('dino:tour-done', onTourDone);
  window.addEventListener('dino:route-leave', () => window.removeEventListener('dino:tour-done', onTourDone), { once: true });
  const crBtn = $('#btnAudioCredits');
  if (crBtn) crBtn.onclick = () => openAudioCreditsSheet();
  $('#btnProfileWhatsNew')?.addEventListener('click', () => {
    openWhatsNewSheet({ role: profile.role === 'coach' ? 'coach' : 'client', showHistory: true, markSeen: true });
  });
  $('#btnProfileRefreshApp')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      await manualCheckAndUpdate();
    } finally {
      if (btn.isConnected) btn.disabled = false;
    }
  });
  getVersionFooterText().then((txt) => {
    const foot = $('#profileVersionFoot');
    if (foot) foot.textContent = txt;
  }).catch(() => {});

  const fileInput = $('#avatarFileInput');
  const btnChange = $('#btnChangeAvatar');
  if (btnChange && fileInput) {
    btnChange.onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        const croppedBlob = await openAvatarCropModal(file);
        const { toast, busy } = await import('../../ui.js');
        await busy(btnChange, async () => {
          const res = await uploadAvatar(profile.id, croppedBlob);
          profile.avatar_path = res.path;
          profile.avatar_url = res.url;
          const box = $('#avatarPreviewBox');
          if (box) box.innerHTML = `<img src="${esc(res.url)}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
          const tb = $('#btnAvatar');
          if (tb) tb.innerHTML = `<img src="${esc(res.url)}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
          toast('Đã cập nhật ảnh đại diện thành công.');
        });
      } catch (err) {
        if (err.message !== 'Đã hủy chọn ảnh.') {
          const { toast } = await import('../../ui.js');
          toast(err.message || 'Lỗi cập nhật ảnh đại diện', 'error');
        }
      } finally {
        fileInput.value = '';
      }
    };
  }
}
