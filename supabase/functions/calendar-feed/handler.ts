// Handler thuần của calendar-feed — unit-test trực tiếp bằng Node, dùng chung với Deno Edge Function index.ts
import { addDaysISO, buildIcsCalendar, vnTodayISO, type CalendarSession } from './ics.ts';

export interface FeedRecord {
  client_id: string;
  train_time?: string | null;
  duration_min?: number | null;
  alarm_min?: number | null;
}

export interface FeedDeps {
  findFeedByHash(tokenHash: string): Promise<FeedRecord | null>;
  listUpcomingSessions(clientId: string, startISO: string, endISO: string): Promise<CalendarSession[]>;
  touchLastFetched(clientId: string, fetchedAtISO: string): Promise<void>;
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function handleCalendarFeedRequest(
  { token, appUrl = 'https://dino-tracking-six.vercel.app/coach/', now = new Date() }: {
    token: string | null | undefined;
    appUrl?: string;
    now?: Date;
  },
  deps: FeedDeps,
): Promise<{ status: number; headers: Record<string, string>; body: string }> {
  const clean = String(token || '').trim();
  if (!clean || clean.length < 16 || clean.length > 256) {
    return { status: 404, headers: { 'Cache-Control': 'no-store' }, body: '' };
  }

  const hash = await sha256Hex(clean);
  const feed = await deps.findFeedByHash(hash);
  if (!feed || !feed.client_id) {
    return { status: 404, headers: { 'Cache-Control': 'no-store' }, body: '' };
  }

  const startISO = vnTodayISO(now);
  const endISO = addDaysISO(startISO, 8 * 7 - 1);
  const sessions = await deps.listUpcomingSessions(feed.client_id, startISO, endISO);
  await deps.touchLastFetched(feed.client_id, now.toISOString()).catch(() => {});

  const ics = buildIcsCalendar({
    sessions,
    trainTime: String(feed.train_time || '18:00').slice(0, 5),
    durationMin: Number(feed.duration_min ?? 60),
    alarmMin: Number(feed.alarm_min ?? 30),
    appUrl,
    weeksAhead: 8,
    now,
  });

  return {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
    body: ics,
  };
}
