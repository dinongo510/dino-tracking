import { themePickerHtml, bindThemePicker } from '../../lib/theme.js';
import { skinPickerHtml, bindSkinPicker } from '../../lib/skin.js';
import { render, $, esc, icon, openAudioCreditsSheet } from '../../ui.js';
import { renderBody } from '../shared/body.js';
import { renderPhotos } from '../shared/photos.js';
import { clientTabs } from './home.js';
import { loadIntake } from './intake.js';
import { STEPS, getVal } from '../../lib/intake.js';
import { countDoneToursForRole, openHelpCenter } from '../../lib/tour.js';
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
  import('../../lib/tour.js').then(async ({ maybeRenderScreenHint }) => {
    await import('../../lib/tourSteps.js');
    maybeRenderScreenHint(document.querySelector('main'), { screen: 'progress', tourId: 'client_progress' });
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
    </div>
    ${themePickerHtml()}
    ${skinPickerHtml()}
    ${h ? STEPS.map((s, i) => `<div class="row row--between"><h2>${esc(s.title)}</h2><a class="btn btn--ghost small" href="#/client/intake/${i}">Sửa</a></div>
      <div class="card"><ul class="list">${s.fields.filter((f) => f.key && !f.key.startsWith('parq.') && !f.key.startsWith('measure.')).map(show).join('') || '<li class="muted small">—</li>'}</ul></div>`).join('')
      : '<div class="card"><p>Bạn chưa điền hồ sơ.</p><a class="btn btn--primary" href="#/client/intake">Điền hồ sơ</a></div>'}`);
  bindThemePicker();
  bindSkinPicker();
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
