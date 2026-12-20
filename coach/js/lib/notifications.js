// DINO-041 + DINO-042 — Trung tâm thông báo trong app (chuông + chấm đỏ + nhóm ngày + chi tiết trong sheet + push click)
import { sb } from '../supabaseClient.js';
import { esc, icon, toast } from '../ui.js';
import { go } from '../router.js';
import { emitBadgeRefresh } from './appBadge.js';

export const DEDUP_WINDOW_MS = 10 * 60 * 1000;
export const POLL_INTERVAL_MS = 60 * 1000;

let cachedUnreadCount = 0;
let activeUserId = null;
let pollTimer = null;
let rtChannel = null;
let listenersBound = false;

const COACH_SENT_KINDS = new Set([
  'coach_msg',
  'new_plan',
  'plan_updated',
  'new_nutrition',
  'checkin_reply',
  'coach_broadcast',
]);

// -------------------- Pure helpers (Node-testable) --------------------

export function countUnreadNotifications(items = []) {
  if (!Array.isArray(items)) return 0;
  let n = 0;
  for (const it of items) {
    if (it && !it.read_at) n += 1;
  }
  return n;
}

export function formatBadgeCount(count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n <= 0) return '';
  if (n > 9) return '9+';
  return String(n);
}

export function vnDayKey(input = new Date()) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

export function groupNotificationsByDay(items = [], now = new Date()) {
  const list = [...(Array.isArray(items) ? items : [])]
    .filter(Boolean)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));

  const nowDate = now instanceof Date ? now : new Date(now);
  const todayKey = vnDayKey(nowDate);
  const yesterdayKey = vnDayKey(new Date(nowDate.getTime() - 86400_000));

  const today = [];
  const yesterday = [];
  const older = [];

  for (const item of list) {
    const day = vnDayKey(item.created_at);
    if (day && day === todayKey) today.push(item);
    else if (day && day === yesterdayKey) yesterday.push(item);
    else older.push(item);
  }

  const groups = [];
  if (today.length) groups.push({ key: 'today', label: 'Hôm nay', items: today });
  if (yesterday.length) groups.push({ key: 'yesterday', label: 'Hôm qua', items: yesterday });
  if (older.length) groups.push({ key: 'older', label: 'Trước đó', items: older });
  return groups;
}

export function formatRelativeTimeVi(iso, now = new Date()) {
  if (!iso) return '';
  const d = new Date(iso);
  const nowDate = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(d.getTime()) || Number.isNaN(nowDate.getTime())) return '';

  const diffSec = Math.max(0, Math.floor((nowDate.getTime() - d.getTime()) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;

  const dayItem = vnDayKey(d);
  const dayNow = vnDayKey(nowDate);
  const dayYest = vnDayKey(new Date(nowDate.getTime() - 86400_000));

  if (dayItem === dayNow) return `${Math.floor(diffSec / 3600)} giờ trước`;
  if (dayItem === dayYest) return 'Hôm qua';

  const diffDays = Math.floor(diffSec / 86400);
  if (diffDays < 7) return `${Math.max(2, diffDays)} ngày trước`;

  return `${dayItem.slice(8, 10)}/${dayItem.slice(5, 7)}`;
}

export function formatFullTimeVi(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const vn = new Date(d.getTime() + 7 * 3600_000);
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const mi = String(vn.getUTCMinutes()).padStart(2, '0');
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = vn.getUTCFullYear();
  return `${hh}:${mi} · ${dd}/${mm}/${yyyy}`;
}

export function senderLabelForNotification(item = {}) {
  return COACH_SENT_KINDS.has(String(item?.kind || '')) ? 'Coach Dino' : 'DINOMET';
}

export function actionForNotification(item = {}) {
  const kind = String(item?.kind || '');
  if (!kind || kind === 'coach_broadcast') return null;

  const rawLink = String(item?.link || '').trim();
  if (!rawLink) return null;
  const hashLink = rawLink.startsWith('#') ? rawLink : (rawLink.includes('#') ? rawLink.slice(rawLink.indexOf('#')) : '');
  const basePath = hashLink.split('?')[0];
  if (!basePath || basePath === '#' || basePath === '#/' || basePath === '#/client' || basePath === '#/coach') {
    return null;
  }

  let label = 'Mở trang liên quan';
  if (kind === 'checkin' || kind === 'checkin_reply' || kind === 'checkin_sent') {
    label = 'Mở check-in';
  } else if (kind === 'new_nutrition') {
    label = 'Xem thực đơn';
  } else if (kind === 'new_plan' || kind === 'plan_updated') {
    label = 'Xem giáo án';
  } else if (kind === 'achievement') {
    label = 'Xem thành tựu';
  } else if (kind === 'session_done') {
    label = 'Xem buổi tập';
  } else if (kind === 'ai_flag' || kind === 'delete_request') {
    label = 'Mở hồ sơ khách';
  } else if (kind === 'alert') {
    label = basePath.includes('/coach/review/') ? 'Xem buổi tập' : 'Mở Hộp việc';
  } else if (kind === 'coach_msg') {
    if (basePath.includes('/client/session/')) label = 'Mở buổi tập';
    else if (basePath.includes('/client/checkin')) label = 'Mở check-in';
    else if (basePath.includes('/client/plan')) label = 'Xem giáo án';
    else label = 'Xem chi tiết';
  } else if (kind === 'client_msg') {
    if (basePath.includes('/coach/review/')) label = 'Xem buổi tập';
    else if (basePath.includes('/coach/checkin/')) label = 'Mở check-in';
    else if (basePath.includes('/coach/client/')) label = 'Mở hồ sơ khách';
    else label = 'Mở trao đổi';
  }

  return { label, href: hashLink };
}

export function findNotificationForPush(items = [], { kind = null, refId = null, hash = null } = {}) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return null;
  const cleanHash = hash ? String(hash).split('?')[0] : null;
  if (kind && refId) {
    const exact = list.find((r) => r.kind === kind && r.ref_id === refId);
    if (exact) return exact;
  }
  if (kind) {
    const byKind = list.find((r) => r.kind === kind && (!refId || !r.ref_id));
    if (byKind) return byKind;
  }
  if (cleanHash && cleanHash !== '#/client' && cleanHash !== '#/coach') {
    const byLink = list.find((r) => r.link && String(r.link).split('?')[0] === cleanHash);
    if (byLink) return byLink;
  }
  if (kind) {
    const anyKind = list.find((r) => r.kind === kind);
    if (anyKind) return anyKind;
  }
  return null;
}

export function iconNameForKind(kind) {
  switch (String(kind || '')) {
    case 'coach_msg':
    case 'client_msg':
      return 'inbox';
    case 'new_plan':
    case 'plan_updated':
      return 'plan';
    case 'new_nutrition':
      return 'eat';
    case 'checkin':
    case 'checkin_reply':
    case 'checkin_sent':
      return 'calendar';
    case 'morning':
      return 'dumbbell';
    case 'session_done':
      return 'check';
    case 'achievement':
      return 'trophy';
    case 'ai_flag':
    case 'alert':
      return 'alert';
    case 'delete_request':
      return 'shield';
    case 'coach_broadcast':
    default:
      return 'bell';
  }
}

export function isDuplicateWithinWindow(existing = [], candidate = {}, nowMs = Date.now(), windowMs = DEDUP_WINDOW_MS) {
  const cutoff = nowMs - windowMs;
  const kind = String(candidate.kind || '');
  const refId = candidate.ref_id ? String(candidate.ref_id) : null;
  const title = String(candidate.title || '');
  return (existing || []).some((row) => {
    if (!row || row.kind !== kind) return false;
    const t = Date.parse(row.created_at || '');
    if (Number.isFinite(t) && t < cutoff) return false;
    if (refId) return String(row.ref_id || '') === refId;
    return !row.ref_id && String(row.title || '') === title;
  });
}

// -------------------- State & DOM Sync --------------------

export function getCachedUnreadCount() {
  return cachedUnreadCount;
}

export function setCachedUnreadCount(count) {
  cachedUnreadCount = Math.max(0, Math.floor(Number(count) || 0));
  if (typeof window !== 'undefined') window.__dcoachUnreadCount = cachedUnreadCount;
  syncBellBadgeDom(cachedUnreadCount);
}

export function syncBellBadgeDom(count = cachedUnreadCount) {
  if (typeof document === 'undefined') return;
  const badge = document.getElementById('bellBadge');
  const btn = document.getElementById('btnBell');
  const txt = formatBadgeCount(count);
  if (badge) {
    badge.textContent = txt;
    badge.hidden = !txt;
  }
  if (btn) {
    btn.setAttribute('aria-label', txt ? `Thông báo (${count} chưa đọc)` : 'Thông báo');
  }
}

export async function refreshUnreadCount(userId = activeUserId) {
  if (!userId) {
    setCachedUnreadCount(0);
    return 0;
  }
  try {
    const db = await sb();
    const { data, error } = await db
      .from('notifications')
      .select('id')
      .eq('user_id', userId)
      .is('read_at', null);
    if (error) return cachedUnreadCount;
    const cnt = Array.isArray(data) ? data.length : 0;
    setCachedUnreadCount(cnt);
    return cnt;
  } catch {
    return cachedUnreadCount;
  }
}

export async function fetchNotifications(userId, limit = 60) {
  if (!userId) return [];
  const db = await sb();
  const { data, error } = await db
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  const list = Array.isArray(data) ? data : [];
  setCachedUnreadCount(countUnreadNotifications(list));
  return list;
}

export async function markNotificationRead(id, userId = activeUserId) {
  if (!id) return;
  const db = await sb();
  const nowIso = new Date().toISOString();
  let q = db.from('notifications').update({ read_at: nowIso }).eq('id', id);
  if (userId) q = q.eq('user_id', userId);
  const { error } = await q;
  if (error) throw error;
  emitBadgeRefresh();
}

export async function markAllNotificationsRead(userId = activeUserId) {
  if (!userId) return;
  const db = await sb();
  const nowIso = new Date().toISOString();
  const { error } = await db
    .from('notifications')
    .update({ read_at: nowIso })
    .eq('user_id', userId)
    .is('read_at', null);
  if (error) throw error;
  setCachedUnreadCount(0);
  emitBadgeRefresh();
}

export async function markNotificationReadByPush({ userId = activeUserId, kind = null, refId = null, hash = null } = {}) {
  if (!userId) return null;
  try {
    const items = await fetchNotifications(userId, 40);
    const hit = findNotificationForPush(items, { kind, refId, hash });
    if (!hit) return null;
    if (!hit.read_at) {
      const nowIso = new Date().toISOString();
      const db = await sb();
      await db.from('notifications').update({ read_at: nowIso }).eq('id', hit.id).eq('user_id', userId);
      hit.read_at = nowIso;
      setCachedUnreadCount(countUnreadNotifications(items));
    }
    return hit;
  } catch {
    return null;
  }
}

export async function openNotificationDetailFromPush(profile, { kind = null, refId = null, hash = null } = {}) {
  if (!profile?.id) return false;
  let initialItem = null;
  try {
    const items = await fetchNotifications(profile.id, 60);
    initialItem = findNotificationForPush(items, { kind, refId, hash });
  } catch { /* fallback mở danh sách */ }
  await openNotificationsSheet(profile, { initialItem });
  return Boolean(initialItem);
}

export async function initNotificationsWatcher(profile) {
  if (!profile?.id) {
    stopNotificationsWatcher();
    return;
  }
  const sameUser = activeUserId === profile.id;
  activeUserId = profile.id;
  if (!sameUser) setCachedUnreadCount(0);
  else syncBellBadgeDom();

  if (!listenersBound && typeof document !== 'undefined') {
    listenersBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && activeUserId) {
        refreshUnreadCount(activeUserId);
      }
    });
  }

  if (!pollTimer && typeof setInterval !== 'undefined') {
    pollTimer = setInterval(() => {
      if (activeUserId && (typeof document === 'undefined' || document.visibilityState === 'visible')) {
        refreshUnreadCount(activeUserId);
      }
    }, POLL_INTERVAL_MS);
  }

  if (!sameUser || !rtChannel) {
    try {
      const db = await sb();
      if (rtChannel && typeof db.removeChannel === 'function') {
        try { db.removeChannel(rtChannel); } catch { /* */ }
        rtChannel = null;
      }
      if (typeof db.channel === 'function') {
        rtChannel = db
          .channel(`notif_${profile.id}`)
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
            () => { refreshUnreadCount(profile.id); },
          )
          .subscribe();
      }
    } catch { /* realtime không bắt buộc */ }
  }

  await refreshUnreadCount(profile.id);
}

export function stopNotificationsWatcher() {
  activeUserId = null;
  setCachedUnreadCount(0);
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (rtChannel) {
    const ch = rtChannel;
    rtChannel = null;
    sb().then((db) => {
      if (typeof db.removeChannel === 'function') db.removeChannel(ch);
    }).catch(() => {});
  }
}

// -------------------- Sheet Thông báo + Màn chi tiết (div overlay) --------------------

export async function openNotificationsSheet(profile, { initialItem = null } = {}) {
  if (typeof document === 'undefined' || !profile?.id) return;
  document.getElementById('notifSheetOverlay')?.remove();

  const prevOv = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const ov = document.createElement('div');
  ov.id = 'notifSheetOverlay';
  ov.className = 'tools-overlay share-sheet-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-label', 'Thông báo');

  ov.innerHTML = `
    <div class="tools-overlay__panel notif-panel">
      <div class="sheet-handle"></div>
      <div class="notif-viewport">
        <div class="notif-stage" id="notifStage">
          <section class="notif-pane" id="notifListPane" aria-label="Danh sách thông báo">
            <div class="row row--between" style="flex:none;margin-bottom:8px;gap:8px">
              <strong style="font-size:17px">Thông báo</strong>
              <div class="row" style="gap:6px;flex:none">
                <button type="button" class="btn btn--ghost small" id="btnNotifRefreshApp" style="min-height:34px;padding:0 10px;font-size:12px">
                  ${icon('refresh', 14)}
                  <span>Làm mới app</span>
                </button>
                <button type="button" class="btn btn--ghost small" id="btnNotifClose" aria-label="Đóng" style="min-height:34px;padding:0 8px">${icon('close', 18)}</button>
              </div>
            </div>
            <div id="notifActionBar" class="row row--between" style="flex:none;margin-bottom:8px;min-height:28px" hidden>
              <span id="notifUnreadSummary" class="small muted"></span>
              <button type="button" class="btn btn--ghost small" id="btnNotifReadAll" style="min-height:32px;padding:0 10px;font-size:12px">Đánh dấu đã đọc hết</button>
            </div>
            <div class="tools-sheet__body stack" id="notifSheetBody" style="gap:10px">
              <p class="small muted center" style="padding:24px 0">Đang tải thông báo…</p>
            </div>
          </section>

          <section class="notif-pane" id="notifDetailPane" aria-label="Chi tiết thông báo">
            <div class="row row--between" style="flex:none;margin-bottom:10px;gap:8px">
              <button type="button" class="btn btn--ghost small" id="btnNotifBack" style="min-height:34px;padding:0 10px;gap:4px">
                ${icon('arrowLeft', 16)}
                <span>Quay lại</span>
              </button>
              <button type="button" class="btn btn--ghost small" id="btnNotifDetailClose" aria-label="Đóng" style="min-height:34px;padding:0 8px">${icon('close', 18)}</button>
            </div>
            <div class="tools-sheet__body stack" id="notifDetailWrap" style="gap:12px"></div>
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
  ov.querySelector('#btnNotifClose').onclick = close;
  ov.querySelector('#btnNotifDetailClose').onclick = close;
  ov.onclick = (e) => { if (e.target === ov) close(); };

  const stageEl = ov.querySelector('#notifStage');
  const detailWrap = ov.querySelector('#notifDetailWrap');

  ov.querySelector('#btnNotifRefreshApp').onclick = async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const { manualCheckAndUpdate } = await import('./appUpdate.js');
      await manualCheckAndUpdate({ onBeforeReload: close });
    } finally {
      if (!closed) btn.disabled = false;
    }
  };

  let items = [];

  const showListPane = () => {
    stageEl?.classList.remove('notif-stage--detail');
  };

  const openDetailPane = (item) => {
    if (!item || !detailWrap || !stageEl) return;
    if (!item.read_at) {
      item.read_at = new Date().toISOString();
      drawList();
      markNotificationRead(item.id, profile.id).catch(() => {});
    }
    const sender = senderLabelForNotification(item);
    const fullTime = formatFullTimeVi(item.created_at) || formatRelativeTimeVi(item.created_at);
    const act = actionForNotification(item);

    detailWrap.innerHTML = `
      <div class="card card--hi stack notif-detail-card" id="notifDetailCard" style="margin:0;gap:12px">
        <div class="row" style="gap:10px;align-items:center">
          <span class="notif-detail__ico">${icon(iconNameForKind(item.kind), 20)}</span>
          <div style="flex:1;min-width:0">
            <div class="small" style="font-weight:700;color:var(--tint)">${esc(sender)}</div>
            <div class="small muted">${esc(fullTime)}</div>
          </div>
        </div>
        <h2 id="notifDetailTitle" style="margin:0;font-size:18px;line-height:1.35">${esc(item.title || 'Thông báo')}</h2>
        <div id="notifDetailBody" class="notif-detail__body">${esc(item.body || 'Không có nội dung bổ sung.')}</div>
        ${act ? `<button type="button" class="btn btn--primary btn--block sheet-cta" id="btnNotifDetailGo">${esc(act.label)} →</button>` : ''}
      </div>`;

    const goBtn = detailWrap.querySelector('#btnNotifDetailGo');
    if (goBtn && act) {
      goBtn.onclick = () => {
        close();
        go(act.href);
      };
    }

    stageEl.classList.add('notif-stage--detail');
  };

  ov.querySelector('#btnNotifBack').onclick = () => {
    showListPane();
  };

  const drawList = () => {
    const bodyEl = ov.querySelector('#notifSheetBody');
    const barEl = ov.querySelector('#notifActionBar');
    const sumEl = ov.querySelector('#notifUnreadSummary');
    const readAllBtn = ov.querySelector('#btnNotifReadAll');
    if (!bodyEl) return;

    const unreadCnt = countUnreadNotifications(items);
    setCachedUnreadCount(unreadCnt);

    if (!items.length) {
      if (barEl) barEl.hidden = true;
      bodyEl.innerHTML = `
        <div class="card center" id="notifEmptyState" style="margin:0;padding:28px 16px;text-align:center">
          <div style="width:44px;height:44px;margin:0 auto 10px;border-radius:50%;background:var(--surface-2);display:flex;align-items:center;justify-content:center;color:var(--muted)">
            ${icon('bell', 20)}
          </div>
          <strong style="display:block;margin-bottom:4px">Chưa có thông báo nào</strong>
          <p class="small muted" style="margin:0">Khi có tin nhắn, giáo án, check-in hay nhắc tập mới, thông báo sẽ hiện ở đây.</p>
        </div>`;
      return;
    }

    if (barEl) barEl.hidden = false;
    if (sumEl) sumEl.textContent = unreadCnt > 0 ? `${unreadCnt} thông báo chưa đọc` : 'Đã đọc tất cả';
    if (readAllBtn) readAllBtn.disabled = unreadCnt === 0;

    const groups = groupNotificationsByDay(items);
    bodyEl.innerHTML = groups.map((g) => `
      <div class="notif-group" data-notif-group="${esc(g.key)}">
        <div class="list-group-label" style="margin:2px 0 6px">${esc(g.label)}</div>
        <div class="card menu-card" style="margin:0">
          ${g.items.map((it) => {
            const unread = !it.read_at;
            return `
              <button type="button" class="menu-row notif-row${unread ? ' notif-row--unread' : ''}" data-notif-id="${esc(it.id)}">
                <span class="menu-row__ico notif-row__ico">${icon(iconNameForKind(it.kind), 18)}</span>
                <span class="menu-row__main" style="min-width:0">
                  <span class="notif-row__top">
                    <span class="notif-row__title">${esc(it.title || 'Thông báo')}</span>
                    ${unread ? '<span class="notif-dot" aria-label="Chưa đọc"></span>' : ''}
                  </span>
                  ${it.body ? `<span class="notif-row__body">${esc(it.body)}</span>` : ''}
                </span>
                <span class="notif-row__time">${esc(formatRelativeTimeVi(it.created_at))}</span>
              </button>`;
          }).join('')}
        </div>
      </div>
    `).join('');

    bodyEl.querySelectorAll('[data-notif-id]').forEach((rowBtn) => {
      rowBtn.onclick = () => {
        const id = rowBtn.dataset.notifId;
        const item = items.find((x) => x.id === id);
        if (item) openDetailPane(item);
      };
    });
  };

  ov.querySelector('#btnNotifReadAll').onclick = async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    const nowIso = new Date().toISOString();
    items = items.map((x) => (x.read_at ? x : { ...x, read_at: nowIso }));
    drawList();
    try {
      await markAllNotificationsRead(profile.id);
      toast('Đã đánh dấu đọc tất cả thông báo.');
    } catch {
      toast('Không cập nhật được trạng thái đã đọc.', 'error');
    }
  };

  try {
    items = await fetchNotifications(profile.id, 60);
    if (!closed) {
      drawList();
      if (initialItem) {
        const matched = items.find((x) => x.id === initialItem.id) || initialItem;
        openDetailPane(matched);
      }
    }
  } catch {
    if (!closed) {
      const bodyEl = ov.querySelector('#notifSheetBody');
      if (bodyEl) {
        bodyEl.innerHTML = `<div class="card card--flag" style="margin:0"><strong>Không tải được thông báo</strong><p class="small muted" style="margin:6px 0 0">Kiểm tra kết nối mạng rồi mở lại nhé.</p></div>`;
      }
    }
  }
}
