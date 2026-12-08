// DINO-028 — Supabase Edge Function: ai-coach-summary (AI tóm tắt tuần cho Coach)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { extractBearerToken, shiftDaysISO, vnDateISO } from './context.ts';
import { handleSummaryRequest } from './handler.ts';
import type { ProviderEnv } from './providers.ts';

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

function e1rm(kg: number, reps: number): number {
  if (!kg || !reps) return 0;
  return reps <= 1 ? kg : kg * (1 + reps / 30);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !anonKey || !serviceKey) return json(500, { error: 'server_misconfigured' });

  const authHeader = req.headers.get('Authorization') || '';
  const token = extractBearerToken(authHeader);
  if (!token) return json(401, { error: 'unauthorized' });

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: authData, error: authErr } = await userClient.auth.getUser(token);
  const caller = authData?.user;
  if (authErr || !caller) return json(401, { error: 'unauthorized' });

  let body: { client_id?: unknown; week_start?: unknown; force?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_json' });
  }

  const serviceClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const providerEnv: ProviderEnv = {
    AI_PROVIDER: Deno.env.get('AI_PROVIDER'),
    GEMINI_API_KEY: Deno.env.get('GEMINI_API_KEY'),
    GEMINI_MODEL: Deno.env.get('GEMINI_MODEL'),
    AI_BASE_URL: Deno.env.get('AI_BASE_URL'),
    AI_API_KEY: Deno.env.get('AI_API_KEY'),
    AI_MODEL: Deno.env.get('AI_MODEL'),
    AI_FALLBACK_MODEL: Deno.env.get('AI_FALLBACK_MODEL'),
    AI_REASONING_EFFORT: Deno.env.get('AI_REASONING_EFFORT') || 'low',
    AI_FALLBACK_REASONING_EFFORT: Deno.env.get('AI_FALLBACK_REASONING_EFFORT') || 'low',
  };

  const out = await handleSummaryRequest(
    { callerId: caller.id, body, providerEnv },
    {
      async getCallerProfile(id) {
        const { data } = await userClient.from('profiles').select('role').eq('id', id).maybeSingle();
        return data;
      },
      async canAccessClient(clientId) {
        const { data } = await userClient.from('profiles').select('id').eq('id', clientId).maybeSingle();
        return Boolean(data?.id);
      },
      async getCachedSummary(clientId, weekStart) {
        const { data } = await userClient
          .from('ai_summaries')
          .select('content, week_start, model, created_at')
          .eq('client_id', clientId)
          .eq('week_start', weekStart)
          .maybeSingle();
        return data || null;
      },
      async takeQuota(coachId, day, limit) {
        const { data, error } = await serviceClient.rpc('ai_take_summary_quota', {
          p_coach: coachId,
          p_day: day,
          p_limit: limit,
        });
        if (error) throw error;
        return Number(data ?? -1);
      },
      async refundQuota(coachId, day) {
        await serviceClient.rpc('ai_refund_summary_quota', { p_coach: coachId, p_day: day });
      },
      async loadContextInput(clientId, weekStart, weekEnd) {
        const [
          phasesRes,
          sessRes,
          fbRes,
          itemsRes,
          logsRes,
          exRes,
          ciRes,
          slotsRes,
          checksRes,
          measRes,
          stepsRes,
        ] = await Promise.all([
          userClient.from('phases').select('id, status').eq('client_id', clientId),
          userClient.from('sessions').select('id, phase_id, scheduled_on, adhoc').eq('client_id', clientId),
          userClient.from('session_feedback').select('session_id, completed, session_rpe, pain, readiness').eq('client_id', clientId),
          userClient.from('block_items').select('id, exercise_id').eq('client_id', clientId),
          userClient.from('set_logs').select('block_item_id, exercise_id, reps, load_kg, distance_m, done, logged_at').eq('client_id', clientId),
          userClient.from('exercises').select('id, name_en, name_vi'),
          userClient.from('weekly_checkins').select('week_start, sleep_score, stress_score, energy_score, hardest, client_note').eq('client_id', clientId).eq('week_start', weekStart).maybeSingle(),
          userClient.from('meal_slots').select('id').eq('client_id', clientId),
          userClient.from('meal_checks').select('check_date, level').eq('client_id', clientId).gte('check_date', weekStart).lte('check_date', weekEnd),
          userClient.from('measurements').select('measured_on, weight_kg').eq('client_id', clientId).gte('measured_on', shiftDaysISO(weekStart, -14)).lte('measured_on', weekEnd),
          userClient.from('daily_steps').select('day, steps').eq('client_id', clientId).gte('day', weekStart).lte('day', weekEnd),
        ]);

        const pub = new Set((phasesRes.data || []).filter((p) => p.status !== 'draft').map((p) => p.id));
        const sessions = (sessRes.data || []).filter((s) => s.adhoc || pub.has(s.phase_id));
        const fbs = fbRes.data || [];
        const fbMap = new Map(fbs.map((f) => [f.session_id, f]));
        const inWeek = (iso: string | null | undefined) => Boolean(iso && iso >= weekStart && iso <= weekEnd);

        const weekPlanned = sessions.filter((s) => !s.adhoc && inWeek(s.scheduled_on));
        const weekDoneIds = new Set(fbs.filter((f) => f.completed).map((f) => f.session_id));
        const completedSessions = sessions.filter((s) => weekDoneIds.has(s.id) && inWeek(s.scheduled_on)).length;

        const exById = new Map((exRes.data || []).map((e) => [e.id, e]));
        const itemEx = new Map((itemsRes.data || []).map((it) => [it.id, it.exercise_id]));
        const doneLogs = (logsRes.data || []).filter((l) => l.done !== false && l.logged_at);

        let totalVolumeKg = 0;
        let totalDistM = 0;
        const preBest = new Map<string, number>();
        const weekBest = new Map<string, number>();
        for (const l of doneLogs) {
          const day = vnDateISO(new Date(l.logged_at));
          const exId = l.exercise_id || itemEx.get(l.block_item_id);
          const kg = Number(l.load_kg) || 0;
          const reps = Number(l.reps) || 0;
          const dist = Number(l.distance_m) || 0;
          if (inWeek(day)) {
            if (kg > 0 && reps > 0) totalVolumeKg += kg * reps;
            if (dist > 0) totalDistM += dist;
          }
          if (exId && kg > 0 && reps > 0) {
            const val = Math.round(e1rm(kg, reps) * 10) / 10;
            if (day < weekStart) preBest.set(exId, Math.max(preBest.get(exId) || 0, val));
            else if (inWeek(day)) weekBest.set(exId, Math.max(weekBest.get(exId) || 0, val));
          }
        }
        const newPrs: string[] = [];
        for (const [exId, v] of weekBest.entries()) {
          const pre = preBest.get(exId) || 0;
          if (pre > 0 && v > pre) {
            const ex = exById.get(exId);
            newPrs.push(`${ex?.name_en || ex?.name_vi || 'Exercise'} (${v}kg)`);
          }
        }

        const weekFbs = sessions
          .filter((s) => inWeek(s.scheduled_on))
          .map((s) => fbMap.get(s.id))
          .filter(Boolean);
        const rpes = weekFbs.map((f) => Number(f.session_rpe)).filter((v) => v > 0);
        const avgRpe = rpes.length ? Math.round((rpes.reduce((a, b) => a + b, 0) / rpes.length) * 10) / 10 : null;
        const redReadinessCount = weekFbs.filter((f) => f.readiness?.level === 'red').length;
        const painNotes: string[] = [];
        for (const f of weekFbs) {
          if (Array.isArray(f.pain)) {
            for (const p of f.pain) painNotes.push(`${p.area} (${p.level}/5)`);
          }
        }

        const slotsCount = (slotsRes.data || []).length;
        const checks = checksRes.data || [];
        let eatPct: number | null = null;
        if (slotsCount > 0 && checks.length > 0) {
          const pts = checks.reduce((a, c) => a + (c.level === 'on' ? 1 : c.level === 'near' ? 0.5 : 0), 0);
          eatPct = Math.round((pts / (slotsCount * 7)) * 100);
        }

        const meas = (measRes.data || []).filter((m) => m.weight_kg != null);
        const wNowList = meas.filter((m) => m.measured_on >= shiftDaysISO(weekEnd, -6)).map((m) => Number(m.weight_kg));
        const wPrevList = meas.filter((m) => m.measured_on < weekStart && m.measured_on >= shiftDaysISO(weekStart, -7)).map((m) => Number(m.weight_kg));
        const avg = (a: number[]) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : null);
        const weightRollingNow = avg(wNowList);
        const wPrev = avg(wPrevList);
        const weightDelta7 = weightRollingNow != null && wPrev != null ? Math.round((weightRollingNow - wPrev) * 10) / 10 : null;

        const stepsArr = (stepsRes.data || []).map((s) => Number(s.steps)).filter((n) => n > 0);
        const avgSteps = stepsArr.length ? Math.round(stepsArr.reduce((a, b) => a + b, 0) / stepsArr.length) : null;

        return {
          weekStart,
          weekEnd,
          completedSessions,
          plannedSessions: weekPlanned.length,
          totalVolumeKg: Math.round(totalVolumeKg),
          totalKm: Math.round((totalDistM / 1000) * 10) / 10,
          newPrs: newPrs.slice(0, 3),
          avgRpe,
          painNotes: painNotes.slice(0, 3),
          redReadinessCount,
          eatPct,
          weightRollingNow,
          weightDelta7,
          avgSteps,
          checkin: ciRes.data || null,
        };
      },
      async upsertSummary(row) {
        const nowIso = new Date().toISOString();
        const { data, error } = await serviceClient
          .from('ai_summaries')
          .upsert({ ...row, created_at: nowIso }, { onConflict: 'client_id,week_start' })
          .select('content, week_start, model, created_at')
          .single();
        if (error) throw error;
        return data;
      },
    },
  );

  return json(out.status, out.body);
});
