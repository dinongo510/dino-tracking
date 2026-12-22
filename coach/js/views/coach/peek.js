// DINO-073 — "Xem nhanh khách" (coach, điện thoại): chạm ảnh đại diện trên thẻ khách → bảng trượt từ dưới lên
// tóm tắt tuần này + nút hành động, không phải rời trang Khách. Dữ liệu lấy từ những gì Coach Home đã tải sẵn.
import { esc, icon, getInitials } from '../../ui.js';
import { ringsSvg } from '../../lib/rings.js';
import { fmtNum } from '../../lib/charts.js';
import { addDays } from '../../lib/plan.js';

const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '—');

/** Gom số liệu xem nhanh cho 1 khách (hàm thuần). */
export function buildPeekData({ clientId, today, sessions = [], feedback = [], measurements = [] }) {
  const mySess = sessions.filter((s) => s.client_id === clientId);
  const fbBySess = new Map(feedback.filter((f) => f.client_id === clientId).map((f) => [f.session_id, f]));
  const done = mySess.filter((s) => fbBySess.get(s.id)?.completed).sort((a, b) => String(b.scheduled_on).localeCompare(String(a.scheduled_on)));
  const last = done[0] || null;
  const lastFb = last ? fbBySess.get(last.id) : null;
  const next = mySess.filter((s) => !s.adhoc && s.scheduled_on >= today && !fbBySess.get(s.id)?.completed)
    .sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on))[0] || null;
  const ws = measurements.filter((m) => m.client_id === clientId && Number(m.weight_kg) > 0)
    .sort((a, b) => a.measured_on.localeCompare(b.measured_on));
  const weight = ws.length ? {
    latest: Number(ws[ws.length - 1].weight_kg),
    on: ws[ws.length - 1].measured_on,
    diff: ws.length > 1 ? Math.round((Number(ws[ws.length - 1].weight_kg) - Number(ws[0].weight_kg)) * 10) / 10 : null,
    sinceDays: ws.length > 1 ? Math.round((Date.parse(ws[ws.length - 1].measured_on) - Date.parse(ws[0].measured_on)) / 864e5) : null,
  } : null;
  const doneThisWeek = done.filter((s) => s.scheduled_on >= addDays(today, -6)).length;
  return {
    last: last ? { title: last.title || 'Buổi tập', on: last.scheduled_on, rpe: lastFb?.session_rpe ?? null, pain: Boolean(lastFb?.pain), note: lastFb?.note || '' } : null,
    next: next ? { title: next.title || 'Buổi tập', on: next.scheduled_on } : null,
    weight,
    doneThisWeek,
  };
}

export function openClientPeek({ row, rings, lift, data, avatarUrl, onChat }) {
  document.getElementById('clientPeek')?.remove();
  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  const ov = document.createElement('div');
  ov.id = 'clientPeek';
  ov.className = 'tools-overlay share-sheet-overlay peek-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', `Xem nhanh ${row.name}`);
  const stat = (label, value, sub = '') => `<div class="peek-stat"><div class="small muted">${label}</div><div class="peek-stat-v">${value}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
  const w = data.weight;
  ov.innerHTML = `
    <div class="tools-overlay__panel peek-panel">
      <div class="sheet-handle"></div>
      <div class="row" style="gap:12px;align-items:center;flex:none">
        <div class="avatar-btn" style="width:48px;height:48px;flex:none;font-size:16px;padding:0;overflow:hidden">
          ${avatarUrl ? `<img src="${esc(avatarUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : esc(getInitials(row.name))}
        </div>
        <div style="flex:1;min-width:0">
          <strong style="font-size:17px">${esc(row.name)}</strong>
          <div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${row.phaseName ? `${esc(row.phaseName)} · tuần ${row.week}/${row.weeks}` : 'Chưa có giai đoạn'}</div>
        </div>
        <button type="button" class="btn btn--ghost small" id="peekClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="tools-sheet__body">
        ${rings ? `<div class="peek-rings">${ringsSvg(rings.rings, 88)}<div class="small" style="flex:1">${esc(rings.summaryText || '')}</div></div>` : ''}
        <div class="peek-grid">
          ${stat('Buổi 7 ngày', `<span class="num">${data.doneThisWeek}</span>`)}
          ${stat('Cân gần nhất', w ? `<span class="num">${fmtNum(w.latest)}</span> <small>kg</small>` : '—', w && w.diff != null ? `${w.diff > 0 ? '+' : ''}${fmtNum(w.diff)} kg / ${w.sinceDays} ngày` : (w ? dm(w.on) : ''))}
          ${stat('Bài chính', lift ? `<span class="num">${fmtNum(lift.latestE1rm)}</span> <small>kg</small>` : '—', lift ? `${esc(lift.name)}${lift.delta != null ? ` · ${lift.delta > 0 ? '+' : ''}${fmtNum(lift.delta)} kg` : ''}` : '')}
        </div>
        <div class="peek-rows">
          <div class="peek-row"><span class="small muted">Buổi gần nhất</span><span>${data.last ? `${esc(data.last.title)} · ${dm(data.last.on)}${data.last.rpe != null ? ` · RPE ${esc(data.last.rpe)}` : ''}${data.last.pain ? ' · <b style="color:var(--danger)">báo đau</b>' : ''}` : 'Chưa có'}</span></div>
          <div class="peek-row"><span class="small muted">Buổi kế tiếp</span><span>${data.next ? `${esc(data.next.title)} · ${dm(data.next.on)}` : 'Chưa xếp lịch'}</span></div>
          ${data.last?.note ? `<div class="peek-note small">"${esc(data.last.note.slice(0, 160))}"</div>` : ''}
        </div>
        <div class="peek-actions">
          <button type="button" class="btn btn--primary" id="peekChat">Nhắn tin</button>
          <a class="btn btn--ghost" href="#/coach/client/${esc(row.id)}/plan">Giáo án</a>
          <a class="btn btn--ghost" href="#/dash/${esc(row.id)}">Tiến độ</a>
          <a class="btn btn--ghost" href="#/coach/client/${esc(row.id)}">Hồ sơ</a>
        </div>
      </div>
    </div>`;
  const close = () => { ov.remove(); document.body.style.overflow = prevOv; window.removeEventListener('hashchange', close); };
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('#peekClose') || e.target.closest('.peek-actions a')) close(); });
  ov.querySelector('#peekChat').addEventListener('click', () => { close(); onChat?.(); });
  window.addEventListener('hashchange', close);
  document.addEventListener('keydown', function onKey(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', onKey); } });
  document.body.appendChild(ov);
  ov.querySelector('#peekChat').focus({ preventScroll: true });
}
