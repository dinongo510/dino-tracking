// DINO-057 — Bảng lệnh (Ctrl+K / Cmd+K), bảng phím tắt (?) và chuỗi phím đi nhanh (G + chữ) trên máy tính.
import { isDesktop, isTypingTarget } from './desktop.js';
import { getThemeMode, resolveTheme, setThemeMode } from './theme.js';
import { getSkin, setSkin } from './skin.js';
import { getProfile } from '../auth.js';
import { selfMode, setSelfMode } from './packages.js';
import { icon, toast } from '../ui.js';

export const RECENT_KEY = 'dcoach_cmdk_recent';
export const CLIENT_CACHE_MS = 5 * 60 * 1000;
export const G_SEQ_MS = 1000;
const RECENT_MAX = 5;

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Gấp chữ tiếng Việt về không dấu chữ thường để tìm kiếm và xếp hạng. */
export function foldVi(str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Đọc danh sách "Gần đây" (tối đa 5 mục, chỉ gồm id + kind). */
export function readRecent(store = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!store) return [];
  try {
    const arr = JSON.parse(store.getItem(RECENT_KEY) || '[]');
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((x) => x && typeof x.id === 'string' && x.id && (x.kind === 'client' || x.kind === 'cmd'))
      .map((x) => ({ id: x.id, kind: x.kind }))
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

/** Lưu 1 mục vừa mở vào "Gần đây" (chỉ lưu id + kind, tối đa 5, không trùng). */
export function pushRecent({ id, kind }, store = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!id) return readRecent(store);
  const item = { id: String(id), kind: kind === 'client' ? 'client' : 'cmd' };
  const prev = readRecent(store).filter((x) => !(x.id === item.id && x.kind === item.kind));
  const next = [item, ...prev].slice(0, RECENT_MAX);
  try { store?.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* */ }
  return next;
}

const STATUS_VI = { active: 'Đang tập', paused: 'Tạm dừng', archived: 'Lưu trữ' };

/** Danh sách lệnh theo vai trò ('coach' hoặc 'client'). */
export function buildCommandsForRole(role = 'client', { clients = [], isSelf = false } = {}) {
  const eff = (role === 'coach' && !isSelf) ? 'coach' : 'client';
  const out = [];

  if (eff === 'coach') {
    for (const c of clients) {
      if (!c?.id) continue;
      const name = String(c.full_name || 'Khách').trim() || 'Khách';
      const st = STATUS_VI[c.status] || 'Khách';
      out.push(
        { id: `cl:${c.id}:profile`, recentId: c.id, recentKind: 'client', group: 'Khách', icon: 'user', title: `Mở hồ sơ ${name}`, subtitle: st, clientName: name, keywords: `ho so khach ${name}`, href: `#/coach/client/${c.id}`, priorityBoost: 20, isClientMain: true },
        { id: `cl:${c.id}:plan`, recentId: `cl:${c.id}:plan`, recentKind: 'cmd', group: 'Khách', icon: 'plan', title: `Giáo án ${name}`, subtitle: 'Xem / soạn lịch tập', clientName: name, keywords: `giao an lich ${name}`, href: `#/coach/client/${c.id}/plan`, priorityBoost: 8 },
        { id: `cl:${c.id}:nutrition`, recentId: `cl:${c.id}:nutrition`, recentKind: 'cmd', group: 'Khách', icon: 'eat', title: `Dinh dưỡng ${name}`, subtitle: 'Thực đơn & macro', clientName: name, keywords: `dinh duong thuc don ${name}`, href: `#/coach/client/${c.id}/nutrition`, priorityBoost: 6 },
        { id: `cl:${c.id}:dash`, recentId: `cl:${c.id}:dash`, recentKind: 'cmd', group: 'Khách', icon: 'target', title: `Tiến độ ${name}`, subtitle: 'Biểu đồ & chỉ số', clientName: name, keywords: `tien do can nang ${name}`, href: `#/dash/${c.id}`, priorityBoost: 4 },
        { id: `cl:${c.id}:chat`, recentId: `cl:${c.id}:chat`, recentKind: 'cmd', group: 'Khách', icon: 'inbox', title: `Nhắn tin ${name}`, subtitle: 'Mở khung trò chuyện', clientName: name, keywords: `nhan tin chat ${name}`, action: 'chat', clientId: c.id, clientNameRaw: name, priorityBoost: 2 },
      );
    }
    out.push(
      { id: 'nav:coach', group: 'Đi tới', icon: 'users', title: 'Khách', subtitle: 'Bảng theo dõi khách hàng', shortcut: '1 · G K', href: '#/coach', keywords: 'trang chu khach coach' },
      { id: 'nav:inbox', group: 'Đi tới', icon: 'inbox', title: 'Hộp việc', subtitle: 'Buổi mới, check-in và cảnh báo', shortcut: '3 · G I', href: '#/coach/inbox', keywords: 'hop viec can duyet' },
      { id: 'nav:coach-lib', group: 'Đi tới', icon: 'book', title: 'Thư viện bài', subtitle: 'Danh mục bài tập', shortcut: '2 · G L', href: '#/coach/library', keywords: 'thu vien bai tap' },
      { id: 'nav:foods', group: 'Đi tới', icon: 'eat', title: 'Thư viện món', subtitle: 'Món ăn và thực phẩm', href: '#/coach/foods', keywords: 'thu vien mon an thuc pham' },
      { id: 'nav:tools', group: 'Đi tới', icon: 'tool', title: 'Công cụ', subtitle: 'Tính 1RM, pace, WOD, dinh dưỡng', href: '#/tools', keywords: 'cong cu tinh ta' },
      { id: 'act:self', group: 'Đi tới', icon: 'dumbbell', title: 'Dino Training', subtitle: 'Vào Dino Training — lịch tập cá nhân', action: 'selfMode', keywords: 'dino training tap cua toi ca nhan' },
      { id: 'act:invite', group: 'Thao tác', icon: 'user', title: 'Mời khách mới', subtitle: 'Tạo liên kết mời học viên', action: 'invite', keywords: 'moi khach link' },
      { id: 'act:broadcast', group: 'Thao tác', icon: 'bell', title: 'Gửi thông báo cho khách', subtitle: 'Nhắn thông báo chung tới khách', action: 'broadcast', keywords: 'thong bao broadcast' },
      { id: 'act:batch-ai', group: 'Thao tác', icon: 'lightning', title: 'Tóm tắt AI cả tuần', subtitle: 'Mở trang Khách và bấm tóm tắt', action: 'batchAi', keywords: 'tom tat ai ca tuan' },
    );
  } else {
    out.push(
      { id: 'nav:client-home', group: 'Đi tới', icon: 'home', title: 'Hôm nay', subtitle: 'Trang chủ khách hàng', shortcut: '1 · G H', href: '#/client', keywords: 'hom nay trang chu' },
      { id: 'nav:today-session', group: 'Đi tới', icon: 'dumbbell', title: 'Buổi hôm nay', subtitle: 'Mở phiếu buổi tập hôm nay', shortcut: 'G T', href: '#/client/session/today', keywords: 'buoi hom nay bat dau tap' },
      { id: 'nav:client-plan', group: 'Đi tới', icon: 'plan', title: 'Lịch tập', subtitle: 'Kế hoạch theo tuần', shortcut: '2', href: '#/client/plan', keywords: 'lich tap giao an' },
      { id: 'nav:client-eat', group: 'Đi tới', icon: 'eat', title: 'Ăn', subtitle: 'Thực đơn và check bữa', shortcut: '3 · G A', href: '#/client/eat', keywords: 'an uong dinh duong thuc don' },
      { id: 'nav:client-dash', group: 'Đi tới', icon: 'target', title: 'Tiến độ', subtitle: 'Biểu đồ tạ, cân và cơ bắp', shortcut: '4', href: '#/client/dash', keywords: 'tien do bieu do' },
      { id: 'nav:client-checkin', group: 'Đi tới', icon: 'check', title: 'Check-in tuần', subtitle: 'Tổng kết và gửi check-in', href: '#/client/checkin', keywords: 'check in tuan' },
      { id: 'nav:client-ai', group: 'Đi tới', icon: 'lightning', title: 'AI Coach', subtitle: 'Hỏi đáp nhanh cùng AI Coach', href: '#/client/ai', keywords: 'ai coach tro ly' },
      { id: 'nav:client-profile', group: 'Đi tới', icon: 'user', title: 'Hồ sơ', subtitle: 'Cơ thể, cân nặng, gói tập và cài đặt', shortcut: '5', href: '#/client/profile', keywords: 'ho so tai khoan' },
      { id: 'nav:client-lib', group: 'Đi tới', icon: 'book', title: 'Thư viện', subtitle: 'Bài tập và ghi chú riêng', href: '#/client/library', keywords: 'thu vien bai tap' },
      { id: 'nav:recipes', group: 'Đi tới', icon: 'star', title: 'Công thức', subtitle: 'Gợi ý công thức món ăn', href: '#/recipes', keywords: 'cong thuc mon an' },
      { id: 'nav:tools', group: 'Đi tới', icon: 'tool', title: 'Công cụ', subtitle: 'Tính 1RM, pace, WOD, dinh dưỡng', href: '#/tools', keywords: 'cong cu tinh ta' },
      { id: 'nav:client-ach', group: 'Đi tới', icon: 'trophy', title: 'Thành tích', subtitle: 'Huy hiệu và cấp bậc', href: '#/client/achievements', keywords: 'thanh tich huy hieu' },
      { id: 'act:adhoc', group: 'Thao tác', icon: 'calendar', title: 'Thêm buổi tự do', subtitle: 'Ghi thêm buổi ngoài lịch', href: '#/client/adhoc/new', keywords: 'them buoi tu do adhoc' },
      { id: 'act:weigh', group: 'Thao tác', icon: 'scale', title: 'Ghi cân nặng', subtitle: 'Mở trang Cơ thể để nhập cân', href: '#/client/body', keywords: 'ghi can nang co the' },
    );
  }

  out.push(
    { id: 'ui:theme', group: 'Giao diện', icon: 'star', title: 'Chuyển sáng / tối', subtitle: 'Đổi chế độ nền hiện tại', action: 'toggleTheme', keywords: 'chuyen sang toi theme giao dien' },
    { id: 'ui:skin', group: 'Giao diện', icon: 'starFill', title: 'Đổi Neon / Pixel', subtitle: 'Chuyển đổi phong cách giao diện', action: 'toggleSkin', keywords: 'doi neon pixel arcade phong cach' },
    { id: 'ui:help', group: 'Trợ giúp', icon: 'book', title: 'Xem phím tắt', subtitle: 'Danh sách đầy đủ phím tắt máy tính', shortcut: '?', action: 'help', keywords: 'xem phim tat tro giup' },
  );

  return out;
}

/** Tính điểm khớp để xếp hạng (khớp đầu tên > khớp đầu từ > khớp giữa > mô tả). Trả -1 nếu không khớp. */
export function scoreCmdMatch(cmd, rawQuery) {
  const q = foldVi(rawQuery);
  if (!q) return 0;
  const title = foldVi(cmd.title);
  const name = cmd.clientName ? foldVi(cmd.clientName) : '';
  const sub = foldVi(cmd.subtitle || '');
  const kw = foldVi(cmd.keywords || '');

  let s = -1;
  if (name) {
    const nWords = name.split(' ');
    if (name.startsWith(q)) s = 120;
    else if (nWords.some((w) => w.startsWith(q))) s = 95;
    else if (name.includes(q)) s = 55;
  }
  if (s < 0) {
    const tWords = title.split(' ');
    if (title.startsWith(q)) s = 100;
    else if (tWords.some((w) => w.startsWith(q))) s = 75;
    else if (title.includes(q)) s = 45;
    else if (sub.includes(q) || kw.includes(q)) s = 20;
  }
  if (s < 0) return -1;
  return s + (cmd.priorityBoost || 0);
}

/** Lọc và gom kết quả lệnh theo nhóm, đưa "Gần đây" lên đầu khi ô tìm trống. */
export function filterAndRankCommands(commands, query = '', { recent = [], maxClientsIdle = 6 } = {}) {
  const q = foldVi(query);
  if (q) {
    const scored = [];
    commands.forEach((cmd, idx) => {
      const score = scoreCmdMatch(cmd, q);
      if (score >= 0) scored.push({ cmd, score, idx });
    });
    scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
    return scored.map((x) => x.cmd);
  }

  const out = [];
  const usedIds = new Set();
  for (const r of recent) {
    const hit = r.kind === 'client'
      ? commands.find((c) => c.recentKind === 'client' && c.recentId === r.id)
      : commands.find((c) => c.id === r.id || c.recentId === r.id);
    if (hit && !usedIds.has(hit.id)) {
      usedIds.add(hit.id);
      out.push({ ...hit, displayGroup: 'Gần đây' });
    }
  }

  let clientIdleCount = 0;
  for (const c of commands) {
    if (usedIds.has(c.id)) continue;
    if (c.group === 'Khách') {
      if (!c.isClientMain || clientIdleCount >= maxClientsIdle) continue;
      clientIdleCount += 1;
    }
    out.push({ ...c, displayGroup: c.group });
  }
  return out;
}

const G_ROUTES = {
  coach: { k: '#/coach', i: '#/coach/inbox', l: '#/coach/library' },
  client: { h: '#/client', t: '#/client/session/today', a: '#/client/eat' },
};

/** Xử lý chuỗi phím "G rồi chữ" trong cửa sổ 1 giây. */
export function gSequenceTarget({ key, role = 'client', isSelf = false, pendingAt = 0, now = Date.now() } = {}) {
  const k = String(key || '').toLowerCase();
  const eff = (role === 'coach' && !isSelf) ? 'coach' : 'client';
  if (pendingAt > 0 && now - pendingAt <= G_SEQ_MS) {
    const href = G_ROUTES[eff][k] || null;
    if (href) return { nextPendingAt: 0, href };
  }
  if (k === 'g') return { nextPendingAt: now, href: null };
  return { nextPendingAt: 0, href: null };
}

/** Các nhóm phím tắt hiển thị trong bảng "?". */
export function shortcutHelpGroups({ role = 'client', isSelf = false } = {}) {
  const eff = (role === 'coach' && !isSelf) ? 'coach' : 'client';
  const groups = [
    {
      title: 'Chung',
      items: [
        { keys: 'Ctrl K', label: 'Mở bảng lệnh tìm nhanh' },
        { keys: '?', label: 'Mở hoặc đóng bảng phím tắt' },
        { keys: '1–6', label: 'Chuyển nhanh các mục thanh bên' },
        { keys: '/', label: 'Tập trung ô tìm kiếm trên trang' },
        { keys: 'Esc', label: 'Đóng hộp thoại hoặc bảng hiện tại' },
      ],
    },
  ];
  if (eff === 'coach') {
    groups.push(
      {
        title: 'Đi nhanh (Coach)',
        items: [
          { keys: 'G K', label: 'Khách' },
          { keys: 'G I', label: 'Hộp việc' },
          { keys: 'G L', label: 'Thư viện bài' },
        ],
      },
      {
        title: 'Bàn làm việc coach',
        items: [
          { keys: '↑ ↓ / J K', label: 'Di chuyển chọn khách trong bảng' },
          { keys: 'Enter', label: 'Mở hồ sơ khách đang chọn' },
          { keys: 'E', label: 'Đánh dấu đã xem tuần này' },
          { keys: 'M', label: 'Nhắn tin cho khách đang chọn' },
          { keys: 'Esc', label: 'Quay lại Tổng quan hôm nay' },
        ],
      },
      {
        title: 'Hộp việc',
        items: [
          { keys: 'J K', label: 'Chuyển việc kế tiếp / trước đó' },
          { keys: 'E', label: 'Đánh dấu đã xem và mở việc kế' },
        ],
      },
    );
  } else {
    groups.push({
      title: 'Đi nhanh (Khách)',
      items: [
        { keys: 'G H', label: 'Hôm nay' },
        { keys: 'G T', label: 'Buổi hôm nay' },
        { keys: 'G A', label: 'Ăn' },
      ],
    });
  }
  return groups;
}

// -------------------- Giao diện & sự kiện trên trình duyệt --------------------

let cachedClients = { coachId: null, rows: [], at: 0 };
let pendingGTimer = null;
let pendingGAt = 0;
let activeIdx = 0;
let currentResults = [];
let currentRole = 'client';
let currentIsSelf = false;
let currentProfile = null;
let started = false;

function hasExternalDialogOpen() {
  return !!document.querySelector('dialog[open], .tools-overlay, .sheet-overlay, .tools-sheet');
}

function clearPendingG() {
  pendingGAt = 0;
  clearTimeout(pendingGTimer);
  pendingGTimer = null;
}

async function resolveRoleState() {
  let prof = currentProfile;
  if (!prof) {
    try { prof = await getProfile(); currentProfile = prof; } catch { /* */ }
  }
  const role = prof?.role === 'coach' ? 'coach' : 'client';
  const isSelf = role === 'coach' && selfMode();
  currentRole = role;
  currentIsSelf = isSelf;
  return { prof, role, isSelf };
}

async function loadCoachClientsCached(prof) {
  if (!prof?.id || prof.role !== 'coach' || selfMode()) return [];
  if (cachedClients.coachId === prof.id && Date.now() - cachedClients.at < CLIENT_CACHE_MS) {
    return cachedClients.rows;
  }
  try {
    const { sb } = await import('../supabaseClient.js');
    const db = await sb();
    const { data } = await db
      .from('profiles')
      .select('id, full_name, status')
      .eq('coach_id', prof.id)
      .eq('role', 'client')
      .order('full_name');
    const rows = Array.isArray(data) ? data : [];
    cachedClients = { coachId: prof.id, rows, at: Date.now() };
    return rows;
  } catch {
    return cachedClients.rows || [];
  }
}

async function clickCoachHomeButton(btnId) {
  if (location.hash !== '#/coach') {
    location.hash = '#/coach';
    for (let i = 0; i < 30; i += 1) {
      await new Promise((r) => setTimeout(r, 80));
      const el = document.getElementById(btnId);
      if (el) { el.click(); return; }
    }
    return;
  }
  document.getElementById(btnId)?.click();
}

export function closeCmdk() {
  const el = document.getElementById('dkCmdkOverlay');
  if (el) el.remove();
}

export function closeHelp() {
  const el = document.getElementById('dkHelpOverlay');
  if (el) el.remove();
}

async function runCommand(cmd) {
  if (!cmd) return;
  closeCmdk();
  pushRecent({
    id: cmd.recentKind === 'client' ? cmd.recentId : cmd.id,
    kind: cmd.recentKind === 'client' ? 'client' : 'cmd',
  });

  if (cmd.href) {
    location.hash = cmd.href;
    return;
  }
  if (cmd.action === 'chat' && cmd.clientId) {
    const { openChatSheet } = await import('../views/shared/chat.js');
    openChatSheet({ clientId: cmd.clientId, clientName: cmd.clientNameRaw || 'Khách', me: currentProfile?.id });
    return;
  }
  if (cmd.action === 'selfMode') {
    setSelfMode(true);
    location.hash = '#/client';
    return;
  }
  if (cmd.action === 'invite') { await clickCoachHomeButton('btnInvite'); return; }
  if (cmd.action === 'broadcast') { await clickCoachHomeButton('btnCoachBroadcast'); return; }
  if (cmd.action === 'batchAi') { await clickCoachHomeButton('btnBatchAiSummary'); return; }
  if (cmd.action === 'toggleTheme') {
    const cur = resolveTheme(getThemeMode());
    const next = cur === 'dark' ? 'light' : 'dark';
    setThemeMode(next);
    toast(next === 'light' ? 'Đã chuyển sang nền sáng.' : 'Đã chuyển sang nền tối.');
    return;
  }
  if (cmd.action === 'toggleSkin') {
    const next = getSkin() === 'pixel' ? 'neon' : 'pixel';
    setSkin(next);
    toast(next === 'pixel' ? 'Đã bật giao diện Pixel Arcade.' : 'Đã bật giao diện Neon.');
    return;
  }
  if (cmd.action === 'help') {
    await openShortcutHelp();
  }
}

function drawCmdkList(query) {
  const listEl = document.getElementById('dkCmdkList');
  if (!listEl) return;
  const recent = readRecent();
  const cmds = buildCommandsForRole(currentRole, { clients: cachedClients.rows, isSelf: currentIsSelf });
  currentResults = filterAndRankCommands(cmds, query, { recent }).slice(0, 30);
  if (activeIdx >= currentResults.length) activeIdx = Math.max(0, currentResults.length - 1);

  if (!currentResults.length) {
    listEl.innerHTML = '<div class="dk-cmdk-empty">Không tìm thấy lệnh hoặc khách phù hợp.</div>';
    return;
  }

  let html = '';
  let lastGroup = '';
  currentResults.forEach((cmd, i) => {
    const gName = cmd.displayGroup || cmd.group || '';
    if (gName && gName !== lastGroup) {
      lastGroup = gName;
      html += `<div class="dk-cmdk-group">${escHtml(gName)}</div>`;
    }
    const sel = i === activeIdx;
    html += `<button type="button" class="dk-cmdk-item${sel ? ' is-sel' : ''}" role="option" aria-selected="${sel}" data-dk-cmd-idx="${i}">
      <span class="dk-cmdk-ico">${icon(cmd.icon || 'search', 16)}</span>
      <span class="dk-cmdk-main">
        <strong class="dk-cmdk-title">${escHtml(cmd.title)}</strong>
        ${cmd.subtitle ? `<span class="dk-cmdk-sub">${escHtml(cmd.subtitle)}</span>` : ''}
      </span>
      ${cmd.shortcut ? `<kbd class="dk-kbd">${escHtml(cmd.shortcut)}</kbd>` : ''}
    </button>`;
  });
  listEl.innerHTML = html;

  listEl.querySelectorAll('[data-dk-cmd-idx]').forEach((btn) => {
    btn.onmousemove = () => {
      const idx = Number(btn.dataset.dkCmdIdx);
      if (idx !== activeIdx) {
        activeIdx = idx;
        listEl.querySelectorAll('[data-dk-cmd-idx]').forEach((el, k) => {
          el.classList.toggle('is-sel', k === activeIdx);
          el.setAttribute('aria-selected', String(k === activeIdx));
        });
      }
    };
    btn.onclick = () => runCommand(currentResults[Number(btn.dataset.dkCmdIdx)]);
  });
  listEl.querySelector('.dk-cmdk-item.is-sel')?.scrollIntoView({ block: 'nearest' });
}

export async function openCmdk() {
  if (!isDesktop()) return;
  closeHelp();
  const existing = document.getElementById('dkCmdkOverlay');
  if (existing) {
    existing.querySelector('#dkCmdkInput')?.focus();
    return;
  }

  const { prof } = await resolveRoleState();
  const wrap = document.createElement('div');
  wrap.id = 'dkCmdkOverlay';
  wrap.className = 'dk-ov-backdrop';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', 'Bảng lệnh tìm nhanh');
  wrap.innerHTML = `
    <div class="dk-cmdk-box">
      <div class="dk-cmdk-top">
        ${icon('search', 18)}
        <input type="search" id="dkCmdkInput" class="dk-cmdk-input" placeholder="Tìm khách, mở trang hoặc chạy lệnh…" autocomplete="off" spellcheck="false">
        <kbd class="dk-kbd">Esc</kbd>
      </div>
      <div class="dk-cmdk-list" id="dkCmdkList" role="listbox"></div>
      <div class="dk-cmdk-foot">
        <span>↑↓ chọn</span><span>Enter mở</span><span>? phím tắt</span>
      </div>
    </div>`;
  document.body.appendChild(wrap);

  activeIdx = 0;
  const input = wrap.querySelector('#dkCmdkInput');
  wrap.onclick = (e) => { if (e.target === wrap) closeCmdk(); };
  input.oninput = () => { activeIdx = 0; drawCmdkList(input.value); };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentResults.length) { activeIdx = (activeIdx + 1) % currentResults.length; drawCmdkList(input.value); }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentResults.length) { activeIdx = (activeIdx - 1 + currentResults.length) % currentResults.length; drawCmdkList(input.value); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (currentResults[activeIdx]) runCommand(currentResults[activeIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeCmdk();
    }
  };

  drawCmdkList('');
  input.focus();

  if (prof?.role === 'coach' && !selfMode()) {
    await loadCoachClientsCached(prof);
    if (document.getElementById('dkCmdkOverlay')) drawCmdkList(input.value);
  }
}

export async function openShortcutHelp() {
  if (!isDesktop()) return;
  closeCmdk();
  if (document.getElementById('dkHelpOverlay')) { closeHelp(); return; }

  const { role, isSelf } = await resolveRoleState();
  const groups = shortcutHelpGroups({ role, isSelf });
  const wrap = document.createElement('div');
  wrap.id = 'dkHelpOverlay';
  wrap.className = 'dk-ov-backdrop';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', 'Bảng phím tắt máy tính');
  wrap.innerHTML = `
    <div class="dk-help-box">
      <div class="dk-help-head">
        <strong>Phím tắt máy tính</strong>
        <button type="button" class="btn btn--ghost small" id="dkHelpClose" aria-label="Đóng bảng phím tắt">${icon('close', 16)}</button>
      </div>
      <div class="dk-help-grid">
        ${groups.map((g) => `
          <div class="dk-help-sec">
            <div class="dk-help-sec-title">${escHtml(g.title)}</div>
            <ul class="dk-help-list">
              ${g.items.map((it) => `<li><span>${escHtml(it.label)}</span><kbd class="dk-kbd">${escHtml(it.keys)}</kbd></li>`).join('')}
            </ul>
          </div>
        `).join('')}
      </div>
    </div>`;
  document.body.appendChild(wrap);
  wrap.onclick = (e) => { if (e.target === wrap) closeHelp(); };
  wrap.querySelector('#dkHelpClose').onclick = () => closeHelp();
}

/** Gắn nút "Tìm nhanh  Ctrl K" lên đầu thanh menu trái trên máy tính và gỡ ở màn nhỏ. */
export function syncCmdkTrigger(nav) {
  if (!nav) return;
  const show = isDesktop() && !nav.hidden && !!nav.querySelector('a');
  const existing = nav.querySelector('#dkCmdkBtn');
  if (!show) {
    existing?.remove();
    return;
  }
  if (existing && nav.firstElementChild === existing) return;
  const btn = existing || document.createElement('button');
  btn.type = 'button';
  btn.id = 'dkCmdkBtn';
  btn.className = 'dk-cmdk-btn';
  btn.setAttribute('aria-label', 'Tìm nhanh Ctrl K');
  if (!existing) {
    btn.innerHTML = `${icon('search', 15)}<span>Tìm nhanh</span><kbd class="dk-kbd">Ctrl K</kbd>`;
    btn.onclick = () => openCmdk();
  }
  if (nav.firstElementChild !== btn) nav.insertBefore(btn, nav.firstElementChild);
}

/** Khởi tạo phím tắt toàn cục cho Ctrl+K, ?, chuỗi G + chữ. */
export function initCmdk() {
  if (started || typeof window === 'undefined') return;
  started = true;

  window.addEventListener('dino:route-done', (ev) => {
    if (ev?.detail && 'profile' in ev.detail) currentProfile = ev.detail.profile;
    clearPendingG();
    closeCmdk();
    closeHelp();
  });

  window.matchMedia?.('(min-width: 1024px)').addEventListener?.('change', (mq) => {
    if (!mq.matches) {
      clearPendingG();
      closeCmdk();
      closeHelp();
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (!isDesktop()) return;

    const kLower = String(ev.key || '').toLowerCase();
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && kLower === 'k') {
      ev.preventDefault();
      ev.stopPropagation();
      if (document.getElementById('dkCmdkOverlay')) closeCmdk();
      else openCmdk();
      return;
    }

    if (ev.key === 'Escape') {
      if (document.getElementById('dkCmdkOverlay')) {
        ev.preventDefault();
        ev.stopPropagation();
        closeCmdk();
        return;
      }
      if (document.getElementById('dkHelpOverlay')) {
        ev.preventDefault();
        ev.stopPropagation();
        closeHelp();
        return;
      }
      clearPendingG();
      return;
    }

    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.defaultPrevented) return;
    if (isTypingTarget(document.activeElement) || hasExternalDialogOpen()) return;
    if (document.getElementById('dkCmdkOverlay')) return;

    if (ev.key === '?') {
      ev.preventDefault();
      ev.stopPropagation();
      clearPendingG();
      openShortcutHelp();
      return;
    }

    if (document.getElementById('dkHelpOverlay')) return;

    const isSelf = currentProfile?.role === 'coach' && selfMode();
    const role = currentProfile?.role === 'coach' ? 'coach' : currentRole;
    const res = gSequenceTarget({ key: ev.key, role, isSelf, pendingAt: pendingGAt, now: Date.now() });
    clearPendingG();
    if (res.href) {
      ev.preventDefault();
      location.hash = res.href;
    } else if (res.nextPendingAt > 0) {
      pendingGAt = res.nextPendingAt;
      pendingGTimer = setTimeout(() => { pendingGAt = 0; }, G_SEQ_MS);
    }
  }, true);
}
