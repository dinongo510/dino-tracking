// DINO-010 — Chat theo buổi tập (khách ↔ coach), tin mới hiện ngay qua Supabase Realtime
import { esc, toast } from '../../ui.js';
import { viError } from '../../supabaseClient.js';
import { listMessages, sendMessage, markRead, watchMessages } from '../../lib/logStore.js';
import { notifyEvent } from '../../lib/push.js';

let stopWatch = null;
addEventListener('hashchange', () => { if (stopWatch) { stopWatch(); stopWatch = null; } });

const hhmm = (iso) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

/** el: phần tử chứa · names: { [id]: tên } */
export async function renderChat(el, { clientId, sessionId, contextId = sessionId, type = 'session', title = 'Trao đổi về buổi này', me, names }) {
  el.innerHTML = `<h2>${esc(title)}</h2>
    <div class="card"><div id="msgs" class="stack" style="max-height:360px;overflow:auto"></div>
      <form id="mf" class="row" style="gap:6px;margin-top:8px">
        <textarea name="body" rows="1" placeholder="Nhắn cho ${me === clientId ? 'Coach' : 'khách'}…" style="flex:1;resize:vertical" required></textarea>
        <button class="btn btn--primary">Gửi</button></form></div>`;
  const userIds = Object.keys(names || {}).filter(Boolean);
  const avatarUrls = {};
  try {
    const { sb } = await import('../../supabaseClient.js');
    const { resolveAvatarUrls } = await import('../../lib/avatar.js');
    const db = await sb();
    const { data: profs } = await db.from('profiles').select('id, avatar_path').in('id', userIds);
    if (profs && profs.length) {
      const paths = profs.map((p) => p.avatar_path).filter(Boolean);
      const urlMap = await resolveAvatarUrls(paths);
      profs.forEach((p) => { if (p.avatar_path && urlMap[p.avatar_path]) avatarUrls[p.id] = urlMap[p.avatar_path]; });
    }
  } catch {}

  const box = el.querySelector('#msgs'), seen = new Set();
  const add = (m) => {
    if (seen.has(m.id)) return; seen.add(m.id);
    const mine = m.author_id === me;
    const authorName = names[m.author_id] || (mine ? 'Bạn' : '');
    const authorAvatarUrl = avatarUrls[m.author_id];
    const initials = authorName ? (authorName.trim().split(/\s+/).slice(-2).map((w) => w[0]?.toUpperCase()).join('')) : '';

    box.querySelector('.empty')?.remove();
    box.insertAdjacentHTML('beforeend', `<div data-msg="${esc(m.id)}" style="align-self:${mine ? 'flex-end' : 'flex-start'};max-width:85%;padding:8px 12px;border-radius:${mine ? '16px 16px 4px 16px' : '16px 16px 16px 4px'};${mine ? 'border:1.5px solid transparent;background:linear-gradient(135deg,hsl(var(--h) 92% 62% / .22),hsl(calc(var(--h) + 38) 92% 62% / .07)) padding-box,linear-gradient(var(--solid),var(--solid)) padding-box,var(--grad) border-box;color:var(--text)' : 'background:rgba(255,255,255,.07);color:var(--text)'}">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px">
        <div class="avatar-btn" style="width:18px;height:18px;font-size:9px;padding:0;overflow:hidden;flex:none">
          ${authorAvatarUrl ? `<img src="${esc(authorAvatarUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : esc(initials)}
        </div>
        <div class="small" style="opacity:.8">${esc(authorName)} · ${hhmm(m.created_at)}</div>
      </div>
      <div>${esc(m.body).replace(/\n/g, '<br>')}</div>
    </div>`);
    box.scrollTop = box.scrollHeight;
  };
  const list = await listMessages(contextId, type);
  if (!list.length) box.innerHTML = '<div class="empty center" style="padding:16px 8px;text-align:center"><div class="art-frame center" style="margin:0 auto 6px;width:56px;height:56px"><img src="/coach/img/art/state/chua-co-tin-nhan.webp" width="56" height="56" alt="" loading="lazy" style="width:100%;height:100%;object-fit:contain"></div><p class="small muted" style="margin:0">Chưa có tin nào.</p></div>';
  list.forEach(add);
  markRead(contextId, me).catch(() => {});
  if (stopWatch) stopWatch();
  stopWatch = await watchMessages(contextId, (m) => { add(m); if (m.author_id !== me) markRead(contextId, me).catch(() => {}); });

  const f = el.querySelector('#mf');
  const sendBtn = f.querySelector('button'), ta = f.querySelector('textarea');
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); f.requestSubmit(sendBtn); } });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = ta.value.trim(); if (!body) return;
    const btn = e.submitter || sendBtn; btn.disabled = true;
    try {
      const sent = await sendMessage(clientId, contextId, body, type);
      add(sent);
      ta.value = '';
      if (sent?.id) notifyEvent(me === clientId ? 'client_msg' : 'coach_msg', sent.id);
    }
    catch (err) { toast(viError(err), 'error'); }
    finally { btn.disabled = false; }
  });
}
