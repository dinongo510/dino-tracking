// DINO-029 — Supabase Edge Function: calendar-feed (Verify JWT = OFF vì Google/Apple Calendar GET bằng ?t=<token>)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handleCalendarFeedRequest } from './handler.ts';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
      },
    });
  }
  if (req.method !== 'GET') return new Response('', { status: 405 });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !serviceKey) return new Response('', { status: 500 });

  const url = new URL(req.url);
  const token = url.searchParams.get('t');
  const appUrl = Deno.env.get('APP_BASE_URL') || 'https://dino-tracking-six.vercel.app/coach/';

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  const res = await handleCalendarFeedRequest(
    { token, appUrl },
    {
      async findFeedByHash(tokenHash) {
        const { data } = await admin
          .from('calendar_feeds')
          .select('client_id, train_time, duration_min, alarm_min')
          .eq('token_hash', tokenHash)
          .maybeSingle();
        return data || null;
      },
      async listUpcomingSessions(clientId, startISO, endISO) {
        const [phRes, sessRes] = await Promise.all([
          admin.from('phases').select('id, status').eq('client_id', clientId),
          admin
            .from('sessions')
            .select('id, phase_id, scheduled_on, title, adhoc')
            .eq('client_id', clientId)
            .gte('scheduled_on', startISO)
            .lte('scheduled_on', endISO),
        ]);
        const pub = new Set((phRes.data || []).filter((p) => p.status !== 'draft').map((p) => p.id));
        const visible = (sessRes.data || []).filter((s) => s.adhoc || pub.has(s.phase_id));
        if (!visible.length) return [];

        const sIds = visible.map((s) => s.id);
        const { data: blocks } = await admin.from('session_blocks').select('id, session_id').in('session_id', sIds);
        const bIds = (blocks || []).map((b) => b.id);
        const { data: items } = bIds.length
          ? await admin.from('block_items').select('block_id, exercise_id').in('block_id', bIds)
          : { data: [] };
        const exIds = [...new Set((items || []).map((i) => i.exercise_id).filter(Boolean))];
        const { data: exs } = exIds.length
          ? await admin.from('exercises').select('id, name_en, name_vi').in('id', exIds)
          : { data: [] };

        const exMap = new Map((exs || []).map((e) => [e.id, e.name_en || e.name_vi || 'Exercise']));
        const sessionByBlock = new Map((blocks || []).map((b) => [b.id, b.session_id]));
        const exBySession = new Map<string, string[]>();
        for (const it of (items || [])) {
          const sid = sessionByBlock.get(it.block_id);
          if (!sid) continue;
          const nm = exMap.get(it.exercise_id);
          if (!nm) continue;
          const arr = exBySession.get(sid) || [];
          if (!arr.includes(nm)) arr.push(nm);
          exBySession.set(sid, arr);
        }

        return visible.map((s) => ({
          id: s.id,
          scheduled_on: s.scheduled_on,
          title: s.title,
          exercises: exBySession.get(s.id) || [],
        }));
      },
      async touchLastFetched(clientId, fetchedAtISO) {
        await admin.from('calendar_feeds').update({ last_fetched_at: fetchedAtISO }).eq('client_id', clientId);
      },
    },
  );

  return new Response(res.body, { status: res.status, headers: res.headers });
});
