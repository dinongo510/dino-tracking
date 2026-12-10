// DINO-044 — Hàm thuần tính bố cục Trang chủ khách (gọn 6 khối, việc tiếp theo lên đầu)
import { pickNext } from './plan.js';

export const INSTALL_TIP_DISMISSED_KEY = 'dcoach_install_tip_dismissed';

export function isStandaloneDisplay(win = globalThis.window) {
  if (!win) return false;
  try {
    if (win.navigator?.standalone === true) return true;
    if (typeof win.matchMedia === 'function' && win.matchMedia('(display-mode: standalone)')?.matches) {
      return true;
    }
  } catch { /* */ }
  return false;
}

export function isInstallTipDismissed(store = globalThis.localStorage) {
  try { return store?.getItem?.(INSTALL_TIP_DISMISSED_KEY) === '1'; } catch { return false; }
}

export function dismissInstallTip(store = globalThis.localStorage) {
  try { store?.setItem?.(INSTALL_TIP_DISMISSED_KEY, '1'); } catch { /* */ }
}

export function shouldShowInstallTip({ standalone = false, dismissed = false } = {}) {
  return !standalone && !dismissed;
}

/** Gom danh sách mọi buổi ĐÃ XONG hôm nay (lịch + tự do), kèm thời lượng nếu có. */
export function collectTodayDone({
  sessions = [],
  adhocToday = [],
  doneIds = new Set(),
  feedback = [],
  today,
} = {}) {
  const doneSet = doneIds instanceof Set ? doneIds : new Set(doneIds || []);
  const durById = new Map();
  for (const fb of feedback || []) {
    if (fb?.session_id && fb.duration_min != null && Number(fb.duration_min) > 0) {
      durById.set(fb.session_id, Math.round(Number(fb.duration_min)));
    }
  }

  const seen = new Set();
  const items = [];
  const pushItem = (s, isAdhoc) => {
    if (!s || !s.id || seen.has(s.id) || !doneSet.has(s.id)) return;
    seen.add(s.id);
    items.push({
      id: s.id,
      title: s.title || (isAdhoc ? 'Buổi tự do' : 'Buổi tập'),
      session_type: s.session_type || 'strength',
      adhoc: Boolean(isAdhoc || s.adhoc),
      durationMin: durById.get(s.id) ?? null,
    });
  };

  for (const s of sessions || []) {
    if (s?.scheduled_on === today && !s.adhoc) pushItem(s, false);
  }
  for (const s of adhocToday || []) {
    pushItem(s, true);
  }

  return { count: items.length, items };
}

/**
 * Chọn thẻ Hero (việc tiếp theo) trên Trang chủ:
 * 1. Buổi lịch hôm nay chưa xong ('today')
 * 2. Buổi lỡ trong tuần cần tập bù ('makeup')
 * 3. Buổi tự do hôm nay chưa xong ('adhoc')
 * 4. Hôm nay đã xong hết -> Buổi kế tiếp trong lịch ('upcoming')
 * 5. Không có buổi nào -> empty state ('empty', doneToday phản ánh cả adhoc)
 */
export function pickHomeHero({
  sessions = [],
  adhocToday = [],
  doneIds = new Set(),
  today,
  next = null,
} = {}) {
  const doneSet = doneIds instanceof Set ? doneIds : new Set(doneIds || []);
  const nx = next || pickNext(sessions, doneSet, today);
  const pendingAdhoc = (adhocToday || []).filter((s) => s && s.id && !doneSet.has(s.id));
  const doneAdhocToday = (adhocToday || []).some((s) => s && s.id && doneSet.has(s.id));
  const doneToday = Boolean(nx.doneToday || doneAdhocToday);

  if (nx.main && nx.kind === 'today') {
    return {
      kind: 'today',
      isAdhoc: false,
      session: nx.main,
      otherMissed: (nx.missed || []).filter((s) => s.id !== nx.main.id),
      pendingAdhoc,
      ctaLabel: 'Bắt đầu tập',
      canEdit: false,
      doneToday,
      hasTodaysScheduled: nx.todays.length > 0,
      hasAnySessions: sessions.length > 0,
    };
  }

  if (nx.main && nx.kind === 'makeup') {
    return {
      kind: 'makeup',
      isAdhoc: false,
      session: nx.main,
      otherMissed: [],
      pendingAdhoc,
      ctaLabel: 'Bắt đầu tập',
      canEdit: false,
      doneToday,
      hasTodaysScheduled: nx.todays.length > 0,
      hasAnySessions: sessions.length > 0,
    };
  }

  if (pendingAdhoc.length > 0) {
    return {
      kind: 'adhoc',
      isAdhoc: true,
      session: pendingAdhoc[0],
      otherMissed: [],
      pendingAdhoc: pendingAdhoc.slice(1),
      ctaLabel: 'Vào tập ngay',
      canEdit: true,
      doneToday,
      hasTodaysScheduled: nx.todays.length > 0,
      hasAnySessions: sessions.length > 0,
    };
  }

  if (nx.main && nx.kind === 'upcoming') {
    return {
      kind: 'upcoming',
      isAdhoc: false,
      session: nx.main,
      otherMissed: [],
      pendingAdhoc: [],
      ctaLabel: 'Xem trước buổi tập',
      canEdit: false,
      doneToday,
      hasTodaysScheduled: nx.todays.length > 0,
      hasAnySessions: sessions.length > 0,
    };
  }

  return {
    kind: 'empty',
    isAdhoc: false,
    session: null,
    otherMissed: [],
    pendingAdhoc: [],
    ctaLabel: '',
    canEdit: false,
    doneToday,
    hasTodaysScheduled: false,
    hasAnySessions: sessions.length > 0,
  };
}

/**
 * Gom tối đa 5 việc cần làm vào 1 thẻ "Việc cần bạn" theo đúng thứ tự ưu tiên:
 * 1. Check-in tuần
 * 2. Coach trả lời check-in
 * 3. Coach nhắn
 * 4. Báo cáo giai đoạn
 * 5. Gói tập sắp hết hạn / quá hạn
 */
export function collectTodo({
  ciWeek = null,
  lastReply = null,
  msgs = [],
  showReport = false,
  curPhase = null,
  review = null,
  pkgSt = null,
  lockState = null,
  curPkg = null,
} = {}) {
  const items = [];

  if (ciWeek) {
    items.push({
      id: 'checkin',
      icon: 'plan',
      title: `Check-in tuần ${ciWeek.slice(8, 10)}/${ciWeek.slice(5, 7)}`,
      sub: '~1 phút · gửi số đo và phục hồi',
      href: `#/client/checkin?w=${ciWeek}`,
      isNew: false,
      badge: null,
    });
  }

  if (lastReply) {
    items.push({
      id: 'checkin_reply',
      icon: 'inbox',
      title: 'Coach đã trả lời check-in',
      sub: String(lastReply.coach_reply || '').trim(),
      href: `#/client/checkin?w=${lastReply.week_start}`,
      isNew: true,
      badge: null,
    });
  }

  if (Array.isArray(msgs) && msgs.length > 0) {
    items.push({
      id: 'coach_msg',
      icon: 'inbox',
      title: 'Coach nhắn',
      sub: String(msgs[0]?.body || '').trim(),
      href: `#/client/session/${msgs[0]?.context_id || ''}`,
      isNew: true,
      badge: String(msgs.length),
    });
  }

  if (showReport && curPhase?.id) {
    items.push({
      id: 'phase_report',
      icon: 'check',
      title: `Báo cáo giai đoạn · ${curPhase.name || ''}`.trim(),
      sub: review?.coach_agreed_at ? 'Coach đã viết tóm tắt, chờ bạn xác nhận' : 'Xem tổng kết cuối giai đoạn',
      href: `#/phase/${curPhase.id}`,
      isNew: Boolean(review?.coach_agreed_at),
      badge: null,
    });
  }

  const graceLeft = lockState?.graceLeft;
  const warnMsg = pkgSt && !pkgSt.ended && Array.isArray(pkgSt.warn) && pkgSt.warn.length ? pkgSt.warn[0] : null;
  if (graceLeft) {
    items.push({
      id: 'package_warn',
      icon: 'alert',
      title: `Gói tập hết hạn · khóa sau ${graceLeft} ngày`,
      sub: 'Liên hệ Coach hoặc xem chi tiết trong Hồ sơ',
      href: '#/client/profile',
      isNew: true,
      badge: null,
      urgent: true,
    });
  } else if (warnMsg) {
    items.push({
      id: 'package_warn',
      icon: 'alert',
      title: `Gói tập ${warnMsg}`,
      sub: curPkg?.name ? `${curPkg.name} · xem trong Hồ sơ` : 'Xem chi tiết gói tập trong Hồ sơ',
      href: '#/client/profile',
      isNew: true,
      badge: null,
      urgent: true,
    });
  }

  return items;
}
