// DINO-008 / DINO-031 — Chi tiết bài tập (khách + coach): ảnh, nhóm cơ, cue, video, yêu thích, ghi chú & clip riêng của khách
import { render, $, esc, toast, busy, icon, confirmDelete } from '../../ui.js';
import { loadExercises, exName, norm, CATEGORY_VI, MUSCLE_VI, EQUIP_VI, STEP_VI, vi } from '../../lib/exercises.js';
import {
  loadPrefs, savePref, toggleFavorite, effectiveVideo, validateVideoUrl,
  videoEmbedUrl, isPrefsAvailable,
} from '../../lib/exercisePrefs.js';
import { selfMode } from '../../lib/packages.js';
import { coachTabs } from '../coach/home.js';
import { clientTabs } from '../client/home.js';

function renderVideoBlock(vInfo, displayTitle) {
  if (!vInfo.url) return '<p class="small muted">Chưa có video hướng dẫn.</p>';
  const emb = videoEmbedUrl(vInfo.url);
  if (emb) {
    return `<div style="position:relative;padding-top:56.25%;border-radius:12px;overflow:hidden;background:#000">
      <iframe src="${esc(emb)}" title="${esc(displayTitle)}" style="position:absolute;inset:0;width:100%;height:100%;border:0" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>`;
  }
  return `<p style="margin:6px 0 0"><a class="btn btn--primary" href="${esc(vInfo.url)}" target="_blank" rel="noopener">Mở clip trong ứng dụng ↗</a></p>`;
}

export async function exerciseView({ params, profile }) {
  const isCoach = profile.role === 'coach';
  const asClient = !isCoach || selfMode();
  asClient ? clientTabs() : coachTabs();

  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const inspectClientId = !asClient ? qs.get('client') : null;
  const targetClientId = asClient ? profile.id : inspectClientId;

  const [list, prefs] = await Promise.all([
    loadExercises(),
    targetClientId ? loadPrefs(targetClientId) : Promise.resolve(new Map()),
  ]);
  const e = list.find((x) => x.id === params.id);
  if (!e) {
    render('<div class="card"><p>Không tìm thấy bài tập.</p><a href="javascript:history.back()">← Quay lại</a></div>');
    return;
  }

  const canPrefs = asClient && isPrefsAvailable(profile.id);
  const imgs = e.image_urls || [];
  const displayTitle = exName(e);
  const altVi = e.name_en && e.name_vi && norm(e.name_en) !== norm(e.name_vi) ? e.name_vi : '';
  let useOriginal = false;

  const paint = () => {
    const pref = prefs.get(e.id) || null;
    const isFav = Boolean(pref?.favorite);
    const vInfo = effectiveVideo(e, pref, useOriginal);

    render(`
      <p class="small"><a href="javascript:history.back()">← Quay lại</a></p>
      <div class="row row--between" style="align-items:flex-start;gap:10px">
        <h1 style="margin:0;flex:1">${esc(displayTitle)}</h1>
        ${canPrefs ? `<button type="button" class="btn small ${isFav ? 'btn--primary' : ''}" id="btnExFav" aria-pressed="${isFav ? 'true' : 'false'}" style="display:inline-flex;align-items:center;gap:4px;flex:none">
          ${icon(isFav ? 'starFill' : 'star', 15)} <span>${isFav ? 'Đã thích' : 'Yêu thích'}</span>
        </button>` : ''}
      </div>
      ${imgs.length ? `<div style="display:grid;grid-template-columns:repeat(${Math.min(imgs.length, 2)},1fr);gap:8px;margin:12px 0">
        ${imgs.map((u, i) => `<img src="${esc(u)}" alt="${esc(displayTitle)} ${i + 1}" loading="lazy" style="width:100%;border-radius:10px;background:#fff">`).join('')}</div>` : ''}
      <div class="card">
        <div class="row" style="flex-wrap:wrap;gap:6px">
          ${e.category ? `<span class="badge">${esc(vi(CATEGORY_VI, e.category))}</span>` : ''}
          ${e.corrective_step ? `<span class="badge">${esc(vi(STEP_VI, e.corrective_step))}</span>` : ''}
          ${(e.primary_muscles || []).map((m) => `<span class="badge badge--ok">${esc(vi(MUSCLE_VI, m))}</span>`).join('')}
          ${(e.equipment || []).map((m) => `<span class="badge">${esc(vi(EQUIP_VI, m))}</span>`).join('')}
        </div>
        ${(e.secondary_muscles || []).length ? `<p class="small muted" style="margin-top:8px">Cơ phụ: ${esc(e.secondary_muscles.map((m) => vi(MUSCLE_VI, m)).join(', '))}</p>` : ''}
        ${altVi ? `<p class="small muted" style="margin-top:6px">Tên khác: ${esc(altVi)}</p>` : ''}
      </div>

      ${e.cues ? `<h2>Lưu ý kỹ thuật</h2><div class="card"><p>${esc(e.cues).replace(/\n/g, '<br>')}</p></div>` : ''}

      <div class="row row--between" style="align-items:center;margin-top:16px">
        <h2 style="margin:0">${vInfo.isCustom ? 'Clip của tôi' : 'Video'}</h2>
        ${vInfo.hasCustom && vInfo.hasOriginal ? `<button type="button" class="btn btn--ghost small" id="btnToggleOrigVid">${vInfo.isCustom ? 'Xem clip gốc' : 'Quay lại clip của tôi'}</button>` : ''}
      </div>
      <div id="exVideoWrap" style="margin-top:8px">${renderVideoBlock(vInfo, displayTitle)}</div>

      ${canPrefs ? `
        <div class="card stack" id="clientPrefBox" style="margin-top:16px;gap:12px">
          <div>
            <strong style="font-size:15px">Ghi chú của tôi</strong>
            <textarea class="input" id="myNoteInp" rows="3" maxlength="1000" placeholder="VD: tạ 12 kg vừa sức, giữ khuỷu tay sát…" style="margin-top:6px">${esc(pref?.note || '')}</textarea>
            <div class="row row--between" style="margin-top:6px;align-items:center">
              <span class="small muted">Chỉ mình bạn thấy ghi chú và clip này; bài gốc của coach không đổi.</span>
              <button type="button" class="btn btn--primary small" id="btnSaveNote">Lưu ghi chú</button>
            </div>
          </div>
          <div style="border-top:1px solid var(--line);padding-top:10px">
            <strong style="font-size:15px">Clip của tôi</strong>
            <input class="input" id="myVideoInp" type="url" value="${esc(pref?.video_url || '')}" placeholder="Dán link YouTube, TikTok, Instagram, Facebook hoặc Google Drive" style="margin-top:6px">
            <div class="row" style="gap:8px;margin-top:6px">
              <button type="button" class="btn small" id="btnSaveVideo">Lưu clip</button>
              ${pref?.video_url ? '<button type="button" class="btn btn--ghost small" id="btnClearVideo" style="color:var(--danger)">Xóa clip</button>' : ''}
            </div>
          </div>
        </div>` : ''}

      ${inspectClientId && pref && (pref.note || pref.video_url || pref.favorite) ? `
        <div class="card stack" id="coachReadOnlyPref" style="margin-top:16px;gap:6px">
          <strong style="font-size:15px">Ghi chú riêng của học viên</strong>
          ${pref.favorite ? '<span class="badge badge--ok" style="align-self:flex-start">Học viên đánh dấu yêu thích</span>' : ''}
          ${pref.note ? `<p class="small" style="margin:0">${esc(pref.note)}</p>` : ''}
          ${pref.video_url ? `<p class="small" style="margin:0"><a href="${esc(pref.video_url)}" target="_blank" rel="noopener">Clip riêng của học viên ↗</a></p>` : ''}
        </div>` : ''}

      ${isCoach && !asClient ? `<p class="small" style="margin-top:16px"><a href="#/coach/library?edit=${esc(e.id)}">Sửa bài này</a></p>` : ''}
    `);

    const togVid = $('#btnToggleOrigVid');
    if (togVid) {
      togVid.onclick = () => {
        useOriginal = !useOriginal;
        paint();
      };
    }

    if (canPrefs) {
      $('#btnExFav').onclick = async (ev) => {
        await busy(ev.currentTarget, async () => {
          try {
            const p = await toggleFavorite(profile.id, e.id);
            prefs.set(e.id, p);
            toast(p.favorite ? 'Đã lưu bài yêu thích' : 'Đã bỏ Yêu thích');
            paint();
          } catch (err) {
            toast(err?.message || 'Không lưu được trạng thái yêu thích.', 'error');
          }
        });
      };

      $('#btnSaveNote').onclick = async (ev) => {
        const note = $('#myNoteInp').value;
        await busy(ev.currentTarget, async () => {
          try {
            const p = await savePref(profile.id, e.id, { note });
            prefs.set(e.id, p);
            toast('Đã lưu ghi chú của bạn.');
          } catch (err) {
            toast(err?.message || 'Không lưu được ghi chú.', 'error');
          }
        });
      };

      $('#btnSaveVideo').onclick = async (ev) => {
        const raw = $('#myVideoInp').value.trim();
        const chk = validateVideoUrl(raw);
        if (!chk.ok) return toast(chk.error, 'error');
        await busy(ev.currentTarget, async () => {
          try {
            const p = await savePref(profile.id, e.id, { video_url: chk.url });
            prefs.set(e.id, p);
            useOriginal = false;
            toast(chk.url ? 'Đã lưu clip của bạn.' : 'Đã xóa clip riêng.');
            paint();
          } catch (err) {
            toast(err?.message || 'Không lưu được clip.', 'error');
          }
        });
      };

      const clrVid = $('#btnClearVideo');
      if (clrVid) {
        clrVid.onclick = async (ev) => {
          const clrBtn = ev.currentTarget;
          if (!(await confirmDelete('clip riêng', 'App sẽ quay về clip gốc của bài tập.'))) return;
          await busy(clrBtn, async () => {
            try {
              const p = await savePref(profile.id, e.id, { video_url: null });
              prefs.set(e.id, p);
              useOriginal = false;
              toast('Đã xóa clip riêng.');
              paint();
            } catch (err) {
              toast(err?.message || 'Không xóa được clip.', 'error');
            }
          });
        };
      }
    }
  };

  paint();
}
