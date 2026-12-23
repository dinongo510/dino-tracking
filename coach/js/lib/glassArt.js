// DINO-080 — Giao diện Chrome: mọi hình nét cũ trong /coach/img/art/ được thay bằng vật thể kính. Cổ điển giữ nguyên.
import { isChrome } from './skin.js';

const G = '/coach/img/glass/';
// Các hình đã vẽ xong bằng kính. Chưa có trong danh sách thì giữ hình cũ (đã lọc sang bạc), không bao giờ trỏ vào tệp thiếu.
export const ACH_GLASS = new Set(['checkin_streak-1', 'checkin_streak-2', 'checkin_streak-3', 'checkin_streak-4', 'checkin_streak-5', 'checkin_streak-6', 'eq-bt_cl', 'eq-buffalo', 'eq-bus', 'eq-cart', 'eq-long_bien', 'eq-pickup', 'eq-rice_bag', 'eq-sg_vt', 'eq-vn', 'eq-west_lake', 'freestyle-1', 'freestyle-2', 'freestyle-3', 'freestyle-4', 'freestyle-5', 'freestyle-6', 'meal_streak-1', 'meal_streak-2', 'meal_streak-3', 'meal_streak-4', 'meal_streak-5', 'meal_streak-6', 'muscle_gain-1', 'muscle_gain-2', 'muscle_gain-3', 'muscle_gain-4', 'muscle_gain-5', 'muscle_gain-6', 'prs-1', 'prs-2', 'prs-3', 'prs-4', 'prs-5', 'prs-6', 'running_km-1', 'running_km-2', 'running_km-3', 'running_km-4', 'running_km-5', 'running_km-6', 'swap_master-1', 'swap_master-2', 'swap_master-3', 'swap_master-4', 'swap_master-5', 'swap_master-6', 'tier-1', 'tier-2', 'tier-3', 'tier-4', 'tier-5', 'tier-6', 'weight_loss-1', 'weight_loss-2', 'weight_loss-3', 'weight_loss-4', 'weight_loss-5', 'weight_loss-6', 'workouts-1', 'workouts-2', 'workouts-3', 'workouts-4', 'workouts-5', 'workouts-6', 'x-camera', 'x-chat']);
const EQ = { 'bao-gao': 'eq-rice_bag', 'cau-long-bien': 'eq-long_bien', 'cho-ben-thanh': 'eq-bt_cl', 'chu-s': 'eq-vn', 'con-trau': 'eq-buffalo', 'hai-dang-vung-tau': 'eq-sg_vt', 'ho-tay': 'eq-west_lake', 'huy-chuong': 'prs-1', 'xe-ba-gac': 'eq-cart', 'xe-ban-tai': 'eq-pickup', 'xe-buyt': 'eq-bus', 'xe-may': 'tier-3' };
const ACH = { 'buoc-chan': 'running_km-1', 'buoi-tap': 'workouts-1', 'chay-bo': 'running_km-1', 'check-bua': 'meal_streak-1', 'check-in': 'checkin_streak-2', 'chuoi-lua': 'meal_streak-3', 'giam-can': 'weight_loss-3', pr: 'prs-6', 'tang-co': 'muscle_gain-2' };
const OTHER = {
  'state/ai-coach': 'ach/x-chat', 'state/chua-co-tin-nhan': 'ach/x-chat', 'state/chao-mung': 'ach/prs-1', 'state/chua-co-lich': 'ach/checkin_streak-2', 'state/mat-mang': 'ach/running_km-5', 'state/ngay-nghi': 'ach/checkin_streak-5',
  'tool/dinh-duong': 'bowl', 'tool/khoi-dong': 'band', 'tool/pace': 'stopwatch', 'tool/tim-mach': 'ach/prs-4', 'tool/tinh-ta': 'plates', 'tool/wod-ngau-nhien': 'ach/freestyle-1',
  'type/chay-bo': 'ach/running_km-1', 'type/khoa-goi': 'ach/muscle_gain-3', 'type/phuc-hoi': 'band', 'type/suc-manh': 'dumbbell', 'type/tap-bu': 'ach/checkin_streak-4', 'type/wod': 'stopwatch',
};

/** Đường dẫn hình cũ → vật thể kính tương ứng; không có thì trả nguyên. */
export function glassPath(src) {
  const m = /\/coach\/img\/art\/(\w+)\/([\w-]+?)(?:\.light)?\.webp/.exec(src || '');
  if (!m) return src;
  const [, dir, name] = m;
  let to = null;
  if (dir === 'eq') to = EQ[name] && `ach/${EQ[name]}`;
  else if (dir === 'tier') to = `ach/tier-${name[0]}`;
  else if (dir === 'ach') to = `ach/${/^[a-z_]+-[1-6]$/.test(name) ? name : ACH[name]}`;
  else to = OTHER[`${dir}/${name}`];
  if (!to || to.endsWith('undefined') || (to.startsWith('ach/') && !ACH_GLASS.has(to.slice(4)))) return src;
  return `${G}${to}.webp`;
}
export const glassArt = (src) => (isChrome() ? glassPath(src) : src);
/** Thay ngay trong chuỗi HTML để không tải hình cũ trước. */
export const glassHtml = (html) => (typeof html === 'string' && html.includes('/coach/img/art/') && isChrome() ? html.replace(/\/coach\/img\/art\/[\w/.-]+?\.webp/g, glassPath) : html);

/** Phần vẽ muộn (bảng trượt, ăn mừng) không đi qua render(): đổi khi vừa gắn vào trang. */
export function watchGlassArt(doc = document) {
  if (!isChrome() || typeof MutationObserver === 'undefined') return;
  const fix = (img) => { const s = img.getAttribute('src'); if (s?.includes('/coach/img/art/')) { const t = glassPath(s); if (t !== s) img.setAttribute('src', t); } };
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      if (n.tagName === 'IMG') fix(n); else n.querySelectorAll('img[src*="/coach/img/art/"]').forEach(fix);
    }
  }).observe(doc.documentElement, { childList: true, subtree: true });
}
