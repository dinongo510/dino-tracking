// DINO-055 / DINO-059 — Hộp việc chia đôi trên máy tính: lọc, gom nhóm khách, Bình thường / >7 ngày thu gọn.
// Phím J/K chuyển việc, E = "Đã xem" rồi tự sang việc kế. Chỉ chạy khi isDesktop().
import { render, esc, toast, confirmModal } from '../../ui.js';
import { prePainAreas } from '../../lib/painSafety.js';
import { isDesktop, isTypingTarget } from '../../lib/desktop.js';
import { classifyInboxData, readInboxFilter, saveInboxFilter, isNormalSession, isOlderThan7Days } from '../../lib/inboxModel.js';
import { markSessionsReviewed } from '../../lib/logStore.js';
import { coachTabs } from './home.js';

const KIND_VI = { pain: 'Đau', high_rpe: 'RPE cao', missed: 'Bỏ buổi', run_load: 'Km tăng nhanh' };
const dm = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');

/** Gom mọi việc trong Hộp việc thành 1 danh sách phẳng, theo thứ tự ưu tiên & gắn nhãn phân loại */
export function inboxItems(D) {
  const items = [];
  const push = (o) => items.push({ ...o, key: o.key || o.href });
  const unreadSet = new Set(Object.keys(D.unread || {}));

  for (const m of D.aiFlagged || []) push({ group: 'Cảnh báo AI', cat: 'urgent', key: `ai:${m.id}`, clientId: m.client_id, href: `#/coach/client/${m.client_id}?tab=profile`, client: D.name(m.client_id), title: m.flag === 'jailbreak' ? 'Thử bẻ khóa AI' : 'Nội dung AI không an toàn', sub: String(m.content || '').slice(0, 80), level: 'high' });
  for (const a of D.alerts || []) push({ group: 'Cảnh báo', cat: 'urgent', key: `al:${a.id}`, alertId: a.id, clientId: a.client_id, href: a.ref_id ? `#/coach/review/${a.ref_id}` : `#/coach/client/${a.client_id}/plan`, client: D.name(a.client_id), title: KIND_VI[a.kind] || a.kind, sub: a.message, level: 'high' });
  for (const [sid, ms] of Object.entries(D.unread || {})) push({ group: 'Tin chưa đọc', cat: 'msg', key: `msg:${sid}`, clientId: ms[0].client_id, href: `#/coach/review/${sid}`, client: D.name(ms[0].client_id), title: D.S.get(sid)?.title || 'Buổi tập', sub: String(ms[ms.length - 1].body || '').slice(0, 80), count: ms.length, level: 'medium' });
  for (const o of D.other || []) push({ group: 'Tin chưa đọc', cat: 'msg', clientId: o.ms[0].client_id, href: o.href, client: D.name(o.ms[0].client_id), title: o.label, sub: String(o.ms[o.ms.length - 1].body || '').slice(0, 80), count: o.ms.length, level: 'medium' });
  for (const c of D.cks || []) push({ group: 'Check-in chờ trả lời', cat: 'checkin', clientId: c.client_id, href: `#/coach/checkin/${c.id}`, client: D.name(c.client_id), title: `Check-in tuần ${dm(c.week_start)}`, sub: `${c.avg_weight_kg != null ? String(Number(c.avg_weight_kg)).replace('.', ',') + ' kg · ' : ''}buổi ${c.sessions_pct ?? '—'}% · ăn ${c.eat_pct ?? '—'}%`, level: 'medium' });

  const sessionRows = [];
  for (const f of D.fbs || []) {
    const s = D.S.get(f.session_id);
    const date = s?.scheduled_on || (f.created_at ? String(f.created_at).slice(0, 10) : '');
    const flags = [];
    if (f.readiness?.level === 'red') flags.push('Readiness thấp');
    if (prePainAreas(f).length && f.completed) flags.push('Tập khi đang đau');
    else if (f.pain?.length || prePainAreas(f).length) flags.push('Có đau');
    if (D.painSwapSessions?.has(f.session_id)) flags.push('Đổi bài vì đau');
    if (f.session_rpe != null && Number(f.session_rpe) > 8) flags.push(`RPE ${String(Number(f.session_rpe)).replace('.', ',')}`);
    if (!f.completed) flags.push('Chưa hoàn thành');
    const normal = isNormalSession(f, { painSwap: D.painSwapSessions?.has(f.session_id), hasUnread: unreadSet.has(f.session_id) });
    const older = isOlderThan7Days(date, D.sevenDaysAgo);
    sessionRows.push({
      sessionId: f.session_id,
      clientId: f.client_id,
      rpe: f.session_rpe != null ? Number(f.session_rpe) : null,
      normal,
      older,
      group: older ? 'Cũ hơn 7 ngày' : (normal ? 'Bình thường' : 'Buổi vừa xong chưa xem'),
      cat: 'session',
      href: `#/coach/review/${f.session_id}`,
      client: D.name(f.client_id),
      title: s?.title || 'Buổi tập',
      sub: `${dm(date)} · ${f.completed ? `RPE ${f.session_rpe ?? '—'}` : 'Chưa hoàn thành'}`,
      flags,
      level: flags.length ? 'high' : 'low',
      reviewable: true,
    });
  }
  for (const s of D.unreviewedAdhoc || []) {
    const afb = D.adhocFbMap?.get(s.id);
    const date = s.scheduled_on || (s.created_at ? String(s.created_at).slice(0, 10) : '');
    const flags = [];
    if (D.painSwapSessions?.has(s.id)) flags.push('Đổi bài vì đau');
    if (afb?.session_rpe != null && Number(afb.session_rpe) > 8) flags.push(`RPE ${String(Number(afb.session_rpe)).replace('.', ',')}`);
    const normal = isNormalSession(afb, { painSwap: D.painSwapSessions?.has(s.id), hasUnread: unreadSet.has(s.id) });
    const older = isOlderThan7Days(date, D.sevenDaysAgo);
    sessionRows.push({
      sessionId: s.id,
      clientId: s.client_id,
      rpe: afb?.session_rpe != null ? Number(afb.session_rpe) : null,
      normal,
      older,
      group: older ? 'Cũ hơn 7 ngày' : (normal ? 'Bình thường' : 'Buổi tự tập ngoài lịch'),
      cat: 'session',
      href: `#/coach/review/${s.id}`,
      client: D.name(s.client_id),
      title: D.S.get(s.id)?.title || s.title || 'Buổi tập',
      sub: `${dm(date)} · ${afb?.completed ? `Đã hoàn thành · RPE ${afb.session_rpe ?? '—'}` : 'Chưa bấm hoàn thành'}`,
      flags,
      level: flags.length ? 'high' : 'low',
      reviewable: true,
    });
  }
  // Bất thường gần đây trước -> Bình thường gần đây -> Cũ hơn 7 ngày
  sessionRows.sort((a, b) => Number(a.older) - Number(b.older) || Number(a.normal) - Number(b.normal));
  for (const row of sessionRows) push(row);

  // bỏ trùng theo href: giữ mục đầu tiên
  const seen = new Set();
  return items.filter((it) => (seen.has(it.href) ? false : (seen.add(it.href), true)));
}

let cache = null; // { items, D, classified, at, profileId, backupDue }
let current = '';

const hashPath = () => (location.hash || '').split('?')[0];
const sameHref = (a, b) => a.split('?')[0] === b.split('?')[0];

function renderSessionGroupsAside(items, isSel) {
  // Gom theo khách để hiện 1 dòng tóm tắt/khách, J/K vẫn đi qua từng buổi
  const byClient = new Map();
  for (const it of items) {
    const cid = it.clientId || it.client;
    if (!byClient.has(cid)) byClient.set(cid, []);
    byClient.get(cid).push(it);
  }
  let html = '';
  for (const [, list] of byClient.entries()) {
    const rpes = list.map((x) => x.rpe).filter((x) => x != null && Number.isFinite(x));
    const avg = rpes.length ? String(Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10).replace('.', ',') : null;
    const ids = list.map((x) => x.sessionId).filter(Boolean);
    const hasAbn = list.some((x) => !x.normal);
    html += `<div class="dki-client-hdr">
      <div class="row row--between" style="gap:6px;align-items:center">
        <a href="${esc(list[0].href)}" style="color:var(--text);text-decoration:none;flex:1;min-width:0">
          <strong class="dki-client">${esc(list[0].client)}</strong>
          ${hasAbn ? '<span class="badge badge--hot" style="font-size:10px;margin-left:4px">Cần xem</span>' : ''}
          <div class="dki-sub">${list.length} buổi chưa xem${avg ? ` · RPE TB ${avg}` : ''}</div>
        </a>
        ${ids.length ? `<button type="button" class="dki-resolve" data-dki-batch="${esc(ids.join(','))}" data-dki-label="${esc(`${list[0].client} (${list.length} buổi)`)}" title="Đánh dấu đã xem tất cả">Đã xem (${ids.length})</button>` : ''}
      </div>
    </div>`;
    for (const it of list) {
      html += `<a class="dki-item dki-item--${esc(it.level)}${isSel(it) ? ' is-sel' : ''}" href="${esc(it.href)}" data-dki="${esc(it.key)}" role="option" style="padding-left:20px">
        <span class="dki-title">${esc(it.title)}</span>
        ${it.sub ? `<span class="dki-sub">${esc(it.sub)}</span>` : ''}
        ${it.flags?.length ? `<span class="dki-flags">${it.flags.map((f) => `<span class="badge badge--hot">${esc(f)}</span>`).join('')}</span>` : ''}
      </a>`;
    }
  }
  return html;
}

function asideHtml(items, filter = 'all') {
  const activeFilter = readInboxFilter() || filter;
  const counts = {
    all: items.length,
    urgent: items.filter((x) => x.cat === 'urgent').length,
    msg: items.filter((x) => x.cat === 'msg').length,
    checkin: items.filter((x) => x.cat === 'checkin').length,
    session: items.filter((x) => x.cat === 'session').length,
  };
  const visible = activeFilter === 'all' ? items : items.filter((x) => x.cat === activeFilter);
  const topItems = visible.filter((x) => x.cat !== 'session');
  const urgentSess = visible.filter((x) => x.cat === 'session' && !x.normal && !x.older);
  const normalSess = visible.filter((x) => x.cat === 'session' && x.normal && !x.older);
  const olderSess = visible.filter((x) => x.cat === 'session' && x.older);
  const isSel = (it) => sameHref(it.href, current);

  const pills = [
    ['all', `Tất cả ${counts.all}`],
    ['urgent', `Cần xử lý ${counts.urgent}`],
    ['msg', `Tin ${counts.msg}`],
    ['checkin', `Check-in ${counts.checkin}`],
    ['session', `Buổi ${counts.session}`],
  ];
  const filterBar = `<div class="dki-filters" role="tablist">${pills.map(([k, lbl]) => `<button type="button" class="dki-fchip${activeFilter === k ? ' is-on' : ''}" data-dki-filter="${k}">${esc(lbl)}</button>`).join('')}</div>`;

  if (!items.length) return `<div class="dki-head"><strong>Hộp việc</strong></div>${filterBar}<div class="dki-empty">Không còn việc tồn.</div>`;

  let lastGroup = '';
  const topHtml = topItems.map((it) => {
    const head = it.group !== lastGroup ? `<div class="dki-group">${esc(it.group)}</div>` : '';
    lastGroup = it.group;
    return `${head}<a class="dki-item dki-item--${esc(it.level)}${isSel(it) ? ' is-sel' : ''}" href="${esc(it.href)}" data-dki="${esc(it.key)}" role="option">
      <span class="dki-row"><strong class="dki-client">${esc(it.client)}</strong>${it.count ? `<span class="dki-badge">${it.count}</span>` : ''}</span>
      <span class="dki-title">${esc(it.title)}</span>
      ${it.sub ? `<span class="dki-sub">${esc(it.sub)}</span>` : ''}
      ${it.alertId ? `<button type="button" class="dki-resolve" data-dki-resolve="${esc(it.alertId)}">Đã xử lý</button>` : ''}
    </a>`;
  }).join('');

  const urgentSessHtml = urgentSess.length ? `<div class="dki-group">Buổi cần xem (${urgentSess.length})</div>${renderSessionGroupsAside(urgentSess, isSel)}` : '';
  const normalIds = normalSess.map((x) => x.sessionId).filter(Boolean);
  const olderIds = olderSess.map((x) => x.sessionId).filter(Boolean);
  const normalAutoOpen = !topItems.length && !urgentSess.length && normalSess.some(isSel);
  const normalHtml = normalSess.length ? `<details class="dki-collapse" id="dkiNormalWrap"${normalAutoOpen ? ' open' : ''}>
    <summary class="dki-group row row--between" style="cursor:pointer;list-style:none">
      <span>Bình thường (${normalSess.length})</span>
      <button type="button" class="dki-resolve" data-dki-batch="${esc(normalIds.join(','))}" data-dki-label="${esc(`nhóm Bình thường (${normalSess.length} buổi)`)}" onclick="event.stopPropagation()">Đã xem tất cả (${normalSess.length})</button>
    </summary>
    ${renderSessionGroupsAside(normalSess, isSel)}
  </details>` : '';
  const olderHtml = olderSess.length ? `<details class="dki-collapse" id="dkiOlderWrap">
    <summary class="dki-group row row--between" style="cursor:pointer;list-style:none">
      <span>Cũ hơn 7 ngày (${olderSess.length})</span>
      <button type="button" class="dki-resolve" data-dki-batch="${esc(olderIds.join(','))}" data-dki-label="${esc(`buổi cũ hơn 7 ngày (${olderSess.length} buổi)`)}" onclick="event.stopPropagation()">Đã xem tất cả (${olderSess.length})</button>
    </summary>
    ${renderSessionGroupsAside(olderSess, isSel)}
  </details>` : '';

  const body = visible.length ? `${topHtml}${urgentSessHtml}${normalHtml}${olderHtml}` : '<div class="dki-empty">Không có việc trong mục lọc này.</div>';
  return `<div class="dki-head"><strong>Hộp việc</strong><span class="dki-total">${visible.length}</span></div>
  ${filterBar}
  <div class="dki-list" role="listbox">${body}</div>
  <div class="dki-keys">J/K chuyển việc · E đã xem → việc kế</div>`;
}

function mountAside() {
  if (!cache) return;
  let el = document.getElementById('deskInboxAside');
  if (!el) {
    el = document.createElement('aside');
    el.id = 'deskInboxAside';
    el.className = 'dki';
    el.setAttribute('aria-label', 'Danh sách việc');
    document.body.appendChild(el);
  }
  el.innerHTML = asideHtml(cache.items, readInboxFilter());
  document.body.classList.add('dk-inbox');
  coachTabs(cache.badgeCount ?? 0);
  document.querySelectorAll('#tabbar a').forEach((a) => {
    if (a.getAttribute('href') === '#/coach/inbox') a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  el.querySelectorAll('[data-dki-filter]').forEach((b) => {
    b.onclick = () => { saveInboxFilter(b.dataset.dkiFilter); mountAside(); };
  });
  el.querySelectorAll('[data-dki-resolve]').forEach((b) => {
    b.onclick = async (e) => {
      e.preventDefault(); e.stopPropagation();
      try {
        const { resolveAlert } = await import('../../lib/logStore.js');
        await resolveAlert(b.dataset.dkiResolve);
        drop(`al:${b.dataset.dkiResolve}`);
        toast('Đã đóng cảnh báo.');
      } catch (err) { toast(String(err?.message || err), 'error'); }
    };
  });
  el.querySelectorAll('[data-dki-batch]').forEach((b) => {
    b.onclick = async (e) => {
      e.preventDefault(); e.stopPropagation();
      const ids = (b.dataset.dkiBatch || '').split(',').filter(Boolean);
      if (!ids.length) return;
      const ok = await confirmModal({
        title: `Đánh dấu đã xem ${ids.length} buổi?`,
        body: `Xác nhận đánh dấu đã xem toàn bộ ${b.dataset.dkiLabel || `${ids.length} buổi`}.`,
        confirmText: `Đã xem tất cả (${ids.length})`,
        cancelText: 'Huỷ',
        danger: false,
      });
      if (!ok) return;
      try {
        await markSessionsReviewed(ids);
        const dropSet = new Set(ids);
        cache.items = cache.items.filter((it) => !dropSet.has(it.sessionId));
        cache.badgeCount = cache.items.filter((it) => it.cat !== 'session' || !it.normal).length;
        mountAside();
        toast(`Đã đánh dấu xem ${ids.length} buổi.`);
      } catch (err) { toast(String(err?.message || err), 'error'); }
    };
  });
  el.querySelector('.is-sel')?.scrollIntoView({ block: 'nearest' });
}

export function unmountAside() {
  document.getElementById('deskInboxAside')?.remove();
  document.body.classList.remove('dk-inbox');
}

function drop(key) {
  if (!cache) return;
  cache.items = cache.items.filter((it) => it.key !== key);
  cache.badgeCount = cache.items.filter((it) => it.cat !== 'session' || !it.normal).length;
  mountAside();
}

function navigableItems() {
  if (!cache?.items.length) return [];
  const f = readInboxFilter();
  const vis = f === 'all' ? cache.items : cache.items.filter((it) => it.cat === f);
  return vis;
}

function go(dir) {
  const list = navigableItems();
  if (!list.length) return;
  const i = list.findIndex((it) => sameHref(it.href, current));
  const n = list[Math.max(0, Math.min(list.length - 1, i < 0 ? 0 : i + dir))];
  if (n) location.hash = n.href;
}

/** Sau khi bấm "Đã xem" ở màn Xem buổi: bỏ việc khỏi danh sách và mở việc kế */
function doneAndNext() {
  if (!cache) return;
  const list = navigableItems();
  const i = list.findIndex((it) => sameHref(it.href, current));
  const cur = list[i];
  if (!cur) return;
  const next = list[i + 1] || list[i - 1] || null;
  drop(cur.key);
  if (next) setTimeout(() => { location.hash = next.href; }, 350);
  else setTimeout(() => { location.hash = '#/coach/inbox'; }, 350);
}

/** Màn #/coach/inbox trên máy tính */
export async function deskInboxView({ profile, D }) {
  const items = inboxItems(D);
  const badgeCount = D.badgeCount ?? items.filter((it) => it.cat !== 'session' || !it.normal).length;
  cache = { items, badgeCount, at: Date.now(), profileId: profile.id, backupDue: D.backupDue };
  current = hashPath();
  mountAside();
  const first = navigableItems()[0] || items[0];
  if (first && INBOX_FAMILY.test(first.href.replace(/^#/, '').split('?')[0])) {
    location.replace(first.href);
    return;
  }
  if (items.length) {
    render(`<div class="dki-blank"><h1>Hộp việc</h1><div class="card"><p><strong>${items.length} việc đang chờ.</strong></p><p class="small muted">Chọn một việc ở cột bên trái, hoặc bấm J để mở việc đầu tiên.</p></div></div>`);
    return;
  }
  render(`<div class="dki-blank">
    <h1>Hộp việc</h1>
    <div class="card"><p><strong>Không có việc tồn.</strong></p><p class="small muted">Khi khách ghi buổi, nhắn tin hoặc có cảnh báo, việc sẽ hiện ở cột bên trái.</p></div>
    ${D.backupDue ? `<div class="card card--flag"><strong>Nhắc sao lưu dữ liệu Chủ nhật</strong><div class="small muted">Mở Tài khoản → Sao lưu dữ liệu.</div></div>` : ''}
  </div>`);
}

const INBOX_FAMILY = /^\/(coach\/(inbox|review\/|checkin\/)|phase\/)/;
let started = false;

/** Gắn 1 lần: giữ cột Hộp việc khi đi giữa các việc, gỡ khi rời khỏi nhóm màn này */
export function initDeskInbox() {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('dino:route-done', async (ev) => {
    const path = ev.detail?.path || '';
    const prof = ev.detail?.profile;
    const fromItem = !!cache && cache.items.some((it) => sameHref(it.href, hashPath()));
    if (!isDesktop() || !prof || prof.role !== 'coach' || !(INBOX_FAMILY.test(path) || fromItem)) { unmountAside(); return; }
    current = hashPath();
    if (!cache || cache.profileId !== prof.id || Date.now() - cache.at > 5 * 60 * 1000) {
      try {
        const { collectInbox } = await import('./inbox.js');
        const D = await collectInbox(prof);
        const items = inboxItems(D);
        cache = { items, badgeCount: D.badgeCount ?? 0, at: Date.now(), profileId: prof.id, backupDue: D.backupDue };
      } catch (e) { console.warn('deskInbox', e); return; }
    }
    const nowPath = (location.hash || '').replace(/^#/, '').split('?')[0];
    if (INBOX_FAMILY.test(nowPath) || cache.items.some((it) => sameHref(it.href, hashPath()))) mountAside();
  });
  document.addEventListener('click', (e) => {
    if (!document.body.classList.contains('dk-inbox')) return;
    if (e.target.closest?.('#seen')) setTimeout(doneAndNext, 600);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (!document.body.classList.contains('dk-inbox') || !isDesktop()) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    if (isTypingTarget(document.activeElement) || document.querySelector('dialog[open], .tools-overlay, [role="dialog"]:not([hidden])')) return;
    const k = e.key;
    if (k === 'j' || k === 'J') { e.preventDefault(); go(1); }
    else if (k === 'k' || k === 'K') { e.preventDefault(); go(-1); }
    else if (k === 'e' || k === 'E') {
      e.preventDefault();
      const seenBtn = document.getElementById('seen');
      if (seenBtn) seenBtn.click();
      else doneAndNext();
    }
  });
}
export const __test = { asideHtml, setCache: (c) => { cache = c; }, getCache: () => cache };
