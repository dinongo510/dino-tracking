// DINO-041 §1c — Coach gửi thông báo chung tới tất cả / từng khách + lịch sử đã gửi
import { sb, viError } from '../../supabaseClient.js';
import { esc, icon, toast, busy } from '../../ui.js';
import { notifyEvent } from '../../lib/push.js';
import { formatRelativeTimeVi } from '../../lib/notifications.js';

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
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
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
  ov.onclick = (e) => { if (e.target === ov) close(); };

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
    clients = Array.isArray(clRes.data) ? clRes.data : [];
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
        <button type="submit" class="btn btn--primary btn--block" id="btnBcSubmit"${selectable.length ? '' : ' disabled'}>Gửi thông báo</button>
      </form>

      <div>
        <div class="list-group-label" style="margin:4px 0 6px">Lịch sử đã gửi</div>
        <div class="card menu-card" id="bcHistoryCard" style="margin:0">
          ${history.length ? history.map((h) => `
            <div class="menu-section stack" style="gap:4px">
              <div class="row row--between" style="gap:8px;align-items:baseline">
                <strong style="font-size:14px">${esc(h.title)}</strong>
                <span class="small muted" style="flex:none">${esc(formatRelativeTimeVi(h.created_at))}</span>
              </div>
              <p class="small muted" style="margin:0">${esc(h.body)}</p>
              <span class="small" style="color:var(--tint)">Đã gửi tới ${Number(h.recipient_count || (h.recipient_ids || []).length || 0)} khách</span>
            </div>
          `).join('') : '<div class="menu-section"><p class="small muted" style="margin:0">Chưa gửi thông báo chung nào.</p></div>'}
        </div>
      </div>`;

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
