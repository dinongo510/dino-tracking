// DINO-029b (bản thử) — Edge Function: intervals-sync
// Kéo buổi chạy từ Intervals.icu (Zepp/Amazfit đã liên kết sẵn) về DINOMET thành buổi tự do đã hoàn thành.
// Idempotent: mỗi hoạt động Intervals chỉ nhập 1 lần (run_imports unique). Gọi bởi pg_cron mỗi 15 phút.
import { createClient } from 'npm:@supabase/supabase-js@2';

const RUN_TYPES = new Set(['Run', 'TrailRun', 'VirtualRun']);
const LOOKBACK_DAYS = 3;

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function vnDate(d: Date): string {
  return new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

function pace(distM: number, sec: number): string {
  if (!distM || !sec) return '';
  const s = Math.round(sec / (distM / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}/km`;
}

function kmVi(distM: number): string {
  return (Math.round(distM / 100) / 10).toFixed(1).replace('.', ',');
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !serviceKey) return json(500, { error: 'server_misconfigured' });
  const svc = createClient(url, serviceKey, { auth: { persistSession: false } });

  const { data: links, error: linkErr } = await svc
    .from('intervals_links')
    .select('client_id, athlete_id, api_key')
    .eq('enabled', true);
  if (linkErr) return json(500, { error: 'links_failed' });

  const { data: runEx } = await svc
    .from('exercises')
    .select('id')
    .eq('name_en', 'Easy Run')
    .limit(1)
    .maybeSingle();

  const now = new Date();
  const oldest = vnDate(new Date(now.getTime() - LOOKBACK_DAYS * 86400000));
  const newest = vnDate(new Date(now.getTime() + 86400000));
  let imported = 0;
  const errors: string[] = [];

  for (const link of links || []) {
    try {
      const auth = 'Basic ' + btoa(`API_KEY:${link.api_key}`);
      const res = await fetch(
        `https://intervals.icu/api/v1/athlete/${encodeURIComponent(link.athlete_id)}/activities?oldest=${oldest}&newest=${newest}`,
        { headers: { Authorization: auth, Accept: 'application/json' } },
      );
      if (!res.ok) {
        await svc.from('intervals_links').update({ last_error: `http_${res.status}` }).eq('client_id', link.client_id);
        errors.push(`http_${res.status}`);
        continue;
      }
      const acts = await res.json();
      for (const a of Array.isArray(acts) ? acts : []) {
        if (!RUN_TYPES.has(String(a?.type))) continue;
        const distM = Number(a.distance ?? a.icu_distance ?? 0);
        if (!(distM >= 200)) continue; // bỏ hoạt động rỗng (vd. stub từ Strava)
        const ext = String(a.id);
        const startUtc = a.start_date ? new Date(a.start_date) : new Date(String(a.start_date_local) + '+07:00');
        const day = String(a.start_date_local || '').slice(0, 10) || vnDate(startUtc);
        const moving = Math.round(Number(a.moving_time ?? a.elapsed_time ?? 0)) || null;
        const elapsed = Math.round(Number(a.elapsed_time ?? 0)) || null;
        const avgHr = a.average_heartrate ? Math.round(Number(a.average_heartrate)) : null;
        const maxHr = a.max_heartrate ? Math.round(Number(a.max_heartrate)) : null;
        const elev = a.total_elevation_gain != null ? Number(a.total_elevation_gain) : null;

        // Giữ chỗ (chống nhập trùng khi 2 lần chạy chồng nhau)
        const { data: claim } = await svc
          .from('run_imports')
          .upsert({
            client_id: link.client_id, source: 'intervals', external_id: ext,
            name: a.name ? String(a.name).slice(0, 120) : null, started_at: startUtc.toISOString(),
            distance_m: distM, moving_s: moving, elapsed_s: elapsed, avg_hr: avgHr, max_hr: maxHr, elev_gain_m: elev,
          }, { onConflict: 'client_id,source,external_id', ignoreDuplicates: true })
          .select('id');
        if (!claim || !claim.length) continue;
        const importId = claim[0].id;
        let sessId: string | null = null;

        try {
          const noteParts = ['Tự đồng bộ từ đồng hồ (Intervals.icu)'];
          const p = pace(distM, moving || 0);
          if (p) noteParts.push(`pace ${p}`);
          if (avgHr) noteParts.push(`HR TB ${avgHr}${maxHr ? ` · max ${maxHr}` : ''}`);
          if (elev) noteParts.push(`độ cao +${Math.round(elev)} m`);

          const { data: sess, error: sErr } = await svc.from('sessions').insert({
            client_id: link.client_id, adhoc: true, mode: 'self', created_by: link.client_id,
            week_no: 0, day_no: 1, scheduled_on: day,
            title: `Chạy bộ ${kmVi(distM)} km`, session_type: 'run',
            coach_note: noteParts.join(' · '),
          }).select('id').single();
          if (sErr) throw sErr;
          sessId = sess.id;

          const { data: blk, error: bErr } = await svc.from('session_blocks').insert({
            client_id: link.client_id, session_id: sess.id, order_no: 1, label: 'A', block_type: 'run',
          }).select('id').single();
          if (bErr) throw bErr;

          const { data: item, error: iErr } = await svc.from('block_items').insert({
            client_id: link.client_id, block_id: blk.id, exercise_id: runEx?.id ?? null, order_no: 1, sets: 1,
            distance_m: Math.round(distM), duration_sec: moving,
          }).select('id').single();
          if (iErr) throw iErr;

          const { error: lErr } = await svc.from('set_logs').insert({
            client_id: link.client_id, block_item_id: item.id, set_no: 1,
            distance_m: Math.round(distM), duration_sec: moving, avg_hr: avgHr, done: true,
            logged_at: startUtc.toISOString(),
          });
          if (lErr) throw lErr;

          const { error: fErr } = await svc.from('session_feedback').insert({
            client_id: link.client_id, session_id: sess.id, completed: true,
          });
          if (fErr) throw fErr;

          await svc.from('run_imports').update({ session_id: sess.id }).eq('id', importId);
          imported += 1;
        } catch (e) {
          // Dọn buổi tạo dở + hủy giữ chỗ để lần sau thử lại
          if (sessId) await svc.from('sessions').delete().eq('id', sessId);
          await svc.from('run_imports').delete().eq('id', importId);
          console.error('import_failed', (e as { code?: string })?.code || 'unknown');
          errors.push('import_failed');
        }
      }
      await svc.from('intervals_links')
        .update({ last_synced_at: new Date().toISOString(), last_error: null })
        .eq('client_id', link.client_id);
    } catch (_e) {
      errors.push('link_failed');
    }
  }
  return json(200, { imported, errors });
});
