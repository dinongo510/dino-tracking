// DINO-022c / DINO-037b — Hình minh họa & logo theo chế độ Sáng/Tối và Skin Neon/Pixel.
// Skin Pixel dùng sprite SVG pixel từ pixelArt.js (bỏ sắc đỏ Neon). Chế độ Sáng Neon dùng <tên>.light.webp.
import { getSkin } from './skin.js';
import { resolvePixelArtSrc } from './pixelArt.js';

const ART_RE = /^(.*\/coach\/img\/art\/.+?)(\.light)?\.webp(\?.*)?$/;
const LOGO_DARK = {
  '/coach/icons/logo-mark.png': '/coach/icons/logo-mark-dark.png',
  '/coach/icons/logo-wordmark.png': '/coach/icons/logo-wordmark-dark.png',
  '/coach/icons/logo-full.png': '/coach/icons/logo-full-dark.png',
};
const LOGO_LIGHT = Object.fromEntries(Object.entries(LOGO_DARK).map(([a, b]) => [b, a]));

/** Đường dẫn ảnh đúng cho theme ('light' | 'dark') & skin ('neon' | 'pixel'). */
export function artSrc(src, theme, skin = getSkin()) {
  if (!src) return src;
  if (skin === 'pixel') {
    const px = resolvePixelArtSrc(src);
    if (px) return px;
  }
  let path = src, origin = '';
  const m0 = /^(https?:\/\/[^/]+)(\/.*)$/.exec(src);
  if (m0) { origin = m0[1]; path = m0[2]; }
  const m = ART_RE.exec(path);
  if (m) return origin + m[1] + (theme === 'light' ? '.light' : '') + '.webp' + (m[3] || '');
  const bare = path.split('?')[0];
  if (theme === 'light' && LOGO_DARK[bare]) return origin + LOGO_DARK[bare];
  if (theme !== 'light' && LOGO_LIGHT[bare]) return origin + LOGO_LIGHT[bare];
  return src;
}

export const currentTheme = () =>
  (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme')) === 'light' ? 'light' : 'dark';

function fixImg(img, theme, skin = getSkin()) {
  if (img.hasAttribute('data-art-fixed')) return; // ảnh cố ý giữ bản gốc nếu có
  const cur = img.getAttribute('src');
  if (!cur) return;
  if (!img.dataset.neonSrc && (cur.includes('/coach/img/art/') || cur.includes('/coach/icons/logo-'))) {
    img.dataset.neonSrc = cur;
  }
  const orig = img.dataset.neonSrc || cur;
  // DINO-033 fix: .wrapped-overlay giữ nền tối nên dùng bản neon gốc; các hình trên nền Sáng dùng .light.webp
  const useDarkNeon = theme === 'light' && Boolean(img.closest?.('.wrapped-overlay'));
  const next = artSrc(orig, useDarkNeon ? 'dark' : theme, skin);
  if (next && next !== cur) img.setAttribute('src', next);
}

/** Đổi toàn bộ ảnh trong root theo theme & skin hiện tại. */
export function applyArtTheme(root = document, theme = currentTheme(), skin = getSkin()) {
  if (!root || !root.querySelectorAll) return;
  if (root.tagName === 'IMG') { fixImg(root, theme, skin); return; }
  root.querySelectorAll('img[src*="/coach/img/art/"], img[src*="/coach/icons/logo-"], img[data-neon-src]').forEach((img) => fixImg(img, theme, skin));
}

let observer = null;
/** Theo dõi ảnh mới thêm + khi đổi theme/skin. Gọi 1 lần khi khởi động app. */
export function initArtTheme() {
  if (typeof document === 'undefined' || observer) return;
  applyArtTheme(document);
  observer = new MutationObserver((muts) => {
    const theme = currentTheme();
    const skin = getSkin();
    for (const mu of muts) {
      if (mu.type === 'attributes' && mu.target === document.documentElement) { applyArtTheme(document, theme, skin); continue; }
      for (const n of mu.addedNodes) if (n.nodeType === 1) applyArtTheme(n, theme, skin);
    }
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-skin'] });
  observer.observe(document.body, { childList: true, subtree: true });
}
