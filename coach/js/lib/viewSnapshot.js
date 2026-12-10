// DINO-049 — "Mở app tức thì": lưu ảnh HTML của các màn đọc nhiều; lần sau vào màn đó hiện ngay ảnh cũ
// (mờ nhẹ, chưa bấm được) trong lúc tải dữ liệu mới, thay cho skeleton. Ảnh theo từng tài khoản, xoá khi đăng xuất.
export const SNAP_PREFIX = 'dcoach_snap_';
export const SNAP_MAX_AGE_MS = 3 * 24 * 3600 * 1000;
export const SNAP_MAX_CHARS = 180000;
export const SNAP_ROUTES = [/^\/client$/, /^\/client\/plan$/, /^\/client\/eat$/, /^\/client\/dash$/, /^\/client\/body$/, /^\/client\/profile$/, /^\/coach$/, /^\/coach\/inbox$/];

let active = false;
export const snapshotActive = () => active;
export const isSnapRoute = (path) => SNAP_ROUTES.some((re) => re.test(path || ''));
const keyOf = (uid, path) => `${SNAP_PREFIX}${uid}_${path}`;
const store = () => (typeof localStorage !== 'undefined' ? localStorage : null);

export function readSnapshot(uid, path, now = Date.now(), st = store()) {
  if (!uid || !isSnapRoute(path)) return null;
  try {
    const raw = st?.getItem(keyOf(uid, path)); if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o?.html || now - (o.at || 0) > SNAP_MAX_AGE_MS) return null;
    return o.html;
  } catch { return null; }
}

/** Làm sạch ảnh trước khi lưu: bỏ overlay/sheet đang mở, bỏ id trùng của hướng dẫn, giới hạn kích thước. */
export function cleanSnapshotHtml(html) {
  if (!html || html.length > SNAP_MAX_CHARS) return null;
  if (/aria-busy="true"/.test(html) && html.length < 4000) return null; // đang là skeleton
  return html.replace(/<div class="card tour-hint-card[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/g, '');
}

export function saveSnapshot(uid, path, html, now = Date.now(), st = store()) {
  if (!uid || !isSnapRoute(path)) return false;
  const clean = cleanSnapshotHtml(html); if (!clean) return false;
  try { st?.setItem(keyOf(uid, path), JSON.stringify({ at: now, html: clean })); return true; }
  catch {
    try { clearSnapshots(st); } catch { /* */ } // đầy bộ nhớ → xoá hết ảnh cũ
    return false;
  }
}

export function clearSnapshots(st = store()) {
  if (!st) return;
  const keys = []; for (let i = 0; i < st.length; i += 1) { const k = st.key(i); if (k && k.startsWith(SNAP_PREFIX)) keys.push(k); }
  for (const k of keys) st.removeItem(k);
}

/** Hiện ảnh cũ vào #app. Trả true nếu đã hiện. */
export function showSnapshot(uid, path) {
  if (typeof document === 'undefined') return false;
  const html = readSnapshot(uid, path); const app = document.getElementById('app');
  if (!html || !app) return false;
  app.innerHTML = html; app.classList.add('is-snapshot'); app.setAttribute('aria-busy', 'true');
  active = true;
  return true;
}
/** Gọi khi view vẽ nội dung thật. */
export function endSnapshot() {
  if (!active) return;
  active = false;
  const app = typeof document !== 'undefined' ? document.getElementById('app') : null;
  app?.classList.remove('is-snapshot'); app?.removeAttribute('aria-busy');
}
