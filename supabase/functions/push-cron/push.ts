// DINO-025b + DINO-041 — Shared Web Push & In-App Notification helper
// (phải giống hệt giữa _shared/push.ts, push-notify/push.ts, push-cron/push.ts)
import webpush from 'npm:web-push@3';

export const PUSH_TTL_SEC = 12 * 3600;
export const MAX_PAYLOAD_BYTES = 2048;
export const MAX_BODY_CHARS = 100;
export const NOTIFICATION_DEDUP_MS = 10 * 60 * 1000;
export const NOTIFICATION_RETENTION_DAYS = 90;

export const PREF_BY_KIND: Record<string, string> = {
  coach_msg: 'coach_msg',
  new_plan: 'new_plan',
  assessment_requested: 'new_plan',
  assessment_confirmed: 'new_plan',
  monthly_report: 'new_plan',
  morning: 'workout_reminder',
  checkin: 'checkin_reminder',
  client_msg: 'client_activity',
  delete_request: 'client_activity',
  session_done: 'client_activity',
  checkin_sent: 'client_activity',
  assessment_submitted: 'client_activity',
};

export function prefColumnForKind(kind: string): string | null {
  return PREF_BY_KIND[kind] || null;
}

export function vnDateISO(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

export function vnMondayISO(now: Date = new Date()): string {
  const vnMs = now.getTime() + 7 * 3600 * 1000;
  const d = new Date(vnMs);
  const dow = (d.getUTCDay() + 6) % 7; // Mon = 0 .. Sun = 6
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow));
  return mon.toISOString().slice(0, 10);
}

export function vnIsoWeekKey(now: Date = new Date()): string {
  const vnMs = now.getTime() + 7 * 3600 * 1000;
  const d = new Date(vnMs);
  const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function shortDisplayName(fullName?: string | null): string {
  const clean = String(fullName || '').trim();
  if (!clean) return 'Khách';
  const parts = clean.split(/\s+/).filter(Boolean);
  return parts.length <= 2 ? parts.join(' ') : parts.slice(-2).join(' ');
}

export function truncateText(text: string, maxChars: number): string {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxChars) return s;
  if (maxChars <= 1) return s.slice(0, maxChars);
  return `${s.slice(0, maxChars - 1).trimEnd()}…`;
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

export function toHashRoute(url?: string): string {
  const u = String(url || '').trim();
  if (!u) return '#/client';
  if (u.startsWith('#')) return u;
  const idx = u.indexOf('#');
  if (idx >= 0) return u.slice(idx);
  return '#/client';
}

export interface PushPayloadInput {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  kind?: string;
  refId?: string | null;
  badge?: number;
  badgeDelta?: number;
  badge_delta?: number;
}

export function normalizePushUrl(url?: string): string {
  const u = String(url || '').trim();
  if (u.startsWith('/coach/#')) return u;
  if (u.startsWith('#')) return `/coach/${u}`;
  if (u.startsWith('/coach/')) return u;
  return '/coach/#/client';
}

export function buildPushPayload(input: PushPayloadInput): PushPayloadInput {
  const out: PushPayloadInput = {
    title: truncateText(input.title || 'DINOMET', 80),
    body: truncateText(input.body || '', MAX_BODY_CHARS),
    url: normalizePushUrl(input.url),
    tag: String(input.tag || 'dinomet').slice(0, 64),
  };
  if (input.kind) out.kind = String(input.kind).slice(0, 48);
  if (input.refId && isUuid(input.refId)) out.refId = input.refId.trim();
  if (typeof input.badge === 'number' && Number.isFinite(input.badge)) {
    out.badge = Math.max(0, Math.floor(input.badge));
  } else {
    const rawDelta = input.badgeDelta ?? input.badge_delta;
    if (typeof rawDelta === 'number' && Number.isFinite(rawDelta) && rawDelta > 0) {
      out.badge_delta = Math.floor(rawDelta);
    }
  }
  const enc = new TextEncoder();
  while (enc.encode(JSON.stringify(out)).length > MAX_PAYLOAD_BYTES && out.body.length > 10) {
    out.body = truncateText(out.body, Math.floor(out.body.length * 0.8));
  }
  if (enc.encode(JSON.stringify(out)).length > MAX_PAYLOAD_BYTES) {
    out.title = truncateText(out.title, 32);
    out.body = truncateText(out.body, 32);
  }
  return out;
}

export interface VapidEnv {
  VAPID_SUBJECT?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
}

export function parseVapidEnv(env: VapidEnv): {
  ok: true;
  subject: string;
  publicKey: string;
  privateKey: string;
} | { ok: false; error: 'push_not_configured' } {
  const publicKey = (env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (env.VAPID_PRIVATE_KEY || '').trim();
  if (!publicKey || !privateKey) {
    return { ok: false, error: 'push_not_configured' };
  }
  const subject = (env.VAPID_SUBJECT || '').trim() || 'mailto:dinocoach@dinomet.app';
  return { ok: true, subject, publicKey, privateKey };
}

// deno-lint-ignore no-explicit-any
export type ServiceClientLike = any;

export interface WebPushLike {
  setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  sendNotification(
    sub: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    opts?: { TTL?: number },
  ): Promise<unknown>;
}

/**
 * Ghi 1 dòng vào public.notifications (kể cả khi user chưa bật push),
 * chống trùng cùng kind + ref_id trong vòng 10 phút.
 */
export async function recordNotification(
  service: ServiceClientLike,
  input: {
    userId: string;
    kind: string;
    title: string;
    body?: string;
    link?: string;
    refId?: string | null;
    nowMs?: number;
  },
): Promise<{ inserted: boolean; skipped?: string; error?: string }> {
  const kind = String(input.kind || '').trim();
  if (!input.userId || !kind || kind === 'test_push') {
    return { inserted: false, skipped: 'ignored_kind' };
  }
  if (typeof service?.from !== 'function') {
    return { inserted: false, skipped: 'no_client' };
  }

  const cleanRefId = isUuid(input.refId) ? String(input.refId).trim() : null;
  const cleanTitle = truncateText(input.title || 'DINOMET', 120);
  const cleanBody = truncateText(input.body || '', 500);
  const cleanLink = toHashRoute(input.link);
  const nowMs = Number.isFinite(input.nowMs) ? Number(input.nowMs) : Date.now();
  const cutoffIso = new Date(nowMs - NOTIFICATION_DEDUP_MS).toISOString();

  try {
    let q = service
      .from('notifications')
      .select('id, created_at, ref_id, title')
      .eq('user_id', input.userId)
      .eq('kind', kind);
    if (typeof q?.gte === 'function') q = q.gte('created_at', cutoffIso);
    if (cleanRefId) {
      if (typeof q?.eq === 'function') q = q.eq('ref_id', cleanRefId);
    } else if (typeof q?.is === 'function') {
      q = q.is('ref_id', null).eq('title', cleanTitle);
    }
    if (typeof q?.limit === 'function') q = q.limit(5);

    const { data: existing, error: selErr } = await q;
    if (selErr) {
      return { inserted: false, error: selErr.code || 'check_failed' };
    }
    if (Array.isArray(existing)) {
      const hit = existing.some((row: { created_at?: string; ref_id?: string | null; title?: string }) => {
        if (row.created_at && row.created_at < cutoffIso) return false;
        if (cleanRefId) return row.ref_id === cleanRefId;
        return !row.ref_id && row.title === cleanTitle;
      });
      if (hit) return { inserted: false, skipped: 'dedup_10m' };
    }

    const { error: insErr } = await service.from('notifications').insert({
      user_id: input.userId,
      kind,
      title: cleanTitle,
      body: cleanBody,
      link: cleanLink,
      ref_id: cleanRefId,
    });
    if (insErr) {
      return { inserted: false, error: insErr.code || 'insert_failed' };
    }
    return { inserted: true };
  } catch {
    return { inserted: false, error: 'unexpected' };
  }
}

const COACH_BADGE_KINDS = new Set([
  'client_msg',
  'delete_request',
  'session_done',
  'checkin_sent',
  'assessment_submitted',
]);
const CLIENT_BADGE_KINDS = new Set([
  'coach_msg',
  'new_plan',
  'morning',
  'checkin',
  'coach_broadcast',
  'assessment_confirmed',
  'monthly_report',
]);

async function safeSelectList(promiseLike: Promise<{ data?: unknown[] | null; error?: unknown }>): Promise<unknown[]> {
  try {
    const res = await promiseLike;
    return (!res?.error && Array.isArray(res?.data)) ? res.data : [];
  } catch {
    return [];
  }
}

/**
 * DINO-069: Tính badge (hoặc badge_delta: 1 nếu thiếu ngữ cảnh đầy đủ) để SW cập nhật cả khi app đóng.
 */
export async function computePushBadgeForRecipient(
  service: ServiceClientLike,
  userId: string,
  kind: string,
): Promise<{ badge?: number; badgeDelta?: number }> {
  if (!userId || typeof service?.from !== 'function') return { badgeDelta: 1 };
  let roleHint: 'coach' | 'client' | null = COACH_BADGE_KINDS.has(kind)
    ? 'coach'
    : (CLIENT_BADGE_KINDS.has(kind) ? 'client' : null);

  if (!roleHint) {
    const profs = await safeSelectList(service.from('profiles').select('id, role').eq('id', userId));
    const p = profs[0] as { role?: string } | undefined;
    roleHint = p?.role === 'coach' ? 'coach' : 'client';
  }

  if (roleHint === 'client') {
    const today = vnDateISO();
    const [sessions, unreadMsgs] = await Promise.all([
      safeSelectList(service.from('sessions').select('id').eq('client_id', userId).eq('scheduled_on', today)),
      safeSelectList(service.from('messages').select('id').eq('client_id', userId).neq('author_id', userId).is('read_at', null)),
    ]);
    const sIds = (sessions as { id?: string }[]).map((s) => s.id).filter(Boolean) as string[];
    let hasTodayUnfinished = false;
    if (sIds.length) {
      const fbs = await safeSelectList(
        service.from('session_feedback').select('session_id, completed').in('session_id', sIds),
      ) as { session_id?: string; completed?: boolean }[];
      const done = new Set(fbs.filter((f) => f.completed).map((f) => f.session_id));
      hasTodayUnfinished = sIds.some((id) => !done.has(id));
    }
    const n = (hasTodayUnfinished || unreadMsgs.length > 0 || (kind && kind !== 'test_push')) ? 1 : 0;
    return { badge: n };
  }

  try {
    const [alerts, checkins, msgs, fbs] = await Promise.all([
      safeSelectList(service.from('alerts').select('id, client_id').is('resolved_at', null)),
      safeSelectList(service.from('weekly_checkins').select('id, client_id').is('coach_reply', null)),
      safeSelectList(service.from('messages').select('context_id, client_id').neq('author_id', userId).is('read_at', null)),
      safeSelectList(service.from('session_feedback').select('session_id, client_id').eq('coach_reviewed', false)),
    ]);
    const aCount = (alerts as { client_id?: string }[]).filter((a) => a.client_id !== userId).length;
    const cCount = (checkins as { client_id?: string }[]).filter((c) => c.client_id !== userId).length;
    const mThreads = new Set((msgs as { context_id?: string; client_id?: string }[]).filter((m) => m.client_id !== userId).map((m) => m.context_id || m.client_id)).size;
    const fbCount = (fbs as { client_id?: string }[]).filter((f) => f.client_id !== userId).length;
    const total = aCount + cCount + mThreads + fbCount;
    if (total > 0) return { badge: total };
  } catch { /* fallback below */ }
  return { badgeDelta: 1 };
}

export async function sendToUser(
  service: ServiceClientLike,
  userId: string,
  kind: string,
  refKey: string,
  payloadInput: PushPayloadInput,
  opts: {
    env?: VapidEnv;
    webpush?: WebPushLike;
    skipNotification?: boolean;
    notificationKind?: string;
    notificationRefId?: string | null;
    notificationLink?: string;
  } = {},
): Promise<{
  ok: boolean;
  sent: number;
  skipped?: string;
  error?: string;
}> {
  if (!opts.skipNotification && kind !== 'test_push') {
    await recordNotification(service, {
      userId,
      kind: opts.notificationKind || kind,
      title: payloadInput.title,
      body: payloadInput.body,
      link: opts.notificationLink || payloadInput.url,
      refId: opts.notificationRefId !== undefined ? opts.notificationRefId : refKey,
    });
  }

  const env = opts.env || (typeof Deno !== 'undefined' ? {
    VAPID_SUBJECT: Deno.env.get('VAPID_SUBJECT'),
    VAPID_PUBLIC_KEY: Deno.env.get('VAPID_PUBLIC_KEY'),
    VAPID_PRIVATE_KEY: Deno.env.get('VAPID_PRIVATE_KEY'),
  } : {});
  const vapid = parseVapidEnv(env);
  if (!vapid.ok) {
    return { ok: false, sent: 0, error: vapid.error };
  }

  const prefCol = prefColumnForKind(kind);
  if (prefCol) {
    const { data: prefRow } = await service
      .from('push_prefs')
      .select(prefCol)
      .eq('user_id', userId)
      .maybeSingle();
    if (prefRow && prefRow[prefCol] === false) {
      return { ok: true, sent: 0, skipped: 'pref_disabled' };
    }
  }

  const { error: logErr } = await service
    .from('push_log')
    .insert({ user_id: userId, kind, ref_key: refKey });
  if (logErr) {
    if (logErr.code === '23505' || /duplicate/i.test(String(logErr.message || ''))) {
      return { ok: true, sent: 0, skipped: 'duplicate' };
    }
    console.error('push_log insert error', logErr.code || 'unknown');
    return { ok: false, sent: 0, error: 'log_failed' };
  }

  const { data: subs, error: subErr } = await service
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', userId);
  if (subErr || !subs || !subs.length) {
    return { ok: true, sent: 0, skipped: 'no_subscriptions' };
  }

  const wp: WebPushLike = opts.webpush || webpush;
  wp.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const badgeInfo = (typeof payloadInput.badge === 'number' || typeof payloadInput.badgeDelta === 'number' || typeof payloadInput.badge_delta === 'number')
    ? {}
    : await computePushBadgeForRecipient(service, userId, opts.notificationKind || kind).catch(() => ({ badgeDelta: 1 }));
  const payloadStr = JSON.stringify(buildPushPayload({
    ...payloadInput,
    ...badgeInfo,
    kind: payloadInput.kind || opts.notificationKind || kind,
    refId: payloadInput.refId !== undefined
      ? payloadInput.refId
      : (opts.notificationRefId !== undefined ? opts.notificationRefId : refKey),
  }));

  let sent = 0;
  for (const s of subs) {
    try {
      await wp.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        payloadStr,
        { TTL: PUSH_TTL_SEC },
      );
      sent += 1;
      await service
        .from('push_subscriptions')
        .update({ last_ok_at: new Date().toISOString() })
        .eq('id', s.id);
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number })?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await service.from('push_subscriptions').delete().eq('id', s.id);
      } else {
        console.error('webpush send failed', statusCode || 'unknown');
      }
    }
  }
  return { ok: true, sent };
}
