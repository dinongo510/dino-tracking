// DINO-025b — Shared Web Push helper (phải giống hệt giữa _shared/push.ts, push-notify/push.ts, push-cron/push.ts)
import webpush from 'npm:web-push@3';

export const PUSH_TTL_SEC = 12 * 3600;
export const MAX_PAYLOAD_BYTES = 2048;
export const MAX_BODY_CHARS = 100;

export const PREF_BY_KIND: Record<string, string> = {
  coach_msg: 'coach_msg',
  new_plan: 'new_plan',
  morning: 'workout_reminder',
  checkin: 'checkin_reminder',
  client_msg: 'client_activity',
  session_done: 'client_activity',
  checkin_sent: 'client_activity',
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

export interface PushPayloadInput {
  title: string;
  body: string;
  url?: string;
  tag?: string;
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

export async function sendToUser(
  service: ServiceClientLike,
  userId: string,
  kind: string,
  refKey: string,
  payloadInput: PushPayloadInput,
  opts: { env?: VapidEnv; webpush?: WebPushLike } = {},
): Promise<{
  ok: boolean;
  sent: number;
  skipped?: string;
  error?: string;
}> {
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
  const payloadStr = JSON.stringify(buildPushPayload(payloadInput));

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
