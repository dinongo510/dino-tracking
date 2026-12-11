// DINO-055 — Bàn làm việc của coach trên máy tính (≥ 1024px)
// Bảng khách có góc nhìn + đếm số, dải 7 chấm tập, sắp xếp theo cột, khung hồ sơ bên phải,
// phím ↑↓ / J K chọn khách, Enter mở hồ sơ, E đánh dấu đã xem tuần này, M nhắn tin.
// Chỉ được gọi khi isDesktop(); giao diện điện thoại không đi qua file này.
import { esc, getInitials, icon, toast } from '../../ui.js';
import { addDays, mondayOf, DAY_VI } from '../../lib/plan.js';
import { fmtNum } from '../../lib/charts.js';
import { vnDateISO } from '../../lib/weekly.js';
import { isTypingTarget } from '../../lib/desktop.js';
import { openChatSheet } from '../shared/chat.js';
import { snoozeAttention } from '../../lib/attention.js';
import { MODE_VI } from '../../lib/packages.js';

const VIEW_KEY = 'dcoach_desk_view';
const SEEN_KEY = 'dcoach_desk_seen';
const SORT_KEY = 'dcoach_desk_sort';

export const DESK_VIEWS = [
  { id: 'attn', label: 'Cần xử lý' },
  { id: 'ok', label: 'Đang ổn' },
  { id: 'pkg', label: 'Sắp hết gói' },
  { id: 'ci', label: 'Chưa check-in' },
  { id: 'idle', label: 'Không hoạt động' },
  { id: 'invite', label: 'Chưa đăng nhập' },
  { id: 'all', label: 'Tất cả' },
];

const ss = {
  get(k, d) { try { return sessionStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* */ } },
};

/** Tuần hiện tại (thứ Hai) theo giờ VN */
export const weekKey = (today) => mondayOf(today);

/** Đọc danh sách khách đã đánh dấu "đã xem" trong tuần (localStorage, chỉ giữ tuần hiện tại) */
export function readSeen(today, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try {
    const o = JSON.parse(store?.getItem(SEEN_KEY) || '{}');
    return new Set(Array.isArray(o[weekKey(today)]) ? o[weekKey(today)] : []);
  } catch { return new Set(); }
}
export function toggleSeen(today, id, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  const set = readSeen(today, store);
  if (set.has(id)) set.delete(id); else set.add(id);
  try { store?.setItem(SEEN_KEY, JSON.stringify({ [weekKey(today)]: [...set] })); } catch { /* */ }
  return set.has(id);
}

/**
 * Dải 7 ngày gần nhất (cũ → mới) cho 1 khách.
 * ok: buổi theo lịch đã xong · miss: buổi theo lịch đã qua mà chưa xong · today: buổi hôm nay chưa xong
 * extra: không có lịch nhưng có ghi tập · rest: không lịch, không tập
 */
export function weekDots({ clientId, sess = [], fb = [], logs = [], today }) {
  const done = new Set(fb.filter((f) => f.client_id === clientId && f.completed).map((f) => f.session_id));
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today, -i);
    const planned = sess.filter((s) => s.client_id === clientId && !s.adhoc && s.scheduled_on === d);
    const logged = logs.some((l) => l.client_id === clientId && l.done !== false && l.logged_at && vnDateISO(l.logged_at) === d)
      || sess.some((s) => s.client_id === clientId && s.adhoc && s.scheduled_on === d && done.has(s.id));
    let st = 'rest';
    if (planned.length) {
      if (planned.some((s) => done.has(s.id))) st = 'ok';
      else st = d === today ? 'today' : 'miss';
    } else if (logged) st = 'extra';
    out.push({ date: d, st });
  }
  return out;
}

/** Ngày gần nhất có hoạt động (ghi tập) */
const lastActive = (clientId, logs) => logs.filter((l) => l.client_id === clientId && l.logged_at).map((l) => vnDateISO(l.logged_at)).sort().pop() || null;

/** Gán từng khách vào các góc nhìn */
export function classify({ row, group, activated, logs, today }) {
  const active = row.status === 'active';
  const la = lastActive(row.id, logs);
  return {
    attn: active && !!group,
    ok: active && !group && activated,
    pkg: active && !!row.pkgWarn,
    ci: active && activated && (row.since == null || row.since > 8),
    idle: active && activated && (!la || la < addDays(today, -4)),
    invite: !activated,
    all: true,
  };
}

const LEVEL_W = { high: 3, medium: 2, low: 1 };
const SORTS = {
  attn: (a, b) => (b.score - a.score) || a.row.name.localeCompare(b.row.name, 'vi'),
  name: (a, b) => a.row.name.localeCompare(b.row.name, 'vi'),
  train: (a, b) => (a.row.trainPct ?? 999) - (b.row.trainPct ?? 999),
  eat: (a, b) => (a.row.eatPct ?? 999) - (b.row.eatPct ?? 999),
  ci: (a, b) => (b.row.since ?? 9999) - (a.row.since ?? 9999),
};

/** Dữ liệu bảng: mỗi dòng kèm nhóm cảnh báo, điểm ưu tiên, dải chấm, góc nhìn */
export function buildDeskRows({ rows, clients, activatedIds, groups, sess, fb, logs, today }) {
  const gBy = new Map(groups.map((g) => [g.clientId, g]));
  return rows.map((row) => {
    const group = gBy.get(row.id) || null;
    const activated = activatedIds.has(row.id);
    const cl = clients.find((c) => c.id === row.id) || {};
    const score = group ? (LEVEL_W[group.level] || 1) * 100 + (group.reasons?.length || 0) * 10 + (group.topItem?.score || 0) / 100 : 0;
    return { row, group, activated, email: cl.email || '', score, dots: weekDots({ clientId: row.id, sess, fb, logs, today }), views: classify({ row, group, activated, logs, today }) };
  });
}

const dm = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '');
const pct = (v) => (v == null ? '—' : `${v}%`);
const pctCls = (v) => (v == null ? '' : v >= 80 ? 'dk-good' : v >= 50 ? 'dk-mid' : 'dk-bad');
const DOT_VI = { ok: 'Đã tập', miss: 'Bỏ buổi', today: 'Hôm nay có buổi', extra: 'Tập ngoài lịch', rest: 'Nghỉ' };

function avatarHtml(row, avatarMap, size = 32) {
  const url = row.avatar_url || (row.avatar_path && avatarMap[row.avatar_path]) || '';
  return `<span class="dk-av" style="width:${size}px;height:${size}px">${url ? `<img src="${esc(url)}" alt="">` : esc(getInitials(row.name))}</span>`;
}

function tableRowsHtml(list, seen, avatarMap) {
  if (!list.length) return '<tr class="dk-empty"><td colspan="8">Không có khách trong góc nhìn này.</td></tr>';
  const head = (txt) => `<tr class="dk-group"><td colspan="8">${txt}</td></tr>`;
  const one = (d) => {
    const r = d.row;
    const badge = d.group ? `<span class="badge ${d.group.level === 'high' ? 'badge--hot' : d.group.level === 'medium' ? 'badge--warn' : ''}">${esc(d.group.topItem.label)}</span>${d.group.reasons.length > 1 ? ` <span class="dk-more">+${d.group.reasons.length - 1}</span>` : ''}` : (d.activated ? '<span class="dk-okay">Ổn</span>' : '<span class="badge badge--warn">Chưa đăng nhập</span>');
    return `<tr class="dk-row${seen.has(r.id) ? ' is-seen' : ''}" data-dk-id="${esc(r.id)}" tabindex="-1">
      <td class="dk-c-name"><div class="dk-name">${avatarHtml(r, avatarMap)}<div><strong>${esc(r.name)}</strong><div class="dk-sub">${esc(MODE_VI[r.mode] || 'Online')}${r.status !== 'active' ? ' · ' + (r.status === 'paused' ? 'Tạm dừng' : 'Kết thúc') : ''}</div></div></div></td>
      <td class="dk-c-phase">${r.phaseName ? `${esc(r.phaseName)}<div class="dk-sub">tuần ${r.week}/${r.weeks}</div>` : '<span class="dk-sub">Chưa có giai đoạn</span>'}</td>
      <td class="dk-c-dots"><span class="dk-dots">${d.dots.map((x) => `<i class="dk-dot dk-dot--${x.st}" title="${esc(DAY_VI[(new Date(x.date + 'T00:00:00Z').getUTCDay() + 6) % 7])} ${dm(x.date)}: ${DOT_VI[x.st]}"></i>`).join('')}</span></td>
      <td class="dk-c-num ${pctCls(r.trainPct)}">${pct(r.trainPct)}</td>
      <td class="dk-c-num ${pctCls(r.eatPct)}">${pct(r.eatPct)}</td>
      <td class="dk-c-num">${r.trend?.arrow ? `${r.trend.arrow}${r.trend.diff ? ' ' + fmtNum(Math.abs(r.trend.diff)) : ''}` : '—'}</td>
      <td class="dk-c-ci">${r.lastCheckin ? dm(r.lastCheckin) : '<span class="dk-bad">chưa</span>'}</td>
      <td class="dk-c-attn">${badge}</td>
    </tr>`;
  };
  const fresh = list.filter((d) => !seen.has(d.row.id));
  const done = list.filter((d) => seen.has(d.row.id));
  return fresh.map(one).join('') + (done.length ? head(`Đã xem tuần này (${done.length})`) + done.map(one).join('') : '');
}

/** HTML khung bàn làm việc (bảng + khung bên phải trống, điền khi bind) */
export function deskHomeHtml({ rows, clients, activatedIds, active, needAttention, groups, sess, fb, logs, avatarMap, today }) {
  const data = buildDeskRows({ rows, clients, activatedIds, groups, sess, fb, logs, today });
  const counts = Object.fromEntries(DESK_VIEWS.map((v) => [v.id, data.filter((d) => d.views[v.id]).length]));
  let view = ss.get(VIEW_KEY, '');
  if (!DESK_VIEWS.some((v) => v.id === view)) view = counts.attn ? 'attn' : 'all';
  return `
  <div id="deskHome" class="dk">
    <div class="dk-head">
      <div>
        <h1 style="margin:0">Khách của bạn</h1>
        <p class="muted small" style="margin:2px 0 0">${active} đang tập${needAttention ? ` · <span style="color:var(--warn)">${needAttention} cần chú ý</span>` : ''}</p>
      </div>
      <div class="dk-actions">
        ${active ? '<button type="button" class="btn btn--ghost small" id="btnBatchAiSummary" data-tour="coach-batch-ai">Tóm tắt AI cả tuần</button>' : ''}
        <button type="button" class="btn btn--ghost small" id="btnCoachBroadcast">${icon('bell', 15)} Gửi thông báo</button>
        <a class="btn btn--ghost small" href="javascript:void(0)" id="self" data-tour="coach-self-btn">${icon('plan', 15)} Tập của tôi</a>
        <button class="btn btn--primary small" id="btnInvite">+ Mời khách</button>
        <div style="display:none"><button id="out">Đăng xuất</button></div>
      </div>
    </div>
    <p class="small muted" id="batchSummaryStatus" hidden style="margin:0 0 10px"></p>
    <div class="dk-toolbar">
      <div class="dk-views" role="tablist">${DESK_VIEWS.map((v) => `<button type="button" role="tab" class="dk-view${v.id === view ? ' is-on' : ''}" data-dk-view="${v.id}" aria-selected="${v.id === view}">${v.label}<span class="dk-count">${counts[v.id]}</span></button>`).join('')}</div>
      <input class="input dk-search" id="dkSearch" type="search" placeholder="Tìm khách  ( / )" autocomplete="off">
    </div>
    <div class="dk-split">
      <div class="dk-tablewrap">
        <table class="dk-table" data-tour="coach-client-list">
          <thead><tr>
            <th data-dk-sort="name">Khách</th><th>Giai đoạn</th><th title="7 ngày gần nhất, cũ → mới">7 ngày</th>
            <th data-dk-sort="train">Tập</th><th data-dk-sort="eat">Ăn</th><th>Cân</th><th data-dk-sort="ci">Check-in</th><th data-dk-sort="attn">Cần chú ý</th>
          </tr></thead>
          <tbody id="dkBody"></tbody>
        </table>
        <div class="dk-legend small muted">
          <span><i class="dk-dot dk-dot--ok"></i>Đã tập</span><span><i class="dk-dot dk-dot--miss"></i>Bỏ buổi</span><span><i class="dk-dot dk-dot--today"></i>Hôm nay</span><span><i class="dk-dot dk-dot--extra"></i>Ngoài lịch</span><span><i class="dk-dot dk-dot--rest"></i>Nghỉ</span>
          <span class="dk-keys">↑↓ chọn · Enter mở hồ sơ · E đã xem · M nhắn tin</span>
        </div>
      </div>
      <aside class="dk-panel" id="dkPanel" aria-live="polite"></aside>
    </div>
  </div>
  <script type="application/json" id="dkData">${JSON.stringify({ view }).replace(/</g, '\\u003c')}</script>`;
}

/** Gắn sự kiện + vẽ bảng/khung phải. Dùng lại các nút có id giống trang điện thoại (home.js gắn sẵn). */
export function bindDeskHome({ profile, clients, rows, getGroups, renderAction, avatarMap, sess, today, fb = [], logs = [], activatedIds: actIds = null }) {
  const root = document.getElementById('deskHome');
  if (!root) return;
  const activatedIds = actIds || new Set(clients.filter((c) => c.activated_at).map((c) => c.id));
  const groupsNow = () => getGroups();
  let data = buildDeskRows({ rows, clients, activatedIds, groups: groupsNow(), sess, fb, logs, today });
  let view = JSON.parse(document.getElementById('dkData')?.textContent || '{}').view || 'all';
  let sort = ss.get(SORT_KEY, 'attn');
  if (!SORTS[sort]) sort = 'attn';
  let q = '';
  let selId = ss.get('dcoach_desk_sel', '');

  const list = () => {
    const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const nq = norm(q.trim());
    return data.filter((d) => d.views[view] && (!nq || norm(d.row.name).includes(nq) || norm(d.email).includes(nq))).sort(SORTS[sort]);
  };
  const ordered = () => { const seen = readSeen(today); const l = list(); return [...l.filter((d) => !seen.has(d.row.id)), ...l.filter((d) => seen.has(d.row.id))]; };

  const drawPanel = () => {
    const host = document.getElementById('dkPanel');
    if (!host) return;
    const d = data.find((x) => x.row.id === selId);
    if (!d) { host.innerHTML = '<div class="dk-panel-empty muted small">Chọn một khách trong bảng để xem nhanh.</div>'; return; }
    const r = d.row, g = d.group, seen = readSeen(today).has(r.id);
    const upcoming = sess.filter((s) => s.client_id === r.id && !s.adhoc && s.scheduled_on >= today).sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on)).slice(0, 3);
    host.innerHTML = `
      <div class="dk-p-head">${avatarHtml(r, avatarMap, 44)}<div style="min-width:0"><strong class="dk-p-name">${esc(r.name)}</strong>
        <div class="dk-sub">${r.phaseName ? `${esc(r.phaseName)} · tuần ${r.week}/${r.weeks}` : 'Chưa có giai đoạn'}</div></div></div>
      <div class="dk-p-stats"><div><span class="dk-sub">Tập 7 ngày</span><b class="num ${pctCls(r.trainPct)}">${pct(r.trainPct)}</b></div><div><span class="dk-sub">Ăn 7 ngày</span><b class="num ${pctCls(r.eatPct)}">${pct(r.eatPct)}</b></div><div><span class="dk-sub">Check-in</span><b class="num">${r.lastCheckin ? dm(r.lastCheckin) : '—'}</b></div></div>
      ${g ? `<div class="dk-p-sec"><div class="dk-p-title">Cần chú ý (${g.reasons.length})</div>
        <ul class="attn-reasons">${g.reasons.map((x) => `<li class="attn-reason"><span class="attn-dot attn-dot--${esc(x.level)}" aria-hidden="true"></span><span class="attn-reason__txt">${esc(x.reason)}</span><button type="button" class="dk-snooze" data-dk-snooze="${esc(r.id)}:${esc(x.rule)}" title="Ẩn 7 ngày">Ẩn 7 ngày</button></li>`).join('')}</ul>
        <div class="attn-actions">${renderAction(g.primary, r.id, true)}${renderAction(g.secondary, r.id, false)}</div></div>` : `<div class="dk-p-sec small muted">${d.activated ? 'Không có gì cần chú ý.' : 'Khách chưa đăng nhập lần nào.'}</div>`}
      ${!d.activated ? `<div class="dk-p-sec"><button type="button" class="btn btn--ghost small" data-resend-invite="${esc(r.id)}">Gửi lại lời mời</button></div>` : ''}
      <div class="dk-p-sec"><div class="dk-p-title">Buổi sắp tới</div>${upcoming.length ? `<ul class="dk-p-list">${upcoming.map((s) => `<li><a href="#/coach/session/${esc(s.id)}">${esc(s.title || 'Buổi tập')}</a><span class="dk-sub">${dm(s.scheduled_on)}</span></li>`).join('')}</ul>` : `<div class="small muted">Chưa có buổi nào sắp tới. <a href="#/coach/client/${esc(r.id)}/plan">Soạn giáo án</a></div>`}</div>
      <div class="dk-p-links">
        <a class="btn small btn--primary" href="#/coach/client/${esc(r.id)}">Mở hồ sơ</a>
        <button type="button" class="btn small" data-dk-chat="${esc(r.id)}">Nhắn tin</button>
        <a class="btn small" href="#/coach/client/${esc(r.id)}/plan">Giáo án</a>
        <a class="btn small" href="#/coach/client/${esc(r.id)}/nutrition">Dinh dưỡng</a>
        <a class="btn small" href="#/dash/${esc(r.id)}">Tiến độ</a>
        <button type="button" class="btn small btn--ghost" data-edit="${esc(r.id)}">Sửa thông tin</button>
      </div>
      <button type="button" class="btn btn--block dk-seen-btn${seen ? ' is-on' : ''}" id="dkSeenBtn">${seen ? 'Đã xem tuần này — bấm để bỏ' : 'Đánh dấu đã xem tuần này (E)'}</button>`;
    host.querySelectorAll('[data-attn-msg],[data-dk-chat]').forEach((b) => { b.onclick = () => chat(b.dataset.attnMsg || b.dataset.dkChat, b.dataset.tpl || ''); });
    host.querySelectorAll('[data-dk-snooze]').forEach((b) => { b.onclick = () => { const [cid, rule] = b.dataset.dkSnooze.split(':'); snoozeAttention(cid, rule); toast('Đã ẩn mục này 7 ngày.'); refreshData(); }; });
    host.querySelector('#dkSeenBtn').onclick = () => markSeen();
    host.querySelectorAll('[data-resend-invite]').forEach((b) => { b.onclick = () => import('./home.js').then(({ openResendInviteModal }) => openResendInviteModal(clients.find((c) => c.id === b.dataset.resendInvite))); });
    host.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => document.querySelector(`#deskHome [data-edit-proxy="${b.dataset.edit}"]`)?.click(); });
  };

  const chat = (cid, tpl) => {
    const cl = clients.find((x) => x.id === cid);
    openChatSheet({ clientId: cid, clientName: cl?.full_name || 'Khách', me: profile.id, prefillTemplateKey: tpl });
  };

  const drawTable = () => {
    const body = document.getElementById('dkBody');
    if (!body) return;
    const l = ordered();
    if (!l.some((d) => d.row.id === selId)) selId = l[0]?.row.id || '';
    body.innerHTML = tableRowsHtml(list(), readSeen(today), avatarMap);
    body.querySelectorAll('[data-dk-id]').forEach((tr) => {
      tr.classList.toggle('is-sel', tr.dataset.dkId === selId);
      tr.onclick = () => (window.innerWidth < 1200 ? (location.hash = `#/coach/client/${tr.dataset.dkId}`) : select(tr.dataset.dkId));
      tr.ondblclick = () => { location.hash = `#/coach/client/${tr.dataset.dkId}`; };
    });
    root.querySelectorAll('[data-dk-sort]').forEach((th) => th.classList.toggle('is-sort', th.dataset.dkSort === sort));
    drawPanel();
  };
  const select = (id) => {
    selId = id; ss.set('dcoach_desk_sel', id);
    document.querySelectorAll('#dkBody [data-dk-id]').forEach((tr) => tr.classList.toggle('is-sel', tr.dataset.dkId === id));
    document.querySelector(`#dkBody [data-dk-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
    drawPanel();
  };
  const step = (dir) => {
    const l = ordered();
    if (!l.length) return;
    const i = l.findIndex((d) => d.row.id === selId);
    const n = l[Math.max(0, Math.min(l.length - 1, (i < 0 ? 0 : i + dir)))];
    if (n) select(n.row.id);
  };
  const markSeen = () => {
    if (!selId) return;
    const before = ordered();
    const idx = before.findIndex((d) => d.row.id === selId);
    const on = toggleSeen(today, selId);
    toast(on ? 'Đã đánh dấu xem tuần này.' : 'Đã bỏ đánh dấu.');
    if (on) {
      const nextFresh = before.slice(idx + 1).find((d) => !readSeen(today).has(d.row.id));
      if (nextFresh) selId = nextFresh.row.id;
    }
    drawTable();
  };
  const refreshData = () => { data = buildDeskRows({ rows, clients, activatedIds, groups: groupsNow(), sess, fb, logs, today }); drawTable(); };

  root.querySelectorAll('[data-dk-view]').forEach((b) => {
    b.onclick = () => {
      view = b.dataset.dkView; ss.set(VIEW_KEY, view);
      root.querySelectorAll('[data-dk-view]').forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-selected', String(x === b)); });
      drawTable();
    };
  });
  root.querySelectorAll('[data-dk-sort]').forEach((th) => { th.onclick = () => { sort = th.dataset.dkSort; ss.set(SORT_KEY, sort); drawTable(); }; });
  const sEl = document.getElementById('dkSearch');
  if (sEl) {
    sEl.oninput = () => { q = sEl.value; drawTable(); };
    sEl.onkeydown = (e) => { if (e.key === 'Escape') { sEl.value = ''; q = ''; drawTable(); sEl.blur(); } if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); sEl.blur(); const f = ordered()[0]; if (f) select(f.row.id); } };
  }
  // nút "Sửa thông tin" dùng chung hộp #dlg của home.js: tạo nút ẩn data-edit để home.js gắn sẵn
  const proxies = document.createElement('div');
  proxies.hidden = true;
  proxies.innerHTML = rows.map((r) => `<button type="button" data-edit="${esc(r.id)}" data-edit-proxy="${esc(r.id)}"></button>`).join('');
  root.appendChild(proxies);

  const onKey = (e) => {
    if (!document.getElementById('deskHome')) { document.removeEventListener('keydown', onKey); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (isTypingTarget(document.activeElement) || document.querySelector('dialog[open], .tools-overlay, .sheet-overlay')) return;
    const k = e.key;
    if (k === 'ArrowDown' || k === 'j' || k === 'J') { e.preventDefault(); step(1); }
    else if (k === 'ArrowUp' || k === 'k' || k === 'K') { e.preventDefault(); step(-1); }
    else if (k === 'Enter' && selId) { e.preventDefault(); location.hash = `#/coach/client/${selId}`; }
    else if ((k === 'e' || k === 'E') && selId) { e.preventDefault(); markSeen(); }
    else if ((k === 'm' || k === 'M') && selId) { e.preventDefault(); chat(selId, ''); }
  };
  document.addEventListener('keydown', onKey);
  drawTable();
}
