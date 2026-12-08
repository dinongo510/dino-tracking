import { themePickerHtml, bindThemePicker } from '../../lib/theme.js';
import { skinPickerHtml, bindSkinPicker } from '../../lib/skin.js';
import { render, $, esc, icon, toast, busy, openAudioCreditsSheet } from '../../ui.js';
import { renderBody } from '../shared/body.js';
import { renderPhotos } from '../shared/photos.js';
import { clientTabs } from './home.js';
import { loadIntake } from './intake.js';
import { STEPS, getVal } from '../../lib/intake.js';
import { countDoneToursForRole, openHelpCenter } from '../../lib/tour.js';
import { exportClientDataJson, triggerJsonDownload, sendDeleteAccountRequest, CONSENT_TEXT, getSavedConsentAt } from '../../lib/privacy.js';
import { openInstallGuideSheet } from '../../lib/installGuide.js';
import { getSubscriptionStatus, subscribe as pushSubscribe, unsubscribe as pushUnsubscribe, sendTestNotification, explainPushError } from '../../lib/push.js';
import '../../lib/tourSteps.js';

export async function clientBodyView({ profile }) {
  clientTabs();
  render(`
    <h1>Cơ thể &amp; Tiến độ</h1>
    <div class="row" style="gap:8px;flex-wrap:wrap;margin:6px 0 14px">
      <a class="btn btn--primary" href="#/client/dash" id="btnClientDash" data-tour="body-dash-btn" style="flex:1 1 130px;text-align:center">Biểu đồ tiến độ →</a>
      <a class="btn" href="#/client/achievements" id="btnClientAchievements" data-tour="body-ach-btn" style="flex:1 1 130px;text-align:center;display:inline-flex;align-items:center;justify-content:center;gap:6px">${icon('trophy', 16)} Thành tựu</a>
    </div>
    <p class="muted small">Cân vào buổi sáng, sau khi đi vệ sinh, trước khi ăn. Đo vòng eo ngang rốn.</p>
    <div id="body" data-tour="body-entry"></div>
    <div id="photos" data-tour="body-photos"></div>
  `);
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

  const h = await loadIntake(profile.id);
  const show = (f) => {
    let v = getVal({ ...h, profile }, f.key);
    if (v == null || v === '') return '';
    if (f.options) v = (f.options.find(([k]) => k === String(v)) || [, v])[1];
    return `<li style="display:block"><div class="small muted">${esc(f.label)}</div><div>${esc(v)}</div></li>`;
  };
  const helpStats = countDoneToursForRole('client');
  render(`<h1>Hồ sơ của bạn</h1>
    <div class="card" id="profileAvatarCard" style="margin-bottom:var(--gap)">
      <div class="row" style="gap:16px;align-items:center">
        <div id="avatarPreviewBox" class="avatar-btn" style="width:68px;height:68px;font-size:22px;padding:0;overflow:hidden;flex:none">
          ${avatarUrl ? `<img src="${esc(avatarUrl)}" alt="Avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : esc(initials)}
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-weight:700;font-size:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(profile.full_name || 'Học viên')}</div>
          <div class="small muted" style="margin-bottom:8px">${esc(profile.phone || '')}</div>
          <button type="button" class="btn btn--ghost small" id="btnChangeAvatar" style="padding:4px 12px;font-size:13px;display:inline-flex;align-items:center;gap:6px">
            ${icon('camera', 15)} Đổi ảnh đại diện
          </button>
          <input type="file" id="avatarFileInput" accept="image/*" style="display:none">
        </div>
      </div>
    </div>
    <div class="stack" style="gap:8px;margin:10px 0 16px">
      <a class="btn btn--block btn--ghost" href="#/client/library" id="btnClientLib" style="text-align:center;display:flex;align-items:center;justify-content:center;gap:6px">${icon('book', 16)} Kho bài tập cá nhân →</a>
      <a class="btn btn--block btn--ghost" href="#/tools" id="btnTools" data-tour="profile-tools" style="text-align:center;display:flex;align-items:center;justify-content:center;gap:6px">${icon('tool', 16)} Công cụ hỗ trợ (Pace, 1RM, đĩa tạ, WOD) →</a>
      <button type="button" class="btn btn--block btn--ghost" id="btnAudioCredits" data-tour="profile-credits" style="text-align:center;display:flex;align-items:center;justify-content:center;gap:6px">${icon('music', 16)} Ghi công âm thanh &amp; font</button>
      <button type="button" class="btn btn--block btn--ghost tour-profile-btn" id="btnProfileHelp" data-tour="profile-help">
        <span style="display:inline-flex;align-items:center;gap:6px">${icon('book', 16)} Hướng dẫn sử dụng</span>
        <span class="small muted" id="profileHelpCount">đã xem ${helpStats.done}/${helpStats.total}</span>
      </button>
      <button type="button" class="btn btn--block btn--ghost" id="btnProfileInstall" style="text-align:center;display:flex;align-items:center;justify-content:center;gap:6px">${icon('smartphone', 16)} Hướng dẫn cài app lên MH chính</button>
      <a class="btn btn--block btn--ghost" href="#/privacy" id="btnProfilePrivacy" style="text-align:center;display:flex;align-items:center;justify-content:center;gap:6px">${icon('shield', 16)} Chính sách quyền riêng tư →</a>
    </div>
    ${themePickerHtml()}
    ${skinPickerHtml()}
    <div class="card stack" id="profilePushCard" style="margin-top:var(--gap);gap:8px">
      <div class="row row--between" style="align-items:center">
        <strong style="display:inline-flex;align-items:center;gap:6px">${icon('bell', 16)} Thông báo đẩy</strong>
        <span class="small muted" id="profilePushState">Đang kiểm tra…</span>
      </div>
      <div id="profilePushBody" class="stack" style="gap:8px"></div>
    </div>
    <div class="card stack" id="myDataCard" style="margin-top:var(--gap);gap:8px">
      <div class="row row--between" style="align-items:center">
        <strong style="display:inline-flex;align-items:center;gap:6px">${icon('shield', 16)} Dữ liệu của tôi</strong>
        <span class="badge">Nghị định 13/2023</span>
      </div>
      <p class="small muted" style="margin:0">${profile.consent_at || h?.lifestyle?.consent_at || getSavedConsentAt(profile.id) ? 'Bạn đã đồng ý xử lý dữ liệu sức khỏe để huấn luyện.' : esc(CONSENT_TEXT)}</p>
      <button type="button" class="btn btn--ghost btn--block" id="btnExportMyData" style="display:flex;align-items:center;justify-content:center;gap:6px">${icon('download', 16)} Tải dữ liệu của tôi (JSON)</button>
      <button type="button" class="btn btn--ghost btn--block" id="btnDeleteAccountReq" style="color:var(--danger)">Yêu cầu xóa tài khoản</button>
      <div id="deleteReqStatus" class="small" hidden></div>
    </div>
    ${h ? STEPS.map((s, i) => `<div class="row row--between"><h2>${esc(s.title)}</h2><a class="btn btn--ghost small" href="#/client/intake/${i}">Sửa</a></div>
      <div class="card"><ul class="list">${s.fields.filter((f) => f.key && !f.key.startsWith('parq.') && !f.key.startsWith('measure.')).map(show).join('') || '<li class="muted small">—</li>'}</ul></div>`).join('')
      : '<div class="card"><p>Bạn chưa điền hồ sơ.</p><a class="btn btn--primary" href="#/client/intake">Điền hồ sơ</a></div>'}`);
  bindThemePicker();
  bindSkinPicker();
  $('#btnProfileInstall')?.addEventListener('click', () => openInstallGuideSheet({ auto: false }));

  const drawProfilePush = async () => {
    const stEl = $('#profilePushState');
    const bodyEl = $('#profilePushBody');
    if (!stEl || !bodyEl) return;
    const st = await getSubscriptionStatus();
    if (st.iosNotInstalled) {
      stEl.textContent = 'Cần cài ra MH chính';
      bodyEl.innerHTML = `
        <p class="small muted" style="margin:0">Trên iPhone (iOS 16.4+), bạn phải thêm DINOMET vào Màn hình chính từ Safari trước mới bật được thông báo đẩy.</p>
        <button type="button" class="btn btn--ghost small btn--block" id="btnProfilePushGuide">Xem hướng dẫn cài app</button>`;
      $('#btnProfilePushGuide')?.addEventListener('click', () => openInstallGuideSheet({ auto: false }));
      return;
    }
    if (st.permission === 'denied') {
      stEl.textContent = 'Đang bị chặn';
      bodyEl.innerHTML = '<p class="small muted" style="margin:0">Quyền thông báo đang tắt trong Cài đặt trình duyệt / Cài đặt iPhone → DINOMET → Thông báo.</p>';
      return;
    }
    if (!st.supported) {
      stEl.textContent = 'Không hỗ trợ';
      bodyEl.innerHTML = '<p class="small muted" style="margin:0">Trình duyệt này chưa hỗ trợ thông báo đẩy Web Push.</p>';
      return;
    }
    stEl.textContent = st.subscribed ? 'Đang bật' : 'Đang tắt';
    bodyEl.innerHTML = `
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button type="button" class="btn small ${st.subscribed ? 'btn--ghost' : 'btn--primary'}" id="btnProfilePushToggle" style="flex:1">${st.subscribed ? 'Tắt thông báo' : 'Bật thông báo'}</button>
        ${st.subscribed ? '<button type="button" class="btn small btn--primary" id="btnProfilePushTest" style="flex:1">Gửi thông báo thử</button>' : ''}
      </div>
      <div id="profilePushMsg" class="small" hidden></div>`;
    $('#btnProfilePushToggle')?.addEventListener('click', async (ev) => {
      await busy(ev.currentTarget, async () => {
        try {
          if (st.subscribed) {
            await pushUnsubscribe();
            toast('Đã tắt thông báo.');
          } else {
            const r = await pushSubscribe();
            if (r.ok) toast('Đã bật thông báo.');
            else toast(explainPushError(r.reason), 'error');
          }
        } catch (err) {
          toast(explainPushError(err?.reason || err?.message), 'error');
        }
        await drawProfilePush();
      });
    });
    $('#btnProfilePushTest')?.addEventListener('click', async (ev) => {
      const msgEl = $('#profilePushMsg');
      await busy(ev.currentTarget, async () => {
        const res = await sendTestNotification();
        if (msgEl) {
          msgEl.hidden = false;
          msgEl.className = res.ok ? 'small' : 'small text-alert';
          if (res.ok) msgEl.style.color = 'var(--ok)';
          msgEl.textContent = res.ok ? 'Đã gửi thông báo thử tới thiết bị này.' : res.error;
        }
        toast(res.ok ? 'Đã gửi thông báo thử.' : res.error, res.ok ? 'info' : 'error');
      });
    });
  };
  drawProfilePush();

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
