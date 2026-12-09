// DINO-029b — Edge Function: intervals-link
// Khách tự kết nối / ngắt / xem trạng thái liên kết Intervals.icu (đồng hồ Amazfit/Garmin/Coros… → Intervals → DINOMET).
// verify_jwt mặc định. API key KHÔNG bao giờ trả về client. Chỉ chính khách (không phải coach) được thao tác hàng của mình.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function mask(id: string): string {
  return id.length <= 4 ? id : `${id.slice(0, 2)}…${id.slice(-3)}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !anon || !serviceKey) return json(500, { error: 'server_misconfigured' });

  const m = (req.headers.get('Authorization') || '').match(/^Bearer\s+(.+)$/i);
  if (!m) return json(401, { error: 'unauthorized' });
  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${m[1]}` } },
    auth: { persistSession: false },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser(m[1]);
  if (authErr || !authData?.user) return json(401, { error: 'unauthorized' });
  const uid = authData.user.id;

  const svc = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: prof } = await svc.from('profiles').select('role').eq('id', uid).maybeSingle();
  if (!prof || prof.role !== 'client') return json(403, { error: 'clients_only' });

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { body = {}; }
  const action = String(body.action || 'status');

  if (action === 'status') {
    const { data } = await svc.from('intervals_links')
      .select('athlete_id, enabled, last_synced_at, last_error, created_at').eq('client_id', uid).maybeSingle();
    if (!data) return json(200, { linked: false });
    const { count } = await svc.from('run_imports').select('id', { count: 'exact', head: true }).eq('client_id', uid);
    return json(200, {
      linked: true, enabled: data.enabled, athlete: mask(String(data.athlete_id)),
      last_synced_at: data.last_synced_at, last_error: data.last_error, linked_at: data.created_at, runs_imported: count ?? 0,
    });
  }

  if (action === 'unlink') {
    await svc.from('intervals_links').delete().eq('client_id', uid);
    return json(200, { linked: false });
  }

  if (action === 'link') {
    const athlete = String(body.athlete_id || '').trim();
    const key = String(body.api_key || '').trim();
    if (!/^i?\d{1,12}$/.test(athlete)) return json(400, { error: 'bad_athlete_id' });
    if (key.length < 10 || key.length > 200 || /\s/.test(key)) return json(400, { error: 'bad_api_key' });

    // Kiểm tra key thật với Intervals.icu trước khi lưu
    let ok = false;
    try {
      const res = await fetch(`https://intervals.icu/api/v1/athlete/${encodeURIComponent(athlete)}`, {
        headers: { Authorization: 'Basic ' + btoa(`API_KEY:${key}`), Accept: 'application/json' },
      });
      ok = res.ok;
      if (res.status === 401 || res.status === 403 || res.status === 404) return json(400, { error: 'intervals_rejected' });
    } catch {
      return json(502, { error: 'intervals_unreachable' });
    }
    if (!ok) return json(502, { error: 'intervals_unreachable' });

    const { error: upErr } = await svc.from('intervals_links').upsert({
      client_id: uid, athlete_id: athlete, api_key: key, enabled: true, last_error: null,
    }, { onConflict: 'client_id' });
    if (upErr) return json(500, { error: 'save_failed' });

    // Kích đồng bộ ngay cho chính người dùng qua JWT (không dùng anon key trơn)
    const kick = fetch(`${url}/functions/v1/intervals-sync`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${m[1]}`,
        apikey: anon,
        'Content-Type': 'application/json',
      },
      body: '{}',
    }).catch(() => {});
    (globalThis as unknown as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil?.(kick);
    return json(200, { linked: true, athlete: mask(athlete) });
  }

  return json(400, { error: 'bad_action' });
});
