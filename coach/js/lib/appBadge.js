// DINO-068 — PWA App Badging API (feature-detect, xóa badge khi về 0)

export function computeBadgeCount({
  role = 'client',
  inboxCount = 0,
  hasTodayUnfinishedSession = false,
  hasUnreadMessages = false,
} = {}) {
  if (role === 'coach') {
    const n = Math.floor(Number(inboxCount) || 0);
    return n > 0 ? n : 0;
  }
  if (role === 'client') {
    return (hasTodayUnfinishedSession || hasUnreadMessages) ? 1 : 0;
  }
  return 0;
}

export function updateAppBadge(count, nav = (typeof navigator !== 'undefined' ? navigator : null)) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (!nav) return { supported: false, count: n };
  try {
    if (n > 0 && typeof nav.setAppBadge === 'function') {
      Promise.resolve(nav.setAppBadge(n)).catch(() => {});
      return { supported: true, count: n };
    }
    if (n === 0) {
      if (typeof nav.clearAppBadge === 'function') {
        Promise.resolve(nav.clearAppBadge()).catch(() => {});
        return { supported: true, count: 0 };
      }
      if (typeof nav.setAppBadge === 'function') {
        Promise.resolve(nav.setAppBadge(0)).catch(() => {});
        return { supported: true, count: 0 };
      }
    }
  } catch { /* bỏ qua trên trình duyệt không hỗ trợ */ }
  return { supported: false, count: n };
}
