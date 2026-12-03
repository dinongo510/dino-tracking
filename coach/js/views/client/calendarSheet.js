// DINO-029 — Bottom sheet "Thêm vào lịch điện thoại" (.ics 4 tuần + Link đồng bộ tự cập nhật)
import { esc, icon, toast, busy } from '../../ui.js';
import { viError } from '../../supabaseClient.js';
import { exName, loadExercises } from '../../lib/exercises.js';
import { buildIcsCalendar, downloadIcsFile } from '../../lib/ics.js';
import {
  getCalendarFeed,
  enableOrRotateCalendarFeed,
  updateCalendarPrefs,
  disableCalendarFeed,
} from '../../lib/calendarStore.js';

export async function openCalendarSheet({ clientId, sessions = [] } = {}) {
  document.getElementById('calSheetOverlay')?.remove();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const modal = document.createElement('div');
  modal.id = 'calSheetOverlay';
  modal.className = 'tools-overlay';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Thêm lịch tập vào điện thoại');

  modal.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:16px">Thêm vào lịch điện thoại</strong>
        <button type="button" class="btn btn--ghost small" id="btnCalClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body stack" id="calSheetBody" style="gap:12px">
        <div class="skel skel--cards"></div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOverflow;
    modal.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  modal.querySelector('#btnCalClose').onclick = close;
  modal.onclick = (e) => { if (e.target === modal) close(); };

  const [exList, initialFeed] = await Promise.all([
    loadExercises().catch(() => []),
    getCalendarFeed(clientId),
  ]);
  if (closed) return;

  const exMap = new Map(exList.map((e) => [e.id, exName(e)]));
  const icsSessions = sessions.map((s) => ({
    id: s.id,
    scheduled_on: s.scheduled_on,
    title: s.title || 'Buổi tập',
    exercises: (s.blocks || [])
      .flatMap((b) => (b.items || []).map((it) => exMap.get(it.exercise_id)))
      .filter(Boolean),
  }));

  let feed = initialFeed;
  let newUrls = null; // { token, httpsUrl, webcalUrl } — chỉ hiện 1 lần khi vừa tạo/xoay

  const body = modal.querySelector('#calSheetBody');
  const readPrefs = () => ({
    trainTime: body.querySelector('#calTrainTime')?.value || '18:00',
    durationMin: Number(body.querySelector('#calDuration')?.value) || 60,
    alarmMin: Number(body.querySelector('#calAlarm')?.value) ?? 30,
  });

  const draw = () => {
    const defTime = String(feed?.train_time || '18:00').slice(0, 5);
    const defDur = String(feed?.duration_min ?? 60);
    const defAlm = String(feed?.alarm_min ?? 30);

    body.innerHTML = `
      <div class="card" style="margin:0">
        <strong style="font-size:15px">Giờ tập & nhắc lịch mặc định</strong>
        <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">
          <label class="field" style="flex:1;min-width:110px">
            <span>Giờ tập</span>
            <input class="input" type="time" id="calTrainTime" value="${esc(defTime)}">
          </label>
          <label class="field" style="flex:1;min-width:100px">
            <span>Thời lượng</span>
            <select class="input" id="calDuration">
              ${[45, 60, 75, 90].map((m) => `<option value="${m}"${String(m) === defDur ? ' selected' : ''}>${m} phút</option>`).join('')}
            </select>
          </label>
          <label class="field" style="flex:1;min-width:100px">
            <span>Nhắc trước</span>
            <select class="input" id="calAlarm">
              ${[[0, 'Đúng giờ'], [15, '15 phút'], [30, '30 phút'], [60, '60 phút']].map(([m, lbl]) => `<option value="${m}"${String(m) === defAlm ? ' selected' : ''}>${lbl}</option>`).join('')}
            </select>
          </label>
        </div>
        <button type="button" class="btn btn--primary btn--block" id="btnDownloadIcs" style="margin-top:10px">
          Tải file .ics (4 tuần tới)
        </button>
        <p class="small muted" style="margin:6px 0 0">iPhone Safari: mở file vừa tải → bấm <strong>Thêm tất cả</strong>.</p>
      </div>

      <div class="card" style="margin:0">
        <div class="row row--between" style="gap:8px">
          <strong style="font-size:15px">Đồng bộ tự cập nhật</strong>
          <span class="badge ${feed ? 'badge--ok' : ''}">${feed ? 'Đang bật' : 'Đang tắt'}</span>
        </div>
        <p class="small muted" style="margin:6px 0 10px">Khi Coach đổi lịch tập, lịch trên điện thoại tự cập nhật theo (không chứa tạ, cân nặng hay thông tin cá nhân).</p>

        ${newUrls ? `
          <div class="card card--hi" id="calTokenBox" style="margin:0 0 10px;padding:12px">
            <div class="small" style="color:var(--tint);font-weight:700;margin-bottom:4px">Link riêng tư của bạn (chỉ hiện 1 lần):</div>
            <input class="input small" id="calFeedUrlInput" readonly value="${esc(newUrls.httpsUrl)}" style="font-size:12px">
            <div class="row" style="gap:8px;margin-top:8px;flex-wrap:wrap">
              <a class="btn btn--primary small" id="btnCalWebcal" href="${esc(newUrls.webcalUrl)}">Mở trong Lịch iPhone</a>
              <button type="button" class="btn btn--ghost small" id="btnCalCopy">Sao chép link</button>
            </div>
            <p class="small muted" style="margin:8px 0 0">Google Calendar (trên máy tính): chọn <strong>Khác lịch (+) → Từ URL</strong> rồi dán link trên.</p>
          </div>
        ` : (feed ? `<p class="small" style="margin:0 0 10px">Link đã được kích hoạt trước đó. Vì bảo mật, token không hiển thị lại — nếu đổi thiết bị, bấm <strong>Tạo link mới</strong>.</p>` : '')}

        <div class="row" style="gap:8px;flex-wrap:wrap">
          ${!feed
            ? '<button type="button" class="btn btn--primary" id="btnCalEnable" style="flex:1">Bật đồng bộ tự động</button>'
            : `<button type="button" class="btn btn--ghost small" id="btnCalRotate">Tạo link mới</button>
               <button type="button" class="btn btn--ghost small" id="btnCalDisable" style="color:var(--danger)">Tắt đồng bộ</button>`}
        </div>
      </div>
    `;

    body.querySelector('#btnDownloadIcs').onclick = async () => {
      const prefs = readPrefs();
      if (feed) updateCalendarPrefs(clientId, prefs).catch(() => {});
      const ics = buildIcsCalendar({
        sessions: icsSessions,
        ...prefs,
        appUrl: `${location.origin}/coach/`,
        weeksAhead: 4,
      });
      if (typeof window !== 'undefined') window.__lastIcs = ics;
      downloadIcsFile(ics, 'dinomet-lich-tap.ics');
      toast('Đã tạo file .ics — mở file để thêm vào Lịch.');
    };

    const doEnableOrRotate = async (btn) => {
      await busy(btn, async () => {
        try {
          const prefs = readPrefs();
          const res = await enableOrRotateCalendarFeed(clientId, prefs);
          feed = res.feed;
          newUrls = { token: res.token, httpsUrl: res.httpsUrl, webcalUrl: res.webcalUrl };
          if (typeof window !== 'undefined') window.__lastCalFeed = newUrls;
          toast('Đã tạo link đồng bộ lịch.');
          draw();
        } catch (err) { toast(viError(err), 'error'); }
      });
    };

    body.querySelector('#btnCalEnable')?.addEventListener('click', (e) => doEnableOrRotate(e.currentTarget));
    body.querySelector('#btnCalRotate')?.addEventListener('click', (e) => doEnableOrRotate(e.currentTarget));
    body.querySelector('#btnCalDisable')?.addEventListener('click', async (e) => {
      await busy(e.currentTarget, async () => {
        try {
          await disableCalendarFeed(clientId);
          feed = null;
          newUrls = null;
          toast('Đã tắt đồng bộ lịch.');
          draw();
        } catch (err) { toast(viError(err), 'error'); }
      });
    });
    body.querySelector('#btnCalCopy')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard?.writeText(newUrls.httpsUrl);
        toast('Đã sao chép link lịch.');
      } catch {
        const inp = body.querySelector('#calFeedUrlInput');
        inp?.select?.();
        toast('Hãy chọn và sao chép link trong ô bên trên.');
      }
    });
  };

  draw();
}
