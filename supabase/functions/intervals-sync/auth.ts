// DINO-042 — Pure auth & rate-limit helpers cho intervals-sync (unit-testable không cần mạng)

export const SYNC_USER_COOLDOWN_MS = 2 * 60 * 1000;

export function extractBearerToken(header: string | null | undefined): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(String(header || '').trim());
  return m ? m[1].trim() : null;
}

export function isSyncRateLimited(
  lastSyncedIso: string | null | undefined,
  nowMs: number = Date.now(),
  cooldownMs: number = SYNC_USER_COOLDOWN_MS,
): boolean {
  if (!lastSyncedIso) return false;
  const t = Date.parse(lastSyncedIso);
  if (!Number.isFinite(t)) return false;
  return (nowMs - t) < cooldownMs;
}

export type SyncAuthResult =
  | { ok: true; mode: 'cron'; userId: null }
  | { ok: true; mode: 'user'; userId: string }
  | { ok: false; status: 401; error: 'unauthorized' };

export async function authorizeIntervalsSync(opts: {
  cronSecret: string;
  authHeader: string | null | undefined;
  verifyCronSecret: (secret: string) => Promise<boolean>;
  getUserByJwt: (token: string) => Promise<{ id?: string | null } | null>;
}): Promise<SyncAuthResult> {
  const secret = String(opts.cronSecret || '').trim();
  if (secret.length > 0) {
    if (secret.length < 32) {
      return { ok: false, status: 401, error: 'unauthorized' };
    }
    try {
      const ok = await opts.verifyCronSecret(secret);
      if (ok === true) return { ok: true, mode: 'cron', userId: null };
    } catch {
      return { ok: false, status: 401, error: 'unauthorized' };
    }
    return { ok: false, status: 401, error: 'unauthorized' };
  }

  const token = extractBearerToken(opts.authHeader);
  if (!token) {
    return { ok: false, status: 401, error: 'unauthorized' };
  }
  try {
    const user = await opts.getUserByJwt(token);
    if (user?.id) {
      return { ok: true, mode: 'user', userId: user.id };
    }
  } catch {
    return { ok: false, status: 401, error: 'unauthorized' };
  }
  return { ok: false, status: 401, error: 'unauthorized' };
}
