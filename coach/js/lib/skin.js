// DINO-077 — Hai giao diện dùng chung một dữ liệu: "Chrome" (mới, mặc định) và "Cổ điển" (bản trước, chỉ sửa lỗi).
export const SKIN_KEY = 'dcoach_skin';
export const SKINS = ['chrome', 'neon'];
export const DEFAULT_SKIN = 'chrome';

export const SKIN_OPTIONS = [
  { id: 'chrome', name: 'Chrome', desc: 'Kính và kim\u00A0loại' },
  { id: 'neon', name: 'Cổ điển', desc: 'Giao diện trước\u00A0đây' },
];

/** Máy đang lưu "pixel" (đã bỏ) hoặc "neon" thì về Cổ điển; chưa chọn gì thì dùng Chrome. */
export function normalizeSkin(raw) {
  if (raw === 'neon' || raw === 'pixel') return 'neon';
  return DEFAULT_SKIN;
}

function defaultStorage() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

export function getSkin(store = defaultStorage()) {
  if (!store) return DEFAULT_SKIN;
  try { return normalizeSkin(store.getItem(SKIN_KEY)); } catch { return DEFAULT_SKIN; }
}
export const isChrome = () => getSkin() === 'chrome';

export function applySkin(skin = getSkin(), doc = (typeof document !== 'undefined' ? document : null)) {
  const clean = normalizeSkin(skin);
  if (doc && doc.documentElement) doc.documentElement.setAttribute('data-skin', clean);
  return clean;
}

export function setSkin(skin, {
  store = defaultStorage(),
  doc = (typeof document !== 'undefined' ? document : null),
  win = (typeof window !== 'undefined' ? window : null),
} = {}) {
  const clean = normalizeSkin(skin);
  if (store) { try { store.setItem(SKIN_KEY, clean); } catch { /* private mode */ } }
  applySkin(clean, doc);
  if (win && typeof win.dispatchEvent === 'function' && typeof CustomEvent !== 'undefined') {
    win.dispatchEvent(new CustomEvent('dcoach:skinchange', { detail: { skin: clean } }));
  }
  return clean;
}

let skinListenerBound = false;
export function initSkin() {
  const cur = applySkin(getSkin());
  if (typeof window !== 'undefined' && !skinListenerBound) {
    skinListenerBound = true;
    window.addEventListener('storage', (e) => {
      if (e.key === SKIN_KEY) {
        const nxt = applySkin(getSkin());
        window.dispatchEvent(new CustomEvent('dcoach:skinchange', { detail: { skin: nxt } }));
      }
    });
  }
  return cur;
}

const previewMarkup = (id) => (id === 'chrome'
  ? '<div class="skin-prev skin-prev--chrome" aria-hidden="true"><img src="/coach/img/chrome/dumbbell.webp" alt=""></div>'
  : '<div class="skin-prev skin-prev--neon" aria-hidden="true"><i></i><i></i><i></i></div>');

export function skinPickerHtml(current = getSkin(), opts = {}) {
  const cur = normalizeSkin(current);
  const cls = opts?.flat ? 'menu-section' : 'card';
  return `<div class="${cls}" id="skinPick" data-tour="profile-skin">
    <div class="row row--between"><strong>Phong cách</strong><span class="small muted">Chỉ lưu trên máy này</span></div>
    <div class="skin-grid" role="group" aria-label="Chọn phong cách giao diện">
      ${SKIN_OPTIONS.map((opt) => {
        const active = opt.id === cur;
        return `<button type="button" class="skin-opt${active ? ' active' : ''}" data-skin-opt="${opt.id}" aria-pressed="${active}">
          ${previewMarkup(opt.id)}
          <span class="skin-opt__name">${opt.name}</span>
          <span class="skin-opt__desc small muted">${opt.desc}</span>
        </button>`;
      }).join('')}
    </div>
  </div>`;
}

/** Đổi giao diện: bố cục các màn khác nhau nên tải lại app một lần (dữ liệu và nháp buổi tập giữ nguyên). */
export function bindSkinPicker(root = document, { reload = () => location.reload() } = {}) {
  const box = root?.querySelector?.('#skinPick');
  if (!box) return;
  box.querySelectorAll('[data-skin-opt]').forEach((btn) => {
    btn.onclick = () => {
      if (btn.dataset.skinOpt === getSkin()) return;
      setSkin(btn.dataset.skinOpt);
      reload();
    };
  });
}
