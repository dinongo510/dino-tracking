// DINO-043 — Giữ vị trí cuộn khi quay lại màn trước (UX: "Preserve scroll position")
// Logic thuần, test được không cần trình duyệt.

const MAX_STACK = 30;

/**
 * Quyết định khi chuyển sang `newHash`: quay lại (khôi phục vị trí cuộn cũ) hay đi tới (lên đầu trang).
 * @param {string[]} stack  các hash đã đi qua (cũ → mới)
 * @param {string} newHash
 * @returns {{ stack: string[], back: boolean }}
 */
export function nextNav(stack, newHash) {
  const s = Array.isArray(stack) ? stack.slice() : [];
  if (s.length && s[s.length - 1] === newHash) return { stack: s, back: false }; // tải lại cùng trang
  if (s.length >= 2 && s[s.length - 2] === newHash) {
    s.pop();
    return { stack: s, back: true };
  }
  s.push(newHash);
  while (s.length > MAX_STACK) s.shift();
  return { stack: s, back: false };
}

/** Lưu/đọc vị trí cuộn theo hash (giới hạn số mục để không phình bộ nhớ). */
export function createScrollStore(max = 40) {
  const map = new Map();
  return {
    save(hash, y) {
      if (!hash) return;
      map.delete(hash);
      map.set(hash, Math.max(0, Math.round(Number(y) || 0)));
      while (map.size > max) map.delete(map.keys().next().value);
    },
    get(hash) { return map.has(hash) ? map.get(hash) : null; },
    size() { return map.size; },
  };
}

/**
 * Khôi phục vị trí cuộn: nội dung có thể vẽ trễ (tải dữ liệu) nên thử lại tới khi trang đủ cao.
 * @param {number} y
 * @param {{ win?: Window, doc?: Document, tries?: number, delay?: number }} [opts]
 */
export function restoreScroll(y, { win = (typeof window !== 'undefined' ? window : null), doc = (typeof document !== 'undefined' ? document : null), tries = 12, delay = 80 } = {}) {
  if (!win || !doc || !(y > 0)) return;
  let n = 0;
  const attempt = () => {
    n += 1;
    const maxY = Math.max(0, (doc.documentElement?.scrollHeight || 0) - (win.innerHeight || 0));
    win.scrollTo(0, Math.min(y, maxY));
    if (maxY + 2 < y && n < tries) setTimeout(attempt, delay);
  };
  (win.requestAnimationFrame || ((f) => setTimeout(f, 0)))(attempt);
}
