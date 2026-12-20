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

export function emitBadgeRefresh() {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('dino:badge-refresh'));
    }
  } catch { /* */ }
}

let pendingRefresh = null;

/**
 * DINO-069: Tính và cập nhật App Badge theo vai trò khi app đổi visibility / sau khi đánh dấu đã xem.
 */
export async function refreshAppBadgeForProfile(profile, nav = (typeof navigator !== 'undefined' ? navigator : null)) {
  if (!profile?.id) return updateAppBadge(0, nav);
  if (pendingRefresh) return pendingRefresh;
  pendingRefresh = (async () => {
    try {
      if (profile.role === 'coach') {
        const { collectInbox } = await import('../views/coach/inbox.js');
        const D = await collectInbox(profile);
        return updateAppBadge(computeBadgeCount({ role: 'coach', inboxCount: D?.badgeCount || 0 }), nav);
      }
      const [{ sb }, { todayISO }, { unreadBySession }] = await Promise.all([
        import('../supabaseClient.js'),
        import('./plan.js'),
        import('./logStore.js'),
      ]);
      const db = await sb();
      const today = todayISO();
      const [{ data: todaySess }, unreadMap] = await Promise.all([
        db.from('sessions').select('id, adhoc, phase_id').eq('client_id', profile.id).eq('scheduled_on', today),
        unreadBySession(profile.id, profile.id, 'session').catch(() => ({})),
      ]);
      const planned = (todaySess || []).filter((s) => !s.adhoc);
      let hasTodayUnfinishedSession = false;
      if (planned.length) {
        const { data: fbs } = await db.from('session_feedback').select('session_id, completed').in('session_id', planned.map((s) => s.id));
        const done = new Set((fbs || []).filter((f) => f.completed).map((f) => f.session_id));
        hasTodayUnfinishedSession = planned.some((s) => !done.has(s.id));
      }
      const hasUnreadMessages = Object.keys(unreadMap || {}).length > 0;
      return updateAppBadge(computeBadgeCount({ role: 'client', hasTodayUnfinishedSession, hasUnreadMessages }), nav);
    } catch {
      return { supported: false, count: 0 };
    } finally {
      pendingRefresh = null;
    }
  })();
  return pendingRefresh;
}
