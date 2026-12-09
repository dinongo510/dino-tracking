// DINO-025b + DINO-041 — Supabase Edge Function: push-notify (verify_jwt mặc định)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { sendToUser } from './push.ts';
import { resolveNotification } from './logic.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function extractBearerToken(header: string): string | null {
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m ? m[1].trim() : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json(500, { error: 'server_misconfigured' });
  }

  const authHeader = req.headers.get('Authorization') || '';
  const token = extractBearerToken(authHeader);
  if (!token) return json(401, { error: 'unauthorized' });

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser(token);
  const user = authData?.user;
  if (authErr || !user) return json(401, { error: 'unauthorized' });

  let body: { kind?: unknown; ref_id?: unknown } = {};
  try { body = await req.json(); } catch { return json(400, { error: 'invalid_payload' }); }
  const kind = typeof body.kind === 'string' ? body.kind.trim() : '';
  const refId = typeof body.ref_id === 'string' ? body.ref_id.trim() : '';

  const resolved = await resolveNotification(userClient, user.id, kind, refId);
  if (!resolved.ok) return json(resolved.status, { error: resolved.error });

  const serviceClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // Chống spam: tối đa 30 lần/giờ cho mỗi người gọi
  const oneHourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count } = await serviceClient
    .from('push_log')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('kind', 'caller_rate')
    .gte('sent_at', oneHourAgo);
  if ((count ?? 0) >= 30) {
    return json(429, { error: 'rate_limited' });
  }
  await serviceClient.from('push_log').insert({
    user_id: user.id,
    kind: 'caller_rate',
    ref_key: `${kind}:${refId}:${crypto.randomUUID()}`,
  });

  const recipients = resolved.recipientIds?.length ? resolved.recipientIds : [resolved.recipientId];
  let totalSent = 0;
  let lastSkipped: string | null = null;
  for (const uid of recipients) {
    const res = await sendToUser(serviceClient, uid, kind, refId, resolved.payload, {
      skipNotification: resolved.skipNotification,
      notificationKind: resolved.notificationKind,
      notificationRefId: resolved.notificationRefId,
    });
    if (!res.ok && res.error === 'push_not_configured' && recipients.length === 1) {
      return json(503, { error: 'push_not_configured' });
    }
    totalSent += res.sent || 0;
    if (res.skipped) lastSkipped = res.skipped;
  }

  return json(200, { ok: true, sent: totalSent, skipped: totalSent > 0 ? null : lastSkipped });
});
