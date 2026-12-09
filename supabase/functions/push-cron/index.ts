// DINO-025b + DINO-041 + DINO-042 — Supabase Edge Function: push-cron
// Yêu cầu header x-cron-secret hợp lệ (verify_cron_secret RPC). Không log giá trị header.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { NOTIFICATION_RETENTION_DAYS, sendToUser, vnDateISO, vnIsoWeekKey, vnMondayISO } from './push.ts';
import { buildCheckinTargets, buildMorningTargets } from './logic.ts';
import { authorizeCronRequest, extractCronSecret } from './auth.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceKey) {
    return json(500, { error: 'server_misconfigured' });
  }

  const service = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const cronSecret = extractCronSecret(req.headers);
  const authRes = await authorizeCronRequest(cronSecret, async (pSecret) => {
    const { data, error } = await service.rpc('verify_cron_secret', { p_secret: pSecret });
    return !error && data === true;
  });
  if (!authRes.ok) {
    return json(authRes.status, { error: authRes.error });
  }

  let body: { job?: unknown } = {};
  try { body = await req.json(); } catch { return json(400, { error: 'invalid_job' }); }
  const job = typeof body.job === 'string' ? body.job.trim() : '';
  if (job !== 'morning' && job !== 'checkin') {
    return json(400, { error: 'invalid_job' });
  }

  const now = new Date();
  let targets = [];

  if (job === 'morning') {
    const todayVN = vnDateISO(now);
    const { data: sessions } = await service
      .from('sessions')
      .select('id, client_id, phase_id, title, adhoc')
      .eq('scheduled_on', todayVN);
    const sList = sessions || [];
    const clientIds = [...new Set(sList.map((s) => s.client_id).filter(Boolean))];
    const phaseIds = [...new Set(sList.map((s) => s.phase_id).filter(Boolean))];
    const sessionIds = sList.map((s) => s.id);

    const [phasesRes, fbRes, profRes] = await Promise.all([
      phaseIds.length ? service.from('phases').select('id, status').in('id', phaseIds) : Promise.resolve({ data: [] }),
      sessionIds.length ? service.from('session_feedback').select('session_id, completed').in('session_id', sessionIds) : Promise.resolve({ data: [] }),
      clientIds.length ? service.from('profiles').select('id, role, status').in('id', clientIds) : Promise.resolve({ data: [] }),
    ]);

    targets = buildMorningTargets(
      todayVN,
      sList,
      phasesRes.data || [],
      fbRes.data || [],
      profRes.data || [],
    );
  } else {
    const weekStart = vnMondayISO(now);
    const weekKey = vnIsoWeekKey(now);
    const [profRes, ciRes] = await Promise.all([
      service.from('profiles').select('id, role, status, coach_id').eq('role', 'client').eq('status', 'active'),
      service.from('weekly_checkins').select('client_id, week_start').eq('week_start', weekStart),
    ]);
    targets = buildCheckinTargets(weekKey, profRes.data || [], ciRes.data || []);
  }

  // Dọn thông báo quá 90 ngày (dự phòng khi pg_cron không bật lịch riêng)
  try {
    const cutoff90d = new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * 86400 * 1000).toISOString();
    await service.from('notifications').delete().lt('created_at', cutoff90d);
  } catch { /* bỏ qua nếu chưa chạy migration 0029 */ }

  let sent = 0;
  let skipped = 0;
  for (const t of targets) {
    const res = await sendToUser(service, t.userId, t.kind, t.refKey, t.payload, {
      notificationRefId: t.notificationRefId ?? null,
    });
    if (!res.ok && res.error === 'push_not_configured') {
      return json(503, { error: 'push_not_configured', sent, skipped });
    }
    if (res.sent > 0) sent += 1;
    else skipped += 1;
  }

  return json(200, { sent, skipped });
});
