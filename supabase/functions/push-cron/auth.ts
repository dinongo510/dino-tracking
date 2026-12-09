// DINO-042 — Pure auth helper cho push-cron (unit-testable không cần mạng)

export function extractCronSecret(headers: { get(name: string): string | null } | null | undefined): string {
  if (!headers || typeof headers.get !== 'function') return '';
  return String(headers.get('x-cron-secret') || '').trim();
}

export async function authorizeCronRequest(
  secret: string,
  verifyFn: (pSecret: string) => Promise<boolean>,
): Promise<{ ok: true } | { ok: false; status: 401; error: 'unauthorized' }> {
  const clean = String(secret || '').trim();
  if (clean.length < 32) {
    return { ok: false, status: 401, error: 'unauthorized' };
  }
  try {
    const valid = await verifyFn(clean);
    if (valid === true) return { ok: true };
  } catch {
    return { ok: false, status: 401, error: 'unauthorized' };
  }
  return { ok: false, status: 401, error: 'unauthorized' };
}
