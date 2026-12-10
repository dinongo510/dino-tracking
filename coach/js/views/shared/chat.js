// DINO-010 + DINO-028 — Chat (khách ↔ coach) + Nút "Mẫu" tin nhắn nhanh + Sheet quản lý mẫu
import { esc, toast, icon, confirmDelete } from '../../ui.js';
import { viError } from '../../supabaseClient.js';
import { listMessages, sendMessage, markRead, watchMessages } from '../../lib/logStore.js';
import { notifyEvent } from '../../lib/push.js';
import { getSkin } from '../../lib/skin.js';
import { playSfx } from '../../lib/sfx.js';
import {
  listTemplates, createTemplate, updateTemplate, deleteTemplate,
  fillTemplate, matchDefaultTemplateKey,
} from '../../lib/templates.js';

let stopWatch = null;
if (typeof addEventListener === 'function') {
  addEventListener('hashchange', () => { if (stopWatch) { stopWatch(); stopWatch = null; } });
}

const hhmm = (iso) => new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });

function openTemplateSheet({ coachId, templateVars = {}, onPick }) {
  document.getElementById('tplSheet')?.remove();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const overlay = document.createElement('div');
  overlay.id = 'tplSheet';
  overlay.className = 'tools-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Mẫu tin nhắn nhanh');

  overlay.innerHTML = `
    <div class="tools-overlay__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="margin-bottom:10px">
        <strong style="font-size:16px">Mẫu tin nhắn nhanh</strong>
        <div class="row" style="gap:6px">
          <button type="button" class="btn btn--ghost small" id="btnTplManage">Quản lý mẫu</button>
          <button type="button" class="btn btn--ghost small" id="btnTplClose" aria-label="Đóng">${icon('close', 18)}</button>
        </div>
      </div>
      <div class="tools-overlay__body" id="tplBody"><div class="skel skel--chart"></div></div>
    </div>
  `;
  document.body.appendChild(overlay);

  let closed = false;
  let managing = false;
  let editing = null;
  let templates = [];

  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOverflow;
    overlay.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  overlay.querySelector('#btnTplClose').onclick = close;
  overlay.onclick = (e) => { if (e.target === overlay) close(); };

  const bodyEl = overlay.querySelector('#tplBody');
  const btnManage = overlay.querySelector('#btnTplManage');

  const draw = () => {
    btnManage.textContent = managing ? '← Chọn mẫu' : 'Quản lý mẫu';
    if (editing) {
      const isNew = !editing.id;
      bodyEl.innerHTML = `
        <form id="tplForm" class="stack" style="gap:10px">
          <label class="field"><span>Tiêu đề *</span><input class="input" name="title" maxlength="60" value="${esc(editing.title || '')}" required></label>
          <label class="field"><span>Nội dung (dùng {ten}, {buoi}, {pr}, {conlai})</span>
            <textarea class="input" name="body" rows="4" maxlength="1000" required>${esc(editing.body || '')}</textarea></label>
          <div class="row" style="gap:8px">
            <button type="button" class="btn btn--ghost" id="btnTplEditCancel">Hủy</button>
            <button type="submit" class="btn btn--primary" style="flex:1">${isNew ? 'Thêm mẫu' : 'Lưu mẫu'}</button>
          </div>
        </form>
      `;
      bodyEl.querySelector('#btnTplEditCancel').onclick = () => { editing = null; draw(); };
      bodyEl.querySelector('#tplForm').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = String(fd.get('title') || '').trim();
        const body = String(fd.get('body') || '').trim();
        if (!title || !body) return;
        try {
          if (isNew) {
            const maxSort = templates.reduce((m, t) => Math.max(m, Number(t.sort) || 0), 0);
            const row = await createTemplate(coachId, { title, body, sort: maxSort + 1 });
            templates.push(row);
          } else {
            const row = await updateTemplate(editing.id, { title, body });
            templates = templates.map((t) => (t.id === row.id ? row : t));
          }
          editing = null;
          toast('Đã lưu mẫu.');
          draw();
        } catch (err) { toast(viError(err), 'error'); }
      };
      return;
    }

    if (managing) {
      bodyEl.innerHTML = `
        <div style="margin-bottom:10px">
          <button type="button" class="btn btn--primary btn--block small" id="btnTplAdd">+ Thêm mẫu mới</button>
        </div>
        <ul class="list" id="tplManageList">
          ${templates.map((t, idx) => `
            <li data-tpl-id="${esc(t.id)}" style="display:flex;flex-direction:column;gap:6px;align-items:stretch">
              <div class="row row--between" style="gap:8px">
                <strong>${esc(t.title)}</strong>
                <div class="row" style="gap:4px">
                  <button type="button" class="btn btn--ghost small" data-tpl-mv="${idx}:-1" ${idx === 0 ? 'disabled' : ''}>↑</button>
                  <button type="button" class="btn btn--ghost small" data-tpl-mv="${idx}:1" ${idx === templates.length - 1 ? 'disabled' : ''}>↓</button>
                  <button type="button" class="btn btn--ghost small" data-tpl-edit="${esc(t.id)}">Sửa</button>
                  <button type="button" class="btn btn--ghost small" data-tpl-del="${esc(t.id)}" style="color:var(--danger)">Xóa</button>
                </div>
              </div>
              <div class="small muted">${esc(t.body)}</div>
            </li>
          `).join('') || '<li class="small muted">Chưa có mẫu nào.</li>'}
        </ul>
      `;
      bodyEl.querySelector('#btnTplAdd').onclick = () => { editing = { title: '', body: '' }; draw(); };
      bodyEl.querySelectorAll('[data-tpl-edit]').forEach((b) => {
        b.onclick = () => { editing = templates.find((x) => x.id === b.dataset.tplEdit) || null; draw(); };
      });
      bodyEl.querySelectorAll('[data-tpl-del]').forEach((b) => {
        b.onclick = async () => {
          if (!(await confirmDelete('mẫu tin nhắn này'))) return;
          try {
            await deleteTemplate(b.dataset.tplDel);
            templates = templates.filter((x) => x.id !== b.dataset.tplDel);
            toast('Đã xóa mẫu.');
            draw();
          } catch (err) { toast(viError(err), 'error'); }
        };
      });
      bodyEl.querySelectorAll('[data-tpl-mv]').forEach((b) => {
        b.onclick = async () => {
          const [iStr, dStr] = b.dataset.tplMv.split(':');
          const i = Number(iStr), j = i + Number(dStr);
          if (j < 0 || j >= templates.length) return;
          [templates[i], templates[j]] = [templates[j], templates[i]];
          try {
            await Promise.all([
              updateTemplate(templates[i].id, { sort: i + 1 }),
              updateTemplate(templates[j].id, { sort: j + 1 }),
            ]);
          } catch { /* giữ thứ tự tạm thời */ }
          draw();
        };
      });
      return;
    }

    bodyEl.innerHTML = `
      <ul class="list" id="tplPickList">
        ${templates.map((t) => {
          const preview = fillTemplate(t.body, templateVars);
          return `
            <li>
              <button type="button" class="tpl-pick-btn" data-tpl-pick="${esc(t.id)}">
                <strong>${esc(t.title)}</strong>
                <span class="small muted">${esc(preview)}</span>
              </button>
            </li>
          `;
        }).join('') || '<li class="small muted">Chưa có mẫu.</li>'}
      </ul>
    `;
    bodyEl.querySelectorAll('[data-tpl-pick]').forEach((b) => {
      b.onclick = () => {
        const t = templates.find((x) => x.id === b.dataset.tplPick);
        if (!t) return;
        const filled = fillTemplate(t.body, templateVars);
        close();
        onPick?.(filled);
      };
    });
  };

  btnManage.onclick = () => { managing = !managing; editing = null; draw(); };
  listTemplates(coachId)
    .then((rows) => { if (!closed) { templates = rows; draw(); } })
    .catch((err) => { if (!closed) bodyEl.innerHTML = `<p class="small err">${esc(viError(err))}</p>`; });
}

/** Tự giãn chiều cao textarea theo nội dung (tối thiểu 3 dòng, tối đa 45% viewport). */
export function syncComposerHeight(ta) {
  if (!ta) return;
  ta.style.height = 'auto';
  const vh = (typeof window !== 'undefined' && (window.visualViewport?.height || window.innerHeight)) || 700;
  const maxH = Math.max(120, Math.round(vh * 0.45));
  const next = Math.min(Math.max(ta.scrollHeight, 84), maxH);
  ta.style.height = `${next}px`;
  ta.style.overflowY = ta.scrollHeight > maxH ? 'auto' : 'hidden';
}

/** el: phần tử chứa · names: { [id]: tên } */
export async function renderChat(
  el,
  {
    clientId,
    sessionId,
    contextId = sessionId,
    type = 'session',
    title = 'Trao đổi về buổi này',
    me,
    names,
    templateVars = null,
    prefillText = '',
    prefillTemplateKey = '',
    sheetMode = false,
  },
) {
  const showTemplates = me && clientId && me !== clientId;
  const effectiveVars = templateVars || {
    ten: String(names?.[clientId] || '').trim().split(/\s+/).filter(Boolean).pop() || '',
  };

  el.innerHTML = `${title ? `<h2>${esc(title)}</h2>` : ''}
    <div class="card chat-card${sheetMode ? ' chat-card--sheet' : ''}">
      <div id="msgs" class="stack chat-msgs"></div>
      <form id="mf" class="chat-composer">
        <textarea name="body" class="chat-composer__input" rows="3" placeholder="Nhắn cho ${me === clientId ? 'Coach' : 'khách'}…" required>${esc(prefillText || '')}</textarea>
        <div class="chat-composer__bar">
          ${showTemplates ? '<button type="button" class="btn btn--ghost small chat-composer__btn" id="btnChatTemplates">Mẫu</button>' : '<span></span>'}
          <button type="submit" class="btn btn--primary small chat-composer__btn">Gửi</button>
        </div>
      </form>
    </div>`;

  const ta = el.querySelector('#mf textarea[name="body"]');
  const applyText = (txt, { focus = false } = {}) => {
    if (!ta) return;
    ta.value = txt;
    syncComposerHeight(ta);
    if (focus) {
      ta.focus();
      try { ta.setSelectionRange(txt.length, txt.length); } catch { /* */ }
      try { ta.scrollIntoView({ block: 'nearest' }); } catch { /* */ }
    }
  };
  syncComposerHeight(ta);
  ta?.addEventListener('input', () => syncComposerHeight(ta));
  ta?.addEventListener('focus', () => {
    setTimeout(() => {
      syncComposerHeight(ta);
      try { el.querySelector('#mf')?.scrollIntoView({ block: 'nearest' }); } catch { /* */ }
    }, 60);
  });

  if (showTemplates && prefillTemplateKey && !prefillText) {
    listTemplates(me)
      .then((rows) => {
        const found = rows.find((t) => matchDefaultTemplateKey(t.title) === prefillTemplateKey) || rows[0];
        if (found && ta && !ta.value.trim()) applyText(fillTemplate(found.body, effectiveVars));
      })
      .catch(() => {});
  }

  if (showTemplates) {
    el.querySelector('#btnChatTemplates')?.addEventListener('click', () => {
      openTemplateSheet({
        coachId: me,
        templateVars: effectiveVars,
        onPick: (txt) => applyText(txt, { focus: true }),
      });
    });
  }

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
  } catch { /* */ }

  const box = el.querySelector('#msgs'), seen = new Set();
  const add = (m) => {
    if (seen.has(m.id)) return; seen.add(m.id);
    const mine = m.author_id === me;
    const authorName = names[m.author_id] || (mine ? 'Bạn' : '');
    const authorAvatarUrl = avatarUrls[m.author_id];
    const initials = authorName ? (authorName.trim().split(/\s+/).slice(-2).map((w) => w[0]?.toUpperCase()).join('')) : '';

    box.querySelector('.empty')?.remove();
    box.insertAdjacentHTML('beforeend', `<div data-msg="${esc(m.id)}" class="chat-msg ${mine ? 'chat-msg--mine' : 'chat-msg--theirs'}" style="align-self:${mine ? 'flex-end' : 'flex-start'};max-width:85%;padding:8px 12px;border-radius:${mine ? '16px 16px 4px 16px' : '16px 16px 16px 4px'};color:var(--text)">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px">
        <div class="avatar-btn" style="width:18px;height:18px;font-size:9px;padding:0;overflow:hidden;flex:none">
          ${authorAvatarUrl ? `<img src="${esc(authorAvatarUrl)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%">` : esc(initials)}
        </div>
        <div class="small" style="opacity:.8">${esc(authorName)} · <span style="white-space:nowrap">${hhmm(m.created_at)}</span></div>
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
  const sendBtn = f.querySelector('button[type="submit"], button:not([type])');
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); f.requestSubmit(sendBtn); } });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = ta.value.trim(); if (!body) return;
    const btn = e.submitter || sendBtn; btn.disabled = true;
    try {
      const sent = await sendMessage(clientId, contextId, body, type);
      add(sent);
      if (getSkin() === 'pixel') playSfx('ui-chat-send', { volume: 0.65 });
      ta.value = '';
      syncComposerHeight(ta);
      if (sent?.id) notifyEvent(me === clientId ? 'client_msg' : 'coach_msg', sent.id);
    }
    catch (err) { toast(viError(err), 'error'); }
    finally { btn.disabled = false; }
  });
}

/** Mở sheet nhắn nhanh cho 1 khách từ Cần chú ý / Tổng quan (không tự gửi). */
export async function openChatSheet({
  clientId,
  clientName = 'Khách',
  me,
  prefillText = '',
  prefillTemplateKey = '',
  templateVars = null,
}) {
  document.getElementById('coachChatSheet')?.remove();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  const overlay = document.createElement('div');
  overlay.id = 'coachChatSheet';
  overlay.className = 'tools-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', `Nhắn cho ${clientName}`);

  overlay.innerHTML = `
    <div class="tools-overlay__panel chat-sheet__panel">
      <div class="sheet-handle"></div>
      <div class="row row--between" style="flex:none;margin-bottom:8px">
        <strong style="font-size:16px">Nhắn tin · ${esc(clientName)}</strong>
        <button type="button" class="btn btn--ghost small" id="btnChatSheetClose" aria-label="Đóng">${icon('close', 18)}</button>
      </div>
      <div class="chat-sheet__slot" id="chatSheetSlot"></div>
    </div>
  `;
  document.body.appendChild(overlay);

  const panel = overlay.querySelector('.chat-sheet__panel');
  const syncViewport = () => {
    const vv = window.visualViewport;
    if (!vv || !panel) return;
    const kbBottom = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    panel.style.bottom = `${kbBottom}px`;
    panel.style.height = `${Math.max(300, Math.round(vv.height * (kbBottom > 40 ? 0.94 : 0.88)))}px`;
    panel.style.maxHeight = `${Math.round(vv.height - 12)}px`;
    syncComposerHeight(overlay.querySelector('#mf textarea[name="body"]'));
  };
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncViewport);
    window.visualViewport.addEventListener('scroll', syncViewport);
    syncViewport();
  }

  const close = () => {
    document.removeEventListener('keydown', onKey);
    if (window.visualViewport) {
      window.visualViewport.removeEventListener('resize', syncViewport);
      window.visualViewport.removeEventListener('scroll', syncViewport);
    }
    document.body.style.overflow = prevOverflow;
    overlay.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape' && !document.getElementById('tplSheet')) close(); };
  document.addEventListener('keydown', onKey);
  overlay.querySelector('#btnChatSheetClose').onclick = close;
  overlay.onclick = (e) => { if (e.target === overlay) close(); };

  await renderChat(overlay.querySelector('#chatSheetSlot'), {
    clientId,
    contextId: clientId,
    type: 'general',
    title: '',
    me,
    names: { [me]: 'Bạn', [clientId]: clientName },
    prefillText,
    prefillTemplateKey,
    templateVars,
    sheetMode: true,
  });
}
