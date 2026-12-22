// DINO-073 — "Bản tin sáng" cho coach: gom dữ liệu đã tải ở Coach Home thành 1 câu tiêu đề + tối đa 4 dòng việc,
// mỗi dòng có nút mở đúng chỗ. Hàm thuần (test được bằng Node), không gọi mạng.
import { vnDateISO } from './weekly.js';

const LEVEL_RANK = { high: 3, medium: 2, low: 1 };
const HIDE_KEY = 'dcoach_brief_hidden';

/** Lời chào theo giờ Việt Nam (UTC+7). */
export function greetingVi(now = new Date()) {
  const h = (now.getUTCHours() + 7) % 24;
  if (h < 11) return 'Chào buổi sáng';
  if (h < 14) return 'Chào buổi trưa';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

const shortName = (full) => {
  const p = String(full || '').trim().split(/\s+/).filter(Boolean);
  return p.length ? p[p.length - 1] : 'Khách';
};
const joinNames = (names, max = 2) => {
  const uniq = [...new Set(names)];
  if (uniq.length <= max) return uniq.join(', ');
  return `${uniq.slice(0, max).join(', ')} +${uniq.length - max}`;
};

/**
 * @param {object} o
 * @param {Array} o.groups      groupAttentionByClient(...) — [{clientId, clientName, level, topItem:{label, rule}}]
 * @param {Array} o.sessions    buổi theo lịch [{client_id, scheduled_on, adhoc}]
 * @param {Array} o.feedback    [{session_id, completed}]
 * @param {Array} o.clients     [{id, full_name, status}]
 * @param {number} o.unreadMsgs số cuộc trò chuyện có tin khách chưa đọc
 * @param {number} o.unrepliedCheckins
 * @param {number} o.abnormalSessions buổi bất thường chưa xem
 * @param {object} o.liftByClient {clientId: {name, delta, arrow, latestE1rm}}
 * @param {boolean} o.attentionBelow  true = ngay dưới đã có thẻ Cần chú ý → không nhắc lại từng khách trong bản tin
 * @returns {{greeting, headline, lines:[{tone, text, href, cta}], allClear:boolean}}
 */
export function buildMorningBrief({
  now = new Date(), coachName = '', groups = [], sessions = [], feedback = [], clients = [],
  unreadMsgs = 0, unrepliedCheckins = 0, abnormalSessions = 0, liftByClient = {},
  attentionBelow = false,
} = {}) {
  const today = vnDateISO(now);
  const nameById = new Map((clients || []).map((c) => [c.id, c.full_name]));
  const activeIds = new Set((clients || []).filter((c) => c.status === 'active').map((c) => c.id));
  const doneIds = new Set((feedback || []).filter((f) => f.completed).map((f) => f.session_id));

  const todaySess = (sessions || []).filter((s) => s.scheduled_on === today && !s.adhoc && activeIds.has(s.client_id));
  const todayDone = todaySess.filter((s) => doneIds.has(s.id)).length;
  const todayClients = [...new Set(todaySess.map((s) => s.client_id))];

  const sortedGroups = [...(groups || [])].sort((a, b) => (LEVEL_RANK[b.level] || 0) - (LEVEL_RANK[a.level] || 0) || (b.maxScore || 0) - (a.maxScore || 0));
  const urgent = sortedGroups.filter((g) => g.level === 'high');
  const watch = sortedGroups.filter((g) => g.level !== 'high');

  const wins = Object.entries(liftByClient || {})
    .filter(([cid, t]) => activeIds.has(cid) && t && t.delta != null && t.delta >= 1)
    .sort((a, b) => b[1].delta - a[1].delta);

  const lines = [];
  if (urgent.length && !attentionBelow) {
    const top = urgent[0];
    lines.push({
      tone: 'bad',
      text: `${urgent.length} khách cần xử lý ngay: ${joinNames(urgent.map((g) => `${shortName(g.clientName)} (${(g.topItem?.label || '').toLowerCase()})`))}`,
      href: urgent.length === 1 ? `#/coach/client/${top.clientId}` : '#/coach/inbox',
      cta: urgent.length === 1 ? 'Mở khách' : 'Mở Hộp việc',
    });
  }
  const talk = [];
  if (unreadMsgs) talk.push(`${unreadMsgs} tin chưa đọc`);
  if (unrepliedCheckins) talk.push(`${unrepliedCheckins} check-in chờ trả lời`);
  if (abnormalSessions) talk.push(`${abnormalSessions} buổi có vấn đề`);
  if (talk.length) lines.push({ tone: 'warn', text: talk.join(' · '), href: '#/coach/inbox', cta: 'Xử lý' });
  if (todaySess.length) {
    lines.push({
      tone: 'info',
      text: todayDone >= todaySess.length
        ? `Cả ${todaySess.length} buổi hôm nay đã xong`
        : `Hôm nay ${todaySess.length} buổi theo lịch (${joinNames(todayClients.map((id) => shortName(nameById.get(id))), 3)})${todayDone ? ` · đã xong ${todayDone}` : ''}`,
      href: todayClients.length === 1 ? `#/coach/client/${todayClients[0]}` : '#/coach',
      cta: todayClients.length === 1 ? 'Mở khách' : null,
    });
  }
  if (watch.length && !attentionBelow) {
    lines.push({
      tone: 'warn',
      text: `Theo dõi: ${joinNames(watch.map((g) => `${shortName(g.clientName)} (${(g.topItem?.label || '').toLowerCase()})`))}`,
      href: watch.length === 1 ? `#/coach/client/${watch[0].clientId}` : '#/coach/inbox',
      cta: 'Xem',
    });
  }
  if (wins.length) {
    const [cid, t] = wins[0];
    lines.push({
      tone: 'ok',
      text: `${shortName(nameById.get(cid))} tăng sức mạnh ${t.name || 'bài chính'} +${String(Math.round(t.delta * 10) / 10).replace('.', ',')} kg (1RM ước tính, 2 tuần)`,
      href: `#/dash/${cid}`,
      cta: 'Tiến độ',
    });
  }

  const parts = [];
  if (urgent.length) parts.push(`${urgent.length} việc gấp`);
  if (todaySess.length) parts.push(`${todaySess.length} buổi tập`);
  if (talk.length) parts.push(`${unreadMsgs + unrepliedCheckins + abnormalSessions} việc chờ`);
  if (wins.length) parts.push(`${wins.length} khách tiến bộ`);
  const allClear = !urgent.length && !talk.length && !watch.length;
  const headline = parts.length
    ? `Hôm nay: ${parts.join(' · ')}.`
    : 'Hôm nay yên ổn — không có việc gấp.';

  return {
    greeting: `${greetingVi(now)}${coachName ? `, ${shortName(coachName)}` : ''}`,
    headline,
    lines: lines.slice(0, 4),
    allClear,
    today,
  };
}

export function isBriefHidden(today, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { return store?.getItem(HIDE_KEY) === today; } catch { return false; }
}
export function setBriefHidden(today, hidden, store = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  try { if (hidden) store?.setItem(HIDE_KEY, today); else store?.removeItem(HIDE_KEY); } catch { /* bỏ qua */ }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** HTML thẻ bản tin. `collapsed` = đã ẩn hôm nay → chỉ hiện 1 dòng tiêu đề. */
export function morningBriefHtml(brief, { collapsed = false } = {}) {
  if (!brief) return '';
  const body = brief.lines.length
    ? `<ul class="brief-lines">${brief.lines.map((l) => `<li class="brief-line brief-line--${l.tone}">
        <span class="brief-dot" aria-hidden="true"></span>
        <span class="brief-text">${esc(l.text)}</span>
        ${l.href && l.cta ? `<a class="brief-cta" href="${esc(l.href)}">${esc(l.cta)}</a>` : ''}
      </li>`).join('')}</ul>`
    : !brief.allClear ? '' : '<p class="small muted" style="margin:6px 0 0">Khách đều đang đúng nhịp. Có thể dành thời gian soạn giáo án hoặc báo cáo tháng.</p>';
  return `<section class="card brief${brief.allClear ? ' brief--clear' : ''}${collapsed ? ' is-collapsed' : ''}" id="morningBrief" aria-label="Bản tin hôm nay">
    <div class="brief-head">
      <div style="min-width:0">
        <div class="brief-greet small muted">${esc(brief.greeting)}</div>
        <div class="brief-headline">${esc(brief.headline)}</div>
      </div>
      ${body ? `<button type="button" class="btn btn--ghost small brief-toggle" id="briefToggle" aria-expanded="${!collapsed}">${collapsed ? 'Mở' : 'Thu gọn'}</button>` : ''}
    </div>
    <div class="brief-body"${collapsed ? ' hidden' : ''}>${body}</div>
  </section>`;
}

/** Gắn nút Thu gọn/Mở (nhớ theo ngày). */
export function bindMorningBrief(root = document, today = vnDateISO(new Date())) {
  const card = root.querySelector('#morningBrief');
  const btn = root.querySelector('#briefToggle');
  if (!card || !btn) return;
  btn.addEventListener('click', () => {
    const collapsed = !card.classList.contains('is-collapsed');
    card.classList.toggle('is-collapsed', collapsed);
    card.querySelector('.brief-body').hidden = collapsed;
    btn.textContent = collapsed ? 'Mở' : 'Thu gọn';
    btn.setAttribute('aria-expanded', String(!collapsed));
    setBriefHidden(today, collapsed);
  });
}
