// Pure cron target builders (DINO-025b + DINO-041) — dễ unit test không cần gọi mạng

export interface SessionRow {
  id: string;
  client_id: string;
  phase_id: string | null;
  title: string | null;
  adhoc?: boolean | null;
}

export interface PhaseRow {
  id: string;
  status: string;
}

export interface FeedbackRow {
  session_id: string;
  completed: boolean | null;
}

export interface ClientProfileRow {
  id: string;
  role?: string | null;
  status?: string | null;
  coach_id?: string | null;
}

export interface CheckinRow {
  client_id: string;
  week_start: string;
}

export interface CronTarget {
  userId: string;
  kind: 'morning' | 'checkin';
  refKey: string;
  notificationRefId?: string | null;
  payload: { title: string; body: string; url: string; tag: string };
}

export function buildMorningTargets(
  todayVN: string,
  sessions: SessionRow[],
  phases: PhaseRow[],
  feedbacks: FeedbackRow[],
  profiles: ClientProfileRow[],
): CronTarget[] {
  const pubPhases = new Set(phases.filter((p) => p.status !== 'draft').map((p) => p.id));
  const doneSessions = new Set(feedbacks.filter((f) => f.completed).map((f) => f.session_id));
  const activeClients = new Set(
    profiles.filter((p) => p.role === 'client' && p.status === 'active').map((p) => p.id),
  );

  const byClient = new Map<string, SessionRow>();
  for (const s of sessions) {
    if (!activeClients.has(s.client_id)) continue;
    if (doneSessions.has(s.id)) continue;
    if (!s.adhoc && s.phase_id && !pubPhases.has(s.phase_id)) continue;
    if (!byClient.has(s.client_id)) byClient.set(s.client_id, s);
  }

  const out: CronTarget[] = [];
  for (const [clientId, sess] of byClient.entries()) {
    const titleText = String(sess.title || 'tập').trim() || 'tập';
    out.push({
      userId: clientId,
      kind: 'morning',
      refKey: todayVN,
      notificationRefId: sess.id,
      payload: {
        title: 'Buổi tập hôm nay',
        body: `Hôm nay bạn có buổi ${titleText}. Lên đồ thôi!`,
        url: '/coach/#/client',
        tag: `morning-${todayVN}`,
      },
    });
  }
  return out;
}

export function buildCheckinTargets(
  isoWeekKey: string,
  profiles: ClientProfileRow[],
  checkinsThisWeek: CheckinRow[],
): CronTarget[] {
  const sentClients = new Set(checkinsThisWeek.map((c) => c.client_id));
  const out: CronTarget[] = [];
  for (const p of profiles) {
    if (p.role !== 'client' || p.status !== 'active' || !p.coach_id) continue;
    if (sentClients.has(p.id)) continue;
    out.push({
      userId: p.id,
      kind: 'checkin',
      refKey: isoWeekKey,
      notificationRefId: null,
      payload: {
        title: 'Nhắc check-in cuối tuần',
        body: 'Chủ nhật rồi, gửi check-in tuần cho Coach Dino nhé',
        url: '/coach/#/client/checkin',
        tag: `checkin-${isoWeekKey}`,
      },
    });
  }
  return out;
}
