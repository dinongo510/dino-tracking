// DINO-029b + DINO-042 — Edge Function: intervals-sync (v2 + khóa bảo mật x-cron-secret / JWT user)
// Kéo buổi chạy từ Intervals.icu (Zepp/Amazfit, Garmin… đã liên kết) về DINOMET thành buổi tự do đã hoàn thành.
// 1. Có x-cron-secret hợp lệ -> đồng bộ tất cả (pg_cron).
// 2. Có JWT người dùng hợp lệ -> chỉ đồng bộ của chính người đó (1 lần / 2 phút / người).
// 3. Còn lại (anon key trơn) -> 401.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { authorizeIntervalsSync, isSyncRateLimited } from './auth.ts';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const RUN_TYPES = new Set(['Run', 'TrailRun', 'VirtualRun']);
const LOOKBACK_DAYS = 3;

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}
function vnDate(d: Date): string {
  return new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}
function num(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function clock(sec: number): string {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
function pace(distM: number, sec: number): string {
  if (!distM || !sec) return '';
  return `${clock(sec / (distM / 1000))}/km`;
}
function kmVi(distM: number): string {
  return (distM / 1000).toFixed(2).replace('.', ',');
}

type Split = { km: number; dist_m: number; sec: number; hr: number | null };

// Split từng km từ streams (time, distance, heartrate) — nội suy đúng thời điểm chạm mốc mỗi km
function buildSplits(streams: Array<{ type: string; data: number[] }>): Split[] {
  if (!Array.isArray(streams)) return [];
  const get = (t: string) => streams.find((s) => s?.type === t)?.data || [];
  const time = get('time'), dist = get('distance'), hr = get('heartrate');
  if (time.length < 2 || dist.length !== time.length) return [];
  const out: Split[] = [];
  let startIdx = 0, mark = 1000, lastT = time[0];
  const total = dist[dist.length - 1] || 0;
  const hrAvg = (a: number, b: number) => {
    if (!hr.length) return null;
    let s = 0, c = 0;
    for (let i = a; i <= b && i < hr.length; i++) if (hr[i] > 0) { s += hr[i]; c++; }
    return c ? Math.round(s / c) : null;
  };
  for (let i = 1; i < dist.length; i++) {
    while (dist[i] >= mark) {
      const d0 = dist[i - 1], d1 = dist[i], t0 = time[i - 1], t1 = time[i];
      const f = d1 > d0 ? (mark - d0) / (d1 - d0) : 0;
      const tMark = t0 + f * (t1 - t0);
      out.push({ km: out.length + 1, dist_m: 1000, sec: Math.round(tMark - lastT), hr: hrAvg(startIdx, i) });
      lastT = tMark;
      startIdx = i;
      mark += 1000;
    }
  }
  const rest = total - out.length * 1000;
  if (rest >= 50) {
    out.push({ km: out.length + 1, dist_m: Math.round(rest), sec: Math.round(time[time.length - 1] - lastT), hr: hrAvg(startIdx, time.length - 1) });
  }
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !anonKey || !serviceKey) return json(500, { error: 'server_misconfigured' });
  const svc = createClient(url, serviceKey, { auth: { persistSession: false } });

  const authHeader = req.headers.get('Authorization') || '';
  const cronSecret = String(req.headers.get('x-cron-secret') || '').trim();
  const authRes = await authorizeIntervalsSync({
    cronSecret,
    authHeader,
    async verifyCronSecret(pSecret) {
      const { data, error } = await svc.rpc('verify_cron_secret', { p_secret: pSecret });
      return !error && data === true;
    },
    async getUserByJwt(token) {
      const userClient = createClient(url, anonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false },
      });
      const { data, error } = await userClient.auth.getUser(token);
      if (error || !data?.user) return null;
      return data.user;
    },
  });
  if (!authRes.ok) return json(authRes.status, { error: authRes.error });

  if (authRes.mode === 'user') {
    const { data: recent } = await svc
      .from('push_log')
      .select('sent_at')
      .eq('user_id', authRes.userId)
      .eq('kind', 'intervals_sync_rate')
      .order('sent_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (isSyncRateLimited(recent?.sent_at)) {
      return json(429, { error: 'rate_limited' });
    }
    await svc.from('push_log').insert({
      user_id: authRes.userId,
      kind: 'intervals_sync_rate',
      ref_key: `sync:${crypto.randomUUID()}`,
    });
  }

  let linksQuery = svc.from('intervals_links').select('client_id, athlete_id, api_key').eq('enabled', true);
  if (authRes.mode === 'user') {
    linksQuery = linksQuery.eq('client_id', authRes.userId);
  }
  const { data: links, error: linkErr } = await linksQuery;
  if (linkErr) return json(500, { error: 'links_failed' });

  const { data: runEx } = await svc.from('exercises').select('id').eq('name_en', 'Easy Run').limit(1).maybeSingle();

  const now = new Date();
  const oldest = vnDate(new Date(now.getTime() - LOOKBACK_DAYS * 86400000));
  const newest = vnDate(new Date(now.getTime() + 86400000));
  let imported = 0, refreshed = 0;
  const errors: string[] = [];

  for (const link of links || []) {
    const auth = 'Basic ' + btoa(`API_KEY:${link.api_key}`);
    const icu = (path: string) => fetch(`https://intervals.icu/api/v1${path}`, { headers: { Authorization: auth, Accept: 'application/json' } });
    try {
      const res = await icu(`/athlete/${encodeURIComponent(link.athlete_id)}/activities?oldest=${oldest}&newest=${newest}`);
      if (!res.ok) {
        await svc.from('intervals_links').update({ last_error: `http_${res.status}` }).eq('client_id', link.client_id);
        errors.push(`http_${res.status}`);
        continue;
      }
      const acts = await res.json();
      for (const a of Array.isArray(acts) ? acts : []) {
        if (!RUN_TYPES.has(String(a?.type))) continue;
        const distM = num(a.distance) ?? num(a.icu_distance);
        if (!distM || distM < 200) continue; // bỏ hoạt động rỗng (vd. stub từ Strava)
        const ext = String(a.id);
        const startUtc = a.start_date ? new Date(a.start_date) : new Date(String(a.start_date_local) + '+07:00');
        const day = String(a.start_date_local || '').slice(0, 10) || vnDate(startUtc);
        const moving = num(a.moving_time) ?? num(a.elapsed_time);
        const elapsed = num(a.elapsed_time);
        const avgHr = num(a.average_heartrate);
        const maxHr = num(a.max_heartrate);
        const elev = a.total_elevation_gain != null ? Number(a.total_elevation_gain) : null;

        let splits: Split[] = [];
        try {
          const sr = await icu(`/activity/${encodeURIComponent(ext)}/streams?types=time,distance,heartrate`);
          if (sr.ok) splits = buildSplits(await sr.json());
        } catch { /* split là phần thêm, lỗi thì bỏ qua */ }

        const metrics = {
          name: a.name ? String(a.name).slice(0, 120) : null,
          started_at: startUtc.toISOString(),
          distance_m: distM,
          moving_s: moving != null ? Math.round(moving) : null,
          elapsed_s: elapsed != null ? Math.round(elapsed) : null,
          avg_hr: avgHr != null ? Math.round(avgHr) : null,
          max_hr: maxHr != null ? Math.round(maxHr) : null,
          elev_gain_m: elev,
          calories: num(a.calories) != null ? Math.round(Number(a.calories)) : null,
          avg_cadence: num(a.average_cadence),
          avg_speed: num(a.average_speed),
          max_speed: num(a.max_speed),
          training_load: num(a.icu_training_load),
          device_name: a.device_name ? String(a.device_name).slice(0, 80) : null,
          splits,
        };
        const noteParts = ['Tự đồng bộ từ đồng hồ (Intervals.icu)'];
        if (moving) noteParts.push(`thời gian ${clock(moving)}`);
        const p = pace(distM, moving || 0);
        if (p) noteParts.push(`pace ${p}`);
        if (avgHr) noteParts.push(`HR TB ${Math.round(avgHr)}${maxHr ? ` · max ${Math.round(maxHr)}` : ''}`);
        if (elev) noteParts.push(`độ cao +${elev} m`);
        const title = `Chạy bộ ${kmVi(distM)} km`;

        const { data: existing } = await svc.from('run_imports')
          .select('id, session_id').eq('client_id', link.client_id).eq('source', 'intervals').eq('external_id', ext).maybeSingle();

        if (existing) {
          await svc.from('run_imports').update(metrics).eq('id', existing.id);
          if (existing.session_id) {
            await svc.from('sessions').update({ title, coach_note: noteParts.join(' · ') }).eq('id', existing.session_id);
            const { data: blks } = await svc.from('session_blocks').select('id').eq('session_id', existing.session_id);
            const bIds = (blks || []).map((b) => b.id);
            if (bIds.length) {
              const { data: items } = await svc.from('block_items').select('id').in('block_id', bIds);
              const iIds = (items || []).map((i) => i.id);
              if (iIds.length) {
                await svc.from('block_items').update({ distance_m: Math.round(distM), duration_sec: metrics.moving_s }).in('id', iIds);
                await svc.from('set_logs').update({ distance_m: Math.round(distM), duration_sec: metrics.moving_s, avg_hr: metrics.avg_hr }).in('block_item_id', iIds);
              }
            }
          }
          refreshed += 1;
          continue;
        }

        const { data: claim } = await svc.from('run_imports')
          .upsert({ client_id: link.client_id, source: 'intervals', external_id: ext, ...metrics },
            { onConflict: 'client_id,source,external_id', ignoreDuplicates: true })
          .select('id');
        if (!claim || !claim.length) continue;
        const importId = claim[0].id;
        let sessId: string | null = null;
        try {
          const { data: sess, error: sErr } = await svc.from('sessions').insert({
            client_id: link.client_id, adhoc: true, mode: 'self', created_by: link.client_id,
            week_no: 0, day_no: 1, scheduled_on: day, title, session_type: 'run', coach_note: noteParts.join(' · '),
          }).select('id').single();
          if (sErr) throw sErr;
          sessId = sess.id;
          const { data: blk, error: bErr } = await svc.from('session_blocks').insert({
            client_id: link.client_id, session_id: sess.id, order_no: 1, label: 'A', block_type: 'run',
          }).select('id').single();
          if (bErr) throw bErr;
          const { data: item, error: iErr } = await svc.from('block_items').insert({
            client_id: link.client_id, block_id: blk.id, exercise_id: runEx?.id ?? null, order_no: 1, sets: 1,
            distance_m: Math.round(distM), duration_sec: metrics.moving_s,
          }).select('id').single();
          if (iErr) throw iErr;
          const { error: lErr } = await svc.from('set_logs').insert({
            client_id: link.client_id, block_item_id: item.id, set_no: 1,
            distance_m: Math.round(distM), duration_sec: metrics.moving_s, avg_hr: metrics.avg_hr, done: true,
            logged_at: startUtc.toISOString(),
          });
          if (lErr) throw lErr;
          const { error: fErr } = await svc.from('session_feedback').insert({ client_id: link.client_id, session_id: sess.id, completed: true });
          if (fErr) throw fErr;
          await svc.from('run_imports').update({ session_id: sess.id }).eq('id', importId);
          imported += 1;
        } catch (e) {
          if (sessId) await svc.from('sessions').delete().eq('id', sessId);
          await svc.from('run_imports').delete().eq('id', importId);
          console.error('import_failed', (e as { code?: string })?.code || 'unknown');
          errors.push('import_failed');
        }
      }
      await svc.from('intervals_links').update({ last_synced_at: new Date().toISOString(), last_error: null }).eq('client_id', link.client_id);
    } catch (_e) {
      errors.push('link_failed');
    }
  }
  return json(200, { imported, refreshed, errors });
});
