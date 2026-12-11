// DINO-055 — Hộp việc chia đôi trên máy tính: danh sách việc cố định bên trái, nội dung mở bên phải.
// Phím J/K chuyển việc, E = "Đã xem" rồi tự sang việc kế, / tìm. Chỉ chạy khi isDesktop().
import { render, esc, toast } from '../../ui.js';
import { prePainAreas } from '../../lib/painSafety.js';
import { isDesktop, isTypingTarget } from '../../lib/desktop.js';

const KIND_VI = { pain: 'Đau', high_rpe: 'RPE cao', missed: 'Bỏ buổi', run_load: 'Km tăng nhanh' };
const dm = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');

/** Gom mọi việc trong Hộp việc thành 1 danh sách phẳng, theo thứ tự ưu tiên của trang điện thoại */
export function inboxItems(D) {
  const items = [];
  const push = (o) => items.push({ ...o, key: o.key || o.href });
  for (const m of D.aiFlagged || []) push({ group: 'Cảnh báo AI', key: `ai:${m.id}`, href: `#/coach/client/${m.client_id}?tab=profile`, client: D.name(m.client_id), title: m.flag === 'jailbreak' ? 'Thử bẻ khóa AI' : 'Nội dung AI không an toàn', sub: String(m.content || '').slice(0, 80), level: 'high' });
  for (const a of D.alerts || []) push({ group: 'Cảnh báo', key: `al:${a.id}`, alertId: a.id, href: a.ref_id ? `#/coach/review/${a.ref_id}` : `#/coach/client/${a.client_id}/plan`, client: D.name(a.client_id), title: KIND_VI[a.kind] || a.kind, sub: a.message, level: 'high' });
  for (const s of D.unreviewedAdhoc || []) {
    const afb = D.adhocFbMap?.get(s.id);
    push({ group: 'Buổi tự tập ngoài lịch', href: `#/coach/review/${s.id}`, client: D.name(s.client_id), title: D.S.get(s.id)?.title || 'Buổi tập', sub: `${dm(s.scheduled_on)} · ${afb?.completed ? `Đã hoàn thành · RPE ${afb.session_rpe ?? '—'}` : 'Chưa bấm hoàn thành'}`, level: D.painSwapSessions?.has(s.id) ? 'medium' : 'low', reviewable: true });
  }
  for (const [sid, ms] of Object.entries(D.unread || {})) push({ group: 'Tin chưa đọc', key: `msg:${sid}`, href: `#/coach/review/${sid}`, client: D.name(ms[0].client_id), title: D.S.get(sid)?.title || 'Buổi tập', sub: String(ms[ms.length - 1].body || '').slice(0, 80), count: ms.length, level: 'medium' });
  for (const o of D.other || []) push({ group: 'Tin chưa đọc', href: o.href, client: D.name(o.ms[0].client_id), title: o.label, sub: String(o.ms[o.ms.length - 1].body || '').slice(0, 80), count: o.ms.length, level: 'medium' });
  for (const c of D.cks || []) push({ group: 'Check-in chờ trả lời', href: `#/coach/checkin/${c.id}`, client: D.name(c.client_id), title: `Check-in tuần ${dm(c.week_start)}`, sub: `${c.avg_weight_kg != null ? String(Number(c.avg_weight_kg)).replace('.', ',') + ' kg · ' : ''}buổi ${c.sessions_pct ?? '—'}% · ăn ${c.eat_pct ?? '—'}%`, level: 'medium' });
  for (const f of D.fbs || []) {
    const flags = [];
    if (f.readiness?.level === 'red') flags.push('Readiness thấp');
    if (prePainAreas(f).length && f.completed) flags.push('Tập khi đang đau');
    else if (f.pain?.length) flags.push('Có đau');
    if (D.painSwapSessions?.has(f.session_id)) flags.push('Đổi bài vì đau');
    push({ group: 'Buổi vừa xong chưa xem', href: `#/coach/review/${f.session_id}`, client: D.name(f.client_id), title: D.S.get(f.session_id)?.title || 'Buổi tập', sub: `${dm(D.S.get(f.session_id)?.scheduled_on)} · ${f.completed ? `RPE ${f.session_rpe ?? '—'}` : 'Chưa hoàn thành'}`, flags, level: flags.length ? 'high' : 'low', reviewable: true });
  }
  // bỏ trùng theo href (1 buổi có thể vừa có tin chưa đọc vừa chưa xem): giữ mục đầu tiên
  const seen = new Set();
  return items.filter((it) => (seen.has(it.href) ? false : (seen.add(it.href), true)));
}

let cache = null; // { items, at, profileId, backupDue }
let current = '';

const hashPath = () => (location.hash || '').split('?')[0];
const sameHref = (a, b) => a.split('?')[0] === b.split('?')[0];

function asideHtml(items) {
  if (!items.length) return `<div class="dki-head"><strong>Hộp việc</strong></div><div class="dki-empty">Không còn việc tồn.</div>`;
  let lastGroup = '';
  return `<div class="dki-head"><strong>Hộp việc</strong><span class="dki-total">${items.length}</span></div>
  <div class="dki-list" role="listbox">${items.map((it) => {
    const head = it.group !== lastGroup ? `<div class="dki-group">${esc(it.group)}</div>` : '';
    lastGroup = it.group;
    return `${head}<a class="dki-item dki-item--${esc(it.level)}${sameHref(it.href, current) ? ' is-sel' : ''}" href="${esc(it.href)}" data-dki="${esc(it.key)}" role="option">
      <span class="dki-row"><strong class="dki-client">${esc(it.client)}</strong>${it.count ? `<span class="dki-badge">${it.count}</span>` : ''}</span>
      <span class="dki-title">${esc(it.title)}</span>
      ${it.sub ? `<span class="dki-sub">${esc(it.sub)}</span>` : ''}
      ${it.flags?.length ? `<span class="dki-flags">${it.flags.map((f) => `<span class="badge badge--hot">${esc(f)}</span>`).join('')}</span>` : ''}
      ${it.alertId ? `<button type="button" class="dki-resolve" data-dki-resolve="${esc(it.alertId)}">Đã xử lý</button>` : ''}
    </a>`;
  }).join('')}</div>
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
  el.innerHTML = asideHtml(cache.items);
  document.body.classList.add('dk-inbox');
  // giữ tab "Hộp việc" sáng khi đang xử lý việc (kể cả việc mở trang Giáo án / Hồ sơ khách)
  document.querySelectorAll('#tabbar a').forEach((a) => {
    if (a.getAttribute('href') === '#/coach/inbox') a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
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
  el.querySelector('.is-sel')?.scrollIntoView({ block: 'nearest' });
}

export function unmountAside() {
  document.getElementById('deskInboxAside')?.remove();
  document.body.classList.remove('dk-inbox');
}

function drop(key) {
  if (!cache) return;
  cache.items = cache.items.filter((it) => it.key !== key);
  mountAside();
}

function go(dir) {
  if (!cache?.items.length) return;
  const i = cache.items.findIndex((it) => sameHref(it.href, current));
  const n = cache.items[Math.max(0, Math.min(cache.items.length - 1, i < 0 ? 0 : i + dir))];
  if (n) location.hash = n.href;
}

/** Sau khi bấm "Đã xem" ở màn Xem buổi: bỏ việc khỏi danh sách và mở việc kế */
function doneAndNext() {
  if (!cache) return;
  const i = cache.items.findIndex((it) => sameHref(it.href, current));
  const cur = cache.items[i];
  if (!cur) return;
  const next = cache.items[i + 1] || cache.items[i - 1] || null;
  drop(cur.key);
  if (next) setTimeout(() => { location.hash = next.href; }, 350);
  else setTimeout(() => { location.hash = '#/coach/inbox'; }, 350);
}

/** Màn #/coach/inbox trên máy tính */
export async function deskInboxView({ profile, D }) {
  cache = { items: inboxItems(D), at: Date.now(), profileId: profile.id, backupDue: D.backupDue };
  current = hashPath();
  mountAside();
  // chỉ tự mở việc đầu tiên khi đó là màn xem buổi / check-in / báo cáo (không tự nhảy sang Giáo án, Hồ sơ)
  const first = cache.items[0];
  if (first && INBOX_FAMILY.test(first.href.replace(/^#/, '').split('?')[0])) {
    location.replace(first.href);
    return;
  }
  if (cache.items.length) {
    render(`<div class="dki-blank"><h1>Hộp việc</h1><div class="card"><p><strong>${cache.items.length} việc đang chờ.</strong></p><p class="small muted">Chọn một việc ở cột bên trái, hoặc bấm J để mở việc đầu tiên.</p></div></div>`);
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
        cache = { items: inboxItems(D), at: Date.now(), profileId: prof.id, backupDue: D.backupDue };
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
