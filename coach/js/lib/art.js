// DINO-022c — Hình minh họa & logo theo chế độ Sáng/Tối.
// Chế độ Sáng dùng bản <tên>.light.webp (nét đỏ đậm, không quầng sáng) và logo màu đen.
// Mọi <img> trỏ tới /coach/img/art/... hoặc logo đều tự đổi, kể cả ảnh được render sau này.

const ART_RE = /^(.*\/coach\/img\/art\/.+?)(\.light)?\.webp(\?.*)?$/;
const LOGO_DARK = {
  '/coach/icons/logo-mark.png': '/coach/icons/logo-mark-dark.png',
  '/coach/icons/logo-wordmark.png': '/coach/icons/logo-wordmark-dark.png',
};
const LOGO_LIGHT = Object.fromEntries(Object.entries(LOGO_DARK).map(([a, b]) => [b, a]));

/** Đường dẫn ảnh đúng cho theme ('light' | 'dark'). Ảnh không thuộc bộ hình thì giữ nguyên. */
export function artSrc(src, theme) {
  if (!src) return src;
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

function fixImg(img, theme) {
  if (img.hasAttribute('data-art-fixed')) return; // ảnh cố ý giữ bản tối (vd màn đăng nhập)
  const cur = img.getAttribute('src');
  // DINO-033: hình neon nằm trong .art-frame (ô tối #141418) hoặc .wrapped-art luôn dùng bản neon gốc để nổi trên nền tối
  const useDarkNeon = theme === 'light' && Boolean(img.closest?.('.art-frame, .wrapped-overlay'));
  const next = artSrc(cur, useDarkNeon ? 'dark' : theme);
  if (next && next !== cur) img.setAttribute('src', next);
}

/** Đổi toàn bộ ảnh trong root theo theme hiện tại. */
export function applyArtTheme(root = document, theme = currentTheme()) {
  if (!root || !root.querySelectorAll) return;
  if (root.tagName === 'IMG') { fixImg(root, theme); return; }
  root.querySelectorAll('img[src*="/coach/img/art/"], img[src*="/coach/icons/logo-"]').forEach((img) => fixImg(img, theme));
}

let observer = null;
/** Theo dõi ảnh mới thêm + khi đổi theme. Gọi 1 lần khi khởi động app. */
export function initArtTheme() {
  if (typeof document === 'undefined' || observer) return;
  applyArtTheme(document);
  observer = new MutationObserver((muts) => {
    const theme = currentTheme();
    for (const mu of muts) {
      if (mu.type === 'attributes' && mu.target === document.documentElement) { applyArtTheme(document, theme); continue; }
      for (const n of mu.addedNodes) if (n.nodeType === 1) applyArtTheme(n, theme);
    }
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  observer.observe(document.body, { childList: true, subtree: true });
}
