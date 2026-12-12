// DINO-041 §1c + DINO-042 — Coach gửi thông báo chung tới tất cả / từng khách + xem chi tiết lịch sử đã gửi
import { sb, viError } from '../../supabaseClient.js';
import { esc, icon, toast, busy } from '../../ui.js';
import { notifyEvent } from '../../lib/push.js';
import { formatRelativeTimeVi, formatFullTimeVi } from '../../lib/notifications.js';

export async function openCoachBroadcastSheet(profile) {
  if (typeof document === 'undefined' || !profile?.id || profile.role !== 'coach') return;
  document.getElementById('coachBroadcastOverlay')?.remove();

  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const ov = document.createElement('div');
  ov.id = 'coachBroadcastOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Gửi thông báo cho khách');
  ov.innerHTML = `
    <div class="tools-overlay__panel notif-panel">
      <div class="sheet-handle"></div>
      <div class="notif-viewport">
        <div class="notif-stage" id="bcStage">
          <section class="notif-pane" id="bcListPane" aria-label="Gửi thông báo chung">
            <div class="row row--between" style="flex:none;margin-bottom:8px;gap:8px">
              <span class="row" style="gap:8px;align-items:center">
                <span style="color:var(--tint)">${icon('bell', 18)}</span>
                <strong style="font-size:16px">Gửi thông báo cho khách</strong>
              </span>
              <button type="button" class="btn btn--ghost small" id="btnBcClose" aria-label="Đóng">${icon('close', 18)}</button>
            </div>
            <div class="tools-sheet__body stack" style="gap:12px" id="bcSheetBody">
              <p class="small muted center" style="padding:20px 0">Đang tải danh sách khách…</p>
            </div>
          </section>

          <section class="notif-pane" id="bcDetailPane" aria-label="Chi tiết thông báo đã gửi">
            <div class="row row--between" style="flex:none;margin-bottom:10px;gap:8px">
              <button type="button" class="btn btn--ghost small" id="btnBcBack" style="min-height:34px;padding:0 10px;gap:4px">
                ${icon('arrowLeft', 16)}
                <span>Quay lại</span>
              </button>
              <button type="button" class="btn btn--ghost small" id="btnBcDetailClose" aria-label="Đóng" style="min-height:34px;padding:0 8px">${icon('close', 18)}</button>
            </div>
            <div class="tools-sheet__body stack" id="bcDetailWrap" style="gap:12px"></div>
          </section>
        </div>
      </div>
    </div>`;
  document.body.appendChild(ov);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOv;
    ov.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  ov.querySelector('#btnBcClose').onclick = close;
  ov.querySelector('#btnBcDetailClose').onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };

  const stageEl = ov.querySelector('#bcStage');
  const detailWrap = ov.querySelector('#bcDetailWrap');
  ov.querySelector('#btnBcBack').onclick = () => {
    stageEl?.classList.remove('notif-stage--detail');
  };

  const db = await sb();
  let clients = [];
  let history = [];
  const loadData = async () => {
    const [clRes, histRes] = await Promise.all([
      db.from('profiles')
        .select('id, full_name, status')
        .eq('role', 'client')
        .eq('coach_id', profile.id)
        .order('full_name'),
      db.from('coach_broadcasts')
        .select('*')
        .eq('coach_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);
    clients = (Array.isArray(clRes.data) ? clRes.data : []).filter((c) => c.id !== profile.id);
    history = Array.isArray(histRes.data) ? histRes.data : [];
  };

  try {
    await loadData();
  } catch (err) {
    if (!closed) {
      ov.querySelector('#bcSheetBody').innerHTML = `<div class="card card--flag" style="margin:0"><strong>Không tải được dữ liệu</strong><p class="small muted" style="margin:6px 0 0">${esc(viError(err))}</p></div>`;
    }
    return;
  }
  if (closed) return;

  const clientNameMap = () => new Map(clients.map((c) => [c.id, c.full_name || 'Khách']));

  const openHistoryDetail = (h) => {
    if (!h || !detailWrap || !stageEl) return;
    const namesById = clientNameMap();
    const recIds = Array.isArray(h.recipient_ids) ? h.recipient_ids : [];
    const recNames = recIds.map((id) => namesById.get(id) || 'Học viên');
    const fullTime = formatFullTimeVi(h.created_at) || formatRelativeTimeVi(h.created_at);

    detailWrap.innerHTML = `
      <div class="card card--hi stack notif-detail-card" id="bcDetailCard" style="margin:0;gap:12px">
        <div class="row" style="gap:10px;align-items:center">
          <span class="notif-detail__ico">${icon('bell', 20)}</span>
          <div style="flex:1;min-width:0">
            <div class="small" style="font-weight:700;color:var(--tint)">Đã gửi tới ${Number(h.recipient_count || recIds.length || 0)} khách</div>
            <div class="small muted">${esc(fullTime)}</div>
          </div>
        </div>
        <h2 id="bcDetailTitle" style="margin:0;font-size:18px;line-height:1.35">${esc(h.title || '')}</h2>
        <div id="bcDetailBody" class="notif-detail__body">${esc(h.body || '')}</div>
        <div>
          <div class="list-group-label" style="margin:0 0 6px">Người nhận (${recNames.length})</div>
          <div class="bc-recipients-wrap" id="bcDetailRecipients">
            ${recNames.length ? recNames.map((n) => `<span class="badge">${esc(n)}</span>`).join('') : '<span class="small muted">Không có dữ liệu người nhận.</span>'}
          </div>
        </div>
      </div>`;
    stageEl.classList.add('notif-stage--detail');
  };

  const draw = () => {
    const bodyEl = ov.querySelector('#bcSheetBody');
    if (!bodyEl) return;
    const activeClients = clients.filter((c) => c.status === 'active');
    const selectable = activeClients.length ? activeClients : clients;

    bodyEl.innerHTML = `
      <form id="bcForm" class="card stack" style="margin:0;gap:10px" novalidate>
        <div>
          <div class="row row--between" style="margin-bottom:6px">
            <strong class="small">Người nhận (<span id="bcSelectedCount">${selectable.length}</span>/${selectable.length})</strong>
            <label class="row small" style="gap:6px;cursor:pointer">
              <input type="checkbox" id="bcSelectAll" checked style="width:18px;height:18px;accent-color:var(--tint)">
              <span>Chọn tất cả</span>
            </label>
          </div>
          ${selectable.length ? `
            <div id="bcClientList" class="bc-client-list">
              ${selectable.map((c) => `
                <label class="bc-client-item">
                  <input type="checkbox" name="clientIds" value="${esc(c.id)}" checked style="width:17px;height:17px;accent-color:var(--tint)">
                  <span class="bc-client-item__name">${esc(c.full_name || 'Khách')}</span>
                </label>
              `).join('')}
            </div>` : '<p class="small muted" style="margin:0">Chưa có học viên nào để gửi.</p>'}
        </div>
        <label class="field" style="margin:0">
          <span>Tiêu đề</span>
          <input type="text" class="input" id="bcTitle" name="title" maxlength="120" placeholder="Ví dụ: Nhắc lịch tuần mới" required>
        </label>
        <label class="field" style="margin:0">
          <span>Nội dung</span>
          <textarea class="input" id="bcBody" name="body" rows="3" maxlength="500" placeholder="Nhập lời nhắn ngắn gửi tới học viên…" required></textarea>
        </label>
        <div id="bcErr" class="small text-alert" hidden></div>
        <button type="submit" class="btn btn--primary btn--block sheet-cta" id="btnBcSubmit"${selectable.length ? '' : ' disabled'}>Gửi thông báo</button>${selectable.length ? '' : '<span class="btn-hint">Chưa có khách đang hoạt động để gửi.</span>'}
      </form>

      <div>
        <div class="list-group-label" style="margin:4px 0 6px">Lịch sử đã gửi</div>
        <div class="card menu-card" id="bcHistoryCard" style="margin:0">
          ${history.length ? history.map((h) => `
            <button type="button" class="menu-row notif-row bc-history-row" data-bc-id="${esc(h.id)}">
              <span class="menu-row__main" style="min-width:0">
                <span class="notif-row__top">
                  <span class="notif-row__title" style="font-weight:700">${esc(h.title)}</span>
                </span>
                <span class="notif-row__body">${esc(h.body)}</span>
                <span class="small" style="color:var(--tint);margin-top:3px">Đã gửi tới ${Number(h.recipient_count || (h.recipient_ids || []).length || 0)} khách</span>
              </span>
              <span class="notif-row__time">${esc(formatRelativeTimeVi(h.created_at))}</span>
              <span class="menu-row__chev" style="margin-top:2px">${icon('chevronRight', 15)}</span>
            </button>
          `).join('') : '<div class="menu-section"><p class="small muted" style="margin:0">Chưa gửi thông báo chung nào.</p></div>'}
        </div>
      </div>`;

    bodyEl.querySelectorAll('[data-bc-id]').forEach((btn) => {
      btn.onclick = () => {
        const hit = history.find((x) => x.id === btn.dataset.bcId);
        if (hit) openHistoryDetail(hit);
      };
    });

    const allChk = bodyEl.querySelector('#bcSelectAll');
    const itemChks = [...bodyEl.querySelectorAll('input[name="clientIds"]')];
    const cntEl = bodyEl.querySelector('#bcSelectedCount');
    const syncCounts = () => {
      const checkedCount = itemChks.filter((x) => x.checked).length;
      if (cntEl) cntEl.textContent = String(checkedCount);
      if (allChk) allChk.checked = checkedCount > 0 && checkedCount === itemChks.length;
    };
    if (allChk) {
      allChk.onchange = () => {
        itemChks.forEach((c) => { c.checked = allChk.checked; });
        syncCounts();
      };
    }
    itemChks.forEach((c) => { c.onchange = syncCounts; });

    const form = bodyEl.querySelector('#bcForm');
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      const errEl = bodyEl.querySelector('#bcErr');
      errEl.hidden = true;
      const selected = itemChks.filter((x) => x.checked).map((x) => x.value);
      const title = String(bodyEl.querySelector('#bcTitle').value || '').trim();
      const body = String(bodyEl.querySelector('#bcBody').value || '').trim();

      if (!selected.length) {
        errEl.textContent = 'Chọn ít nhất 1 khách để gửi.';
        errEl.hidden = false;
        return;
      }
      if (!title || !body) {
        errEl.textContent = 'Nhập đầy đủ tiêu đề và nội dung.';
        errEl.hidden = false;
        return;
      }

      await busy(bodyEl.querySelector('#btnBcSubmit'), async () => {
        try {
          const { data, error } = await db.rpc('send_coach_broadcast', {
            p_client_ids: selected,
            p_title: title,
            p_body: body,
          });
          if (error) throw error;
          const row = Array.isArray(data) ? data[0] : data;
          const broadcastId = row?.broadcast_id || row?.id;
          if (broadcastId) {
            notifyEvent('coach_broadcast', broadcastId).catch(() => {});
          }
          toast(`Đã gửi thông báo cho ${selected.length} khách.`);
          await loadData();
          if (!closed) draw();
        } catch (err) {
          const msg = viError(err);
          errEl.textContent = msg;
          errEl.hidden = false;
          toast(msg, 'error');
        }
      });
    };
  };

  draw();
}
